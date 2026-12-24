// Вкладка «Главная»: избранные кадры и их порядок
import { escapeHtml, imageUrl } from '../lib.js';
import { moveHome, removeFromHome } from './ops.js';
import { photoName } from './photos.js';
import { store } from './store.js';
import { $, listView } from './ui.js';

const TOO_MANY = 20;
const list = $('#homeGrid');

const draw = listView(list, p => `
  <article class="fav" data-id="${escapeHtml(p.id)}">
    <span class="shot__img"><img src="${escapeHtml(imageUrl(p.url, 's'))}" alt="" loading="lazy" decoding="async"></span>
    <span class="shot__name">${escapeHtml(p.name)}</span>
    <div class="fav__acts">
      <button type="button" class="btn btn-outline btn-icon" data-step="-1" aria-label="Раньше">↑</button>
      <button type="button" class="btn btn-outline btn-icon" data-step="1" aria-label="Позже">↓</button>
      <button type="button" class="btn btn-outline" data-off>Убрать</button>
    </div>
  </article>`);

store.onChange(({ site, photos }) => {
  const home = (site?.home ?? []).map(id => photos?.[id]).filter(Boolean);
  draw(home.map(p => ({ id: p.id, url: p.url, name: photoName(p) })));
  $('#homeHint').hidden = home.length <= TOO_MANY;
  $('#homeEmpty').hidden = home.length > 0;
});

list.addEventListener('click', e => {
  const button = e.target.closest('button'), id = e.target.closest('.fav')?.dataset.id;
  if (!button) return;
  if (button.dataset.step) store.act(s => moveHome(s, id, Number(button.dataset.step)));
  else store.act(s => removeFromHome(s, [id]), 'Убрано с главной');
});
