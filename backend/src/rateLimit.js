// rateLimit.js
// Limitador simples em memória (janela deslizante). Protege o endpoint de análise contra
// abuso e, quando a IA real está ligada, contra gasto indevido da chave de API.

export function createRateLimiter({ windowMs, max }) {
  const hits = new Map(); // chave -> lista de timestamps

  return function check(key) {
    const now = Date.now();
    const recent = (hits.get(key) || []).filter((ts) => now - ts < windowMs);

    if (recent.length >= max) {
      hits.set(key, recent);
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1000)) };
    }

    recent.push(now);
    hits.set(key, recent);

    // Limpeza ocasional para a memória não crescer sem limite.
    if (hits.size > 1000) {
      for (const [k, list] of hits) {
        if (list.every((ts) => now - ts >= windowMs)) hits.delete(k);
      }
    }
    return { ok: true };
  };
}
