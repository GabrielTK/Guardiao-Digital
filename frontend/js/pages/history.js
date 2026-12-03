import { api } from '../services/api.js';
import { icon } from '../icons.js';
import { RISK_LABELS, escapeHtml, formatDate, excerpt, scamTypeLabel, showToast } from '../utils.js';
import { sealHtml, parecerHtml } from '../components/parecer.js';

const FILTERS = [
  { key: 'todos', label: 'Todas' },
  { key: 'alto', label: 'Alto risco' },
  { key: 'atencao', label: 'Atenção' },
  { key: 'baixo', label: 'Baixo risco' },
];

export async function renderHistory(root) {
  root.innerHTML = `
    <header class="page-head">
      <h1>Histórico</h1>
      <p class="lead">Veja aqui todas as mensagens que você já verificou.</p>
    </header>
    <div id="historyBody">
      <div class="loading" role="status"><span class="spinner" aria-hidden="true"></span><span>Carregando histórico...</span></div>
    </div>
  `;

  const body = root.querySelector('#historyBody');

  try {
    const analyses = await api.getAnalyses();

    if (!analyses.length) {
      body.innerHTML = emptyState(
        'shield',
        'Nenhuma mensagem verificada ainda',
        'Quando você analisar uma mensagem, ela aparece aqui.',
        '<a class="btn btn-primary" href="#/">Verificar uma mensagem</a>'
      );
      return;
    }

    renderList(root, body, analyses, 'todos', () => renderHistory(root));
  } catch (err) {
    body.innerHTML = `<div class="error-box" role="alert">${icon('alert', 22)} ${escapeHtml(err.message)}</div>`;
  }
}

function emptyState(iconName, title, text, actionHtml = '') {
  return `
    <div class="empty">
      <span class="empty__icon">${icon(iconName, 40)}</span>
      <h2>${title}</h2>
      <p class="muted">${text}</p>
      ${actionHtml}
    </div>`;
}

function renderList(root, body, analyses, activeFilter, reload) {
  const total = analyses.length;
  const altos = analyses.filter((a) => a.riskLevel === 'alto').length;
  const atencao = analyses.filter((a) => a.riskLevel === 'atencao').length;
  const baixos = analyses.filter((a) => a.riskLevel === 'baixo').length;

  const filtered = activeFilter === 'todos' ? analyses : analyses.filter((a) => a.riskLevel === activeFilter);

  body.innerHTML = `
    <dl class="summary">
      <div><dt>Verificadas</dt><dd>${total}</dd></div>
      <div class="risk-alto"><dt>Alto risco</dt><dd>${altos}</dd></div>
      <div class="risk-atencao"><dt>Atenção</dt><dd>${atencao}</dd></div>
      <div class="risk-baixo"><dt>Baixo risco</dt><dd>${baixos}</dd></div>
    </dl>

    <div class="filters" role="group" aria-label="Filtrar por nível de risco">
      ${FILTERS.map((f) => `
        <button type="button" class="filter ${f.key === activeFilter ? 'is-active' : ''}" data-filter="${f.key}" aria-pressed="${f.key === activeFilter}">${f.label}</button>
      `).join('')}
    </div>

    <div class="history-list">
      ${filtered.length ? filtered.map((a) => `
        <button type="button" class="history-item risk-${a.riskLevel}" data-id="${a.id}" aria-label="Ver detalhes: ${escapeHtml(a.scamType || 'Análise')}, ${RISK_LABELS[a.riskLevel]}">
          ${sealHtml(a.riskLevel, 'sm')}
          <span class="history-item__main">
            <span class="history-item__top">
              <span class="badge risk-${a.riskLevel}">${RISK_LABELS[a.riskLevel] || a.riskLevel}</span>
              <time class="muted small">${formatDate(a.createdAt)}</time>
            </span>
            <strong class="history-item__type">${escapeHtml(scamTypeLabel(a.riskLevel, a.scamType))}</strong>
            <span class="history-item__excerpt">${escapeHtml(excerpt(a.message))}</span>
          </span>
          <span class="history-item__chev" aria-hidden="true">›</span>
        </button>
      `).join('') : `<p class="muted pad">Nenhuma mensagem neste filtro.</p>`}
    </div>

    <div class="privacy-row" id="clearArea">
      <p class="muted small">${icon('lock', 18)} As mensagens ficam guardadas apenas neste computador. Você pode apagá-las quando quiser.</p>
      <button type="button" class="btn btn-ghost btn-danger" id="clearAllBtn">${icon('trash', 20)} Apagar todo o histórico</button>
    </div>
  `;

  body.querySelector('#clearAllBtn').addEventListener('click', () => {
    confirmInline(body.querySelector('#clearArea'), 'Apagar TODAS as mensagens verificadas e os alertas?', 'Sim, apagar tudo', async () => {
      const result = await api.clearAnalyses();
      showToast(result.message || 'Histórico apagado.');
      window.dispatchEvent(new Event('gd:refresh'));
      reload();
    }, () => renderList(root, body, analyses, activeFilter, reload));
  });

  body.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => renderList(root, body, analyses, btn.dataset.filter, reload));
  });

  body.querySelectorAll('[data-id]').forEach((item) => {
    item.addEventListener('click', () => {
      const analysis = analyses.find((a) => String(a.id) === item.dataset.id);
      renderDetail(root, body, analyses, analysis, activeFilter, reload);
    });
  });
}

function renderDetail(root, body, analyses, analysis, activeFilter, reload) {
  if (!analysis) return;
  body.innerHTML = `
    <button type="button" class="btn btn-ghost back-btn" id="backToList">${icon('back', 20)} Voltar ao histórico</button>
    ${parecerHtml(analysis, { showMessage: true })}
    <div class="privacy-row" id="deleteArea">
      <button type="button" class="btn btn-ghost btn-danger" id="deleteOneBtn">${icon('trash', 20)} Apagar esta análise</button>
    </div>
  `;
  body.querySelector('#backToList').addEventListener('click', () => {
    renderList(root, body, analyses, activeFilter, reload);
    window.scrollTo({ top: 0 });
  });
  body.querySelector('#deleteOneBtn').addEventListener('click', () => {
    confirmInline(body.querySelector('#deleteArea'), 'Apagar esta análise?', 'Sim, apagar', async () => {
      const result = await api.deleteAnalysis(analysis.id);
      showToast(result.message || 'Análise apagada.');
      window.dispatchEvent(new Event('gd:refresh'));
      reload();
    }, () => renderDetail(root, body, analyses, analysis, activeFilter, reload));
  });
  window.scrollTo({ top: 0 });
}

/**
 * Confirmação dentro da própria tela (mesmo padrão de "Meu Guardião"): evita apagar sem querer.
 * `onCancel` redesenha a tela anterior.
 */
function confirmInline(container, question, confirmLabel, onConfirm, onCancel) {
  container.innerHTML = `
    <span class="confirm" role="alertdialog" aria-label="${escapeHtml(question)}">
      <span class="confirm__text">${escapeHtml(question)}</span>
      <button type="button" class="btn btn-danger-solid" data-confirm>${icon('trash', 20)} ${escapeHtml(confirmLabel)}</button>
      <button type="button" class="btn btn-ghost" data-cancel>Cancelar</button>
    </span>`;
  const cancelBtn = container.querySelector('[data-cancel]');
  const confirmBtn = container.querySelector('[data-confirm]');
  cancelBtn.focus();
  cancelBtn.addEventListener('click', onCancel);
  confirmBtn.addEventListener('click', async () => {
    confirmBtn.disabled = true;
    try {
      await onConfirm();
    } catch (err) {
      showToast(err.message || 'Não foi possível apagar. Tente novamente.');
      onCancel();
    }
  });
}
