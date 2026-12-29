import { $, api, busy, confirmModal, dateTime, FULFILLMENT, html, icon, img, money, mount, on, paidKey, PAYMENT, pill, toast } from '../core.js';
import { pageError, requireLogin, start } from '../layout.js';
import { addressLine } from '../components/address-form.js';

const id = location.pathname.split('/').at(-1);
const main = $('main');
const STEPS = ['awaiting_processing', 'preparing', 'shipped', 'in_transit', 'delivered'];
let order;

function message(o) {
  if (o.status === 'cancelled') return ['circle-x', 'bad', 'Pedido cancelado', 'Os itens voltaram para o estoque e nada será cobrado.'];
  if (o.fulfillment_status === 'delivered') return ['circle-check', 'ok', 'Pedido entregue', 'Esperamos que os móveis fiquem ótimos na sua casa.'];
  if (o.fulfillment_status === 'awaiting_processing') return ['circle-check', 'ok', 'Pedido confirmado', 'Os itens estão separados para você. O próximo passo é a preparação para a entrega.'];
  if (o.fulfillment_status === 'preparing') return ['package', 'info', 'Seu pedido está em preparação', 'Avisamos aqui quando ele sair para a entrega.'];
  return ['truck', 'info', 'Seu pedido está a caminho', 'Tenha alguém em casa para receber os móveis.'];
}

function draw() {
  const o = order;
  const [ic, kind, title, text] = message(o);
  const active = o.status === 'confirmed';
  const at = STEPS.indexOf(o.fulfillment_status);
  document.title = `Pedido #${o.id} | Modumax`;
  mount(main, html`<div class="container section order"><section class="order-hero ${kind}">${icon(ic)}<h1>${title}</h1><p>${text}</p>
      ${active && !o.paid_at && html`<p class="due">${icon('banknote')}<span>Total a pagar na entrega: <strong class="tnum">${money(o.total_cents)}</strong></span></p>`}
      <div class="order-actions"><a class="btn btn-primary" href="/conta#compras">Ver minhas compras</a><a class="btn btn-soft" href="/contato">Falar com a loja</a>
        ${active && at === 0 && !o.paid_at && html`<button class="btn btn-soft" type="button" id="cancel">Cancelar pedido</button>`}</div></section>
    ${active && html`<ol class="track" aria-label="Andamento do pedido">${STEPS.map((s, i) => html`<li class="${i <= at ? 'done' : ''}" ${i === at && html`aria-current="step"`}><span>${FULFILLMENT[s][0]}</span></li>`)}</ol>${o.tracking_code && html`<p class="tracking">${icon('truck')} Código de rastreio: <strong>${o.tracking_code}</strong></p>`}`}
    <div class="two-col"><section class="panel"><h2>Pedido #${o.id}</h2><ul class="review-list">${o.items.map((i) => html`<li><img src="${img(i.image_url, 200, 170)}" alt="" width="90" height="77"><div><strong>${i.slug ? html`<a href="/produto/${i.slug}">${i.product_name}</a>` : i.product_name}</strong>${i.variant_name && html`<span class="muted">Cor: ${i.variant_name}</span>`}<span class="muted tnum">${i.quantity} × ${money(i.unit_price_cents)}</span></div><strong class="tnum">${money(i.quantity * i.unit_price_cents)}</strong></li>`)}</ul>
      <h3>Entrega</h3><p>${addressLine({ street: o.ship_street, number: o.ship_number, complement: o.ship_complement, district: o.ship_district, city: o.ship_city, state: o.ship_state, cep: o.ship_cep })}</p><p class="muted">Até ${o.shipping_days} dias úteis após a confirmação do pedido</p></section>
      <aside class="summary"><h2>Resumo</h2><dl class="totals tnum">${active && html`<div><dt>Pagamento</dt><dd>${pill(PAYMENT, paidKey(o))}</dd></div>`}<div><dt>Data do pedido</dt><dd>${dateTime(o.created_at)}</dd></div>
        <div><dt>Subtotal</dt><dd>${money(o.subtotal_cents)}</dd></div>${o.discount_cents > 0 && html`<div class="off"><dt>Desconto ${o.coupon_code}</dt><dd>− ${money(o.discount_cents)}</dd></div>`}<div><dt>Entrega</dt><dd>${money(o.shipping_cents)}</dd></div><div class="grand"><dt>Total</dt><dd>${money(o.total_cents)}</dd></div></dl></aside></div></div>`);
}

await start();
if (requireLogin()) {
  try { order = (await api.get(`/orders/${encodeURIComponent(id)}`)).order; draw(); } catch (err) { pageError(err); }
}
on(main, 'click', '#cancel', async (b) => {
  if (await confirmModal({ title: 'Cancelar pedido', message: 'Os itens voltam a ficar disponíveis para outros clientes. Não há custo.', action: 'Cancelar pedido', danger: true })) busy(b, async () => { order = (await api.post(`/orders/${id}/cancel`)).order; draw(); toast('Pedido cancelado.'); });
});
