import { $, html, icon, money, mount, plural } from '../core.js';
import { bindCartList, cartItem, onCart, start } from '../layout.js';
import { sendCartButton } from '../components/whatsapp.js';
import { SHOW_PRICES } from '../display.js';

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
    <aside class="summary" aria-label="Enviar para a loja"><h2>Converse com a loja</h2>
      <p>Sua lista vai pronta na mensagem, com as cores, as quantidades e o código de cada móvel. É só enviar e combinar o resto por lá.</p>
      ${SHOW_PRICES && html`<dl class="totals tnum"><div class="grand"><dt>Total</dt><dd>${money(c.total_cents)}</dd></div></dl>`}
      ${sendCartButton(c)}
      <a class="link center" href="/produtos">Continuar escolhendo</a></aside></div></div>`);
});
