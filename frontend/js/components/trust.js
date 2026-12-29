// Informações que orientam o cliente. Só entra aqui o que a loja de fato faz.
import { html, icon } from '../core.js';

const BENEFITS = [
  ['whatsapp', 'Converse pelo WhatsApp', 'Direto com a equipe da loja'],
  ['ruler', 'Medidas completas', 'Confira se cabe no ambiente'],
  ['palette', 'Cores e materiais', 'Detalhados em cada móvel'],
  ['shopping-cart', 'Sem cadastro', 'Monte a lista e envie'],
];
export const benefits = () => html`<section class="benefits" aria-label="Vantagens"><ul class="container">${BENEFITS.map(([i, title, text]) => html`<li>${icon(i)}<div><strong>${title}</strong><span>${text}</span></div></li>`)}</ul></section>`;

const STEPS = [
  ['Escolha os móveis', 'Veja medidas, materiais e cores e coloque no carrinho o que combina com a sua casa.'],
  ['Envie o carrinho', 'Um botão abre o WhatsApp da loja com a sua lista já escrita na mensagem.'],
  ['Combine por mensagem', 'Valores, pagamento e entrega são acertados direto com a nossa equipe.'],
];
export const howItWorks = () => html`<section class="container section"><div class="section-head"><h2>Como funciona</h2></div>
  <ol class="how">${STEPS.map(([title, text], i) => html`<li><b aria-hidden="true">${i + 1}</b><div><h3>${title}</h3><p>${text}</p></div></li>`)}</ol></section>`;

const QUESTIONS = [
  ['Como falo com a loja sobre os móveis que escolhi?', 'Coloque os móveis no carrinho e toque em "Enviar pelo WhatsApp". A conversa abre com a sua lista pronta, e você só precisa enviar.'],
  ['Onde vejo os valores?', 'Os valores são passados pela equipe no WhatsApp, junto com as condições de pagamento e de entrega.'],
  ['Colocar no carrinho reserva o móvel?', 'Não. O carrinho guarda a sua lista. A disponibilidade é confirmada na conversa.'],
  ['Preciso criar uma conta?', 'Não. Você monta o carrinho e fala com a loja sem cadastro.'],
  ['Como confiro se o móvel cabe?', 'Largura, altura, profundidade e peso estão na página de cada produto. Meça também portas, corredores e elevador.'],
];
export const faq = () => html`<section class="container section faq"><div><h2>Dúvidas frequentes</h2><p class="muted">Não achou a resposta? <a class="link" href="/contato">Fale com a gente</a>.</p></div>
  <div>${QUESTIONS.map(([q, a]) => html`<details><summary>${q}${icon('chevron-down')}</summary><p>${a}</p></details>`)}</div></section>`;
