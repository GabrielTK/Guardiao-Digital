import { renderHome } from './pages/home.js';
import { renderHistory } from './pages/history.js';
import { renderGuardian } from './pages/guardian.js';
import { renderDashboard } from './pages/dashboard.js';
import { icon } from './icons.js';
import { api } from './services/api.js';

const routes = {
  '/': renderHome,
  '/historico': renderHistory,
  '/familiar': renderGuardian,
  '/central': renderDashboard,
};

// Título da aba por página (ajuda quem usa leitor de tela e quem tem várias abas abertas)
const PAGE_TITLES = {
  '/': 'Verificar mensagem',
  '/historico': 'Histórico',
  '/familiar': 'Meu Guardião',
  '/central': 'Central do Familiar',
};

/** Fonte opcional: sem internet o navegador usa a fonte do sistema e nada quebra. */
function loadOptionalFont() {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Nunito+Sans:opsz,wght@6..12,400;6..12,600;6..12,700;6..12,800&display=swap';
  document.head.appendChild(link);
}
loadOptionalFont();

const appEl = document.getElementById('app');
const navLinks = document.getElementById('navLinks');

// Preenche os ícones da navegação
navLinks.querySelectorAll('a[data-icon]').forEach((link) => {
  link.querySelector('.nav-ico').innerHTML = icon(link.dataset.icon, 24);
});

// Ícones fixos da casca (dica na sidebar e sino no topo)
document.getElementById('tipIcon').innerHTML = icon('shieldCheck', 24);
document.getElementById('bellIcon').innerHTML = icon('bell', 26);

/** Atualiza o número de alertas no sino (dado real do backend; falha em silêncio). */
async function refreshBell() {
  const badge = document.getElementById('bellBadge');
  try {
    const alerts = await api.getAlerts();
    badge.textContent = alerts.length > 99 ? '99+' : String(alerts.length);
    badge.hidden = alerts.length === 0;
  } catch {
    badge.hidden = true;
  }
}
window.addEventListener('gd:refresh', refreshBell);

function currentPath() {
  const hash = window.location.hash.replace(/^#/, '');
  return hash || '/';
}

function updateActiveNav(path) {
  navLinks.querySelectorAll('a[data-route]').forEach((link) => {
    const active = link.dataset.route === path;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

async function render() {
  const path = currentPath();
  const handler = routes[path] || routes['/'];
  updateActiveNav(routes[path] ? path : '/');

  try {
    await handler(appEl);
  } catch (err) {
    appEl.innerHTML = `<div class="error-box" role="alert">Ocorreu um erro ao carregar esta página. Tente novamente.</div>`;
    console.error(err);
  }

  document.title = `${PAGE_TITLES[routes[path] ? path : '/']} — GuardiãoDigital`;
  window.scrollTo({ top: 0 });
  // Leva o foco para o conteúdo novo: leitores de tela anunciam a página e o teclado continua dali.
  appEl.focus({ preventScroll: true });
  refreshBell();
}

window.addEventListener('hashchange', render);
if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', render);
} else {
  render();
}
