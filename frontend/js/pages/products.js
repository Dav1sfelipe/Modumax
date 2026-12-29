import { $, api, html, icon, masks, mount, on, plural, toCents } from '../core.js';
import { session, start } from '../layout.js';
import { cardSkeletons, productCard } from '../components/product-card.js';
import { SHOW_PRICES } from '../display.js';

const SORT = [['relevance', 'Relevância'], ['price_asc', 'Menor preço'], ['price_desc', 'Maior preço'], ['newest', 'Mais recentes'], ['best_sellers', 'Mais vendidos'], ['discount', 'Maior desconto']].filter(([k]) => SHOW_PRICES || !k.startsWith('price_'));
const FLAGS = [['in_stock', 'Disponíveis em estoque'], ['promo', 'Em promoção'], ['best', 'Mais vendidos'], ['launch', 'Lançamentos']];
const RANGE = SHOW_PRICES ? ['min', 'max'] : [];
const KEYS = ['q', 'category', ...RANGE, ...FLAGS.map(([k]) => k), 'sort', 'page'];
const read = () => Object.fromEntries(KEYS.map((k) => [k, new URLSearchParams(location.search).get(k) ?? '']));

await start();
let state = read();
if (!SORT.some(([k]) => k === state.sort)) state.sort = '';
const main = $('main');
mount(main, html`<div class="container section catalog">
  <div class="catalog-head"><div><h1></h1><p class="muted" role="status" id="count"></p></div>
    <div class="catalog-tools"><button class="btn btn-soft filter-btn" type="button">${icon('sliders-horizontal')} Filtros</button>
      <label class="sort"><span>Ordenar</span><select id="sort">${SORT.map(([v, l]) => html`<option value="${v}">${l}</option>`)}</select></label></div></div>
  <aside class="filters" aria-label="Filtros"><form id="filters">
    <div class="filters-head"><h2>Filtros</h2><button class="icon-btn" type="button" data-close-filters aria-label="Fechar filtros">${icon('x')}</button></div>
    <fieldset><legend>Categoria</legend>${[{ slug: '', name: 'Todas' }, ...session.categories].map((c) => html`<label class="check"><input type="radio" name="category" value="${c.slug}"><span>${c.name}${c.slug && html` <span class="muted">(${c.product_count})</span>`}</span></label>`)}</fieldset>
    ${SHOW_PRICES && html`<fieldset><legend>Faixa de preço</legend><div class="price-range"><label><span>De</span><input name="min" inputmode="numeric" data-mask="money" placeholder="0,00"></label><label><span>Até</span><input name="max" inputmode="numeric" data-mask="money" placeholder="0,00"></label></div></fieldset>`}
    <fieldset><legend>Mostrar</legend>${FLAGS.map(([k, l]) => html`<label class="check"><input type="checkbox" name="${k}" value="1"><span>${l}</span></label>`)}</fieldset>
    <button class="btn btn-soft btn-block" type="button" id="clear">Limpar filtros</button>
    <button class="btn btn-primary btn-block apply" type="button" data-close-filters>Ver resultados</button></form></aside>
  <div class="results"><div class="grid-cards three" id="list"></div><nav class="pagination" aria-label="Páginas"></nav></div></div>`);

const form = $('#filters');
const aside = $('.filters');
let ticket = 0;

function syncForm() {
  for (const [k] of FLAGS) form.elements[k].checked = state[k] === '1';
  form.elements.category.value = state.category;
  for (const k of RANGE) form.elements[k].value = state[k] ? masks.money(state[k]) : '';
  $('#sort').value = SORT.some(([k]) => k === state.sort) ? state.sort : 'relevance';
}

async function load() {
  const mine = ++ticket;
  const category = session.categories.find((c) => c.slug === state.category);
  const title = state.q ? `Resultados para “${state.q}”` : category?.name ?? (state.promo ? 'Ofertas' : state.best ? 'Mais vendidos' : state.launch ? 'Lançamentos' : 'Todos os produtos');
  $('h1').textContent = title;
  document.title = `${title} | Modumax`;
  mount($('#list'), html`${cardSkeletons(6)}`);
  mount($('.pagination'), '');
  $('#count').textContent = 'Carregando produtos';
  try {
    const data = await api.get('/products', state);
    if (mine !== ticket) return;
    $('#count').textContent = plural(data.total, 'produto', 'produtos');
    mount($('#list'), data.items.length ? html`${data.items.map(productCard)}` : html`<div class="empty-state wide">${icon('search')}<h2>Nenhum produto com esses filtros</h2><p>${state.best ? 'Os mais vendidos aparecem aqui conforme as compras são confirmadas.' : 'Tente outra palavra ou remova algum filtro.'}</p><button class="btn btn-primary" type="button" data-reset>Limpar filtros</button></div>`);
    if (data.pages > 1) mount($('.pagination'), html`${Array.from({ length: data.pages }, (_, i) => html`<button type="button" data-page="${i + 1}" ${data.page === i + 1 && html`aria-current="page"`} aria-label="Página ${i + 1}">${i + 1}</button>`)}`);
  } catch (err) {
    if (mine !== ticket) return;
    $('#count').textContent = '';
    mount($('#list'), html`<div class="empty-state wide">${icon('triangle-alert')}<h2>Não foi possível carregar os produtos</h2><p>${err.message}</p><button class="btn btn-primary" type="button" data-retry>Tentar de novo</button></div>`);
  }
}

function go(changes) {
  state = { ...state, page: '', ...changes };
  const params = new URLSearchParams(Object.entries(state).filter(([, v]) => v));
  history.pushState(null, '', params.size ? `?${params}` : location.pathname);
  syncForm();
  load();
}

form.addEventListener('submit', (ev) => ev.preventDefault());
form.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.name === 'min' || el.name === 'max') go({ [el.name]: String(toCents(el.value) || '') });
  else go({ [el.name]: el.type === 'checkbox' ? (el.checked ? '1' : '') : el.value });
});
$('#sort').onchange = (ev) => go({ sort: ev.target.value === 'relevance' ? '' : ev.target.value });
const clear = () => go(Object.fromEntries(KEYS.map((k) => [k, ''])));
$('#clear').onclick = clear;
on(main, 'click', '[data-reset]', clear);
on(main, 'click', '[data-retry]', load);
on(main, 'click', '[data-page]', (b) => { go({ page: b.dataset.page === '1' ? '' : b.dataset.page }); scrollTo({ top: 0 }); });
const openFilters = (open) => { aside.classList.toggle('open', open); document.body.classList.toggle('locked', open); };
$('.filter-btn').onclick = () => { openFilters(true); $('[data-close-filters]').focus(); };
on(main, 'click', '[data-close-filters]', () => { openFilters(false); $('.filter-btn').focus(); });
addEventListener('keydown', (ev) => ev.key === 'Escape' && openFilters(false));
addEventListener('popstate', () => { state = read(); syncForm(); load(); });
syncForm();
load();
