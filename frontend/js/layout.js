// Cabeçalho, rodapé, carrinho lateral e sessão, comuns a todas as páginas da loja.
import { $, $$, api, busy, digits, html, icon, img, isStatic, money, mount, on, plural, toast } from './core.js';

const NAV = [['/', 'Início'], ['/produtos', 'Produtos']];
const NAV_END = [['/sobre', 'Sobre nós'], ['/contato', 'Contato']];
export const session = { user: null, store: {}, categories: [], cart: { items: [], count: 0 } };

const logo = () => html`<a class="logo" href="/" aria-label="Modumax, página inicial"><img src="/assets/icons/logo-mark.svg" alt="" width="46" height="46"><span><strong>Modumax</strong><small>Móveis que transformam seu lar</small></span></a>`;
const navLink = ([href, label]) => html`<a href="${href}" ${location.pathname === href && !location.search && html`aria-current="page"`}>${label}</a>`;

function renderHeader() {
  const q = new URLSearchParams(location.search).get('q') ?? '';
  const { store, categories, user } = session;
  const account = user ? ['/conta', `Olá, ${user.name.split(' ')[0]}`] : ['/entrar', 'Minha conta'];
  const search = (id) => html`<form class="search" action="/produtos" role="search"><label class="sr-only" for="${id}">Pesquisar móveis</label><input id="${id}" type="search" name="q" value="${q}" placeholder="Pesquisar móveis" maxlength="80"><button type="submit" aria-label="Pesquisar">${icon('search')}</button></form>`;
  mount($('#site-header'), html`
    <div class="topbar"><div class="container">
      <ul>${store.ships_nationwide && html`<li>${icon('truck')}Entrega para todo o Brasil</li>`}<li>${icon('banknote')}Pague só na entrega</li>${store.hours && html`<li class="wide">${icon('clock')}${store.hours}</li>`}</ul>
      <a href="${account[0]}">${icon('user')}${account[1]}</a>
    </div></div>
    <div class="container header-row">
      <button class="icon-btn menu-btn" type="button" aria-label="Abrir menu" aria-haspopup="dialog">${icon('menu')}</button>
      ${logo()}
      <nav class="main-nav" aria-label="Principal">
        ${NAV.map(navLink)}
        <div class="dropdown"><button type="button" aria-expanded="false" aria-controls="cat-menu">Categorias ${icon('chevron-down')}</button>
          <div id="cat-menu" class="dropdown-panel" hidden>${categories.map((c) => html`<a href="/produtos?category=${c.slug}">${icon(c.icon)}${c.name}</a>`)}</div></div>
        ${NAV_END.map(navLink)}
      </nav>
      ${search('q-desk')}
      <div class="header-actions">
        <a class="icon-btn" href="${account[0]}" aria-label="${user ? 'Minha conta' : 'Entrar na conta'}">${icon('user')}</a>
        <button class="icon-btn cart-btn" type="button" data-open-cart aria-label="Abrir carrinho">${icon('shopping-cart')}<span class="cart-count" data-cart-count hidden></span></button>
      </div>
    </div>
    <div class="container search-mobile">${search('q-mob')}</div>
    <dialog class="drawer drawer-left" aria-label="Menu">
      <div class="drawer-head">${logo()}<button class="icon-btn" type="button" data-close aria-label="Fechar menu">${icon('x')}</button></div>
      <nav class="drawer-nav" aria-label="Menu">${NAV.map(navLink)}<h3>Categorias</h3>${categories.map((c) => html`<a class="cat" href="/produtos?category=${c.slug}">${icon(c.icon)}${c.name}</a>`)}<hr>${NAV_END.map(navLink)}${navLink([account[0], user ? 'Minha conta' : 'Entrar ou criar conta'])}</nav>
    </dialog>`);

  const header = $('#site-header');
  const menu = $('.drawer-left', header);
  $('.menu-btn', header).onclick = () => menu.showModal();
  const toggle = $('.dropdown button', header);
  const panel = $('.dropdown-panel', header);
  const setOpen = (open) => { panel.hidden = !open; toggle.setAttribute('aria-expanded', open); };
  toggle.onclick = () => setOpen(panel.hidden);
  const dd = $('.dropdown', header);
  dd.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && setOpen(true));
  dd.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && setOpen(false));
  dd.addEventListener('focusout', (e) => !dd.contains(e.relatedTarget) && setOpen(false));
  dd.addEventListener('keydown', (e) => { if (e.key === 'Escape') { setOpen(false); toggle.focus(); } });
}

function renderFooter() {
  const s = session.store;
  const social = ['instagram', 'facebook', 'youtube', 'tiktok'].filter((k) => s[k]);
  const label = { instagram: 'Instagram', facebook: 'Facebook', youtube: 'YouTube', tiktok: 'TikTok' };
  mount($('#site-footer'), html`
    ${s.demo_mode === 'true' && !isStatic && html`<p class="demo-note">${icon('info')}Loja em demonstração: produtos e contatos são dados de teste.</p>`}
    <div class="container footer-grid">
      <div>${logo()}<p class="footer-about">Sofás, camas, mesas e armários com medidas completas, entrega com prazo pelo CEP e pagamento só na hora de receber.</p><p>${s.company_name}${s.cnpj && html`<br>CNPJ ${s.cnpj}`}</p></div>
      <nav aria-label="Links rápidos"><h2>Links rápidos</h2>${[...NAV, ...NAV_END, ['/conta', 'Minha conta']].map(([h, l]) => html`<a href="${h}">${l}</a>`)}</nav>
      <div><h2>Contato</h2>
        ${s.phone && html`<a href="tel:+55${digits(s.phone)}">${icon('phone')}${s.phone}</a>`}
        ${s.whatsapp && html`<a href="https://wa.me/${s.whatsapp}" target="_blank" rel="noopener">${icon('whatsapp')}WhatsApp</a>`}
        ${s.email && html`<a href="mailto:${s.email}">${icon('mail')}${s.email}</a>`}
        ${s.address && html`<p>${icon('map-pin')}${s.address}</p>`}${s.hours && html`<p>${icon('clock')}${s.hours}</p>`}</div>
      <div>${social.length > 0 && html`<h2>Siga-nos</h2><div class="social">${social.map((k) => html`<a class="icon-btn" href="${s[k]}" target="_blank" rel="noopener" aria-label="${label[k]}">${icon(k)}</a>`)}</div>`}
        <h2>Informações</h2><a href="/privacidade">Política de privacidade</a><a href="/termos">Termos de uso</a></div>
    </div>
    <div class="container footer-end"><p>© ${new Date().getFullYear()} Modumax. Todos os direitos reservados.</p><p>${icon('banknote')}Pagamento pessoalmente, na entrega</p></div>`);
  $$('[data-store]').forEach((el) => { el.textContent = s[el.dataset.store] || el.textContent; });
  $$('[data-store-mail]').forEach((el) => { el.textContent = s.email; el.href = `mailto:${s.email}`; });
}

// ───────────── Carrinho ─────────────
export const qtyControl = (value, max, attrs = '') => html`<div class="qty" ${attrs}><button type="button" data-step="-1" aria-label="Diminuir quantidade" ${value <= 1 && html`disabled`}>${icon('minus')}</button><output aria-live="polite" aria-label="Quantidade">${value}</output><button type="button" data-step="1" aria-label="Aumentar quantidade" ${value >= max && html`disabled`}>${icon('plus')}</button></div>`;

export const cartItem = (i) => html`<li class="cart-item" data-item="${i.id}" data-qty="${i.quantity}">
  <a href="/produto/${i.slug}" tabindex="-1" aria-hidden="true"><img src="${img(i.image_url, 200, 170)}" alt="" width="100" height="85" loading="lazy"></a>
  <div class="cart-item-info"><a href="/produto/${i.slug}">${i.name}</a>${i.variant_name && html`<span class="muted">Cor: ${i.variant_name}</span>`}
    <span class="tnum">${i.original_price_cents > i.unit_price_cents && html`<s>${money(i.original_price_cents)}</s> `}<strong>${money(i.unit_price_cents)}</strong></span>
    ${i.issue && html`<span class="issue">${i.issue}</span>`}
    <div class="cart-item-actions">${qtyControl(i.quantity, Math.min(i.available, 99))}<button class="icon-btn" type="button" data-remove aria-label="Remover ${i.name}">${icon('trash-2')}</button></div></div>
  <strong class="line-total tnum">${money(i.line_total_cents)}</strong></li>`;

const listeners = new Set();
export const onCart = (fn) => { listeners.add(fn); fn(session.cart); };
export function setCart(cart) {
  session.cart = cart;
  const badge = $('[data-cart-count]');
  if (badge) { badge.textContent = cart.count; badge.hidden = !cart.count; badge.parentElement.setAttribute('aria-label', `Abrir carrinho, ${plural(cart.count, 'item', 'itens')}`); }
  listeners.forEach((fn) => fn(cart));
}
/** Liga os botões de quantidade e remoção de qualquer lista de itens do carrinho. */
export function bindCartList(root) {
  const run = async (el, fn) => {
    const row = el.closest('[data-item]');
    if (row.dataset.busy) return;
    row.dataset.busy = '1';
    const data = await busy(null, () => fn(row));
    if (data) setCart(data); else delete row.dataset.busy;
  };
  on(root, 'click', '[data-item] [data-step]', (b) => run(b, (row) => api.patch(`/cart/items/${row.dataset.item}`, { quantity: Number(row.dataset.qty) + Number(b.dataset.step) })));
  on(root, 'click', '[data-remove]', (b) => run(b, (row) => api.del(`/cart/items/${row.dataset.item}`)));
}

function buildDrawer() {
  const d = document.createElement('dialog');
  d.className = 'drawer drawer-right';
  d.setAttribute('aria-label', 'Seu carrinho');
  mount(d, html`<div class="drawer-head"><h2>${icon('shopping-cart')} Seu carrinho</h2><button class="icon-btn" type="button" data-close aria-label="Fechar carrinho">${icon('x')}</button></div><div class="drawer-body"></div>`);
  document.body.append(d);
  bindCartList(d);
  onCart((c) => mount($('.drawer-body', d), c.items.length ? html`<ul class="cart-list">${c.items.map(cartItem)}</ul>
    <div class="drawer-foot"><p class="total"><span>Subtotal</span><strong class="tnum">${money(c.total_cents)}</strong></p>
      ${c.discount_cents > 0 && html`<p class="muted">Cupom ${c.coupon.code}: ${money(c.discount_cents)} de desconto já aplicado.</p>`}
      <a class="btn btn-primary btn-block" href="/checkout">Finalizar pedido ${icon('arrow-right')}</a><a class="btn btn-soft btn-block" href="/carrinho">Ver carrinho</a></div>`
    : html`<div class="empty-state">${icon('cat-sofas')}<h3>Seu carrinho está vazio</h3><p>Escolha um móvel para começar.</p><a class="btn btn-primary" href="/produtos">Ver produtos</a></div>`));
}
export const openCart = () => { const d = $('.drawer-right'); if (!d.open) d.showModal(); };

export async function addToCart(button, body, { silent = false } = {}) {
  const cart = await busy(button, () => api.post('/cart/items', body));
  if (!cart) return false;
  setCart(cart);
  if (!silent) openCart();
  return true;
}

export function requireLogin() {
  if (session.user) return true;
  location.replace(`/entrar?voltar=${encodeURIComponent(location.pathname + location.search + location.hash)}`);
  return false;
}

// Fecha gavetas ao clicar no fundo ou no X.
on(document, 'click', '.drawer', (d, ev) => { if (ev.target === d || ev.target.closest('[data-close]')) d.close(); });
on(document, 'click', '[data-open-cart]', openCart);
on(document, 'click', '[data-add]', (b) => addToCart(b, { product_id: Number(b.dataset.add), quantity: 1 }));

/** Prepara a página. Resolve quando sessão, loja e carrinho estão carregados. */
export async function start() {
  try {
    const [info, me, cart] = await Promise.all([api.get('/store'), api.get('/auth/me'), api.get('/cart')]);
    Object.assign(session, { store: info.store, categories: info.categories, user: me.user });
    renderHeader();
    if (isStatic) $('header')?.insertAdjacentHTML('beforebegin', String(html`<p class="demo-note static-note">${icon('info')}Versão de demonstração: navegue pelos produtos. Carrinho, conta e pedidos funcionam só na loja completa.</p>`));
    renderFooter();
    buildDrawer();
    setCart(cart);
  } catch (err) {
    mount($('main'), html`<section class="container empty-state">${icon('triangle-alert')}<h1>Não foi possível carregar a loja</h1><p>${err.message}</p><button class="btn btn-primary" type="button" id="reload">Tentar de novo</button></section>`);
    $('#reload').onclick = () => location.reload();
    throw err;
  }
  const flash = sessionStorage.getItem('flash');
  if (flash) { sessionStorage.removeItem('flash'); toast(flash); }
  return session;
}
/** Mostra uma mensagem na próxima página aberta. */
export const flashNext = (message) => sessionStorage.setItem('flash', message);
export const pageError = (err) => mount($('main'), html`<section class="container empty-state">${icon(err.status === 404 ? 'cat-sofas' : 'triangle-alert')}<h1>${err.status === 404 ? 'Não encontramos o que você procura' : 'Algo deu errado'}</h1><p>${err.message}</p><a class="btn btn-primary" href="/produtos">Ver produtos</a></section>`);
