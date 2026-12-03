// app.js
// Monta o servidor HTTP (sem chamar listen), para poder ser usado tanto pelo server.js
// quanto pelos testes automatizados.

import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Router, HttpError, enhanceResponse, parseBody } from './router.js';
import { createRateLimiter } from './rateLimit.js';
import { registerAnalysisRoutes } from './routes/analysisRoutes.js';
import { registerGuardianRoutes } from './routes/guardianRoutes.js';
import { registerAlertRoutes } from './routes/alertRoutes.js';
import { registerImageRoutes } from './routes/imageRoutes.js';

const IMAGE_BODY_LIMIT = 4 * 1024 * 1024; // 4 MB: foto reduzida pelo navegador, em base64

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(__dirname, '..', '..', 'frontend');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
};

// Política de conteúdo: só scripts/estilos do próprio site (+ Google Fonts, opcional).
// Não há scripts nem estilos inline no frontend, então nada precisa de 'unsafe-inline'.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
].join('; ');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function hostnameOf(hostHeader) {
  return String(hostHeader || '').toLowerCase().replace(/:\d+$/, '');
}

export function createApp(options = {}) {
  const extraHosts = new Set(
    (options.allowedHosts ?? process.env.ALLOWED_HOSTS ?? '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean)
  );

  const analyzeLimiter = createRateLimiter({
    windowMs: 60_000,
    max: Number(options.rateLimitAnalyze ?? process.env.RATE_LIMIT_ANALYZE) || 20,
  });

  const imageLimiter = createRateLimiter({
    windowMs: 60_000,
    max: Number(options.rateLimitImage ?? process.env.RATE_LIMIT_IMAGE) || 10,
  });

  const router = new Router();
  registerAnalysisRoutes(router);
  registerImageRoutes(router);
  registerGuardianRoutes(router);
  registerAlertRoutes(router);

  function isAllowedHost(hostHeader) {
    const name = hostnameOf(hostHeader);
    return LOCAL_HOSTS.has(name) || extraHosts.has(name);
  }

  function setSecurityHeaders(res) {
    res.setHeader('Content-Security-Policy', CSP);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  }

  function serveStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      return res.status(405).json({ error: 'Método não permitido.' });
    }

    let decoded;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      return res.status(400).json({ error: 'Endereço inválido.' });
    }
    if (decoded.includes('\0')) {
      return res.status(400).json({ error: 'Endereço inválido.' });
    }

    // Resolve e confere que o arquivo está DENTRO da pasta do frontend (evita path traversal).
    const resolved = path.resolve(FRONTEND_DIR, '.' + (decoded === '/' ? '/index.html' : decoded));
    if (resolved !== FRONTEND_DIR && !resolved.startsWith(FRONTEND_DIR + path.sep)) {
      res.statusCode = 403;
      return res.end('Acesso negado');
    }

    const send = (file, content) => {
      res.setHeader('Content-Type', MIME_TYPES[path.extname(file)] || 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.end(req.method === 'HEAD' ? undefined : content);
    };

    fs.readFile(resolved, (err, content) => {
      if (!err) return send(resolved, content);

      // Fallback de SPA só para "páginas" (sem extensão). Arquivo ausente (.js, .css...) é 404 de verdade.
      if (path.extname(decoded)) {
        res.statusCode = 404;
        return res.end('Não encontrado');
      }
      const indexPath = path.join(FRONTEND_DIR, 'index.html');
      fs.readFile(indexPath, (err2, indexContent) => {
        if (err2) {
          res.statusCode = 404;
          return res.end('Não encontrado');
        }
        send(indexPath, indexContent);
      });
    });
  }

  async function handle(req, res) {
    enhanceResponse(res);
    setSecurityHeaders(res);

    // 1) Defesa contra DNS rebinding: só aceita acesso por nomes esperados.
    if (!isAllowedHost(req.headers.host)) {
      return res.status(403).json({ error: 'Endereço de acesso não permitido.' });
    }

    // 2) Interpreta o caminho sem usar `new URL` (que lança erro em entradas como "//").
    const rawPath = String(req.url || '/').split(/[?#]/)[0];
    const pathname = '/' + rawPath.replace(/^\/+/, '');

    if (pathname.startsWith('/api/') || pathname === '/api') {
      res.setHeader('Cache-Control', 'no-store'); // dados pessoais: nunca guardar em cache
      const isWrite = req.method !== 'GET' && req.method !== 'HEAD';

      if (isWrite) {
        // 3) Defesa contra CSRF: um site de terceiros não pode escrever na API.
        const origin = req.headers.origin;
        if (origin) {
          let originHost = '';
          try { originHost = new URL(origin).host; } catch { /* origem inválida */ }
          if (originHost !== req.headers.host) {
            return res.status(403).json({ error: 'Origem não permitida.' });
          }
        }
        if (req.method === 'POST' && !String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
          return res.status(415).json({ error: 'Envie os dados em formato JSON.' });
        }
      }

      // 4) Limite de uso dos endpoints que gastam a IA (análise e leitura de imagem).
      const limiter = req.method === 'POST'
        ? (pathname === '/api/analyze' ? analyzeLimiter : pathname === '/api/extract-text' ? imageLimiter : null)
        : null;
      if (limiter) {
        const verdict = limiter(req.socket.remoteAddress || 'local');
        if (!verdict.ok) {
          res.setHeader('Retry-After', String(verdict.retryAfterSec));
          return res.status(429).json({ error: `Muitas verificações em pouco tempo. Aguarde ${verdict.retryAfterSec} segundos e tente de novo.` });
        }
      }

      if (req.method === 'POST') {
        // Só o endpoint de leitura de imagem aceita corpo grande (a foto vem em base64).
        const limit = pathname === '/api/extract-text' ? IMAGE_BODY_LIMIT : undefined;
        req.body = await parseBody(req, limit); // pode lançar HttpError (400/413)
      }

      const handled = await router.handle(req, res, pathname);
      if (!handled) res.status(404).json({ error: 'Rota não encontrada.' });
      return;
    }

    serveStatic(req, res, pathname);
  }

  return http.createServer(async (req, res) => {
    try {
      await handle(req, res);
    } catch (err) {
      // Qualquer erro inesperado vira resposta, nunca derruba o processo.
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error('[app] Erro não tratado:', err);
      if (!res.headersSent) {
        res.setHeader('Connection', 'close');
        res.statusCode = status;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: status === 500 ? 'Erro interno no servidor.' : err.message }));
      } else {
        res.end();
      }
    }
  });
}
