import { $, $$, html, icon, img, mount, on } from '../core.js';

/** "Até 45% OFF em móveis selecionados" vira um selo com o número em destaque. */
function promoBadge(text) {
  if (!text) return '';
  const m = text.match(/^(.*?)(\d{1,2})\s*%\s*(OFF)?\s*(.*)$/i);
  if (!m) return html`<div class="promo-badge plain"><span>${text}</span></div>`;
  return html`<div class="promo-badge"><span class="pre">${m[1].trim()}</span><span class="num">${m[2]}<sup>%</sup></span>${m[3] && html`<span class="off">OFF</span>`}${m[4] && html`<span class="tail">${m[4]}</span>`}</div>`;
}

export function carousel(root, banners) {
  if (!banners.length) { root.remove(); return; }
  const many = banners.length > 1;
  mount(root, html`<div class="slides">${banners.map((b, i) => html`<div class="slide" role="group" aria-roledescription="banner" aria-label="${i + 1} de ${banners.length}" ${i > 0 && html`inert`} data-active="${i === 0}">
      <img src="${img(b.image_url, 1900)}" srcset="${img(b.image_url, 800)} 800w, ${img(b.image_url, 1900)} 1900w" sizes="100vw" alt="" ${i === 0 ? html`fetchpriority="high"` : html`loading="lazy"`}>
      <div class="slide-text">${i === 0 ? html`<h1>${b.title}</h1>` : html`<h2>${b.title}</h2>`}${b.subtitle && html`<p>${b.subtitle}</p>`}
        ${b.button_label && html`<a class="btn btn-gold" href="${b.link_url}">${b.button_label} ${icon('arrow-right')}</a>`}</div>
      ${promoBadge(b.promo_text)}</div>`)}</div>
    ${many && html`<button class="slide-nav prev" type="button" aria-label="Banner anterior">${icon('chevron-left')}</button><button class="slide-nav next" type="button" aria-label="Próximo banner">${icon('chevron-right')}</button>
    <div class="dots">${banners.map((b, i) => html`<button type="button" data-go="${i}" aria-label="Ir para o banner ${i + 1}" aria-current="${i === 0}"></button>`)}</div>`}`);
  if (!many) return;

  const slides = $$('.slide', root);
  let current = 0;
  let timer;
  const go = (n) => {
    current = (n + slides.length) % slides.length;
    slides.forEach((s, i) => { s.dataset.active = i === current; s.inert = i !== current; });
    $$('[data-go]', root).forEach((d, i) => d.setAttribute('aria-current', i === current));
  };
  const stop = () => clearInterval(timer);
  const play = () => { stop(); if (!matchMedia('(prefers-reduced-motion: reduce)').matches && !document.hidden) timer = setInterval(() => go(current + 1), 6500); };
  $('.prev', root).onclick = () => { go(current - 1); play(); };
  $('.next', root).onclick = () => { go(current + 1); play(); };
  on(root, 'click', '[data-go]', (d) => { go(Number(d.dataset.go)); play(); });
  root.addEventListener('mouseenter', stop);
  root.addEventListener('mouseleave', play);
  root.addEventListener('focusin', stop);
  root.addEventListener('focusout', play);
  document.addEventListener('visibilitychange', play);
  let x = null;
  root.addEventListener('touchstart', (e) => { x = e.touches[0].clientX; stop(); }, { passive: true });
  root.addEventListener('touchend', (e) => { const d = e.changedTouches[0].clientX - x; if (Math.abs(d) > 45) go(current + (d < 0 ? 1 : -1)); play(); }, { passive: true });
  play();
}
