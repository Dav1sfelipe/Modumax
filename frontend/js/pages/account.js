import { $, alertBox, api, busy, check, field, handleForm, html, icon, mount, openModal, toast } from '../core.js';
import { flashNext, requireLogin, session, start } from '../layout.js';

const TABS = [['perfil', 'Meu perfil', 'user'], ['privacidade', 'Privacidade e dados', 'shield-check']];
const VIEWS = { perfil: profile, privacidade: privacy };
const main = $('main');
await start();
if (requireLogin()) {
  mount(main, html`<div class="container section account"><aside><h1>Olá, ${session.user.name.split(' ')[0]}</h1><nav aria-label="Minha conta">${TABS.map(([k, l, i]) => html`<a href="#${k}" data-tab="${k}">${icon(i)}${l}</a>`)}<button type="button" id="logout">${icon('log-out')}Sair</button></nav></aside><section id="panel" aria-live="polite"></section></div>`);
  $('#logout').onclick = (ev) => busy(ev.currentTarget, async () => { await api.post('/auth/logout'); location.href = '/'; });
  addEventListener('hashchange', show);
  show();
}

async function show() {
  const key = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'perfil';
  for (const a of document.querySelectorAll('[data-tab]')) if (a.dataset.tab === key) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  const panel = document.createElement('div');
  mount(panel, html`<div class="page-loading"><span class="spinner"></span></div>`);
  $('#panel').replaceChildren(panel);
  try { await VIEWS[key](panel); } catch (err) { mount(panel, alertBox('bad', err.message)); }
}

function profile(panel) {
  const u = session.user;
  mount(panel, html`<h2>Meu perfil</h2><form class="form-grid panel" id="profile">
      ${field({ name: 'name', label: 'Nome completo', value: u.name, autocomplete: 'name' })}
      <div class="field"><span class="label">E-mail</span><span>${u.email}</span></div>
      ${field({ name: 'phone', label: 'Telefone', mask: 'phone', type: 'tel', value: u.phone })}
      ${check({ name: 'marketing_opt_in', label: 'Quero receber ofertas por e-mail.', checked: u.marketing_opt_in })}<div><button class="btn btn-primary" type="submit">Salvar dados</button></div></form>
    <h2>Alterar senha</h2><form class="form-grid panel" id="password">
      ${field({ name: 'current_password', label: 'Senha atual', type: 'password', autocomplete: 'current-password', cls: 'c3' })}${field({ name: 'password', label: 'Nova senha', type: 'password', autocomplete: 'new-password', minlength: 8, cls: 'c3' })}<div><button class="btn btn-primary" type="submit">Alterar senha</button></div></form>`);
  handleForm($('#profile'), async (v) => { session.user = (await api.patch('/account', v)).user; toast('Dados atualizados.'); });
  handleForm($('#password'), async (v, form) => { await api.post('/account/password', v); form.reset(); toast('Senha alterada.'); });
}

function privacy(panel) {
  mount(panel, html`<h2>Privacidade e dados</h2><div class="panel stack"><h3>Baixar meus dados</h3><p>Um arquivo com tudo o que guardamos sobre você.</p><div><a class="btn btn-outline" href="/api/account/export" download>${icon('download')} Baixar dados</a></div></div>
    <div class="panel stack"><h3>Excluir minha conta</h3><p>Apagamos seu perfil e seu carrinho, como explica a <a class="link" href="/privacidade">política de privacidade</a>.</p><div><button class="btn btn-danger" type="button" id="erase">Excluir conta</button></div></div>`);
  $('#erase').onclick = () => {
    const d = openModal({ title: 'Excluir conta', body: html`<form class="form-grid"><p>Esta ação não pode ser desfeita. Confirme com sua senha.</p>${field({ name: 'current_password', label: 'Senha', type: 'password', autocomplete: 'current-password' })}<div class="modal-actions"><button class="btn btn-soft" type="button" data-close>Voltar</button><button class="btn btn-danger" type="submit">Excluir definitivamente</button></div></form>` });
    handleForm($('form', d), async (v) => { await api.del('/account', v); flashNext('Sua conta foi excluída.'); location.href = '/'; });
  };
}
