export const RISK_LABELS = {
  baixo: 'BAIXO RISCO',
  atencao: 'ATENÇÃO',
  alto: 'ALTO RISCO',
};

export const RISK_SHORT = {
  baixo: 'Baixo risco',
  atencao: 'Atenção',
  alto: 'Alto risco',
};

export const RISK_ICON_NAME = {
  baixo: 'check',
  atencao: 'alert',
  alto: 'stop',
};

export const RISK_DESCRIPTIONS = {
  baixo: 'Mensagem aparentemente normal.',
  atencao: 'Foram encontrados alguns sinais que merecem cuidado.',
  alto: 'A mensagem apresenta características comuns de golpes.',
};

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function formatDate(isoLike) {
  if (!isoLike) return '';
  // O backend salva "YYYY-MM-DD HH:MM:SS" (UTC, via SQLite datetime('now'))
  const normalized = isoLike.includes('T') ? isoLike : isoLike.replace(' ', 'T') + 'Z';
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return isoLike;
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function excerpt(text, max = 110) {
  if (!text) return '';
  return text.length > max ? text.slice(0, max).trim() + '…' : text;
}

export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const first = parts[0][0] || '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}

export function formatPhone(value) {
  const digits = String(value || '').replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 2) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

let toastTimeout = null;
export function showToast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    el.classList.remove('show');
  }, 3400);
}

/** Em mensagens de baixo risco, "Não identificado" soa estranho: mostramos algo claro. */
export function scamTypeLabel(risk, scamType) {
  if (risk === 'baixo' && (!scamType || /não identificado/i.test(scamType))) {
    return 'Nenhum golpe identificado';
  }
  return scamType || 'Não identificado';
}

/** "há 5 min", "há 2 h", ou a data, a partir de "YYYY-MM-DD HH:MM:SS" (UTC). */
export function timeAgo(isoLike) {
  if (!isoLike) return '';
  const normalized = isoLike.includes('T') ? isoLike : isoLike.replace(' ', 'T') + 'Z';
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return '';
  const minutes = Math.max(0, Math.round((Date.now() - date.getTime()) / 60000));
  if (minutes < 1) return 'agora mesmo';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.round(hours / 24);
  if (days < 30) return `há ${days} ${days === 1 ? 'dia' : 'dias'}`;
  return formatDate(isoLike);
}
