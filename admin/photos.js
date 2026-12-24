// Вкладка «Фото»: загрузка, выделение и действия с выделенными
import { escapeHtml, imageUrl, pickText, sortPhotos } from '../lib.js';
import * as ops from './ops.js';
import { store } from './store.js';
import { $, $$, bindDialog, listView, toast } from './ui.js';
import { uploadFiles } from './upload.js';

export const photoName = p => pickText(p.title, 'ru') || p.name || 'Без названия';
export const allPhotos = state => sortPhotos([...Object.values(state.photos ?? {}), ...Object.values(state.hidden ?? {})]);
export const matches = (p, query) => [p.name, p.title?.ru, p.title?.en].join(' ').toLowerCase().includes(query.trim().toLowerCase());

const grid = $('#photoGrid'), bar = $('#photoBar'), filterBar = $('#photoFilters'), sectionSelect = $('#photoSection');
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
  <button type="button" class="shot" data-id="${escapeHtml(p.id)}" aria-pressed="false">
    <span class="shot__img"><img src="${escapeHtml(imageUrl(p.url, 's'))}" alt="" loading="lazy" decoding="async"></span>
    <span class="shot__name">${escapeHtml(p.name)}</span>
    <span class="shot__marks">${escapeHtml(p.marks)}</span>
  </button>`);

function render() {
  const { photos = {} } = store.state, onHome = new Set(homeIds()), list = filters();
  const current = list.find(f => f.id === filter) ?? list[0];
  filter = current.id;

  const focused = document.activeElement?.dataset?.filter;
  filterBar.innerHTML = list.map(f => `<button type="button" class="chip" data-filter="${escapeHtml(f.id)}" aria-pressed="${f === current}">${escapeHtml(f.label)} <b>${f.list.length}</b></button>`).join('');
  if (focused) $$('button', filterBar).find(b => b.dataset.filter === focused)?.focus();

  visible = current.list.filter(p => matches(p, query));
  drawGrid(visible.map(p => ({
    id: p.id, url: p.url, name: photoName(p),
    marks: [!photos[p.id] && 'Не на сайте', onHome.has(p.id) && 'На главной', ...sections().filter(s => p.sections?.[s.id]).map(s => s.ru)].filter(Boolean).join(', ')
  })));
  const note = $('#photoEmpty');
  note.hidden = visible.length > 0;
  note.textContent = list[0].list.length ? 'Ничего не нашлось' : 'Фото пока нет. Перетащите их в поле выше';

  // То, чего не видно, не остаётся выделенным: иначе его легко случайно удалить
  const seen = new Set(visible.map(p => p.id));
  for (const id of picked) if (!seen.has(id)) picked.delete(id);
  renderPicked();
}

function renderPicked() {
  for (const el of grid.children) el.setAttribute('aria-pressed', picked.has(el.dataset.id));
  const list = [...picked].map(find), { photos = {} } = store.state, onSite = list.filter(p => photos[p.id]).length;
  bar.hidden = !list.length;
  document.body.classList.toggle('has-bar', !bar.hidden);
  $('#photoCount').textContent = `Выбрано ${list.length}`;
  $('[data-act="publish"]').disabled = onSite === list.length;
  $('[data-act="unpublish"]').disabled = !onSite;
  $('[data-act="edit"]').disabled = list.length !== 1;
  sectionSelect.disabled = !sections().length;
  sectionSelect.innerHTML = '<option value="">В раздел</option>' + sections().map(s =>
    `<option value="${escapeHtml(s.id)}">${escapeHtml(inSection(s.id) ? `Убрать из «${s.ru}»` : s.ru)}</option>`).join('');
}
const inSection = id => [...picked].every(p => find(p).sections?.[id]);

grid.addEventListener('click', e => {
  const id = e.target.closest('.shot')?.dataset.id;
  if (!id) return;
  const order = visible.map(p => p.id), from = order.indexOf(anchor), to = order.indexOf(id);
  if (e.shiftKey && from >= 0) for (const i of order.slice(Math.min(from, to), Math.max(from, to) + 1)) picked.add(i);
  else if (!picked.delete(id)) picked.add(id);
  anchor = id;
  renderPicked();
});
filterBar.addEventListener('click', e => {
  const chosen = e.target.closest('[data-filter]')?.dataset.filter;
  if (chosen) { filter = chosen; render(); }
});
$('#photoSearch').addEventListener('input', e => { query = e.target.value; render(); });

/* ---------- действия ---------- */
const actions = {
  publish: ids => store.act(s => ops.publish(s, ids), 'На сайте'),
  unpublish: ids => store.act(s => ops.unpublish(s, ids), 'Снято с сайта'),
  home: ids => store.act(s => ops.addToHome(s, ids), 'На главной', 'Уже на главной'),
  year(ids) {
    const answer = prompt('Год съёмки', new Date(find(ids[0]).date).getUTCFullYear());
    if (answer === null) return;
    const year = Number(answer);
    if (!/^\s*\d{4}\s*$/.test(answer) || year < 1900 || year > new Date().getFullYear()) { toast('Год нужен числом, например 2024'); return; }
    store.act(s => ops.setYear(s, ids, year), `Год съёмки ${year}`);
  },
  delete(ids) {
    const posts = ops.postsUsing(store.state, ids).map(title => `«${title}»`).join(', ');
    if (posts && !confirm(`Это фото стоит в журнале: ${posts}. В записи оно останется. Удалить из галереи?`)) return;
    store.act(s => ops.removePhotos(s, ids), 'Удалено');
  },
  edit: ([id]) => openEdit(find(id)),
  reset() { picked.clear(); renderPicked(); }
};
bar.addEventListener('click', e => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act) actions[act]([...picked]);
});
sectionSelect.addEventListener('change', () => {
  const section = sections().find(s => s.id === sectionSelect.value), ids = [...picked];
  if (!section) return;
  const on = !inSection(section.id);
  sectionSelect.value = '';
  store.act(s => ops.toggleSection(s, ids, section.id, on), on ? `В разделе «${section.ru}»` : `Убрано из раздела «${section.ru}»`);
});

/* ---------- «Изменить» ---------- */
const dialog = $('#photoDialog'), form = $('#photoForm'), field = name => form.elements.namedItem(name);
const TEXTS = ['title', 'place', 'text'];
let editing, dirty = false;
bindDialog(dialog, () => !dirty || confirm('Закрыть без сохранения?'));

function openEdit(photo) {
  editing = photo.id;
  dirty = false;
  for (const key of TEXTS) for (const lang of ['ru', 'en']) field(`${key}_${lang}`).value = photo[key]?.[lang] ?? '';
  field('day').value = new Date(photo.date).toISOString().slice(0, 10);
  $('#photoSections').innerHTML = sections().map(s =>
    `<label class="tick"><input type="checkbox" name="section" value="${escapeHtml(s.id)}"${photo.sections?.[s.id] ? ' checked' : ''}> ${escapeHtml(s.ru)}</label>`).join('');
  $('#photoSectionsBox').hidden = !sections().length;
  $('#photoPreview').src = imageUrl(photo.url, 's');
  $('#photoFile').textContent = photo.name ?? '';
  dialog.showModal();
}
form.addEventListener('input', () => { dirty = true; });
form.addEventListener('submit', async e => {
  e.preventDefault();
  const id = editing, values = { day: field('day').value, sections: $$('[name="section"]:checked', form).map(i => i.value) };
  for (const key of TEXTS) values[key] = { ru: field(`${key}_ru`).value, en: field(`${key}_en`).value };
  const saved = await store.act(s => {
    const photo = s.photos?.[id] ?? s.hidden?.[id];
    return photo ? ops.savePhoto(s, ops.editPhoto(photo, values)) : {};
  }, 'Сохранено', 'Этого фото уже нет');
  if (saved) { dirty = false; dialog.close(); }
});

/* ---------- загрузка ---------- */
const input = $('#uploadInput'), zone = $('#uploadZone'), progress = $('#uploadProgress'), report = $('#uploadReport');
const waiting = [];   // файлы, добавленные во время загрузки, ждут здесь
let uploading = false, total = 0, done = 0;
const tell = () => { progress.textContent = `Загружено ${done} из ${total}`; };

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
  progress.textContent = '';
  report.hidden = !failed.length;
  report.innerHTML = failed.map(f => `<p><b>${escapeHtml(f.name)}</b> ${escapeHtml(f.reason)}</p>`).join('');
  if (!added.length) { toast('Ничего не загрузилось'); return; }
  filter = 'all';
  query = $('#photoSearch').value = '';
  picked.clear();
  for (const id of added) picked.add(id);
  render();
  toast(`Загружено ${added.length}`);
}
input.addEventListener('change', () => { const files = [...input.files]; input.value = ''; upload(files); });
for (const type of ['dragenter', 'dragover']) zone.addEventListener(type, e => { e.preventDefault(); zone.classList.add('drag-over'); });
for (const type of ['dragleave', 'drop']) zone.addEventListener(type, e => { e.preventDefault(); zone.classList.remove('drag-over'); });
zone.addEventListener('drop', e => upload([...e.dataTransfer.files]));
addEventListener('beforeunload', e => { if (uploading) e.preventDefault(); });

store.onChange(render);
