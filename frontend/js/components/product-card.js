import { html, icon, img, money } from '../core.js';
import { productLabel, SHOW_NAMES, SHOW_PRICES } from '../display.js';

export const priceTag = (p) => html`<p class="price tnum">${p.promo_price_cents && html`<s><span class="sr-only">De </span>${money(p.price_cents)}</s>`}<strong>${p.promo_price_cents && html`<span class="sr-only">por </span>`}${money(p.effective_price_cents)}</strong></p>`;

export const productCard = (p) => html`<article class="card">
  <a class="card-media" href="/produto/${p.slug}" tabindex="-1" aria-hidden="true">
    <img src="${img(p.image_url, 560, 460)}" alt="" width="560" height="460" loading="lazy">
    ${p.discount_percent > 0 && html`<span class="badge">-${p.discount_percent}%</span>`}
    ${p.available === 0 && html`<span class="badge badge-out">Esgotado</span>`}
  </a>
  <div class="card-body">
    <p class="card-cat">${p.category_name}</p>
    <h3><a href="/produto/${p.slug}">${productLabel(p)}</a></h3>
    ${SHOW_NAMES && html`<p class="card-desc">${p.short_description}</p>`}
    ${SHOW_PRICES && priceTag(p)}
    ${p.available === 0 ? html`<a class="btn btn-soft btn-block" href="/produto/${p.slug}">Ver detalhes</a>`
      : p.has_variants ? html`<a class="btn btn-outline btn-block" href="/produto/${p.slug}">${icon('palette')} Escolher a cor</a>`
        : html`<button class="btn btn-outline btn-block" type="button" data-add="${p.id}" aria-label="Adicionar ao carrinho: ${productLabel(p)}">${icon('shopping-cart')} Adicionar ao carrinho</button>`}
  </div></article>`;

export const cardSkeletons = (n) => Array.from({ length: n }, () => html`<div class="skeleton card-skeleton"></div>`);
