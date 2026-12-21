import { html, icon, img, money } from '../core.js';

export const priceTag = (p) => html`<p class="price tnum">${p.promo_price_cents && html`<s><span class="sr-only">De </span>${money(p.price_cents)}</s>`}<strong>${p.promo_price_cents && html`<span class="sr-only">por </span>`}${money(p.effective_price_cents)}</strong></p>`;

export const productCard = (p) => html`<article class="card">
  <a class="card-media" href="/produto/${p.slug}" tabindex="-1" aria-hidden="true">
    <img src="${img(p.image_url, 560, 460)}" alt="" width="560" height="460" loading="lazy">
    ${p.discount_percent > 0 && html`<span class="badge">-${p.discount_percent}%</span>`}
    ${p.available === 0 && html`<span class="badge badge-out">Esgotado</span>`}
  </a>
  <div class="card-body">
    <h3><a href="/produto/${p.slug}">${p.name}</a></h3>
    <p class="card-desc">${p.short_description}</p>
    ${priceTag(p)}
    ${p.available === 0 ? html`<a class="btn btn-soft btn-block" href="/produto/${p.slug}">Ver detalhes</a>`
      : p.has_variants ? html`<a class="btn btn-primary btn-block" href="/produto/${p.slug}">${icon('palette')} Escolher a cor</a>`
        : html`<button class="btn btn-primary btn-block" type="button" data-add="${p.id}" aria-label="Adicionar ${p.name} ao carrinho">${icon('shopping-cart')} Adicionar ao carrinho</button>`}
  </div></article>`;

export const cardSkeletons = (n) => Array.from({ length: n }, () => html`<div class="skeleton card-skeleton"></div>`);
