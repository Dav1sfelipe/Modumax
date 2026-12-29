import { $, $$, api, busy, date, html, icon, img, money, mount, on, plural } from '../core.js';
import { addToCart, pageError, qtyControl, start } from '../layout.js';
import { productCard } from '../components/product-card.js';
import { buyAssurance } from '../components/trust.js';
import { productLabel, SHOW_NAMES, SHOW_PRICES } from '../display.js';

const slug = decodeURIComponent(location.pathname.split('/').at(-1));
await start();
try {
  render(await api.get(`/products/${encodeURIComponent(slug)}`));
} catch (err) { pageError(err); }

function render(p) {
  document.title = `${productLabel(p)} | Modumax`;
  $('meta[name=description]').content = p.short_description;
  let variant = p.variants.find((v) => v.available > 0) ?? p.variants[0] ?? null;
  let qty = 1;
  const available = () => (variant ? variant.available : p.available);
  const images = (p.images.length ? p.images : [{ url: null }]).map((im) => (SHOW_NAMES && im.alt ? im : { ...im, alt: productLabel(p) }));
  const dims = [['Largura', p.width_cm], ['Altura', p.height_cm], ['Profundidade', p.depth_cm]].filter(([, v]) => v);

  mount($('main'), html`<div class="container section">
    <nav class="breadcrumb" aria-label="Você está em"><a href="/">Início</a><a href="/produtos?category=${p.category_slug}">${p.category_name}</a>${SHOW_NAMES && html`<span aria-current="page">${p.name}</span>`}</nav>
    <div class="product">
      <div class="gallery"><div class="gallery-main"><img src="${img(images[0].url, 1200, 1000)}" alt="${images[0].alt}" width="1200" height="1000" fetchpriority="high">${p.discount_percent > 0 && html`<span class="badge">-${p.discount_percent}%</span>`}</div>
        ${images.length > 1 && html`<div class="thumbs">${images.map((im, i) => html`<button type="button" data-img="${i}" aria-label="Ver imagem ${i + 1}" aria-current="${i === 0}"><img src="${img(im.url, 200, 170)}" alt="" width="100" height="85"></button>`)}</div>`}</div>
      <div class="product-info">
        <h1>${productLabel(p)}</h1>${SHOW_NAMES && html`<p class="lead">${p.short_description}</p>`}
        ${SHOW_PRICES && html`<div id="price" aria-live="polite"></div>`}
        ${variant && html`<fieldset class="colors"><legend>Cor: <strong id="color-name"></strong></legend>${p.variants.map((v) => html`<label title="${v.name}"><input type="radio" name="variant" value="${v.id}" ${v === variant && html`checked`}><span class="swatch" data-color="${v.color_hex ?? '#E9DDD0'}"></span><span class="sr-only">${v.name}${v.available === 0 && ' (esgotado)'}</span></label>`)}</fieldset>`}
        <p id="stock" class="stock" role="status"></p>
        <div class="buy"><div id="qty"></div><button class="btn btn-outline" type="button" id="add">${icon('shopping-cart')} Adicionar ao carrinho</button><button class="btn btn-primary" type="button" id="buy">Comprar agora</button></div>
        ${buyAssurance()}
        <form class="ship-calc" novalidate><label for="cep">Calcular entrega</label><div><input id="cep" inputmode="numeric" data-mask="cep" placeholder="00000-000" autocomplete="postal-code"><button class="btn btn-soft" type="submit">Calcular</button></div><p id="ship" role="status"></p></form>
      </div></div>
    <div class="product-details"><section><h2>Sobre este móvel</h2>${p.description.split(/\n+/).map((t) => html`<p>${t}</p>`)}</section>
      <section><h2>Medidas e materiais</h2><dl class="specs">${dims.map(([l, v]) => html`<div><dt>${l}</dt><dd>${v.toLocaleString('pt-BR')} cm</dd></div>`)}
        <div><dt>Peso</dt><dd>${p.weight_kg.toLocaleString('pt-BR')} kg</dd></div>${p.material && html`<div><dt>Material</dt><dd>${p.material}</dd></div>`}
        ${p.variants.length > 0 && html`<div><dt>Cores</dt><dd>${p.variants.map((v) => v.name).join(', ')}</dd></div>`}<div><dt>Código</dt><dd>${p.sku}</dd></div></dl></section></div>
    ${p.related.length > 0 && html`<section class="section"><div class="section-head"><h2>Combina com este ambiente</h2></div><div class="grid-cards">${p.related.map(productCard)}</div></section>`}</div>`);
  $$('[data-color]').forEach((s) => { s.style.backgroundColor = s.dataset.color; });

  const update = () => {
    const n = available();
    const extra = variant?.price_delta_cents ?? 0;
    qty = Math.max(1, Math.min(qty, n));
    if (SHOW_PRICES) mount($('#price'), html`<p class="price big tnum">${p.promo_price_cents && html`<s>${money(p.price_cents + extra)}</s>`}<strong>${money(p.effective_price_cents + extra)}</strong></p>
      ${p.promo_price_cents && html`<p class="saving">Você economiza ${money(p.price_cents - p.promo_price_cents)}${p.promo_ends_at && `, oferta até ${date(p.promo_ends_at)}`}</p>`}`);
    if (variant) $('#color-name').textContent = variant.name;
    const s = $('#stock');
    s.className = `stock ${n === 0 ? 'out' : n <= 3 ? 'low' : ''}`;
    mount(s, n === 0 ? html`${icon('circle-x')}Sem estoque no momento` : html`${icon('circle-check')}${n <= 3 ? `Últimas unidades: ${plural(n, 'disponível', 'disponíveis')}` : `Em estoque: ${n} unidades`}`);
    mount($('#qty'), qtyControl(qty, Math.min(n, 99)));
    $('#add').disabled = n === 0;
    $('#buy').disabled = n === 0;
  };
  update();

  const main = $('main');
  on(main, 'click', '[data-img]', (b) => {
    const im = images[b.dataset.img];
    Object.assign($('.gallery-main img'), { src: img(im.url, 1200, 1000), alt: im.alt });
    $$('[data-img]').forEach((t) => t.setAttribute('aria-current', t === b));
  });
  on(main, 'change', '[name=variant]', (r) => { variant = p.variants.find((v) => v.id === Number(r.value)); update(); });
  on($('#qty'), 'click', '[data-step]', (b) => { qty += Number(b.dataset.step); update(); $('#ship').textContent = ''; });
  const body = () => ({ product_id: p.id, variant_id: variant?.id ?? null, quantity: qty });
  $('#add').onclick = (ev) => addToCart(ev.currentTarget, body());
  $('#buy').onclick = async (ev) => { if (await addToCart(ev.currentTarget, body(), { silent: true })) location.href = '/checkout'; };
  $('.ship-calc').onsubmit = (ev) => {
    ev.preventDefault();
    const out = $('#ship');
    out.textContent = '';
    busy($('button', ev.target), async () => {
      try {
        const q = await api.post('/shipping/quote', { cep: $('#cep').value, product_id: p.id, quantity: qty });
        mount(out, html`${icon('truck')}<span><strong>${q.cents ? money(q.cents) : 'Grátis'}</strong> para ${q.state}, em até ${q.days} dias úteis após a confirmação</span>`);
      } catch (err) { out.textContent = err.message; }
    });
  };
}
