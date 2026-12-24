// Вкладка «Фото»: загрузка, выделение, действия с выделенными и окно одного фото
import { dayOf, escapeHtml, imageUrl, pickText, sortPhotos } from '../lib.js';
import * as ops from './ops.js';
import { store } from './store.js';
import { $, $$, ask, bindDialog, fieldError, icon, listView, openWindow, toast } from './ui.js';
import { uploadFiles } from './upload.js';

export const photoName = p => pickText(p.title, 'ru') || p.name || 'Без названия';
export const allPhotos = state => sortPhotos([...Object.values(state.photos ?? {}), ...Object.values(state.hidden ?? {})]);
export const matches = (p, query) => [p.name, p.title?.ru, p.title?.en].join(' ').toLowerCase().includes(query.trim().toLowerCase());

const grid = $('#photoGrid'), bar = $('#photoBar'), filterBar = $('#photoFilters');
const picked = new Set();   // порядок выделения станет порядком на главной
let filter = 'all', query = '', visible = [], anchor = null;

const sections = () => store.state.site?.sections ?? [];
const homeIds = () => store.state.site?.home ?? [];
const find = id => store.state.photos?.[id] ?? store.state.hidden?.[id];

/* ---------- список ---------- */
function filters() {
  const { photos = {} } = store.state, all = allPhotos(store.state);
  return [
    { id: 'all', label: 'Все', list: all },
    { id: 'on', label: 'На сайте', list: all.filter(p => photos[p.id]) },
    { id: 'off', label: 'Не на сайте', list: all.filter(p => !photos[p.id]) },
    { id: 'home', label: 'На главной', list: homeIds().map(id => photos[id]).filter(Boolean) },
    ...sections().map(s => ({ id: `section:${s.id}`, label: s.ru, list: all.filter(p => p.sections?.[s.id]) }))
  ];
}

const drawGrid = listView(grid, p => `
  <article class="shot" data-id="${escapeHtml(p.id)}">
    <button type="button" class="shot__open">
      <span class="mat"><img src="${escapeHtml(imageUrl(p.url, 's'))}" alt="" loading="lazy" decoding="async" draggable="false"></span>
      <span class="shot__name">${escapeHtml(p.name)}</span>
      <span class="shot__marks">${escapeHtml(p.marks)}</span>
    </button>
    <button type="button" class="shot__pick" aria-pressed="false" aria-label="Выделить ${escapeHtml(p.name)}"><span class="check">${icon('check')}</span></button>
  </article>`);

function render() {
  const { photos = {} } = store.state, onHome = new Set(homeIds()), list = filters();
  const current = list.find(f => f.id === filter) ?? list[0];
  filter = current.id;

  const focused = document.activeElement?.dataset?.filter;
  filterBar.innerHTML = list.map(f => `<button type="button" data-filter="${escapeHtml(f.id)}" aria-pressed="${f === current}">${escapeHtml(f.label)} <b>${f.list.length}</b></button>`).join('');
  if (focused) $$('button', filterBar).find(b => b.dataset.filter === focused)?.focus();

  visible = current.list.filter(p => matches(p, query));
  drawGrid(visible.map(p => ({
    id: p.id, url: p.url, name: photoName(p),
    marks: [!photos[p.id] && 'Не на сайте', onHome.has(p.id) && 'На главной', ...sections().filter(s => p.sections?.[s.id]).map(s => s.ru)].filter(Boolean).join(', ')
  })));
  const note = $('#photoEmpty');
  note.hidden = visible.length > 0;
  note.textContent = !list[0].list.length ? 'Фото пока нет. Нажмите «Загрузить фото»' : query ? 'Ничего не нашлось' : 'Здесь пока пусто';

  // То, чего не видно, не остаётся выделенным: иначе его легко случайно удалить
  const seen = new Set(visible.map(p => p.id));
  for (const id of picked) if (!seen.has(id)) picked.delete(id);
  renderPicked();
}

function renderPicked() {
  for (const el of grid.children) $('.shot__pick', el).setAttribute('aria-pressed', picked.has(el.dataset.id));
  grid.classList.toggle('is-picking', picked.size > 0);
  const { photos = {} } = store.state, ids = [...picked], onSite = ids.filter(id => photos[id]).length, home = new Set(homeIds());
  bar.hidden = !ids.length;
  document.body.classList.toggle('has-bar', !bar.hidden);
  $('#photoCount').textContent = `Выбрано ${ids.length}`;
  // Видны только те действия, от которых что-то изменится
  $('[data-act="publish"]').hidden = onSite === ids.length;
  $('[data-act="unpublish"]').hidden = !onSite;
  $('[data-act="home"]').hidden = ids.every(id => home.has(id));
}

function toggle(id, range) {
  const order = visible.map(p => p.id), from = order.indexOf(anchor), to = order.indexOf(id);
  if (range && from >= 0) for (const i of order.slice(Math.min(from, to), Math.max(from, to) + 1)) picked.add(i);
  else if (!picked.delete(id)) picked.add(id);
  anchor = id;
  renderPicked();
}
// Квадратик выделяет, само фото открывается. Когда что-то уже выделено, клик по фото тоже выделяет
grid.addEventListener('click', e => {
  const id = e.target.closest('.shot')?.dataset.id, button = e.target.closest('button');
  if (!button) return;
  if (button.className === 'shot__pick' || picked.size || e.shiftKey || e.ctrlKey || e.metaKey) toggle(id, e.shiftKey);
  else openPhoto(id);
});
filterBar.addEventListener('click', e => {
  const chosen = e.target.closest('[data-filter]')?.dataset.filter;
  if (chosen) { filter = chosen; render(); }
});
$('#photoSearch').addEventListener('input', e => { query = e.target.value; render(); });

/* ---------- действия с выделенными ---------- */
async function remove(ids) {
  const posts = ops.postsUsing(store.state, ids).map(title => `«${title}»`).join(', ');
  if (posts && !await ask({
    title: ids.length > 1 ? `Удалить ${ids.length} фото?` : 'Удалить фото?',
    text: `Стоит в журнале: ${posts}. В записи фото останется, а из галереи пропадёт`, yes: 'Удалить'
  })) return false;
  return store.act(s => ops.removePhotos(s, ids), 'Удалено');
}

const actions = {
  publish: ids => store.act(s => ops.publish(s, ids), 'На сайте'),
  unpublish: ids => store.act(s => ops.unpublish(s, ids), 'Снято с сайта'),
  home: ids => store.act(s => ops.addToHome(s, ids), 'На главной', 'Уже на главной'),
  year: openYear,
  delete: remove,
  reset() { picked.clear(); renderPicked(); }
};
bar.addEventListener('click', e => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act) actions[act]([...picked]);
});

/* ---------- «В раздел» ---------- */
const sectionMenu = $('#sectionMenu'), sectionButton = $('#sectionBtn');
sectionMenu.addEventListener('beforetoggle', e => {
  if (e.newState !== 'open') return;
  const ids = [...picked].filter(find);
  sectionMenu.innerHTML = sections().map(s => {
    const inside = ids.filter(id => find(id).sections?.[s.id]).length, state = inside === ids.length ? 'true' : inside ? 'mixed' : 'false';
    return `<button type="button" role="menuitemcheckbox" aria-checked="${state}" data-section="${escapeHtml(s.id)}"><span class="check">${icon(state === 'mixed' ? 'minus' : 'check')}</span>${escapeHtml(s.ru)}</button>`;
  }).join('') || '<button type="button" role="menuitem" data-tab="menu">Разделов нет, создать</button>';
});
sectionMenu.addEventListener('toggle', e => {
  sectionButton.setAttribute('aria-expanded', e.newState === 'open');
  if (e.newState === 'open') $('button', sectionMenu).focus();
});
// Меню встаёт над чёрной полосой напротив своей кнопки и не вылезает за край экрана
sectionButton.addEventListener('click', () => {
  sectionMenu.togglePopover();
  if (!sectionMenu.matches(':popover-open')) return;
  const r = sectionButton.getBoundingClientRect();
  sectionMenu.style.bottom = `${innerHeight - bar.getBoundingClientRect().top + 8}px`;
  sectionMenu.style.left = `${Math.max(12, Math.min(r.left, document.documentElement.clientWidth - sectionMenu.offsetWidth - 12))}px`;
});
sectionMenu.addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  sectionMenu.hidePopover();
  const section = sections().find(s => s.id === button.dataset.section), ids = [...picked];
  if (!section) return;
  const on = button.getAttribute('aria-checked') !== 'true';
  store.act(s => ops.toggleSection(s, ids, section.id, on), on ? `В разделе «${section.ru}»` : `Убрано из раздела «${section.ru}»`);
});

/* ---------- «Год съёмки» ---------- */
const yearDialog = $('#yearDialog'), yearForm = $('#yearForm'), yearField = yearForm.elements.namedItem('year');
let yearFor = [];
bindDialog(yearDialog);

function openYear(ids) {
  yearFor = ids;
  fieldError(yearField, '');
  yearField.value = new Date(find(ids[0]).date).getUTCFullYear();
  $('#yearHint').textContent = `Для ${ids.length} фото. День и месяц останутся прежними`;
  openWindow(yearDialog, yearField);
  yearField.select();
}
yearForm.addEventListener('submit', async e => {
  e.preventDefault();
  const text = yearField.value.trim(), year = Number(text), last = new Date().getFullYear(), ids = yearFor;
  if (!/^\d{4}$/.test(text)) { fieldError(yearField, 'Нужны четыре цифры, например 2024'); return; }
  if (year < 1900 || year > last) { fieldError(yearField, `Год может быть от 1900 до ${last}`); return; }
  if (await store.act(s => ops.setYear(s, ids, year), `Год съёмки ${year}`)) yearDialog.close();
});

/* ---------- окно одного фото ---------- */
const dialog = $('#photoDialog'), form = $('#photoForm'), field = name => form.elements.namedItem(name);
const TEXTS = ['title', 'place', 'text'];
let editing, dirty = false;
bindDialog(dialog, { unsaved: () => dirty, forget: () => { dirty = false; }, text: 'Правки в этом фото пропадут' });

export function openPhoto(id) {
  const photo = find(id);
  if (!photo) return;
  editing = id;
  for (const key of TEXTS) for (const lang of ['ru', 'en']) field(`${key}_${lang}`).value = photo[key]?.[lang] ?? '';
  field('day').value = dayOf(photo.date);
  fieldError(field('day'), '');
  field('on').checked = Boolean(store.state.photos?.[id]);
  field('home').checked = homeIds().includes(id);
  $('#photoSections').innerHTML = sections().map(s =>
    `<label class="tick"><input type="checkbox" name="section" value="${escapeHtml(s.id)}"${photo.sections?.[s.id] ? ' checked' : ''}> ${escapeHtml(s.ru)}</label>`).join('');
  const preview = $('#photoPreview');
  preview.src = imageUrl(photo.url, 'm');
  preview.width = photo.w;
  preview.height = photo.h;
  $('#photoFile').textContent = [photo.name, `${photo.w} × ${photo.h}`].filter(Boolean).join(', ');
  dirty = false;
  openWindow(dialog);
  $('.win__body', dialog).scrollTop = $('.photo-win__fields').scrollTop = 0;
}

form.addEventListener('input', e => {
  dirty = true;
  // На главной бывает только то, что есть на сайте
  if (e.target.name === 'home' && e.target.checked) field('on').checked = true;
  if (e.target.name === 'on' && !e.target.checked) field('home').checked = false;
});
form.addEventListener('submit', async e => {
  e.preventDefault();
  if (!field('day').value) { fieldError(field('day'), 'Нужна дата съёмки'); return; }
  const id = editing, on = field('on').checked, home = field('home').checked;
  const values = { day: field('day').value, sections: $$('[name="section"]:checked', form).map(i => i.value) };
  for (const key of TEXTS) values[key] = { ru: field(`${key}_ru`).value, en: field(`${key}_en`).value };
  const saved = await store.act(s => {
    const photo = s.photos?.[id] ?? s.hidden?.[id];
    if (!photo) return {};
    return ops.chain(s,
      now => ops.savePhoto(now, ops.editPhoto(photo, values)),
      now => (on ? ops.publish : ops.unpublish)(now, [id]),
      now => (home ? ops.addToHome : ops.removeFromHome)(now, [id]));
  }, 'Сохранено', 'Этого фото уже нет');
  if (saved) { dirty = false; dialog.close(); }
});
$('#photoDelete').addEventListener('click', async () => {
  if (await remove([editing])) { dirty = false; dialog.close(); }
});

/* ---------- загрузка ---------- */
const input = $('#uploadInput'), progress = $('#uploadProgress'), line = $('#uploadLine'), report = $('#uploadReport');
const waiting = [];   // файлы, добавленные во время загрузки, ждут здесь
let uploading = false, total = 0, done = 0;
function tell() {
  progress.textContent = total ? `Загружено ${done} из ${total}` : '';
  line.hidden = !total;
  line.max = total || 1;
  line.value = done;
}

async function upload(files) {
  if (!files.length) return;
  waiting.push(...files);
  total += files.length;
  tell();
  if (uploading) return;
  uploading = true;
  report.hidden = true;
  const added = [], failed = [];
  while (waiting.length) await uploadFiles(waiting.splice(0), {
    send: store.upload,
    async onDone(result) {
      // Каждое фото записывается сразу: если закрыть страницу на середине, готовые не пропадут
      if (!result.photo) failed.push(result);
      else if (await store.act(s => ops.addHidden(s, [result.photo]), null, null, { quiet: true })) added.push(result.photo.id);
      else failed.push({ name: result.photo.name, reason: 'Не записалось, загрузите ещё раз' });
      done++;
      tell();
    }
  });
  uploading = false;
  total = done = 0;
  tell();
  report.hidden = !failed.length;
  $('#uploadFailed').innerHTML = failed.map(f => `<li><b>${escapeHtml(f.name)}</b> ${escapeHtml(f.reason)}</li>`).join('');
  if (!added.length) { toast('Ничего не загрузилось'); return; }
  filter = 'all';
  query = $('#photoSearch').value = '';
  picked.clear();
  for (const id of added) picked.add(id);
  render();
  toast(`Загружено ${added.length}`);
}
input.addEventListener('change', () => { const files = [...input.files]; input.value = ''; upload(files); });
$('#uploadHide').addEventListener('click', () => { report.hidden = true; });
addEventListener('beforeunload', e => { if (uploading) e.preventDefault(); });

// Файлы можно бросить на страницу где угодно. Картинки самой страницы за файлы не считаются
const dropNote = $('#dropNote');
let ownDrag = false;
const ready = () => $('#dashboard').dataset.state === 'ready' && !$('#dashboard').hidden && !$('dialog[open]');
const withFiles = e => !ownDrag && e.dataTransfer?.types.includes('Files');
document.addEventListener('dragstart', () => { ownDrag = true; });
document.addEventListener('dragend', () => { ownDrag = false; });
for (const type of ['dragenter', 'dragover']) document.addEventListener(type, e => {
  if (!withFiles(e)) return;
  e.preventDefault();   // без этого браузер открыл бы файл вместо админки
  e.dataTransfer.dropEffect = ready() ? 'copy' : 'none';
  dropNote.hidden = !ready();
});
document.addEventListener('dragleave', e => { if (!e.relatedTarget) dropNote.hidden = true; });
document.addEventListener('drop', e => {
  if (!withFiles(e)) return;
  e.preventDefault();
  dropNote.hidden = true;
  if (!ready()) return;
  const files = [...e.dataTransfer.files];
  if (!$('#tab-photos.active')) $('.admin-nav [data-tab="photos"]').click();
  upload(files);
});

store.onChange(render);
