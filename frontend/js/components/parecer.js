import { icon } from '../icons.js';
import { RISK_LABELS, RISK_SHORT, RISK_ICON_NAME, RISK_DESCRIPTIONS, escapeHtml, formatDate, scamTypeLabel } from '../utils.js';

/**
 * Selo de verificação (estilo carimbo): anel tracejado + ícone + texto.
 * O risco nunca depende só da cor: ícone e texto também mudam.
 */
export function sealHtml(risk, size = 'lg') {
  return `
    <div class="seal seal--${size} risk-${risk}" role="img" aria-label="${RISK_LABELS[risk] || risk}">
      <svg class="seal__ring" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
        <circle cx="60" cy="60" r="56" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="3 6" stroke-linecap="round"/>
        <circle cx="60" cy="60" r="46" fill="currentColor" opacity="0.12"/>
        <circle cx="60" cy="60" r="46" fill="none" stroke="currentColor" stroke-width="3.5"/>
      </svg>
      <span class="seal__icon">${icon(RISK_ICON_NAME[risk] || 'info', size === 'lg' ? 46 : 26)}</span>
    </div>
  `;
}

/** Medidor de 3 níveis com rótulos em texto (acessível sem cor). */
export function meterHtml(risk) {
  const levels = [
    { key: 'baixo', label: 'Baixo' },
    { key: 'atencao', label: 'Atenção' },
    { key: 'alto', label: 'Alto' },
  ];
  const activeIndex = levels.findIndex((l) => l.key === risk);

  return `
    <div class="meter" role="img" aria-label="Nível de risco: ${RISK_SHORT[risk] || risk}">
      ${levels.map((l, i) => `
        <div class="meter__step ${i === activeIndex ? `is-active risk-${l.key}` : ''}">
          <span class="meter__bar"></span>
          <span class="meter__label">${l.label}</span>
        </div>
      `).join('')}
    </div>
  `;
}

function listHtml(items, emptyText, iconName) {
  if (!items || !items.length) return `<p class="muted">${emptyText}</p>`;
  return `<ul class="check-list">${items.map((i) => `
    <li>${icon(iconName, 22)}<span>${escapeHtml(i)}</span></li>
  `).join('')}</ul>`;
}

function sourceNote(source) {
  if (source === 'ia') return 'Análise feita por inteligência artificial.';
  if (source === 'ia+regras') return 'Análise feita por inteligência artificial e confirmada pelas regras de segurança do sistema.';
  return 'Análise feita pelas regras de segurança do sistema (modo demonstração, sem internet).';
}

/**
 * Cartão completo de resultado ("parecer").
 * options.alertBanner: mostra o bloco "Avisar familiar" quando o risco é alto.
 * options.showMessage: mostra a mensagem original analisada (histórico).
 */
export function parecerHtml(result, options = {}) {
  const risk = result.riskLevel;
  const isAlto = risk === 'alto';

  return `
    <article class="parecer risk-${risk}" aria-labelledby="parecer-title">
      <header class="parecer__head">
        ${sealHtml(risk)}
        <div class="parecer__headtext">
          <h2 id="parecer-title" class="parecer__risk">${RISK_LABELS[risk] || risk.toUpperCase()}</h2>
          <p class="parecer__desc">${escapeHtml(RISK_DESCRIPTIONS[risk] || '')}</p>
          <p class="parecer__type"><span class="muted">Tipo provável:</span> <strong>${escapeHtml(scamTypeLabel(risk, result.scamType))}</strong></p>
        </div>
      </header>

      ${meterHtml(risk)}

      ${options.showMessage ? `
        <section class="parecer__section">
          <h3>${icon('message', 22)} Mensagem analisada</h3>
          <blockquote class="quote">${escapeHtml(result.message)}</blockquote>
        </section>
      ` : ''}

      <div class="parecer__grid">
        <section class="parecer__section">
          <h3>${icon('search', 22)} Por que essa mensagem é suspeita?</h3>
          <p>${escapeHtml(result.summary)}</p>

          <h3 class="mt">${icon('list', 22)} Sinais encontrados</h3>
          ${listHtml(result.indicators, 'Nenhum sinal relevante encontrado.', isAlto ? 'alert' : 'check')}
        </section>

        <section class="parecer__section parecer__reco">
          <h3>${icon('shieldCheck', 22)} O que fazer agora</h3>
          ${listHtml(result.recommendations, 'Continue atento(a) a pedidos de dinheiro ou dados.', 'check')}
        </section>
      </div>

      ${options.alertBanner && isAlto ? `
        <div class="alert-banner" id="alertBanner">
          <div id="alertBannerContent">
            <p class="alert-banner__text"><strong>Esta mensagem apresenta alto risco.</strong> Deseja avisar seu familiar?</p>
            <button type="button" class="btn btn-dark" id="sendAlertBtn">${icon('send', 22)} AVISAR FAMILIAR</button>
          </div>
        </div>
      ` : ''}

      <footer class="parecer__foot">
        ${icon('info', 18)}
        <span>
          ${sourceNote(result.source)}
          O GuardiãoDigital é uma ferramenta preventiva e pode cometer erros.
          ${result.createdAt ? `Verificado em ${formatDate(result.createdAt)}.` : ''}
        </span>
      </footer>
    </article>
  `;
}
