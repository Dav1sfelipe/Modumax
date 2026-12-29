import { $, api, ApiError, busy, check, field, handleForm, html, icon, img, masks, money, mount, on, plural } from '../core.js';
import { pageError, requireLogin, session, setCart, start } from '../layout.js';
import { addressFields, addressLine, bindCep } from '../components/address-form.js';

const STEPS = ['Identificação', 'Entrega', 'Revisão'];
const main = $('main');
const data = { step: 0, customer: null, address: null, save: true, quote: null, key: crypto.randomUUID() };
let saved = [];

await start();
if (requireLogin()) {
  try {
    if (!session.cart.items.length || session.cart.has_issues) location.replace('/carrinho');
    else {
      saved = (await api.get('/account/addresses')).addresses;
      const u = session.user;
      data.customer = { name: u.name, phone: u.phone, cpf: u.cpf ?? '' };
      data.address = saved[0] ?? null;
      draw();
    }
  } catch (err) { pageError(err); }
}

function summary() {
  const c = session.cart;
  const ship = data.quote?.cents;
  return html`<h2>Resumo do pedido</h2><ul class="mini-list">${c.items.map((i) => html`<li><img src="${img(i.image_url, 140, 120)}" alt="" width="64" height="55"><span>${i.name}<small class="muted">${i.variant_name && `${i.variant_name}, `}${plural(i.quantity, 'unidade', 'unidades')}</small></span><span class="tnum">${money(i.line_total_cents)}</span></li>`)}</ul>
    <dl class="totals tnum"><div><dt>Subtotal</dt><dd>${money(c.subtotal_cents)}</dd></div>${c.discount_cents > 0 && html`<div class="off"><dt>Desconto</dt><dd>− ${money(c.discount_cents)}</dd></div>`}
      <div><dt>Entrega</dt><dd>${ship == null ? html`<span class="muted">Informe o CEP</span>` : ship === 0 ? 'Grátis' : money(ship)}</dd></div><div class="grand"><dt>Total</dt><dd>${money(c.total_cents + (ship ?? 0))}</dd></div></dl>
    <p class="secure">${icon('banknote')}<span><strong>Você paga só na entrega.</strong> Nada é cobrado pelo site.</span></p>`;
}

function draw() {
  mount(main, html`<div class="container section checkout"><h1 class="page-title">Finalizar pedido</h1>
    <ol class="stepper">${STEPS.map((s, i) => html`<li ${i === data.step && html`aria-current="step"`} class="${i < data.step ? 'done' : ''}">${i < data.step ? html`<button type="button" data-step-to="${i}">${icon('check')}${s}</button>` : html`<span>${i < data.step ? icon('check') : html`<b>${i + 1}</b>`}${s}</span>`}</li>`)}</ol>
    <div class="two-col"><section id="step" class="panel"></section><aside class="summary" aria-label="Resumo do pedido">${summary()}</aside></div></div>`);
  [identify, delivery, review][data.step]($('#step'));
  scrollTo({ top: 0 });
}
const next = (step) => { data.step = step; draw(); };
on(main, 'click', '[data-step-to]', (b) => next(Number(b.dataset.stepTo)));

function identify(root) {
  mount(root, html`<h2>Quem está comprando?</h2><form class="form-grid">
    ${field({ name: 'name', label: 'Nome completo', value: data.customer.name, autocomplete: 'name' })}
    <div class="field"><span class="label">E-mail</span><span>${session.user.email}</span></div>
    ${field({ name: 'phone', label: 'Telefone', mask: 'phone', type: 'tel', value: data.customer.phone, cls: 'c3', autocomplete: 'tel-national' })}
    ${field({ name: 'cpf', label: 'CPF', mask: 'cpf', value: data.customer.cpf, cls: 'c3', minlength: 14, hint: 'Usado na nota da compra.' })}
    <div class="step-actions"><a class="btn btn-soft" href="/carrinho">Voltar ao carrinho</a><button class="btn btn-primary" type="submit">Continuar para a entrega</button></div></form>`);
  handleForm($('form', root), async (v) => { data.customer = v; next(1); });
}

function delivery(root) {
  let selected = data.address?.id ?? (saved.length && !data.address ? saved[0].id : null);
  const paint = () => {
    const manual = !selected;
    mount(root, html`<h2>Onde entregamos?</h2>
      ${saved.length > 0 && html`<fieldset class="address-pick"><legend class="sr-only">Endereço de entrega</legend>${saved.map((a) => html`<label class="check"><input type="radio" name="pick" value="${a.id}" ${selected === a.id && html`checked`}><span><strong>${a.label}</strong><br>${addressLine(a)}</span></label>`)}<label class="check"><input type="radio" name="pick" value="" ${manual && html`checked`}><span><strong>Outro endereço</strong></span></label></fieldset>`}
      <form class="form-grid">${manual && html`${addressFields(data.address?.id ? {} : data.address ?? {})}${check({ name: 'save', label: 'Salvar este endereço na minha conta', checked: data.save })}`}
      <div class="step-actions"><button class="btn btn-soft" type="button" data-step-to="0">Voltar</button><button class="btn btn-primary" type="submit">Continuar para a revisão</button></div></form>`);
    const form = $('form', root);
    if (manual) bindCep(form);
    handleForm(form, async (v) => {
      const address = manual ? v : saved.find((a) => a.id === selected);
      data.quote = await api.post('/shipping/quote', { cep: address.cep });
      data.address = address;
      data.save = manual && v.save;
      next(2);
    });
  };
  root.addEventListener('change', (ev) => { if (ev.target.name === 'pick') { selected = Number(ev.target.value) || null; paint(); } });
  paint();
}

function review(root) {
  const c = session.cart;
  const a = data.address;
  mount(root, html`<h2>Confira o seu pedido</h2>
    <ul class="review-list">${c.items.map((i) => html`<li><img src="${img(i.image_url, 200, 170)}" alt="" width="90" height="77"><div><strong>${i.name}</strong>${i.variant_name && html`<span class="muted">Cor: ${i.variant_name}</span>`}<span class="muted tnum">${i.quantity} × ${money(i.unit_price_cents)}</span></div><strong class="tnum">${money(i.line_total_cents)}</strong></li>`)}</ul>
    <div class="review-blocks"><div><h3>Comprador</h3><p>${data.customer.name}<br>${session.user.email}<br>${masks.phone(data.customer.phone)}<br>CPF ${masks.cpf(data.customer.cpf)}</p><button class="link" type="button" data-step-to="0">Alterar</button></div>
      <div><h3>Entrega</h3><p>${addressLine({ ...a, cep: a.cep.replace(/\D/g, '') })}</p><p class="muted">${data.quote.service}: até ${data.quote.days} dias úteis após a confirmação</p><button class="link" type="button" data-step-to="1">Alterar</button></div></div>
    <div class="pay-note">${icon('banknote')}<div><strong>Pagamento pessoalmente, na entrega</strong><p>Total de ${money(c.total_cents + data.quote.cents)}, pago quando os móveis chegarem. Você pode cancelar sem custo enquanto o pedido não começar a ser preparado.</p></div></div>
    <div class="step-actions"><button class="btn btn-soft" type="button" data-step-to="1">Voltar</button><button class="btn btn-primary" type="button" id="place">${icon('check')} Confirmar pedido</button></div>`);
  $('#place').onclick = (ev) => busy(ev.currentTarget, async () => {
    const { cep, street, number, complement, district, city, state } = a;
    try {
      const { order } = await api.post('/checkout/orders', {
        checkout_key: data.key, expected_total_cents: c.total_cents + data.quote.cents, save_address: Boolean(data.save),
        customer: data.customer, address: { cep, street, number, complement: complement ?? '', district, city, state },
      });
      location.href = `/pedido/${order.id}`;
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      if (err.code === 'PRICE_CHANGED' || err.code === 'COUPON_INVALID') {
        setCart(await api.get('/cart'));
        data.quote = await api.post('/shipping/quote', { cep });
        draw();
      } else if (err.code === 'OUT_OF_STOCK' || err.code === 'EMPTY_CART') { sessionStorage.setItem('flash', err.message); location.href = '/carrinho'; return; }
      else if (err.fields) { const f = Object.keys(err.fields)[0]; next(f.startsWith('customer') ? 0 : 1); }
      throw err;
    }
  });
}
