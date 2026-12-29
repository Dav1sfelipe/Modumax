import { $, api, busy, html, icon, money, mount, on, plural, toast } from '../core.js';
import { bindCartList, cartItem, onCart, setCart, start } from '../layout.js';

await start();
const main = $('main');
bindCartList(main);
onCart((c) => {
  if (!c.items.length) {
    mount(main, html`<section class="container empty-state">${icon('cat-sofas')}<h1>Seu carrinho está vazio</h1><p>Quando você adicionar um móvel, ele fica guardado aqui.</p><a class="btn btn-primary" href="/produtos">Ver produtos</a></section>`);
    return;
  }
  mount(main, html`<div class="container section"><h1 class="page-title">Seu carrinho <span class="muted">${plural(c.count, 'item', 'itens')}</span></h1><div class="two-col">
    <ul class="cart-list full">${c.items.map(cartItem)}</ul>
    <aside class="summary" aria-label="Resumo"><h2>Resumo</h2>
      ${c.coupon ? html`<div class="coupon-on"><span>${icon('ticket-percent')} <strong>${c.coupon.code}</strong></span><button class="link" type="button" id="coupon-off">Remover</button></div>${!c.coupon.valid && html`<p class="issue">${c.coupon.message}</p>`}`
        : html`<form class="coupon" novalidate><label for="coupon">Cupom de desconto</label><div><input id="coupon" autocomplete="off" maxlength="40"><button class="btn btn-soft" type="submit">Aplicar</button></div></form>`}
      <dl class="totals tnum"><div><dt>Subtotal</dt><dd>${money(c.subtotal_cents)}</dd></div>${c.discount_cents > 0 && html`<div class="off"><dt>Desconto</dt><dd>− ${money(c.discount_cents)}</dd></div>`}<div><dt>Entrega</dt><dd class="muted">Calculada no próximo passo</dd></div><div class="grand"><dt>Total</dt><dd>${money(c.total_cents)}</dd></div></dl>
      ${c.has_issues ? html`<p class="issue">Ajuste os itens indisponíveis para continuar.</p><button class="btn btn-primary btn-block" disabled>Finalizar pedido</button>` : html`<a class="btn btn-primary btn-block" href="/checkout">Finalizar pedido ${icon('arrow-right')}</a>`}
      <p class="secure">${icon('banknote')}<span><strong>Você paga só na entrega.</strong> Nada é cobrado pelo site.</span></p>
      <a class="link center" href="/produtos">Continuar comprando</a></aside></div></div>`);
});
main.addEventListener('submit', (ev) => {
  if (!ev.target.matches('.coupon')) return;
  ev.preventDefault();
  const code = $('#coupon').value.trim();
  if (!code) return void $('#coupon').focus();
  busy(ev.submitter, async () => { setCart(await api.post('/cart/coupon', { code })); toast('Cupom aplicado.'); });
});
on(main, 'click', '#coupon-off', (b) => busy(b, async () => setCart(await api.del('/cart/coupon'))));
