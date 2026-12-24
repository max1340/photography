// Главная: избранные кадры крупно и переход в галерею
import { db } from './data.js';
import { escapeHtml, hangHome, imageSet, imageUrl } from './lib.js';
import { altOf, run, showPhotos, startPage, ui } from './site.js';

// Какую часть ширины экрана занимает каждый снимок пары, чтобы браузер выбрал подходящий размер
const WIDE = { LP0: [75, 25], LP1: [67, 25], PL0: [34, 50], PL1: [34, 58], PP0: [34, 34], PP1: [34, 34], L: [84], P: [34] };

function photo(p, i, vw) {
  const tall = p.w <= p.h, first = i === 0 ? ' fetchpriority="high"' : i > 1 ? ' loading="lazy"' : '';
  return `<a class="${tall ? 'p' : 'l'}" href="#p=${encodeURIComponent(p.id)}" data-i="${i}"><img alt="${altOf(p)}" width="${Number(p.w)}" height="${Number(p.h)}"
    sizes="(max-width: 700px) ${tall ? 75 : 100}vw, ${vw}vw" srcset="${escapeHtml(imageSet(p))}"${first}></a>`;
}

run(async main => {
  const site = await startPage({ page: 'home' });
  const [photos, latest] = await Promise.all([db.getHomePhotos(site), db.getLatest(36)]);
  if (!showPhotos(photos)) return location.replace('gallery.html' + location.hash);
  if (!photos.length && !latest.length) {
    main.innerHTML = `<p class="note">${ui('noPhotos')}</p>`;
    return;
  }
  const groups = hangHome(photos.map(p => p.w / p.h)), rest = latest.filter(p => !photos.some(h => h.id === p.id)).slice(0, 22);
  main.innerHTML = `<h1 class="sr">M.Photo</h1>
    <div class="hang">${groups.map(({ kind, from, to }) =>
      `<div class="pair ${kind}">${photos.slice(from, to).map((p, i) => photo(p, from + i, WIDE[kind][i])).join('')}</div>`).join('')}</div>
    <a class="all" href="gallery.html"><b>${ui('all')} <span>${Number(site.counts?.all) || ''}</span></b>
      <span class="thumbs">${rest.map(p => `<img src="${escapeHtml(imageUrl(p.url, 's'))}" alt="" width="${Number(p.w)}" height="${Number(p.h)}" loading="lazy">`).join('')}</span></a>`;
});
