// Leva a lista do carrinho para a conversa com a loja. Valores, pagamento e entrega são combinados por mensagem.
import { html, icon, money, plural } from '../core.js';
import { productLabel, SHOW_PRICES } from '../display.js';
import { session } from '../layout.js';

const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const productUrl = (slug) => new URL(`/produto/${slug}`, location.origin).href;

export function cartMessage(cart) {
  // Listas longas vão sem os links para o endereço do WhatsApp não passar do limite; o código identifica cada móvel.
  const links = !LOCAL && cart.items.length <= 10;
  const items = cart.items.map((i, n) => [
    `*${n + 1}. ${productLabel(i)}*`,
    i.variant_name && `Cor: ${i.variant_name}`,
    `Quantidade: ${i.quantity}`,
    SHOW_PRICES && `Valor no site: ${money(i.line_total_cents)}`,
    `Código: ${i.sku}`,
    i.issue && 'Consultar disponibilidade',
    links && productUrl(i.slug),
  ].filter(Boolean).join('\n'));
  return `Olá! Montei esta lista no site da Modumax (${plural(cart.count, 'item', 'itens')}):\n\n${items.join('\n\n')}\n\nPodemos combinar os valores e a entrega?`;
}

/** Sem número cadastrado, o WhatsApp abre com a mensagem pronta e pede para escolher o contato. */
export const whatsappUrl = (text) => `https://wa.me/${session.store.whatsapp || ''}?text=${encodeURIComponent(text)}`;

export const sendCartButton = (cart) => html`<a class="btn btn-primary btn-block" href="${whatsappUrl(cartMessage(cart))}" target="_blank" rel="noopener" data-whatsapp>${icon('whatsapp')} Enviar pelo WhatsApp</a>
  ${!session.store.whatsapp && html`<p class="issue">O número da loja ainda não foi cadastrado. O WhatsApp vai pedir para você escolher o contato.</p>`}`;
