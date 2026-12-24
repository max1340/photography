// Галерея и разделы: все фото ровными рядами, новые сверху
import { db } from './data.js';
import { escapeHtml, groupByYear, imageUrl, menuSections, pickText, showYears, sortPhotos, splitRows } from './lib.js';
import { altOf, ICON, lang, run, setTitle, showPhotos, startPage, ui } from './site.js';

const HEIGHTS = [84, 150, 250, 400];
let photos = [], groups = [], size = 2, laidWidth = 0;
const $ = s => document.querySelector(s);

run(async main => {
  const wanted = new URLSearchParams(location.search).get('s') ?? '';
  const [site, all] = await Promise.all([startPage({ page: 'gallery', section: wanted }), db.getPhotos()]);
  const section = menuSections(site).find(s => s.id === wanted), name = pickText(section, lang) || ui('gallery');
  photos = sortPhotos(section ? all.filter(p => p.sections?.[section.id]) : all);
  setTitle(name);
  if (!photos.length) {
    main.innerHTML = `<p class="note">${ui('noPhotos')}</p>`;
    return;
  }
  groups = showYears(photos) ? groupByYear(photos) : [{ year: '', items: photos }];
  size = photos.length > 200 ? 1 : 2;   // чем больше архив, тем мельче сетка сначала
  const years = groups.length > 1;
  main.innerHTML = `<h1 class="sr">${escapeHtml(name)}</h1>
    <div class="bar"><p>${photos.length} ${ui('photos')}</p>
      <div class="size"><button type="button" data-size="-1" aria-label="${ui('smaller')}">${ICON.minus}</button><button type="button" data-size="1" aria-label="${ui('larger')}">${ICON.plus}</button></div></div>
    <div class="gal${years ? ' dated' : ''}">
      ${years ? `<nav class="years" aria-label="${ui('years')}">${groups.map(g => `<button type="button" data-year="${g.year}">${g.year}</button>`).join('')}</nav>` : ''}
      <div class="secs">${groups.map(g => `<section class="sec" id="y${g.year}">${years ? `<h2>${g.year}</h2>` : ''}<div></div></section>`).join('')}</div>
    </div>`;
  layout();
  new ResizeObserver(() => { if ($('.secs').clientWidth !== laidWidth) keepPlace(layout); }).observe($('.secs'));
  showPhotos(photos);
});

function layout() {
  const width = laidWidth = $('.secs').clientWidth, narrow = width < 620, gap = narrow ? 5 : 8, target = HEIGHTS[size] * (narrow ? .62 : 1);
  const sharp = Math.min(devicePixelRatio, 2);
  let first = 0;
  groups.forEach(({ items }, n) => {
    const ratios = items.map(p => p.w / p.h);
    const tile = (p, i, h) => {
      const w = h * ratios[i], at = first + i;
      return `<a href="#p=${encodeURIComponent(p.id)}" data-i="${at}" style="width:${w.toFixed(2)}px;height:${h.toFixed(2)}px"><img
        src="${escapeHtml(imageUrl(p.url, Math.max(w, h) * sharp > 800 ? 'm' : 's'))}" alt="${altOf(p)}"${at > 40 ? ' loading="lazy"' : ''}></a>`;
    };
    $('.secs').children[n].lastElementChild.innerHTML = splitRows(ratios, width, target, gap).map(([from, to]) => {
      const sum = ratios.slice(from, to).reduce((s, r) => s + r, 0), h = Math.min(target * 1.7, (width - gap * (to - from - 1)) / sum);
      return `<div class="row">${items.slice(from, to).map((p, i) => tile(p, from + i, h)).join('')}</div>`;
    }).join('');
    first += items.length;
  });
  $('[data-size="-1"]').disabled = size === 0;
  $('[data-size="1"]').disabled = size === HEIGHTS.length - 1;
  markYear();
}

// После смены размера на экране остаётся то же фото, на которое смотрели
function keepPlace(change) {
  const top = el => el.getBoundingClientRect().top, seen = scrollY > 0 && [...document.querySelectorAll('.gal a')].find(a => top(a) > 0);
  const before = seen && top(seen), at = seen && seen.dataset.i;
  change();
  if (seen) scrollBy({ top: top($(`.gal a[data-i="${at}"]`)) - before, behavior: 'instant' });
}

function markYear() {
  const nav = $('.years');
  if (!nav) return;
  const sections = [...$('.secs').children];
  let now = 0;
  sections.forEach((s, i) => { if (s.getBoundingClientRect().top < innerHeight * .35) now = i; });
  [...nav.children].forEach((b, i) => b.setAttribute('aria-current', i === now));
}
addEventListener('scroll', markYear, { passive: true });

document.addEventListener('click', e => {
  const button = e.target.closest('[data-size], [data-year]');
  if (button?.dataset.size) {
    size += Number(button.dataset.size);
    keepPlace(layout);
  } else if (button) document.getElementById('y' + button.dataset.year).scrollIntoView();
});
