import { api } from '../services/api.js';
import { icon } from '../icons.js';
import { RISK_LABELS, escapeHtml, formatDate } from '../utils.js';
import { sealHtml } from '../components/parecer.js';

export async function renderDashboard(root) {
  root.innerHTML = `
    <header class="page-head">
      <h1>Central do Familiar</h1>
      <p class="lead">Aqui aparecem os alertas enviados quando uma mensagem de alto risco é identificada.</p>
    </header>
    <div id="alertsBody">
      <div class="loading" role="status"><span class="spinner" aria-hidden="true"></span><span>Carregando alertas...</span></div>
    </div>
  `;

  const body = root.querySelector('#alertsBody');

  try {
    const alerts = await api.getAlerts();

    if (!alerts.length) {
      body.innerHTML = `
        <div class="empty">
          <span class="empty__icon">${icon('bell', 40)}</span>
          <h2>Nenhum alerta por enquanto</h2>
          <p class="muted">Quando uma mensagem de alto risco for analisada e o alerta for enviado, ele aparece aqui.</p>
          <a class="btn btn-primary" href="#/">Verificar uma mensagem</a>
        </div>`;
      return;
    }

    body.innerHTML = `
      <p class="count-line">${icon('bell', 20)} <strong>${alerts.length}</strong> ${alerts.length === 1 ? 'alerta enviado' : 'alertas enviados'}</p>
      <div class="alert-list">
        ${alerts.map((a) => alertCard(a)).join('')}
      </div>`;
  } catch (err) {
    body.innerHTML = `<div class="error-box" role="alert">${icon('alert', 22)} ${escapeHtml(err.message)}</div>`;
  }
}

function alertCard(alert) {
  const risk = alert.analysis.riskLevel;
  return `
    <article class="alert-card risk-${risk}">
      <header class="alert-card__head">
        ${sealHtml(risk, 'sm')}
        <div>
          <h2 class="alert-card__title">Alerta de segurança</h2>
          <p class="alert-card__sub">Possível golpe detectado</p>
        </div>
        <time class="alert-card__time muted small">${formatDate(alert.createdAt)}</time>
      </header>

      <dl class="facts">
        <div><dt>Tipo</dt><dd>${escapeHtml(alert.analysis.scamType)}</dd></div>
        <div><dt>Risco</dt><dd><span class="badge risk-${risk}">${RISK_LABELS[risk]}</span></dd></div>
        <div><dt>Enviado para</dt><dd>${escapeHtml(alert.guardianName)}</dd></div>
      </dl>

      <section class="alert-card__section">
        <h3>${icon('message', 20)} Mensagem</h3>
        <blockquote class="quote">${escapeHtml(alert.analysis.message)}</blockquote>
      </section>

      <section class="alert-card__section">
        <h3>${icon('shieldCheck', 20)} Recomendação</h3>
        <ul class="check-list">
          ${alert.analysis.recommendations.map((r) => `<li>${icon('check', 22)}<span>${escapeHtml(r)}</span></li>`).join('')}
        </ul>
      </section>
    </article>`;
}
