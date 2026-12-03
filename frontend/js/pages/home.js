import { api } from '../services/api.js';
import { icon } from '../icons.js';
import { escapeHtml, showToast, timeAgo } from '../utils.js';
import { parecerHtml } from '../components/parecer.js';
import { prepareImage } from '../services/imageReader.js';

const DEMO_MESSAGES = [
  {
    tag: 'Falso familiar',
    tone: 'alto',
    text: 'Oi filho, troquei de número. Estou precisando fazer um pagamento urgente. Pode fazer um PIX de R$ 1.500 para essa chave? Depois te explico.',
  },
  {
    tag: 'Falso sequestro',
    tone: 'alto',
    text: 'Estamos com seu filho. Se você não fizer o PIX imediatamente, ele vai sofrer as consequências.',
  },
  {
    tag: 'Falso banco',
    tone: 'alto',
    text: 'BANCO: Detectamos uma compra suspeita. Para cancelar, acesse imediatamente o link abaixo e confirme seus dados.',
  },
  {
    tag: 'Mensagem normal',
    tone: 'baixo',
    text: 'Oi mãe, vou chegar mais tarde hoje. Pode deixar a janta na geladeira.',
  },
];

const LOADING_STEPS = [
  'Analisando mensagem...',
  'Procurando pedidos de dinheiro e urgência...',
  'Preparando as recomendações...',
];

const MAX_LENGTH = 4000;
const MIN_LOADING_MS = 1100; // tempo mínimo para o usuário perceber que a análise aconteceu

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Ilustração do cartão de boas-vindas (escudo + brilhos), equivalente ao "presente" da referência. */
const WELCOME_ART = `
  <svg viewBox="0 0 170 150" role="img" aria-label="Escudo de proteção" focusable="false">
    <defs>
      <linearGradient id="artShield" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#4AA0FF"/><stop offset="1" stop-color="#0A55C8"/>
      </linearGradient>
    </defs>
    <circle cx="85" cy="76" r="64" fill="rgba(255,255,255,.035)"/>
    <circle cx="85" cy="76" r="48" fill="rgba(255,255,255,.04)"/>
    <path d="M85 16 L133 34 V72 C133 101 112 124 85 134 C58 124 37 101 37 72 V34 Z" fill="url(#artShield)"/>
    <path d="M85 16 L133 34 V72 C133 101 112 124 85 134 Z" fill="rgba(0,0,0,.14)"/>
    <path d="M62 74 L79 91 L110 56" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <path d="M142 10 L146 22 L158 26 L146 30 L142 42 L138 30 L126 26 L138 22Z" fill="#FFC61A"/>
    <path d="M26 38 L29 46 L37 49 L29 52 L26 60 L23 52 L15 49 L23 46Z" fill="#7DB8FF"/>
    <path d="M30 112 v12 M24 118 h12" stroke="#7DB8FF" stroke-width="3" stroke-linecap="round"/>
    <path d="M150 104 v10 M145 109 h10" stroke="#FFC61A" stroke-width="3" stroke-linecap="round"/>
  </svg>`;

const ARC = `
  <svg class="medal__arc" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(255,255,255,.22)" stroke-width="3" stroke-dasharray="1.5 7" stroke-linecap="round" transform="rotate(150 50 50)"/>
    <circle cx="50" cy="50" r="44" fill="none" stroke="#9DDE3B" stroke-width="4.5" stroke-linecap="round" stroke-dasharray="150 400" transform="rotate(150 50 50)"/>
  </svg>`;

function featureCard({ label, active, iconName, title, sub, buttonHtml }) {
  return `
    <article class="card feature ${active ? '' : 'card--dashed'}">
      <span class="feature__label">${escapeHtml(label)}</span>
      <div class="feature__body">
        <span class="medal">
          ${active ? ARC : ''}
          ${icon(iconName, 34)}
          ${active ? `<span class="medal__check">${icon('check', 18)}</span>` : ''}
        </span>
        <h3 class="feature__title">${title}</h3>
        <p class="feature__sub">${sub}</p>
      </div>
      ${buttonHtml}
    </article>`;
}

export function renderHome(root) {
  root.innerHTML = `
    <div class="dash">
      <section class="card welcome" aria-labelledby="welcome-title">
        <div class="welcome__head">
          <div>
            <h1 id="welcome-title">Recebeu uma mensagem estranha?</h1>
            <p class="welcome__lead">Cole aqui e deixe o GuardiãoDigital verificar.</p>
          </div>
          <div class="welcome__art" aria-hidden="true">${WELCOME_ART}</div>
        </div>

        <form id="analyzeForm" novalidate>
          <label for="messageInput" class="tool__label">Cole a mensagem recebida aqui...</label>
          <textarea id="messageInput" maxlength="${MAX_LENGTH}" placeholder="Exemplo: Oi filho, troquei de número..." aria-describedby="charCount toolNote"></textarea>
          <div class="tool__meta">
            <div class="tool__helpers">
              <button type="button" class="btn btn-ghost" id="imageBtn">${icon('image', 20)} Enviar print da conversa</button>
              <input type="file" id="imageInput" accept="image/*" hidden aria-label="Escolher foto ou print da conversa" />
              <button type="button" class="btn btn-ghost" id="pasteBtn">${icon('clipboard', 20)} Colar o que copiei</button>
              <button type="button" class="btn btn-ghost" id="clearBtn">${icon('close', 20)} Limpar</button>
            </div>
            <span class="char-count" id="charCount">0 / ${MAX_LENGTH}</span>
          </div>

          <div id="imageArea" aria-live="polite"></div>

          <button type="submit" class="btn btn-primary btn-xl btn-block" id="analyzeBtn">${icon('shieldCheck', 26)} ANALISAR MENSAGEM</button>

          <p class="tool__note" id="toolNote">${icon('lock', 20)} <span>O GuardiãoDigital não acessa seu WhatsApp. Você copia e cola a mensagem, ou envia um print dela. O print é lido na hora e não fica guardado.</span></p>
        </form>

        <div id="statusArea" aria-live="polite"></div>
      </section>

      <aside class="quick" aria-labelledby="quick-title">
        <h2 id="quick-title">Última verificação</h2>
        <p>Veja as mensagens que você já conferiu e o que foi encontrado em cada uma.</p>
        <div class="status-line"><span class="dot" id="lastDot" aria-hidden="true"></span><span id="lastScan">Carregando...</span></div>
        <a class="btn btn-outline btn-block" href="#/historico">Ver histórico</a>
      </aside>
    </div>

    <div id="resultArea" tabindex="-1"></div>

    <div class="features" id="features" aria-live="polite"></div>

    <section class="section" aria-labelledby="demo-title">
      <h2 id="demo-title">Mensagens para demonstração</h2>
      <p class="muted lead-sm">Toque em um exemplo para preencher o campo automaticamente.</p>
      <div class="demos__grid" id="demoGrid"></div>
    </section>

    <section class="section" aria-labelledby="steps-title">
      <h2 id="steps-title">Como funciona</h2>
      <ol class="steps__list">
        <li>
          <span class="steps__num">1</span>
          <h3>Copie ou tire um print</h3>
          <p>No WhatsApp, segure o dedo sobre a mensagem e toque em “Copiar”. Ou tire um print da conversa.</p>
        </li>
        <li>
          <span class="steps__num">2</span>
          <h3>Cole ou envie aqui</h3>
          <p>Use “Colar o que copiei” ou “Enviar print da conversa”. O texto aparece no campo.</p>
        </li>
        <li>
          <span class="steps__num">3</span>
          <h3>Veja o resultado</h3>
          <p>Você recebe o nível de risco, o motivo e o que fazer em seguida.</p>
        </li>
      </ol>
    </section>
  `;

  const textarea = root.querySelector('#messageInput');
  const charCount = root.querySelector('#charCount');
  const form = root.querySelector('#analyzeForm');
  const statusArea = root.querySelector('#statusArea');
  const resultArea = root.querySelector('#resultArea');
  const analyzeBtn = root.querySelector('#analyzeBtn');
  const demoGrid = root.querySelector('#demoGrid');
  const pasteBtn = root.querySelector('#pasteBtn');
  const clearBtn = root.querySelector('#clearBtn');
  const featuresEl = root.querySelector('#features');
  const lastScan = root.querySelector('#lastScan');
  const lastDot = root.querySelector('#lastDot');
  const imageBtn = root.querySelector('#imageBtn');
  const imageInput = root.querySelector('#imageInput');
  const imageArea = root.querySelector('#imageArea');

  const updateCount = () => {
    charCount.textContent = `${textarea.value.length} / ${MAX_LENGTH}`;
  };
  textarea.addEventListener('input', updateCount);

  /* ---------- Cards de recursos com dados reais (histórico, familiar, alertas) ---------- */
  async function loadOverview() {
    const [analysesR, guardiansR, alertsR] = await Promise.allSettled([
      api.getAnalyses(),
      api.getGuardians(),
      api.getAlerts(),
    ]);
    const analyses = analysesR.status === 'fulfilled' ? analysesR.value : [];
    const guardians = guardiansR.status === 'fulfilled' ? guardiansR.value : [];
    const alerts = alertsR.status === 'fulfilled' ? alertsR.value : [];

    // Última verificação (bloco lateral)
    if (analyses.length) {
      lastScan.textContent = `Última verificação: ${timeAgo(analyses[0].createdAt)}`;
      lastDot.className = 'dot dot--ok';
    } else {
      lastScan.textContent = 'Nenhuma verificação ainda';
      lastDot.className = 'dot';
    }

    const altos = analyses.filter((a) => a.riskLevel === 'alto').length;
    const extra = guardians.length - 1;

    featuresEl.innerHTML = [
      featureCard({
        label: 'Histórico',
        active: analyses.length > 0,
        iconName: 'list',
        title: analyses.length
          ? `${analyses.length} ${analyses.length === 1 ? 'mensagem verificada' : 'mensagens verificadas'}`
          : 'Nada verificado ainda',
        sub: analyses.length
          ? (altos ? `${altos} com alto risco encontrado${altos === 1 ? '' : 's'}` : 'Nenhum alto risco encontrado')
          : 'Cole uma mensagem acima para começar',
        buttonHtml: analyses.length
          ? `<a class="btn btn-outline" href="#/historico">Ver histórico</a>`
          : `<button type="button" class="btn btn-outline" data-action="focus-input">Verificar agora</button>`,
      }),
      featureCard({
        label: 'Meu Guardião',
        active: guardians.length > 0,
        iconName: 'user',
        title: guardians.length ? escapeHtml(guardians[0].name) : 'Ninguém para avisar',
        sub: guardians.length
          ? `${escapeHtml(guardians[0].relationship)}${extra > 0 ? ` e mais ${extra}` : ''} — pronto(a) para receber avisos`
          : 'Cadastre um familiar de confiança',
        buttonHtml: `<a class="btn btn-outline" href="#/familiar">${guardians.length ? 'Gerenciar familiares' : 'Cadastrar familiar'}</a>`,
      }),
      featureCard({
        label: 'Central do Familiar',
        active: alerts.length > 0,
        iconName: 'bell',
        title: alerts.length
          ? `${alerts.length} ${alerts.length === 1 ? 'alerta enviado' : 'alertas enviados'}`
          : 'Nenhum alerta enviado',
        sub: alerts.length
          ? `Último para ${escapeHtml(alerts[0].guardianName || 'seu familiar')}`
          : 'Os avisos aos familiares aparecem aqui',
        buttonHtml: `<a class="btn btn-outline" href="#/central">Abrir central</a>`,
      }),
    ].join('');

    const focusBtn = featuresEl.querySelector('[data-action="focus-input"]');
    if (focusBtn) {
      focusBtn.addEventListener('click', () => {
        textarea.focus();
        textarea.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
  }
  loadOverview();

  /* ---------- Colar / limpar ---------- */
  pasteBtn.addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        showToast('Nada copiado ainda. Copie a mensagem primeiro.');
        return;
      }
      textarea.value = text.slice(0, MAX_LENGTH);
      updateCount();
      textarea.focus();
    } catch {
      textarea.focus();
      showToast('Toque no campo e escolha “Colar”.');
    }
  });

  clearBtn.addEventListener('click', () => {
    textarea.value = '';
    updateCount();
    statusArea.innerHTML = '';
    resultArea.innerHTML = '';
    imageArea.innerHTML = '';
    imageInput.value = '';
    textarea.focus();
  });

  /* ---------- Ler o texto de um print / foto ---------- */
  let reading = false;

  async function readImage(file) {
    if (reading) return;
    reading = true;
    imageBtn.disabled = true;
    statusArea.innerHTML = '';
    resultArea.innerHTML = '';
    imageArea.innerHTML = `
      <div class="loading" role="status">
        <span class="spinner" aria-hidden="true"></span>
        <span>Lendo o texto da imagem...</span>
      </div>`;

    try {
      const prepared = await prepareImage(file);
      const { text, truncated } = await api.extractText(prepared.dataUrl);

      textarea.value = text.slice(0, MAX_LENGTH);
      updateCount();
      imageArea.innerHTML = `
        <div class="image-read">
          <img src="${prepared.dataUrl}" alt="Print enviado por você" class="image-read__thumb" />
          <div class="image-read__text">
            <p class="image-read__title">${icon('check', 22)} Li o texto do print</p>
            <p>Confira se está certo no campo abaixo e toque em <strong>ANALISAR MENSAGEM</strong>.${truncated ? ' O texto era longo e foi cortado.' : ''}</p>
          </div>
        </div>`;
      textarea.focus();
    } catch (err) {
      imageArea.innerHTML = `<div class="error-box" role="alert">${icon('alert', 22)} <span>${escapeHtml(err.message || 'Não foi possível ler a imagem. Tente novamente.')}</span></div>`;
    } finally {
      reading = false;
      imageBtn.disabled = false;
      imageInput.value = ''; // permite escolher a mesma imagem de novo
    }
  }

  imageBtn.addEventListener('click', () => imageInput.click());
  imageInput.addEventListener('change', () => {
    const file = imageInput.files && imageInput.files[0];
    if (file) readImage(file);
  });

  // Colar uma imagem copiada (Ctrl+V / "Colar" no campo) também funciona.
  textarea.addEventListener('paste', (event) => {
    const items = Array.from(event.clipboardData ? event.clipboardData.items : []);
    const imageItem = items.find((item) => item.kind === 'file' && item.type.startsWith('image/'));
    if (!imageItem) return; // texto comum: segue o comportamento normal
    event.preventDefault();
    const file = imageItem.getAsFile();
    if (file) readImage(file);
  });

  /* ---------- Exemplos de demonstração ---------- */
  demoGrid.innerHTML = DEMO_MESSAGES.map((demo, i) => `
    <button type="button" class="demo demo--${demo.tone} risk-${demo.tone}" data-demo-index="${i}">
      <span class="demo__tag">${icon(demo.tone === 'baixo' ? 'check' : 'alert', 18)} ${escapeHtml(demo.tag)}</span>
      <span class="demo__text">${escapeHtml(demo.text)}</span>
      <span class="demo__action">Usar este exemplo</span>
    </button>
  `).join('');

  demoGrid.querySelectorAll('[data-demo-index]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const demo = DEMO_MESSAGES[Number(btn.dataset.demoIndex)];
      textarea.value = demo.text;
      updateCount();
      statusArea.innerHTML = '';
      resultArea.innerHTML = '';
      imageArea.innerHTML = '';
      textarea.focus();
      textarea.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });

  /* ---------- Análise ---------- */
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const message = textarea.value.trim();
    resultArea.innerHTML = '';

    if (!message) {
      statusArea.innerHTML = `<div class="error-box" role="alert">${icon('alert', 22)} Cole uma mensagem antes de analisar.</div>`;
      textarea.focus();
      return;
    }

    analyzeBtn.disabled = true;
    let stepIndex = 0;
    const renderLoading = () => {
      statusArea.innerHTML = `
        <div class="loading" role="status">
          <span class="spinner" aria-hidden="true"></span>
          <span>${LOADING_STEPS[stepIndex]}</span>
        </div>`;
    };
    renderLoading();
    const timer = setInterval(() => {
      stepIndex = Math.min(stepIndex + 1, LOADING_STEPS.length - 1);
      renderLoading();
    }, 900);

    try {
      const [result] = await Promise.all([api.analyzeMessage(message), wait(MIN_LOADING_MS)]);
      statusArea.innerHTML = '';
      renderResult(resultArea, result, loadOverview);
      resultArea.focus({ preventScroll: true });
      resultArea.scrollIntoView({ behavior: 'smooth', block: 'start' });
      loadOverview(); // atualiza contadores e "última verificação"
    } catch (err) {
      statusArea.innerHTML = `<div class="error-box" role="alert">${icon('alert', 22)} ${escapeHtml(err.message || 'Não foi possível realizar a análise. Tente novamente.')}</div>`;
    } finally {
      clearInterval(timer);
      analyzeBtn.disabled = false;
    }
  });
}

function renderResult(container, result, onAlertSent) {
  container.innerHTML = parecerHtml(result, { alertBanner: true });

  const alertBtn = container.querySelector('#sendAlertBtn');
  if (!alertBtn) return;

  alertBtn.addEventListener('click', async () => {
    const content = container.querySelector('#alertBannerContent');
    alertBtn.disabled = true;
    try {
      const alertResult = await api.sendAlert(result.id);
      content.innerHTML = `<div class="alert-confirmation" role="status">${icon('shieldCheck', 24)} <span>${escapeHtml(alertResult.message)}</span></div>`;
      showToast(alertResult.message);
      if (onAlertSent) onAlertSent();
      window.dispatchEvent(new Event('gd:refresh')); // atualiza o sino do topo
    } catch (err) {
      content.innerHTML = `
        <div class="error-box" role="alert">${icon('alert', 22)} ${escapeHtml(err.message)}</div>
        <a class="btn btn-outline" href="#/familiar">${icon('users', 22)} Cadastrar familiar</a>`;
    }
  });
}
