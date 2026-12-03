// Testes do leitor de prints (/api/extract-text). A API da IA é simulada: nenhum teste usa a rede.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_PATH = ':memory:';
process.env.GEMINI_API_KEY = '';
const { createApp } = await import('../src/app.js');
const { parseImageDataUrl } = await import('../src/services/ocrService.js');

const realFetch = globalThis.fetch;
let server, base;
before(async () => {
  server = createApp({ rateLimitImage: 100 });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  globalThis.fetch = realFetch;
  server.close();
});

const PIXEL = 'data:image/jpeg;base64,' + Buffer.from('imagem-de-mentira').toString('base64').padEnd(24, 'A');
const post = (body, headers = {}) =>
  realFetch(base + '/api/extract-text', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

/** Troca o fetch só para a chamada ao Gemini; o resto (o próprio servidor) segue real. */
function mockAnthropic(handler) {
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('https://generativelanguage.googleapis.com')) return handler(JSON.parse(init.body), init, String(url));
    return realFetch(url, init);
  };
}
const aiReply = (text, ok = true, status = 200) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: ok ? status : 500 });

test('validação do data URL: aceita imagem, recusa o resto', () => {
  assert.equal(parseImageDataUrl(PIXEL).mediaType, 'image/jpeg');
  for (const bad of [undefined, '', 123, 'texto solto', 'data:text/html;base64,AAAA', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,@@@@', 'data:image/png;base64,AAA']) {
    assert.throws(() => parseImageDataUrl(bad), (e) => e.code === 'IMAGEM_INVALIDA', String(bad));
  }
  const huge = 'data:image/png;base64,' + 'A'.repeat(3_600_000);
  assert.throws(() => parseImageDataUrl(huge), (e) => e.code === 'IMAGEM_GRANDE');
});

test('sem GEMINI_API_KEY: 503 com mensagem amigável (e nada sai para a rede)', async () => {
  let called = false;
  mockAnthropic(() => { called = true; return aiReply('x'); });
  const res = await post({ image: PIXEL });
  assert.equal(res.status, 503);
  const data = await res.json();
  assert.equal(data.code, 'OCR_INDISPONIVEL');
  assert.match(data.error, /copie o texto/i);
  assert.equal(called, false);
});

test('com chave: envia a imagem à IA e devolve só o texto lido', async () => {
  process.env.GEMINI_API_KEY = 'chave-de-teste';
  let sent, sentInit, sentUrl;
  mockAnthropic((body, init, url) => { sent = body; sentInit = init; sentUrl = url; return aiReply('  Oi filho, troquei de número.\nFaz um PIX?  '); });

  const res = await post({ image: PIXEL });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { text: 'Oi filho, troquei de número.\nFaz um PIX?', truncated: false });

  const imagePart = sent.contents[0].parts.find((p) => p.inline_data);
  assert.equal(imagePart.inline_data.mime_type, 'image/jpeg');
  assert.ok(imagePart.inline_data.data.length > 0);
  assert.match(sent.systemInstruction.parts[0].text, /NÃO CONFIÁVEL/); // proteção contra instruções escondidas na imagem
  assert.equal(sentInit.headers['x-goog-api-key'], 'chave-de-teste');
  assert.ok(!sentUrl.includes('chave-de-teste'), 'a chave não pode ir na URL');
});

test('imagem sem texto vira 422; falha da IA vira 502; texto longo é cortado', async () => {
  process.env.GEMINI_API_KEY = 'chave-de-teste';

  mockAnthropic(() => aiReply('NENHUM_TEXTO'));
  assert.equal((await post({ image: PIXEL })).status, 422);

  mockAnthropic(() => aiReply('', false));
  const down = await post({ image: PIXEL });
  assert.equal(down.status, 502);
  assert.equal((await down.json()).code, 'OCR_FALHOU');

  mockAnthropic(() => { throw new TypeError('fetch failed'); });
  assert.equal((await post({ image: PIXEL })).status, 502);
});

test('texto maior que o limite é cortado e avisa', async () => {
  process.env.GEMINI_API_KEY = 'chave-de-teste';
  mockAnthropic(() => aiReply('a'.repeat(5000)));
  const data = await (await post({ image: PIXEL })).json();
  assert.equal(data.text.length, 4000);
  assert.equal(data.truncated, true);
});

test('segurança: imagem inválida é 400; corpo acima de 4 MB é 413; outra origem é 403', async () => {
  process.env.GEMINI_API_KEY = 'chave-de-teste';
  assert.equal((await post({ image: 'nao-e-imagem' })).status, 400);
  assert.equal((await post({})).status, 400);
  assert.equal((await post({ image: 'data:image/png;base64,' + 'A'.repeat(4.2 * 1024 * 1024) })).status, 413);
  assert.equal((await post({ image: PIXEL }, { Origin: 'https://site-malicioso.com' })).status, 403);
});

test('o corpo grande vale só para este endpoint (/api/analyze continua em 200 KB)', async () => {
  const res = await realFetch(base + '/api/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'a'.repeat(300 * 1024) }),
  });
  assert.equal(res.status, 413);
});

test('limite de uso: depois de 4 leituras no minuto, responde 429', async () => {
  process.env.GEMINI_API_KEY = 'chave-de-teste';
  mockAnthropic(() => aiReply('texto'));
  const small = createApp({ rateLimitImage: 4 });
  await new Promise((r) => small.listen(0, '127.0.0.1', r));
  try {
    let last;
    for (let i = 0; i < 5; i++) {
      last = await realFetch(`http://127.0.0.1:${small.address().port}/api/extract-text`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: PIXEL }),
      });
      if (i < 4) assert.equal(last.status, 200);
    }
    assert.equal(last.status, 429);
    assert.ok(Number(last.headers.get('retry-after')) >= 1);
  } finally {
    small.close();
  }
});
