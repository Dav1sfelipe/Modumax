// Painel administrativo: login, navegação e rotas (#/secao/id).
import { $, alertBox, api, ApiError, busy, field, handleForm, html, icon, mount } from '../core.js';
import * as sales from './sales.js';
import * as catalog from './catalog.js';
import * as manage from './manage.js';

const ROLES = { owner: 'Proprietário', manager: 'Gerente', viewer: 'Consulta' };
const LEVEL = { viewer: 1, manager: 2, owner: 3 };
export const ctx = { admin: null, info: {}, can: (role) => LEVEL[ctx.admin?.role] >= LEVEL[role] };

const NAV = [
  ['inicio', 'Visão geral', 'layout-dashboard'], ['pedidos', 'Pedidos', 'package'], ['produtos', 'Produtos', 'sofa'], ['categorias', 'Categorias', 'layers'],
  ['promocoes', 'Promoções', 'tag'], ['banners', 'Banners', 'image'], ['cupons', 'Cupons', 'ticket-percent'], ['clientes', 'Clientes', 'users'],
  ['mensagens', 'Mensagens', 'message-square'], ['notificacoes', 'Webhooks', 'bell'], ['configuracoes', 'Configurações', 'settings'],
];
const ROUTES = {
  inicio: sales.dashboard, pedidos: sales.orders, pedido: sales.order, clientes: sales.customers, cliente: sales.customer, notificacoes: sales.webhooks,
  produtos: catalog.products, produto: catalog.productForm, categorias: catalog.categories, promocoes: catalog.promotions, banners: catalog.banners, cupons: catalog.coupons,
  mensagens: manage.messages, configuracoes: manage.settings,
};
const PARENT = { pedido: 'pedidos', produto: 'produtos', cliente: 'clientes' };
const app = $('#app');

function login(message) {
  document.title = 'Entrar | Painel Modumax';
  mount(app, html`<main class="login"><form><img src="/assets/icons/logo-mark.svg" alt=""><div><h1>Painel Modumax</h1><p class="muted">Acesso restrito à equipe da loja.</p></div>${message && alertBox('warn', message)}
    ${field({ name: 'email', label: 'E-mail', type: 'email', autocomplete: 'username' })}${field({ name: 'password', label: 'Senha', type: 'password', autocomplete: 'current-password' })}
    <button class="btn btn-primary btn-block" type="submit">Entrar</button><a class="link" href="/">Ir para a loja</a></form></main>`);
  handleForm($('form', app), async (v) => { await api.post('/admin/login', v); await boot(); });
}

function shell() {
  const brand = html`<a class="brand" href="#/inicio"><img src="/assets/icons/logo-mark.svg" alt="" width="34" height="34">Modumax</a>`;
  mount(app, html`<div class="shell"><div class="mobile-bar">${brand}<button class="icon-btn" type="button" id="menu" aria-label="Abrir menu">${icon('menu')}</button></div>
    <aside class="side">${brand}<nav aria-label="Painel">${NAV.map(([k, l, i]) => html`<a href="#/${k}" data-nav="${k}">${icon(i)}${l}</a>`)}</nav>
      <div class="side-end"><a href="/" target="_blank">${icon('store')}Ver a loja</a><button type="button" id="logout">${icon('log-out')}Sair</button><p class="side-user"><strong>${ctx.admin.name}</strong>${ROLES[ctx.admin.role]}</p></div></aside>
    <main class="view" id="view" tabindex="-1"></main></div>`);
  const side = $('.side');
  $('#menu').onclick = (ev) => { ev.stopPropagation(); side.classList.toggle('open'); };
  document.onclick = (ev) => { if (!side.contains(ev.target) || ev.target.closest('a')) side.classList.remove('open'); };
  document.onkeydown = (ev) => { if (ev.key === 'Escape') side.classList.remove('open'); };
  $('#logout').onclick = (ev) => busy(ev.currentTarget, async () => { await api.post('/admin/logout'); ctx.admin = null; login(); });
}

let ticket = 0;
export async function route() {
  if (!ctx.admin) return;
  const mine = ++ticket;
  const [path, search] = location.hash.slice(2).split('?');
  const [name, id] = path.split('/');
  const key = ROUTES[name] ? name : 'inicio';
  document.querySelectorAll('[data-nav]').forEach((a) => { if (a.dataset.nav === (PARENT[key] ?? key)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  document.title = `${NAV.find(([k]) => k === (PARENT[key] ?? key))[1]} | Painel Modumax`;
  // Cada tela recebe um elemento novo: ouvintes e respostas atrasadas da anterior não vazam para esta.
  const root = document.createElement('div');
  mount(root, html`<div class="page-loading" role="status"><span class="spinner"></span></div>`);
  $('#view').replaceChildren(root);
  try { await ROUTES[key](root, { id, params: new URLSearchParams(search) }); } catch (err) {
    if (mine !== ticket) return;
    if (err instanceof ApiError && err.status === 401) { ctx.admin = null; login(err.message); return; }
    if (!(err instanceof ApiError)) console.error(err);
    mount(root, html`${alertBox('bad', err instanceof ApiError ? err.message : 'Não foi possível montar esta tela.')}<p><button class="btn btn-soft" type="button">Tentar de novo</button></p>`);
    $('button', root).onclick = route;
  }
}

async function boot() {
  try {
    ctx.info = await api.get('/admin/me');
    ctx.admin = ctx.info.admin;
  } catch (err) { login(err.status === 401 ? '' : err.message); return; }
  shell();
  route();
}
addEventListener('hashchange', route);
boot();
