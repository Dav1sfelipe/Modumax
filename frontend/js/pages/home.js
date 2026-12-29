import { $, api, html, icon, img, money, mount } from '../core.js';
import { session, start } from '../layout.js';
import { productCard } from '../components/product-card.js';
import { carousel } from '../components/carousel.js';
import { productLabel, SHOW_PRICES } from '../display.js';

const heading = (title, href, label) => html`<div class="section-head"><h2>${title}</h2>${href && html`<a class="more" href="${href}">${label} ${icon('arrow-right')}</a>`}</div>`;
const shelf = (title, items, href, label) => items.length > 0 && html`<section class="container section">${heading(title, href, label)}<div class="grid-cards">${items.map(productCard)}</div></section>`;

export const benefits = () => html`<section class="benefits" aria-label="Vantagens"><ul class="container">
  <li>${icon('shield-check')}<div><strong>Compra segura</strong><span>Seus dados protegidos</span></div></li>
  ${session.store.ships_nationwide && html`<li>${icon('truck')}<div><strong>Entrega para todo o Brasil</strong><span>Prazo calculado pelo CEP</span></div></li>`}
  <li>${icon('credit-card')}<div><strong>Diversas formas de pagamento</strong><span>Cartão, Pix e boleto</span></div></li>
  <li>${icon('headphones')}<div><strong>Atendimento especializado</strong><span>Ajuda para escolher bem</span></div></li></ul></section>`;

const main = $('main');
const [, data] = await Promise.all([start(), api.get('/home').catch(() => ({ banners: [], offers: [], best_sellers: [], news: [] }))]);
const pick = data.news.find((p) => p.available > 0) ?? data.news[0];

mount(main, html`
  <section class="hero" aria-roledescription="carrossel" aria-label="Promoções"></section>
  <section class="container section">${heading('Navegue por categoria', '/produtos', 'Ver todos os produtos')}
    <nav class="categories" aria-label="Categorias">${session.categories.map((c) => html`<a href="/produtos?category=${c.slug}">${icon(c.icon)}<span>${c.name}</span></a>`)}</nav></section>
  ${shelf('Ofertas imperdíveis', data.offers, '/produtos?promo=1', 'Ver todas as ofertas')}
  ${pick && html`<section class="container section editorial">
    <img src="/assets/images/ilustracoes/sala-estar.svg" alt="Ilustração de uma sala com sofá cinza, mesa redonda, planta e luminária pendente" width="1500" height="1000" loading="lazy">
    <div class="editorial-text"><h2>Peças que conversam entre si</h2><p>Madeira, linho e tons de terra. Comece por um móvel e deixe a casa se completar aos poucos.</p><a class="btn btn-outline" href="/sobre">Conheça a Modumax</a></div>
    <a class="editorial-pick" href="/produto/${pick.slug}"><img src="${img(pick.image_url, 360, 320)}" alt="" width="360" height="320" loading="lazy"><span><strong>${productLabel(pick)}</strong>${SHOW_PRICES && html`<span class="tnum">${money(pick.effective_price_cents)}</span>`}</span></a></section>`}
  ${shelf('Mais vendidos', data.best_sellers, '/produtos?best=1', 'Ver mais vendidos')}
  ${shelf('Novidades', data.news, '/produtos?launch=1', 'Ver lançamentos')}
  ${benefits()}`);
carousel($('.hero'), data.banners);
if (!$('h1')) main.insertAdjacentHTML('afterbegin', '<h1 class="sr-only">Modumax: móveis que transformam seu lar</h1>');
