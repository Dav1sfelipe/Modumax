// Informações que dão segurança para comprar. Só entra aqui o que a loja de fato faz.
import { html, icon } from '../core.js';
import { session } from '../layout.js';

export const benefits = () => html`<section class="benefits" aria-label="Vantagens"><ul class="container">
  <li>${icon('banknote')}<div><strong>Pague só na entrega</strong><span>Pessoalmente, ao receber</span></div></li>
  ${session.store.ships_nationwide && html`<li>${icon('truck')}<div><strong>Entrega para todo o Brasil</strong><span>Prazo calculado pelo CEP</span></div></li>`}
  <li>${icon('undo-2')}<div><strong>7 dias para desistir</strong><span>Contados do recebimento</span></div></li>
  <li>${icon('ruler')}<div><strong>Medidas completas</strong><span>Confira se cabe antes de pedir</span></div></li></ul></section>`;

const STEPS = [
  ['Escolha os móveis', 'Veja medidas, materiais e cores e coloque no carrinho o que combina com a sua casa.'],
  ['Confirme o pedido', 'Informe o endereço, confira o prazo e o total com a entrega. Nada é cobrado pelo site.'],
  ['Receba e pague', 'Acompanhe o andamento em Minha conta e pague pessoalmente quando os móveis chegarem.'],
];
export const howItWorks = () => html`<section class="container section"><div class="section-head"><h2>Como comprar</h2></div>
  <ol class="how">${STEPS.map(([title, text], i) => html`<li><b aria-hidden="true">${i + 1}</b><div><h3>${title}</h3><p>${text}</p></div></li>`)}</ol></section>`;

const QUESTIONS = [
  ['Quando eu pago?', 'Pessoalmente, na entrega dos móveis. O site não pede cartão nem cobra nada antes. O total, já com a entrega, aparece antes de você confirmar o pedido.'],
  ['Como sei o prazo e o valor da entrega?', 'Informe o CEP na página do produto ou ao finalizar o pedido. O prazo conta em dias úteis a partir da confirmação.'],
  ['Posso cancelar o pedido?', 'Sim, sem custo, em Minha conta, enquanto ele não começar a ser preparado. Depois disso, fale com o atendimento.'],
  ['E se eu me arrepender depois de receber?', 'Você tem 7 dias corridos após o recebimento para desistir da compra, como prevê o Código de Defesa do Consumidor.'],
  ['Como confiro se o móvel cabe?', 'Largura, altura, profundidade e peso estão na página de cada produto. Meça também portas, corredores e elevador.'],
];
export const faq = () => html`<section class="container section faq"><div><h2>Dúvidas frequentes</h2><p class="muted">Não achou a resposta? <a class="link" href="/contato">Fale com a gente</a>.</p></div>
  <div>${QUESTIONS.map(([q, a]) => html`<details><summary>${q}${icon('chevron-down')}</summary><p>${a}</p></details>`)}</div></section>`;

export const buyAssurance = () => html`<ul class="assurance">
  <li>${icon('banknote')}<span><strong>Pague só na entrega.</strong> Nada é cobrado pelo site.</span></li>
  <li>${icon('undo-2')}<span><strong>7 dias para desistir</strong> após receber o móvel.</span></li>
  <li>${icon('circle-x')}<span><strong>Cancele sem custo</strong> antes do início do preparo.</span></li></ul>`;
