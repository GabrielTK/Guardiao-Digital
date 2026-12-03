// router.js
// Micro-router no estilo Express, construído apenas com o módulo nativo "http".
// Isso evita a dependência do pacote "express" (indisponível offline neste ambiente),
// mas mantém uma API de rotas (get/post) e handlers (req, res) bem familiar.
// Em um ambiente com acesso à internet, isso pode ser trocado por Express real
// sem alterar os controllers.

function pathToRegex(path) {
  const paramNames = [];
  const pattern = path
    .replace(/\/:[a-zA-Z0-9_]+/g, (match) => {
      paramNames.push(match.slice(2));
      return '/([^/]+)';
    })
    .replace(/\//g, '\\/');
  return { regex: new RegExp(`^${pattern}$`), paramNames };
}

export class Router {
  constructor() {
    this.routes = [];
  }

  get(path, handler) {
    this.routes.push({ method: 'GET', ...pathToRegex(path), handler });
  }

  post(path, handler) {
    this.routes.push({ method: 'POST', ...pathToRegex(path), handler });
  }

  delete(path, handler) {
    this.routes.push({ method: 'DELETE', ...pathToRegex(path), handler });
  }

  async handle(req, res, pathname) {
    for (const route of this.routes) {
      if (route.method !== req.method) continue;
      const match = pathname.match(route.regex);
      if (!match) continue;

      const params = {};
      route.paramNames.forEach((name, i) => {
        params[name] = match[i + 1];
      });
      req.params = params;

      try {
        await route.handler(req, res);
      } catch (err) {
        console.error('[router] Erro não tratado na rota:', err);
        if (!res.writableEnded) {
          res.status(500).json({ error: 'Erro interno no servidor.' });
        }
      }
      return true;
    }
    return false;
  }
}

export function enhanceResponse(res) {
  res.status = function (code) {
    res.statusCode = code;
    return res;
  };
  res.json = function (payload) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(payload));
    return res;
  };
  return res;
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function parseBody(req, maxBytes = 200 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let finished = false;
    const MAX_BODY_SIZE = maxBytes; // padrão: 200KB, mais que suficiente para uma mensagem de texto

    const fail = (error) => {
      if (finished) return;
      finished = true;
      reject(error);
    };

    req.on('data', (chunk) => {
      if (finished) return;
      size += chunk.length;
      if (size > MAX_BODY_SIZE) {
        fail(new HttpError(413, 'O conteúdo enviado é grande demais.'));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (finished) return;
      finished = true;
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf-8')));
      } catch {
        reject(new HttpError(400, 'O conteúdo enviado não é um JSON válido.'));
      }
    });

    req.on('error', () => fail(new HttpError(400, 'Não foi possível ler a requisição.')));
  });
}
