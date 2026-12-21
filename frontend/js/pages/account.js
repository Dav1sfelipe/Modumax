import { $, alertBox, api, busy, check, confirmModal, date, field, FULFILLMENT, handleForm, html, icon, img, money, mount, on, openModal, PAYMENT, pill, plural, toast } from '../core.js';
import { flashNext, requireLogin, session, start } from '../layout.js';
import { addressFields, addressLine, bindCep } from '../components/address-form.js';

const TABS = [['compras', 'Minhas compras', 'package'], ['perfil', 'Meu perfil', 'user'], ['enderecos', 'Endereços', 'map-pin'], ['privacidade', 'Privacidade e dados', 'shield-check']];
const VIEWS = { compras: orders, perfil: profile, enderecos: addresses, privacidade: privacy };
const main = $('main');
await start();
if (requireLogin()) {
  mount(main, html`<div class="container section account"><aside><h1>Olá, ${session.user.name.split(' ')[0]}</h1><nav aria-label="Minha conta">${TABS.map(([k, l, i]) => html`<a href="#${k}" data-tab="${k}">${icon(i)}${l}</a>`)}<button type="button" id="logout">${icon('log-out')}Sair</button></nav></aside><section id="panel" aria-live="polite"></section></div>`);
  $('#logout').onclick = (ev) => busy(ev.currentTarget, async () => { await api.post('/auth/logout'); location.href = '/'; });
  addEventListener('hashchange', show);
  show();
}

async function show() {
  const key = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'compras';
  for (const a of document.querySelectorAll('[data-tab]')) if (a.dataset.tab === key) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  const panel = document.createElement('div');
  mount(panel, html`<div class="page-loading"><span class="spinner"></span></div>`);
  $('#panel').replaceChildren(panel);
  try { await VIEWS[key](panel); } catch (err) { mount(panel, alertBox('bad', err.message)); }
}

async function orders(panel) {
  const { orders: list } = await api.get('/account/orders');
  mount(panel, html`<h2>Minhas compras</h2>${list.length ? html`<ul class="order-list">${list.map((o) => html`<li><a href="/pedido/${o.id}">
    <div class="thumb-stack">${o.items.slice(0, 3).map((i) => html`<img src="${img(i.image_url, 160, 136)}" alt="" width="80" height="68" loading="lazy">`)}</div>
    <div class="grow"><strong>Pedido #${o.id}</strong><span class="muted">${date(o.created_at)}, ${plural(o.items.reduce((s, i) => s + i.quantity, 0), 'item', 'itens')}</span><span class="clip">${o.items.map((i) => i.name).join(', ')}</span></div>
    <div class="end"><strong class="tnum">${money(o.total_cents)}</strong>${o.payment_status === 'approved' ? pill(FULFILLMENT, o.fulfillment_status) : pill(PAYMENT, o.payment_status)}</div>${icon('chevron-right')}</a></li>`)}</ul>`
    : html`<div class="empty-state">${icon('package')}<h3>Nenhuma compra ainda</h3><p>Seus pedidos e o andamento da entrega aparecem aqui.</p><a class="btn btn-primary" href="/produtos">Ver produtos</a></div>`}`);
}

function profile(panel) {
  const u = session.user;
  mount(panel, html`<h2>Meu perfil</h2><form class="form-grid panel" id="profile">
      ${field({ name: 'name', label: 'Nome completo', value: u.name, autocomplete: 'name' })}
      <div class="field"><span class="label">E-mail</span><span>${u.email}</span></div>
      ${field({ name: 'phone', label: 'Telefone', mask: 'phone', type: 'tel', value: u.phone, cls: 'c3' })}${field({ name: 'cpf', label: 'CPF', mask: 'cpf', value: u.cpf ?? '', required: false, cls: 'c3' })}
      ${check({ name: 'marketing_opt_in', label: 'Quero receber ofertas por e-mail.', checked: u.marketing_opt_in })}<div><button class="btn btn-primary" type="submit">Salvar dados</button></div></form>
    <h2>Alterar senha</h2><form class="form-grid panel" id="password">
      ${field({ name: 'current_password', label: 'Senha atual', type: 'password', autocomplete: 'current-password', cls: 'c3' })}${field({ name: 'password', label: 'Nova senha', type: 'password', autocomplete: 'new-password', minlength: 8, cls: 'c3' })}<div><button class="btn btn-primary" type="submit">Alterar senha</button></div></form>`);
  handleForm($('#profile'), async (v) => { session.user = (await api.patch('/account', v)).user; toast('Dados atualizados.'); });
  handleForm($('#password'), async (v, form) => { await api.post('/account/password', v); form.reset(); toast('Senha alterada.'); });
}

async function addresses(panel) {
  const { addresses: list } = await api.get('/account/addresses');
  mount(panel, html`<div class="panel-head"><h2>Endereços</h2><button class="btn btn-primary btn-sm" type="button" data-new>${icon('plus')} Novo endereço</button></div>
    ${list.length ? html`<ul class="address-list">${list.map((a) => html`<li class="panel"><strong>${a.label} ${a.is_default && html`<span class="pill">Principal</span>`}</strong><p>${addressLine(a)}</p><div><button class="link" type="button" data-edit="${a.id}">Editar</button><button class="link" type="button" data-del="${a.id}">Excluir</button></div></li>`)}</ul>` : html`<div class="empty-state">${icon('map-pin')}<h3>Nenhum endereço salvo</h3><p>Salve um endereço para agilizar a próxima compra.</p></div>`}`);
  const edit = (a) => {
    const d = openModal({ title: a ? 'Editar endereço' : 'Novo endereço', body: html`<form class="form-grid">${field({ name: 'label', label: 'Nome do endereço', value: a?.label ?? 'Casa', maxlength: 40 })}${addressFields(a)}${check({ name: 'is_default', label: 'Usar como principal', checked: a?.is_default })}<div class="modal-actions"><button class="btn btn-primary" type="submit">Salvar endereço</button></div></form>` });
    bindCep($('form', d));
    handleForm($('form', d), async (v) => { await (a ? api.put(`/account/addresses/${a.id}`, v) : api.post('/account/addresses', v)); d.close(); toast('Endereço salvo.'); show(); });
  };
  on(panel, 'click', '[data-new]', () => edit());
  on(panel, 'click', '[data-edit]', (b) => edit(list.find((a) => a.id === Number(b.dataset.edit))));
  on(panel, 'click', '[data-del]', async (b) => { if (await confirmModal({ title: 'Excluir endereço', message: 'Este endereço será removido da sua conta. Pedidos já feitos não mudam.', action: 'Excluir', danger: true })) busy(b, async () => { await api.del(`/account/addresses/${b.dataset.del}`); show(); }); });
}

function privacy(panel) {
  mount(panel, html`<h2>Privacidade e dados</h2><div class="panel stack"><h3>Baixar meus dados</h3><p>Um arquivo com seu perfil, endereços e pedidos.</p><div><a class="btn btn-outline" href="/api/account/export" download>${icon('download')} Baixar dados</a></div></div>
    <div class="panel stack"><h3>Excluir minha conta</h3><p>Apagamos perfil, endereços e carrinho. Compras pagas são mantidas pelo prazo fiscal, como explica a <a class="link" href="/privacidade">política de privacidade</a>.</p><div><button class="btn btn-danger" type="button" id="erase">Excluir conta</button></div></div>`);
  $('#erase').onclick = () => {
    const d = openModal({ title: 'Excluir conta', body: html`<form class="form-grid"><p>Esta ação não pode ser desfeita. Confirme com sua senha.</p>${field({ name: 'current_password', label: 'Senha', type: 'password', autocomplete: 'current-password' })}<div class="modal-actions"><button class="btn btn-soft" type="button" data-close>Voltar</button><button class="btn btn-danger" type="submit">Excluir definitivamente</button></div></form>` });
    handleForm($('form', d), async (v) => { await api.del('/account', v); flashNext('Sua conta foi excluída.'); location.href = '/'; });
  };
}
