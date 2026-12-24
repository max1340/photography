// Вкладка «Журнал»: записи на двух языках и редактор
import { escapeHtml, imageUrl, postDate, postTime, renderMarkup } from '../lib.js';
import { autoExcerpt, duplicatePost, removePost, savePost } from './ops.js';
import { allPhotos, matches, photoName } from './photos.js';
import { store } from './store.js';
import { $, $$, bindDialog, listView, toast } from './ui.js';

const otherOf = lang => (lang === 'ru' ? 'en' : 'ru');
const postIn = (lang, id) => store.state[`posts_${lang}`]?.[id];
const imagesOf = post => post?.images ?? (post?.img ? [post.img] : []);
const newId = () => `item_${Date.now()}`;
let lang = 'ru', query = '';

/* ---------- список записей ---------- */
const grid = $('#postGrid');
const drawCards = listView(grid, p => `
  <article class="card" data-id="${escapeHtml(p.id)}">
    ${p.img ? `<img src="${escapeHtml(imageUrl(p.img, 's'))}" alt="" loading="lazy">` : ''}
    <div class="card-body"><h3>${escapeHtml(p.title || 'Нет перевода')}</h3><p>${escapeHtml(p.title ? p.excerpt : p.otherTitle)}</p></div>
    <div class="card-actions">
      <button type="button" class="btn btn-outline" data-post="edit">Изменить</button>
      <button type="button" class="btn btn-outline" data-post="copy">Дублировать</button>
      <button type="button" class="btn btn-outline btn-danger" data-post="delete">Удалить</button>
    </div>
  </article>`);

function render() {
  const { posts_ru = {}, posts_en = {} } = store.state;
  const cards = [...new Set([...Object.keys(posts_ru), ...Object.keys(posts_en)])].map(id => {
    const post = postIn(lang, id), other = postIn(otherOf(lang), id);
    return { id, title: post?.title ?? '', excerpt: post?.excerpt ?? '', otherTitle: other?.title ?? '', img: imagesOf(post)[0] ?? imagesOf(other)[0], time: postTime(post ?? other) };
  });
  const found = cards.filter(p => `${p.title} ${p.otherTitle}`.toLowerCase().includes(query.trim().toLowerCase()));
  drawCards(found.sort((a, b) => b.time - a.time));
  $('#postEmpty').hidden = found.length > 0;
  $('#postEmpty').textContent = cards.length ? 'Ничего не нашлось' : 'Записей пока нет';
  for (const b of $$('[data-post-lang]')) b.setAttribute('aria-pressed', b.dataset.postLang === lang);
}
store.onChange(render);

for (const b of $$('[data-post-lang]')) b.addEventListener('click', () => { lang = b.dataset.postLang; render(); });
$('#postSearch').addEventListener('input', e => { query = e.target.value; render(); });
$('#addPost').addEventListener('click', () => openEditor(null));
grid.addEventListener('click', e => {
  const action = e.target.closest('[data-post]')?.dataset.post, id = e.target.closest('.card')?.dataset.id;
  if (action === 'edit') openEditor(id);
  if (action === 'copy') store.act(s => duplicatePost(s, id, newId()), 'Копия готова');
  if (action === 'delete') remove(id);
});

function remove(id) {
  // На другом языке текст с этого экрана не виден, поэтому о нём спрашиваем
  if (postIn(otherOf(lang), id)?.title && !confirm('Запись исчезнет в обеих версиях, русской и английской. Удалить?')) return;
  store.act(() => removePost(id), 'Удалено');
}

/* ---------- редактор ---------- */
const dialog = $('#postDialog'), form = $('#postForm'), field = name => form.elements.namedItem(name);
const FIELDS = ['title', 'excerpt', 'date', 'content'];
let editing = { id: null, lang: 'ru' }, images = [], dirty = false, draftTimer;

const today = l => new Date().toLocaleDateString(l === 'en' ? 'en-US' : 'ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/\s*г\.$/, '');
const collect = () => ({ ...Object.fromEntries(FIELDS.map(name => [name, field(name).value])), images });

function fill(values) {
  for (const name of FIELDS) field(name).value = values[name];
  images = [...values.images];
  dirty = false;
  renderEditor();
}

function renderEditor() {
  const { title, excerpt, date, content } = collect();
  $('#postPhotos').innerHTML = images.map((url, i) => `
    <div class="thumb-tile">
      <img src="${escapeHtml(imageUrl(url, 's'))}" alt="">
      ${i ? '' : '<span class="cover-badge">Обложка</span>'}
      <div class="tile-actions">
        <button type="button" data-photo="left" aria-label="Левее"${i ? '' : ' disabled'}>←</button>
        <button type="button" data-photo="cover" aria-label="Сделать обложкой"${i ? '' : ' disabled'}>★</button>
        <button type="button" data-photo="right" aria-label="Правее"${i < images.length - 1 ? '' : ' disabled'}>→</button>
        <button type="button" data-photo="del" aria-label="Убрать">×</button>
      </div>
    </div>`).join('');
  $('#postPreview').innerHTML = `
    ${images.length ? `<img src="${escapeHtml(imageUrl(images[0], 's'))}" class="pv-cover" alt="">` : ''}
    <div class="pv-date">${escapeHtml(postDate({ date }, editing.lang))}</div>
    <h4 class="pv-title">${escapeHtml(title || 'Заголовок')}</h4>
    ${excerpt ? `<div class="pv-lead">${escapeHtml(excerpt)}</div>` : ''}
    <div class="pv-body">${renderMarkup(content) || '<p class="dim">Здесь будет текст</p>'}</div>`;
  $('#leadHint').hidden = Boolean(excerpt);
  $('#contentStats').textContent = `Знаков: ${content.length}, читать около ${Math.max(1, Math.ceil(content.length / 1000))} мин`;
}

function openEditor(id) {
  editing = { id, lang };
  const post = id && postIn(lang, id), other = id && postIn(otherOf(lang), id);
  const saved = {
    title: post?.title ?? '', excerpt: post?.excerpt ?? '', content: post?.content ?? '',
    date: postDate(post?.date ? post : other ?? {}, lang) || today(lang), images: post ? imagesOf(post) : imagesOf(other)
  };
  $('#postDialogTitle').textContent = `${id ? 'Запись' : 'Новая запись'}, ${lang === 'ru' ? 'по-русски' : 'по-английски'}`;
  showColumn('edit');
  fill(saved);
  const draft = readDraft();
  dialog.showModal();
  if (!draft || JSON.stringify(draft) === JSON.stringify(collect())) return;
  fill(draft);
  dirty = true;
  toast('Черновик восстановлен', { label: 'Сбросить', run: () => { dropDraft(); fill(saved); } });
}

/* Черновик: недописанное не пропадает, если закрыть окно или страницу */
const draftKey = () => `draft_post_${editing.lang}_${editing.id ?? 'new'}`;
function readDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(draftKey()));
    return d && Array.isArray(d.images) && FIELDS.every(name => typeof d[name] === 'string') ? d : null;
  } catch { return null; }
}
function saveDraft() {
  clearTimeout(draftTimer);
  if (dirty) try { localStorage.setItem(draftKey(), JSON.stringify(collect())); } catch { /* память браузера переполнена */ }
}
function dropDraft() {
  clearTimeout(draftTimer);
  dirty = false;
  localStorage.removeItem(draftKey());
}
function touched() {
  dirty = true;
  renderEditor();
  clearTimeout(draftTimer);
  draftTimer = setTimeout(saveDraft, 500);
}
form.addEventListener('input', touched);
addEventListener('beforeunload', saveDraft);
bindDialog(dialog, () => { saveDraft(); return true; });

form.addEventListener('submit', async e => {
  e.preventDefault();
  const values = collect(), title = values.title.trim(), { lang: l } = editing, id = editing.id ?? newId();
  if (!title) { field('title').focus(); toast('Нужен заголовок'); return; }
  if (!images.length) { toast('Добавьте хотя бы одно фото'); return; }
  if (!postTime({ date: values.date })) { field('date').focus(); toast(`Дата нужна в виде «${today(l)}»`); return; }
  const button = $('[type="submit"]', form);
  button.disabled = true;
  const saved = await store.act(s => savePost(s, l, {
    ...s[`posts_${l}`]?.[id], ...values, id, title, excerpt: values.excerpt.trim() || autoExcerpt(values.content)
  }), 'Сохранено');
  button.disabled = false;
  if (saved) { dropDraft(); dialog.close(); }
});

$('#dateToday').addEventListener('click', () => { field('date').value = today(editing.lang); touched(); });
$('#postTools').addEventListener('click', e => {
  const mark = e.target.closest('[data-mark]')?.dataset.mark, area = field('content');
  if (mark === undefined) return;
  const { selectionStart: from, selectionEnd: to } = area;
  if (mark) {
    const text = area.value.slice(from, to) || 'текст';
    area.setRangeText(mark + text + mark, from, to);
    area.setSelectionRange(from + mark.length, from + mark.length + text.length);
  } else area.setRangeText('\n\n', from, to, 'end');
  area.focus();
  touched();
});
$('#postPhotos').addEventListener('click', e => {
  const act = e.target.closest('[data-photo]')?.dataset.photo;
  if (!act) return;
  const i = $$('.thumb-tile').indexOf(e.target.closest('.thumb-tile')), [url] = images.splice(i, 1);
  if (act !== 'del') images.splice({ cover: 0, left: i - 1, right: i + 1 }[act], 0, url);
  touched();
});

// На телефоне текст и превью показываются по очереди
function showColumn(name) {
  dialog.dataset.column = name;
  for (const b of $$('[data-column-tab]')) b.setAttribute('aria-pressed', b.dataset.columnTab === name);
}
for (const b of $$('[data-column-tab]')) b.addEventListener('click', () => showColumn(b.dataset.columnTab));

/* ---------- выбор фото ---------- */
const picker = $('#pickerDialog'), pickerGrid = $('#pickerGrid'), chosen = new Set();
bindDialog(picker);

function renderPicker() {
  const list = allPhotos(store.state).filter(p => matches(p, $('#pickerSearch').value));
  pickerGrid.innerHTML = list.map(p => `
    <button type="button" class="picker-tile" data-id="${escapeHtml(p.id)}" aria-pressed="${chosen.has(p.id)}" title="${escapeHtml(photoName(p))}">
      <img src="${escapeHtml(imageUrl(p.url, 's'))}" alt="${escapeHtml(photoName(p))}" loading="lazy">
    </button>`).join('');
  $('#pickerCount').textContent = `Выбрано ${chosen.size}`;
}
$('#pickPhotos').addEventListener('click', () => {
  chosen.clear();
  $('#pickerSearch').value = '';
  renderPicker();
  picker.showModal();
});
$('#pickerSearch').addEventListener('input', renderPicker);
pickerGrid.addEventListener('click', e => {
  const tile = e.target.closest('.picker-tile');
  if (!tile) return;
  if (!chosen.delete(tile.dataset.id)) chosen.add(tile.dataset.id);
  tile.setAttribute('aria-pressed', chosen.has(tile.dataset.id));
  $('#pickerCount').textContent = `Выбрано ${chosen.size}`;
});
$('#pickerDone').addEventListener('click', () => {
  const { photos, hidden } = store.state, urls = [...chosen].map(id => (photos?.[id] ?? hidden?.[id])?.url).filter(Boolean);
  images = [...new Set([...images, ...urls])];
  picker.close();
  if (urls.length) touched();
});
