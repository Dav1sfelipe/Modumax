import { $, api, busy, confirmModal, dateTime, FULFILLMENT, html, icon, img, METHOD, money, mount, on, PAYMENT, pill, toast } from '../core.js';
import { pageError, requireLogin, start } from '../layout.js';
import { addressLine } from '../components/address-form.js';

const id = location.pathname.split('/').at(-1);
const main = $('main');
let order;
let timer;

const REASONS = {
  cc_rejected_insufficient_amount: 'O cartão não tem limite suficiente.', cc_rejected_bad_filled_security_code: 'O código de segurança não confere.', cc_rejected_bad_filled_date: 'A validade do cartão não confere.',
  cc_rejected_bad_filled_other: 'Algum dado do cartão não confere.', cc_rejected_call_for_authorize: 'O banco pede que você autorize a compra pelo telefone ou aplicativo.', cc_rejected_card_disabled: 'O cartão está desativado. Fale com o banco.', cc_rejected_high_risk: 'O pagamento não passou na análise de segurança.',
};
function message(o) {
  const p = o.payment;
  if (o.status === 'refunded') return ['undo-2', 'info', 'Pagamento reembolsado', 'O valor volta pela mesma forma de pagamento, no prazo do seu banco.'];
  if (o.status === 'cancelled') return ['circle-x', 'bad', 'Pedido cancelado', 'Nenhum valor foi cobrado por este pedido.'];
  if (o.payment_status === 'approved') return ['circle-check', 'ok', 'Compra realizada com sucesso!', { awaiting_processing: 'O pagamento foi confirmado e já vamos preparar seu pedido.', preparing: 'O pagamento foi confirmado e seu pedido está em preparação.', delivered: 'Seu pedido foi entregue.' }[o.fulfillment_status] ?? 'Seu pedido está a caminho.'];
  if (o.payment_status === 'rejected') return ['circle-x', 'bad', 'Pagamento recusado', `${REASONS[p?.status_detail] ?? 'O banco não autorizou a cobrança.'} Você pode tentar de novo ou usar outra forma.`];
  if (o.payment_status === 'cancelled') return ['clock', 'warn', 'Pagamento não concluído', 'A cobrança anterior foi cancelada ou venceu. Escolha uma forma de pagamento para continuar.'];
  if (o.payment_status === 'awaiting_payment') {
    if (p?.pix_qr_code) return ['qr-code', 'warn', 'Falta só pagar o Pix', 'Esta página se atualiza sozinha assim que o pagamento for confirmado.'];
    if (p?.method_type === 'ticket') return ['receipt', 'warn', 'Boleto gerado', 'A confirmação leva até 3 dias úteis após o pagamento.'];
    return ['clock', 'warn', 'Pagamento em análise', 'O Mercado Pago está avaliando a compra. Avisamos aqui assim que houver resposta.'];
  }
  return ['clock', 'warn', 'Pedido aguardando pagamento', 'O pedido foi registrado, mas ainda não foi pago.'];
}

function draw() {
  const o = order;
  const p = o.payment;
  const [ic, kind, title, text] = message(o);
  document.title = `Pedido #${o.id} | Modumax`;
  const canPay = o.status === 'open' && o.payment_status !== 'awaiting_payment';
  const waiting = o.payment_status === 'awaiting_payment' && o.status === 'open';
  const steps = ['awaiting_processing', 'preparing', 'shipped', 'in_transit', 'delivered'];
  const at = steps.indexOf(o.fulfillment_status);
  mount(main, html`<div class="container section order"><section class="order-hero ${kind}">${icon(ic)}<h1>${title}</h1><p>${text}</p>
      ${waiting && p?.pix_qr_code && html`<div class="pix">${p.pix_qr_base64 && html`<img src="data:image/png;base64,${p.pix_qr_base64}" alt="QR code do Pix" width="220" height="220">`}<div><p>Abra o aplicativo do banco, escolha Pix e leia o QR code ou cole o código.</p><div class="copy"><input readonly value="${p.pix_qr_code}" aria-label="Código Pix copia e cola"><button class="btn btn-primary" type="button" id="copy">${icon('copy')} Copiar</button></div>${p.expires_at && html`<p class="muted">Válido até ${dateTime(p.expires_at)}</p>`}</div></div>`}
      <div class="order-actions">${waiting && p?.method_type === 'ticket' && p.ticket_url && html`<a class="btn btn-primary" href="${p.ticket_url}" target="_blank" rel="noopener">Abrir boleto ${icon('external-link')}</a>`}
        ${canPay && html`<a class="btn btn-primary" href="/checkout?pedido=${o.id}">Pagar agora</a>`}
        ${waiting && p?.method_type !== 'credit_card' && html`<button class="btn btn-outline" type="button" id="change">Trocar forma de pagamento</button>`}
        ${o.status === 'open' && html`<button class="btn btn-soft" type="button" id="cancel">Cancelar pedido</button>`}
        ${o.status !== 'open' && html`<a class="btn btn-primary" href="/conta#compras">Ver minhas compras</a><a class="btn btn-soft" href="/">Voltar ao início</a>`}</div></section>
    ${o.payment_status === 'approved' && html`<ol class="track" aria-label="Andamento da entrega">${steps.map((s, i) => html`<li class="${i <= at ? 'done' : ''}" ${i === at && html`aria-current="step"`}><span>${FULFILLMENT[s][0]}</span></li>`)}</ol>${o.tracking_code && html`<p class="tracking">${icon('truck')} Código de rastreio: <strong>${o.tracking_code}</strong></p>`}`}
    <div class="two-col"><section class="panel"><h2>Pedido #${o.id}</h2><ul class="review-list">${o.items.map((i) => html`<li><img src="${img(i.image_url, 200, 170)}" alt="" width="90" height="77"><div><strong>${i.slug ? html`<a href="/produto/${i.slug}">${i.product_name}</a>` : i.product_name}</strong>${i.variant_name && html`<span class="muted">Cor: ${i.variant_name}</span>`}<span class="muted tnum">${i.quantity} × ${money(i.unit_price_cents)}</span></div><strong class="tnum">${money(i.quantity * i.unit_price_cents)}</strong></li>`)}</ul>
      <h3>Entrega</h3><p>${addressLine({ street: o.ship_street, number: o.ship_number, complement: o.ship_complement, district: o.ship_district, city: o.ship_city, state: o.ship_state, cep: o.ship_cep })}</p><p class="muted">Até ${o.shipping_days} dias úteis após a confirmação do pagamento</p></section>
      <aside class="summary"><h2>Pagamento</h2><dl class="totals tnum"><div><dt>Situação</dt><dd>${pill(PAYMENT, o.payment_status)}</dd></div><div><dt>Forma</dt><dd>${METHOD[o.payment_method] ?? 'A definir'}${p?.installments > 1 && ` em ${p.installments}x`}</dd></div>${p?.id && html`<div><dt>Transação</dt><dd>${p.id}</dd></div>`}<div><dt>Data do pedido</dt><dd>${dateTime(o.created_at)}</dd></div>${o.paid_at && html`<div><dt>Confirmado em</dt><dd>${dateTime(o.paid_at)}</dd></div>`}
        <div><dt>Subtotal</dt><dd>${money(o.subtotal_cents)}</dd></div>${o.discount_cents > 0 && html`<div class="off"><dt>Desconto ${o.coupon_code}</dt><dd>− ${money(o.discount_cents)}</dd></div>`}<div><dt>Entrega</dt><dd>${money(o.shipping_cents)}</dd></div><div class="grand"><dt>Total</dt><dd>${money(o.total_cents)}</dd></div></dl></aside></div></div>`);
  clearTimeout(timer);
  if (waiting) timer = setTimeout(poll, 9000);
}

async function poll() {
  if (document.hidden) { timer = setTimeout(poll, 9000); return; }
  try {
    const fresh = (await api.get(`/orders/${id}`)).order;
    const changed = fresh.payment_status !== order.payment_status || fresh.status !== order.status;
    order = fresh;
    if (changed) { draw(); return; }
  } catch { /* tenta de novo no próximo ciclo */ }
  timer = setTimeout(poll, 9000);
}

await start();
if (requireLogin()) {
  try { order = (await api.get(`/orders/${encodeURIComponent(id)}`)).order; draw(); } catch (err) { pageError(err); }
}
on(main, 'click', '#copy', async () => {
  const input = $('.copy input');
  try { await navigator.clipboard.writeText(input.value); toast('Código Pix copiado.'); } catch { input.select(); toast('Selecione e copie o código.', 'bad'); }
});
on(main, 'click', '#change', (b) => busy(b, async () => { await api.post(`/orders/${id}/change-payment`); location.href = `/checkout?pedido=${id}`; }));
on(main, 'click', '#cancel', async (b) => {
  if (await confirmModal({ title: 'Cancelar pedido', message: 'A cobrança pendente é cancelada e os itens voltam a ficar disponíveis para outros clientes.', action: 'Cancelar pedido', danger: true })) busy(b, async () => { order = (await api.post(`/orders/${id}/cancel`)).order; draw(); });
});
