// services/api.js
// Camada isolada de comunicação com o backend.
// Centralizar aqui facilita trocar a URL base ou o provedor futuramente.

const BASE_URL = '/api';
const REQUEST_TIMEOUT_MS = 30000; // evita "carregando..." infinito se o servidor travar

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      ...options,
    });
  } catch (err) {
    // Erro de rede (servidor fora do ar, sem conexão, demora demais, etc.)
    const timedOut = err && err.name === 'TimeoutError';
    const error = new Error(timedOut
      ? 'A resposta está demorando mais que o normal. Tente novamente em instantes.'
      : 'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.');
    error.isNetworkError = true;
    throw error;
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message = (data && data.error) || 'Não foi possível concluir a operação. Tente novamente.';
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  return data;
}

export const api = {
  analyzeMessage(message) {
    return request('/analyze', {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
  },

  /** Lê o texto de uma imagem (data URL). Devolve { text, truncated }. */
  extractText(image) {
    return request('/extract-text', {
      method: 'POST',
      body: JSON.stringify({ image }),
    });
  },

  getAnalyses() {
    return request('/analyses');
  },

  getAnalysis(id) {
    return request(`/analyses/${id}`);
  },

  deleteAnalysis(id) {
    return request(`/analyses/${id}`, { method: 'DELETE' });
  },

  clearAnalyses() {
    return request('/analyses', { method: 'DELETE' });
  },

  getGuardians() {
    return request('/guardian');
  },

  createGuardian(guardian) {
    return request('/guardian', {
      method: 'POST',
      body: JSON.stringify(guardian),
    });
  },

  deleteGuardian(id) {
    return request(`/guardian/${id}`, { method: 'DELETE' });
  },

  getAlerts() {
    return request('/alerts');
  },

  sendAlert(analysisId, guardianId) {
    return request('/alerts', {
      method: 'POST',
      body: JSON.stringify({ analysisId, guardianId }),
    });
  },
};
