// Вкладка «Главная»: избранные кадры и их порядок
import { escapeHtml, imageUrl } from '../lib.js';
import { addToHome, moveHome, moveHomeTo, removeFromHome } from './ops.js';
import { openPhoto, photoName } from './photos.js';
import { choosePhotos } from './picker.js';
import { store } from './store.js';
import { $, icon, listView, sortable } from './ui.js';

const TOO_MANY = 20;
const list = $('#homeGrid');

const draw = listView(list, p => `
  <article class="fav" data-id="${escapeHtml(p.id)}" draggable="true">
    <button type="button" class="shot__open">
      <span class="mat"><img src="${escapeHtml(imageUrl(p.url, 's'))}" alt="" loading="lazy" decoding="async" draggable="false"></span>
      <span class="shot__name">${escapeHtml(p.name)}</span>
    </button>
    <div class="fav__acts">
      <span class="fav__num" aria-hidden="true"></span>
      <button type="button" class="ib" data-step="-1" aria-label="Раньше">${icon('left')}</button>
      <button type="button" class="ib" data-step="1" aria-label="Позже">${icon('right')}</button>
      <button type="button" class="ib" data-off aria-label="Убрать с главной" title="Убрать с главной">${icon('x')}</button>
    </div>
  </article>`);

store.onChange(({ site, photos }) => {
  const home = (site?.home ?? []).map(id => photos?.[id]).filter(Boolean);
  draw(home.map(p => ({ id: p.id, url: p.url, name: photoName(p) })));
  $('#homeAbout').hidden = !home.length;
  $('#homeHint').hidden = home.length <= TOO_MANY;
  $('#homeEmpty').hidden = home.length > 0;
});

list.addEventListener('click', e => {
  const button = e.target.closest('button'), id = e.target.closest('.fav')?.dataset.id;
  if (!button) return;
  if (button.dataset.step) store.act(s => moveHome(s, id, Number(button.dataset.step)));
  else if (button.hasAttribute('data-off')) store.act(s => removeFromHome(s, [id]), 'Убрано с главной');
  else openPhoto(id);
});
sortable(list, '.fav', (id, before) => store.act(s => moveHomeTo(s, id, before)));

$('#homeAdd').addEventListener('click', async () => {
  const home = new Set(store.state.site?.home ?? []);
  const photos = await choosePhotos({ title: 'Добавить на главную', hint: 'Если фото ещё нет на сайте, оно появится и в галерее', skip: p => home.has(p.id) });
  if (photos.length) store.act(s => addToHome(s, photos.map(p => p.id)), 'На главной');
});
