// Общее для страниц витрины: язык, шапка, просмотр фото, «Обо мне», сообщение о сбое
import { db } from './data.js';
import { escapeHtml, imageSet, imageUrl, instagramName, menuSections, pickText, renderMarkup } from './lib.js';

const UI = {
  gallery: ['Галерея', 'Gallery'], journal: ['Журнал', 'Journal'], about: ['Обо мне', 'About'],
  all: ['Вся галерея', 'Full gallery'], photos: ['фото', 'photos'], photo: ['Фотография', 'Photograph'],
  smaller: ['Мельче', 'Smaller'], larger: ['Крупнее', 'Larger'], close: ['Закрыть', 'Close'],
  prev: ['Предыдущее фото', 'Previous photo'], next: ['Следующее фото', 'Next photo'],
  otherLang: ['English version', 'Русская версия'], menu: ['Фотографии', 'Photographs'], more: ['Ещё', 'More'], years: ['Годы', 'Years'],
  noPhotos: ['Фотографий пока нет', 'No photographs yet'], noPosts: ['Записей пока нет', 'No entries yet'],
  failPhotos: ['Не получилось загрузить фотографии', 'The photographs did not load'],
  failPosts: ['Не получилось загрузить записи', 'The journal did not load'], retry: ['Обновить', 'Try again']
};
const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
export const ICON = {
  close: icon('M4 4l16 16M20 4L4 20'), prev: icon('M15 4l-8 8 8 8'), next: icon('M9 4l8 8-8 8'),
  minus: icon('M5 12h14'), plus: icon('M5 12h14M12 5v14')
};

/* ---------- язык ---------- */
function savedLang() { try { return localStorage.getItem('site_lang'); } catch { return null; } }
export const lang = savedLang() === 'en' ? 'en' : 'ru';
document.documentElement.lang = lang;
export const ui = key => UI[key][lang === 'en' ? 1 : 0];
export const altOf = photo => escapeHtml(pickText(photo.title, lang) || pickText(photo.place, lang) || ui('photo'));
export const setTitle = text => { document.title = text ? `${text}, M.Photo` : 'M.Photo'; };

/* ---------- шапка ---------- */
const $ = s => document.querySelector(s);
let site = null;

function drawHeader(page, section) {
  const sections = menuSections(site).filter(s => pickText(s, lang)), current = sections.some(s => s.id === section) ? section : page;
  const link = (id, href, label) => `<a href="${href}"${id === current ? ' aria-current="page"' : ''}>${escapeHtml(label)}</a>`;
  $('.top').innerHTML = `<a class="logo" href="./">M.Photo</a>
    <nav aria-label="${ui('menu')}">${link('gallery', 'gallery.html', ui('gallery'))}${sections.map(s =>
      link(s.id, `gallery.html?s=${encodeURIComponent(s.id)}`, pickText(s, lang))).join('')}</nav>
    <nav class="more" aria-label="${ui('more')}">${site?.journal ? link('journal', 'journal.html', ui('journal')) : ''}${site ? `<button type="button" data-about>${ui('about')}</button>` : ''}
      <button type="button" data-lang aria-label="${ui('otherLang')}">${lang === 'en' ? 'RU' : 'EN'}</button></nav>`;
}

export async function startPage({ page, section = '' }) {
  drawHeader(page, section);
  setTitle(page === 'home' ? '' : ui(page));
  site = await db.getSite();
  drawHeader(page, section);
  return site;
}

/* ---------- загрузка страницы и сбои ---------- */
export function showError(el, message, retry) {
  el.innerHTML = `<div class="note" role="alert">${message}<button type="button">${ui('retry')}</button></div>`;
  el.querySelector('button').onclick = retry;
}
export async function run(draw, failText = ui('failPhotos')) {
  const main = $('main');
  main.setAttribute('aria-busy', 'true');
  try { await draw(main); } catch (e) {
    console.error(e);
    showError(main, failText, () => run(draw, failText));
  }
  main.removeAttribute('aria-busy');
}

/* ---------- просмотр фото ---------- */
function addDialog(name) {
  const el = document.createElement('dialog');
  el.className = name;
  el.tabIndex = -1;
  document.body.append(el);
  return el;
}
const lb = addDialog('lb'), info = addDialog('info');
const closeButton = () => `<button type="button" class="x" aria-label="${ui('close')}">${ICON.close}</button>`;
let list = [], at = 0;

// У каждого фото свой адрес: #p=номер. «Назад» закрывает просмотр
const hashOf = photo => '#p=' + encodeURIComponent(photo.id);
const indexFromAddress = () => list.findIndex(p => hashOf(p) === location.hash);

// Фото, которые сейчас на странице. Возвращает false, если адрес просит фото, которого здесь нет
export function showPhotos(photos) {
  list = photos;
  if (!location.hash.startsWith('#p=')) return true;
  if (indexFromAddress() < 0) return false;
  openPhoto(list, indexFromAddress());
  return true;
}

export function openPhoto(photos, index) {
  list = photos;
  if (!lb.open) {
    lb.innerHTML = `${closeButton()}<div class="stage"></div><div class="cap"><div aria-live="polite"></div><div class="num"></div></div>
      <button type="button" class="nav prev" aria-label="${ui('prev')}">${ICON.prev}</button><button type="button" class="nav next" aria-label="${ui('next')}">${ICON.next}</button>`;
  }
  draw(index);
  if (hashOf(list[at]) !== location.hash) history.pushState({ photo: true }, '', hashOf(list[at]));
  if (!lb.open) { lb.showModal(); lb.focus(); }   // фокус на самом окне, а не на крестике
}

const sizesOf = p => `min(100vw, calc((100vh - 136px) * ${(p.w / p.h).toFixed(3)}))`;
function draw(index) {
  at = (index + list.length) % list.length;
  const p = list[at], line = field => escapeHtml(pickText(p[field], lang));
  // Пока грузится крупное фото, на его месте видна миниатюра
  lb.querySelector('.stage').innerHTML = `<img alt="${altOf(p)}" sizes="${sizesOf(p)}" srcset="${escapeHtml(imageSet(p))}"
    style="--r:${p.w / p.h};max-width:${Number(p.w)}px;background-image:url(&quot;${escapeHtml(encodeURI(imageUrl(p.url, 's')))}&quot;)">`;
  lb.querySelector('.cap div').innerHTML = `${line('title')}<span>${line('place')}</span><span>${line('text')}</span>`;
  lb.querySelector('.num').textContent = `${at + 1} / ${list.length}`;
  const after = list[(at + 1) % list.length], next = new Image();
  next.sizes = sizesOf(after);
  next.srcset = imageSet(after);
}
function step(n) {
  draw(at + n);
  history.replaceState(history.state, '', hashOf(list[at]));
}

lb.addEventListener('click', e => {
  if (e.target.closest('.x')) lb.close();
  else if (e.target.closest('.prev')) step(-1);
  else if (e.target.closest('.next')) step(1);
});
lb.addEventListener('keydown', e => {
  if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'ArrowRight') step(1);
  if (e.key === 'ArrowLeft') step(-1);
});
let touch = null;
lb.addEventListener('pointerdown', e => { touch = e.isPrimary && e.target.closest('.stage') && (visualViewport?.scale ?? 1) < 1.05 ? e.clientX : null; });
lb.addEventListener('pointerup', e => {
  if (touch !== null && e.isPrimary && Math.abs(e.clientX - touch) > 50) step(e.clientX < touch ? 1 : -1);
  touch = null;
});
lb.addEventListener('close', () => {
  if (!location.hash.startsWith('#p=')) return;
  if (history.state?.photo) history.back();
  else history.replaceState(null, '', location.pathname + location.search);
});
addEventListener('popstate', () => {
  const index = indexFromAddress();
  if (index >= 0) openPhoto(list, index);
  else if (lb.open) lb.close();
});

/* ---------- «Обо мне» ---------- */
function openAbout() {
  const { about, contacts = {} } = site, insta = instagramName(contacts.instagram), email = String(contacts.email ?? '').trim();
  const lines = [
    escapeHtml(pickText(contacts.place, lang)),
    insta && `<a href="https://www.instagram.com/${insta}/" target="_blank" rel="noopener">@${insta}</a>`,
    email && `<a href="mailto:${escapeHtml(encodeURI(email))}">${escapeHtml(email)}</a>`
  ].filter(Boolean);
  info.innerHTML = `${closeButton()}<h2>${ui('about')}</h2>${renderMarkup(pickText(about, lang))}${lines.length ? `<p>${lines.join('<br>')}</p>` : ''}`;
  info.showModal();
  info.focus();
}
info.addEventListener('click', e => { if (e.target === info || e.target.closest('.x')) info.close(); });

/* ---------- клики ---------- */
document.addEventListener('click', e => {
  if (e.target.closest('[data-about]')) openAbout();
  else if (e.target.closest('[data-lang]')) {
    try { localStorage.setItem('site_lang', lang === 'en' ? 'ru' : 'en'); } catch { return; }
    location.reload();
  } else {
    // Обычный клик открывает просмотр, а «открыть в новой вкладке» работает как у любой ссылки
    const tile = e.target.closest('main a[data-i]');
    if (!tile || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    openPhoto(list, Number(tile.dataset.i));
  }
});
