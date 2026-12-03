import { api } from '../services/api.js';
import { icon } from '../icons.js';
import { escapeHtml, showToast, initials, formatPhone } from '../utils.js';

export async function renderGuardian(root) {
  root.innerHTML = `
    <header class="page-head">
      <h1>Meu Guardião</h1>
      <p class="lead">Cadastre um familiar de confiança. Quando uma mensagem de alto risco for encontrada, você poderá avisá-lo com um toque.</p>
    </header>

    <div class="two-col">
      <section class="panel" aria-labelledby="g-list-title">
        <h2 id="g-list-title">${icon('users', 26)} Familiares cadastrados</h2>
        <div id="guardianList">
          <div class="loading" role="status"><span class="spinner" aria-hidden="true"></span><span>Carregando...</span></div>
        </div>
      </section>

      <section class="panel" aria-labelledby="g-form-title">
        <h2 id="g-form-title">${icon('user', 26)} Cadastrar novo familiar</h2>
        <form id="guardianForm" novalidate>
          <div class="field">
            <label for="guardianName">Nome</label>
            <input type="text" id="guardianName" autocomplete="name" placeholder="Ex: Maria" required />
          </div>
          <div class="field">
            <label for="guardianPhone">Telefone</label>
            <input type="tel" id="guardianPhone" inputmode="numeric" placeholder="(41) 99999-9999" autocomplete="tel" required />
          </div>
          <div class="field">
            <label for="guardianRelationship">Grau de parentesco</label>
            <input type="text" id="guardianRelationship" placeholder="Ex: Filha, Filho, Neto..." required />
          </div>
          <div id="guardianFormStatus" aria-live="polite"></div>
          <button type="submit" class="btn btn-primary btn-block">${icon('check', 22)} CADASTRAR FAMILIAR</button>
        </form>
      </section>
    </div>
  `;

  const listEl = root.querySelector('#guardianList');
  const form = root.querySelector('#guardianForm');
  const statusEl = root.querySelector('#guardianFormStatus');
  const phoneInput = root.querySelector('#guardianPhone');

  phoneInput.addEventListener('input', () => {
    phoneInput.value = formatPhone(phoneInput.value);
  });

  async function loadGuardians() {
    try {
      const guardians = await api.getGuardians();
      if (!guardians.length) {
        listEl.innerHTML = `
          <div class="empty empty--inline">
            <p class="muted">Nenhum familiar cadastrado ainda. Preencha os dados ao lado para começar.</p>
          </div>`;
        return;
      }
      listEl.innerHTML = `<ul class="guardian-list">${guardians.map((g) => `
        <li class="guardian" data-guardian-id="${g.id}">
          <span class="avatar" aria-hidden="true">${escapeHtml(initials(g.name))}</span>
          <span class="guardian__info">
            <strong>${escapeHtml(g.name)}</strong>
            <span class="muted">${escapeHtml(g.relationship)}</span>
            <span class="guardian__phone">${icon('phone', 18)} ${escapeHtml(g.phone)}</span>
          </span>
          <span class="guardian__actions">
            <button type="button" class="btn btn-ghost btn-danger" data-delete="${g.id}" aria-label="Excluir ${escapeHtml(g.name)}">${icon('trash', 20)} Excluir</button>
          </span>
        </li>`).join('')}</ul>`;

      listEl.querySelectorAll('[data-delete]').forEach((btn) => {
        btn.addEventListener('click', () => askConfirm(btn.closest('.guardian'), guardians));
      });
    } catch (err) {
      listEl.innerHTML = `<div class="error-box" role="alert">${icon('alert', 22)} ${escapeHtml(err.message)}</div>`;
    }
  }

  // Confirmação dentro do próprio cartão: evita apagar sem querer
  function askConfirm(card, guardians) {
    const id = Number(card.dataset.guardianId);
    const guardian = guardians.find((g) => g.id === id);
    const actions = card.querySelector('.guardian__actions');
    actions.innerHTML = `
      <span class="confirm">
        <span class="confirm__text">Excluir ${escapeHtml(guardian.name)}?</span>
        <button type="button" class="btn btn-danger-solid" data-confirm>${icon('trash', 20)} Sim, excluir</button>
        <button type="button" class="btn btn-ghost" data-cancel>Cancelar</button>
      </span>`;
    card.classList.add('is-confirming');
    actions.querySelector('[data-cancel]').addEventListener('click', loadGuardians);
    actions.querySelector('[data-cancel]').focus();

    actions.querySelector('[data-confirm]').addEventListener('click', async (event) => {
      event.currentTarget.disabled = true;
      try {
        const result = await api.deleteGuardian(id);
        showToast(result.message || 'Familiar removido.');
        loadGuardians();
      } catch (err) {
        showToast(err.message || 'Não foi possível excluir. Tente novamente.');
        loadGuardians();
      }
    });
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = root.querySelector('#guardianName').value.trim();
    const phone = phoneInput.value.trim();
    const relationship = root.querySelector('#guardianRelationship').value.trim();

    if (!name || !phone || !relationship) {
      statusEl.innerHTML = `<div class="error-box" role="alert">${icon('alert', 22)} Preencha todos os campos antes de cadastrar.</div>`;
      return;
    }

    try {
      await api.createGuardian({ name, phone, relationship });
      statusEl.innerHTML = '';
      form.reset();
      showToast(`${name} foi cadastrado(a) como seu Guardião.`);
      loadGuardians();
    } catch (err) {
      statusEl.innerHTML = `<div class="error-box" role="alert">${icon('alert', 22)} ${escapeHtml(err.message)}</div>`;
    }
  });

  loadGuardians();
}
