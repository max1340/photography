// Окно «Выбрать фото»: для главной и для записей журнала
import { escapeHtml, imageUrl } from '../lib.js';
import { allPhotos, matches, photoName } from './photos.js';
import { store } from './store.js';
import { $, bindDialog, icon, listView, openWindow } from './ui.js';

const dialog = $('#pickerDialog'), grid = $('#pickerGrid'), search = $('#pickerSearch'), done = $('#pickerDone');
const chosen = new Set();   // порядок выбора станет порядком фото
let offered = [], finish = () => {};
bindDialog(dialog);

const draw = listView(grid, p => `
  <button type="button" class="picker-tile" data-id="${escapeHtml(p.id)}" aria-pressed="false">
    <span class="mat"><img src="${escapeHtml(imageUrl(p.url, 's'))}" alt="" loading="lazy" decoding="async"></span>
    <span class="check">${icon('check')}</span>
    <span class="shot__name">${escapeHtml(p.name)}</span>
  </button>`);

function render() {
  const list = offered.filter(p => matches(p, search.value));
  draw(list.map(p => ({ id: p.id, url: p.url, name: photoName(p) })));
  $('#pickerEmpty').hidden = list.length > 0;
  $('#pickerEmpty').textContent = offered.length ? 'Ничего не нашлось' : 'Выбирать пока не из чего';
  renderChosen();
}
function renderChosen() {
  for (const tile of grid.children) tile.setAttribute('aria-pressed', chosen.has(tile.dataset.id));
  done.disabled = !chosen.size;
  done.textContent = chosen.size ? `Добавить ${chosen.size} фото` : 'Добавить';
}

// Ответ: выбранные фото по порядку. Пустой список, если окно закрыли. skip(photo): не предлагать
export function choosePhotos({ title, hint = '', skip = () => false }) {
  $('#pickerTitle').textContent = title;
  $('#pickerHint').textContent = hint;
  chosen.clear();
  search.value = '';
  offered = allPhotos(store.state).filter(p => !skip(p));
  render();
  openWindow(dialog);
  $('.win__body', dialog).scrollTop = 0;
  return new Promise(resolve => { finish = resolve; });
}

search.addEventListener('input', render);
grid.addEventListener('click', e => {
  const id = e.target.closest('.picker-tile')?.dataset.id;
  if (!id) return;
  if (!chosen.delete(id)) chosen.add(id);
  renderChosen();
});
done.addEventListener('click', () => {
  finish([...chosen].map(id => offered.find(p => p.id === id)));
  dialog.close();
});
dialog.addEventListener('close', () => finish([]));
