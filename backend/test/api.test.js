// Testes da API e da segurança do servidor (usa banco em memória, não toca nos dados reais).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

process.env.DB_PATH = ':memory:';
process.env.ANTHROPIC_API_KEY = ''; // testes sempre no modo local, sem rede
const { createApp } = await import('../src/app.js');

let server, base, port;
before(async () => {
  server = createApp({ rateLimitAnalyze: 5 });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
  base = `http://127.0.0.1:${port}`;
});
after(() => server.close());

// Requisição "crua": permite caminhos estranhos e cabeçalhos que o fetch proíbe (Host).
function raw(path, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

const json = (path, method, body, headers = {}) =>
  fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });

test('página inicial carrega com cabeçalhos de segurança', async () => {
  const res = await fetch(base + '/');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
});

test('URL malformada NÃO derruba o servidor (bug original: "//")', async () => {
  for (const path of ['//', '///x', '/%E0%A4%A', '/api//analyses?x=%']) {
    const r = await raw(path);
    assert.ok(r.status < 500, `${path} -> ${r.status}`);
  }
  assert.equal((await fetch(base + '/api/analyses')).status, 200); // continua vivo
});

test('path traversal é bloqueado', async () => {
  for (const path of ['/../../package.json', '/..%2f..%2fpackage.json', '/%2e%2e/%2e%2e/package.json']) {
    const r = await raw(path);
    assert.ok(!r.body.includes('guardiao-digital-backend'), `${path} vazou arquivo`);
  }
});

test('arquivo estático inexistente é 404 (não devolve index.html no lugar de um .js)', async () => {
  assert.equal((await raw('/js/nao-existe.js')).status, 404);
});

test('Host desconhecido é recusado (DNS rebinding)', async () => {
  assert.equal((await raw('/api/analyses', { headers: { Host: 'evil.com' } })).status, 403);
});

test('API não libera CORS para outros sites', async () => {
  const res = await fetch(base + '/api/analyses', { headers: { Origin: 'https://site-malicioso.com' } });
  assert.equal(res.headers.get('access-control-allow-origin'), null);
});

test('escrita vinda de outra origem é recusada (CSRF)', async () => {
  const res = await json('/api/guardian', 'POST', { name: 'X', phone: '41999999999', relationship: 'Filho' }, { Origin: 'https://site-malicioso.com' });
  assert.equal(res.status, 403);
});

test('POST que não é JSON é recusado (ataque via text/plain)', async () => {
  const res = await fetch(base + '/api/guardian', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{"name":"A"}' });
  assert.equal(res.status, 415);
});

test('corpo gigante vira 413 e JSON inválido vira 400', async () => {
  assert.equal((await json('/api/analyze', 'POST', { message: 'a'.repeat(300 * 1024) })).status, 413);
  const bad = await fetch(base + '/api/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{quebrado' });
  assert.equal(bad.status, 400);
});

test('análise: valida, salva, lista, apaga um e apaga tudo (com alertas junto)', async () => {
  assert.equal((await json('/api/analyze', 'POST', { message: '   ' })).status, 400);

  const created = await json('/api/analyze', 'POST', { message: 'Oi filho, troquei de número. Faz um PIX urgente de R$ 900?' });
  assert.equal(created.status, 201);
  const a = await created.json();
  assert.equal(a.riskLevel, 'alto');
  assert.equal(a.source, 'fallback');

  // ordem estável: a mais recente primeiro
  const b = await (await json('/api/analyze', 'POST', { message: 'Oi mãe, chego tarde hoje.' })).json();
  const list = await (await fetch(base + '/api/analyses')).json();
  assert.deepEqual(list.map((x) => x.id), [b.id, a.id]);

  // alerta: precisa de familiar, e não duplica
  assert.equal((await json('/api/alerts', 'POST', { analysisId: a.id })).status, 400);
  const g = await (await json('/api/guardian', 'POST', { name: 'Maria', phone: '(41) 99999-9999', relationship: 'Filha' })).json();
  assert.equal((await json('/api/alerts', 'POST', { analysisId: a.id })).status, 201);
  const again = await json('/api/alerts', 'POST', { analysisId: a.id });
  assert.equal(again.status, 200);
  assert.match((await again.json()).message, /já foi avisado/);
  assert.equal((await (await fetch(base + '/api/alerts')).json()).length, 1);

  // apagar a análise leva o alerta junto
  assert.equal((await json(`/api/analyses/${a.id}`, 'DELETE')).status, 200);
  assert.equal((await json(`/api/analyses/${a.id}`, 'DELETE')).status, 404);
  assert.equal((await (await fetch(base + '/api/alerts')).json()).length, 0);

  const cleared = await (await json('/api/analyses', 'DELETE')).json();
  assert.equal(cleared.deleted, 1);
  assert.equal((await (await fetch(base + '/api/analyses')).json()).length, 0);

  assert.equal((await json(`/api/guardian/${g.id}`, 'DELETE')).status, 200);
});

test('familiar: telefone sem DDD e excesso de cadastros são recusados', async () => {
  assert.equal((await json('/api/guardian', 'POST', { name: 'Ana', phone: '12345', relationship: 'Filha' })).status, 400);
  for (let i = 0; i < 5; i++) {
    assert.equal((await json('/api/guardian', 'POST', { name: `P${i}`, phone: '41988887777', relationship: 'Filho' })).status, 201);
  }
  const sixth = await json('/api/guardian', 'POST', { name: 'P6', phone: '41988887777', relationship: 'Filho' });
  assert.equal(sixth.status, 400);
});

test('limite de uso: após 5 análises no minuto, responde 429 com Retry-After', async () => {
  let last;
  for (let i = 0; i < 6; i++) last = await json('/api/analyze', 'POST', { message: 'teste' });
  // (algumas já foram usadas em testes anteriores neste mesmo servidor)
  assert.equal(last.status, 429);
  assert.ok(Number(last.headers.get('retry-after')) >= 1);
});
