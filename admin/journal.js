// Вкладка «Журнал»: записи на двух языках и редактор
import { dateText, dayOf, escapeHtml, imageUrl, normUrl, postDate, postTime, renderMarkup } from '../lib.js';
import { autoExcerpt, duplicatePost, moveBefore, removePost, savePost } from './ops.js';
import { choosePhotos } from './picker.js';
import { store } from './store.js';
import { $, $$, ask, bindDialog, fieldError, icon, listView, openWindow, sortable, toast } from './ui.js';

const otherOf = lang => (lang === 'ru' ? 'en' : 'ru');
const postIn = (lang, id) => store.state[`posts_${lang}`]?.[id];
const imagesOf = post => post?.images ?? (post?.img ? [post.img] : []);
const newId = () => `item_${Date.now()}`;
let lang = 'ru', query = '';

/* ---------- список записей ---------- */
const grid = $('#postGrid');
const drawCards = listView(grid, p => `
  <article class="card" data-id="${escapeHtml(p.id)}">
    <button type="button" class="card__open" data-post="edit">
      <span class="card__img">${p.img ? `<img src="${escapeHtml(imageUrl(p.img, 's'))}" alt="" loading="lazy">` : ''}</span>
      <span class="hint">${escapeHtml(p.title ? p.date : 'Нет перевода')}</span>
      <span class="card__title">${escapeHtml(p.title || p.otherTitle)}</span>
      <span class="card__lead">${escapeHtml(p.title ? p.excerpt : 'Нажмите, чтобы перевести')}</span>
    </button>
    <div class="card__acts">
      <button type="button" class="tb" data-post="copy">Дублировать</button>
      <button type="button" class="tb tb--red" data-post="delete">Удалить</button>
    </div>
  </article>`);

function render() {
  const { posts_ru = {}, posts_en = {} } = store.state;
  const cards = [...new Set([...Object.keys(posts_ru), ...Object.keys(posts_en)])].map(id => {
    const post = postIn(lang, id), other = postIn(otherOf(lang), id);
    return {
      id, title: post?.title ?? '', excerpt: post?.excerpt ?? '', otherTitle: other?.title ?? '', date: postDate(post ?? other, lang),
      img: imagesOf(post)[0] ?? imagesOf(other)[0], time: postTime(post ?? other)
    };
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

async function remove(id) {
  // На другом языке текст с этого экрана не виден, поэтому о нём спрашиваем
  if (postIn(otherOf(lang), id)?.title && !await ask({
    title: 'Удалить запись?', text: 'Она исчезнет в обеих версиях, русской и английской', yes: 'Удалить'
  })) return;
  store.act(() => removePost(id), 'Удалено');
}

/* ---------- редактор ---------- */
const dialog = $('#postDialog'), form = $('#postForm'), field = name => form.elements.namedItem(name);
const strip = $('#postPhotos'), addPhotos = $('#pickPhotos');
const FIELDS = ['title', 'excerpt', 'date', 'content'];
let editing = { id: null, lang: 'ru' }, images = [], dirty = false, draftTimer;

const today = () => new Date().toLocaleDateString('sv');   // год-месяц-день по местному времени
const collect = () => ({ ...Object.fromEntries(FIELDS.map(name => [name, field(name).value])), images });

function fill(values) {
  for (const name of FIELDS) field(name).value = values[name];
  images = [...values.images];
  dirty = false;
  for (const el of [field('title'), field('date'), addPhotos]) fieldError(el, '');
  renderPhotos();
  renderPreview();
}

function renderPhotos() {
  strip.innerHTML = images.map((url, i) => `
    <div class="thumb-tile" data-id="${escapeHtml(url)}" draggable="true">
      <span class="mat"><img src="${escapeHtml(imageUrl(url, 's'))}" alt="Фото ${i + 1}" draggable="false"></span>
      ${i ? '' : '<span class="cover">Обложка</span>'}
      <div class="thumb-tile__acts">
        <button type="button" class="ib" data-photo="left" aria-label="Раньше"${i ? '' : ' disabled'}>${icon('left')}</button>
        <button type="button" class="ib" data-photo="right" aria-label="Позже"${i < images.length - 1 ? '' : ' disabled'}>${icon('right')}</button>
        <button type="button" class="ib" data-photo="del" aria-label="Убрать из записи">${icon('x')}</button>
      </div>
    </div>`).join('');
  if (images.length) fieldError(addPhotos, '');
}

function renderPreview() {
  const { title, date, content } = collect();
  $('#postPreview').innerHTML = `
    <time>${escapeHtml(dateText(date, editing.lang))}</time>
    <p class="pv-title">${escapeHtml(title || 'Заголовок')}</p>
    ${renderMarkup(content) || '<p class="hint">Здесь будет текст</p>'}
    ${images.map(url => `<img src="${escapeHtml(imageUrl(url, 'm'))}" alt="" loading="lazy">`).join('')}`;
  $('#contentStats').textContent = content.trim() ? `Читать около ${Math.max(1, Math.ceil(content.length / 1000))} мин` : '';
}

function openEditor(id) {
  editing = { id, lang };
  const post = id && postIn(lang, id), other = id && postIn(otherOf(lang), id), time = id && postTime(post?.date ? post : other ?? {});
  const saved = {
    title: post?.title ?? '', excerpt: post?.excerpt ?? '', content: post?.content ?? '',
    date: time ? dayOf(time) : today(), images: post ? imagesOf(post) : imagesOf(other)
  };
  $('#postDialogTitle').textContent = `${id ? 'Запись' : 'Новая запись'} ${lang === 'ru' ? 'на русском' : 'на английском'}`;
  showColumn('edit');
  fill(saved);
  const draft = readDraft(saved.date);
  openWindow(dialog);
  $('.post-col-edit').scrollTop = $('.post-col-preview').scrollTop = 0;
  if (!draft || JSON.stringify(draft) === JSON.stringify(collect())) return;
  fill(draft);
  dirty = true;
  toast('Черновик восстановлен', { label: 'Сбросить', run: () => { dropDraft(); fill(saved); } });
}

/* Черновик: недописанное не пропадает, если закрыть окно или страницу */
const draftKey = () => `draft_post_${editing.lang}_${editing.id ?? 'new'}`;
function readDraft(date) {
  try {
    const d = JSON.parse(localStorage.getItem(draftKey()));
    if (!d || !Array.isArray(d.images) || !FIELDS.every(name => typeof d[name] === 'string')) return null;
    return /^\d{4}-\d\d-\d\d$/.test(d.date) ? d : { ...d, date };   // раньше дата в черновике была словами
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
  renderPreview();
  clearTimeout(draftTimer);
  draftTimer = setTimeout(saveDraft, 500);
}
form.addEventListener('input', touched);
addEventListener('beforeunload', saveDraft);
bindDialog(dialog);
dialog.addEventListener('close', saveDraft);

form.addEventListener('submit', async e => {
  e.preventDefault();
  const values = collect(), title = values.title.trim(), { lang: l } = editing, id = editing.id ?? newId();
  const wrong = [
    [field('title'), !title && 'Нужен заголовок'],
    [addPhotos, !images.length && 'Добавьте хотя бы одно фото'],
    [field('date'), !values.date && 'Нужна дата']
  ].filter(([el, text]) => { fieldError(el, text || '', { focus: false }); return text; });
  if (wrong.length) { showColumn('edit'); wrong[0][0].focus(); return; }
  const button = $('#postSave');
  button.disabled = true;
  const saved = await store.act(s => savePost(s, l, {
    ...s[`posts_${l}`]?.[id], ...values, id, title, date: dateText(values.date, l), excerpt: values.excerpt.trim() || autoExcerpt(values.content)
  }), 'Сохранено');
  button.disabled = false;
  if (saved) { dropDraft(); dialog.close(); }
});

$('#postTools').addEventListener('click', e => {
  const mark = e.target.closest('[data-mark]')?.dataset.mark, area = field('content');
  if (!mark) return;
  const { selectionStart: from, selectionEnd: to } = area, text = area.value.slice(from, to) || 'текст';
  area.setRangeText(mark + text + mark, from, to);
  area.setSelectionRange(from + mark.length, from + mark.length + text.length);
  area.focus();
  touched();
});

/* Фото записи: первое становится обложкой */
function setImages(next) {
  images = next;
  renderPhotos();
  touched();
}
strip.addEventListener('click', e => {
  const act = e.target.closest('[data-photo]')?.dataset.photo;
  if (!act) return;
  const next = [...images], i = $$('.thumb-tile', strip).indexOf(e.target.closest('.thumb-tile')), [url] = next.splice(i, 1);
  if (act !== 'del') next.splice(act === 'left' ? i - 1 : i + 1, 0, url);
  setImages(next);
  // Кнопка перерисована, фокус остаётся на том же фото
  const tile = strip.children[act === 'del' ? Math.min(i, next.length - 1) : next.indexOf(url)];
  ($$(`[data-photo="${act}"]:enabled`, tile ?? strip)[0] ?? tile?.querySelector(':enabled') ?? addPhotos).focus();
});
sortable(strip, '.thumb-tile', (url, before) => setImages(moveBefore(images, url, before)));

addPhotos.addEventListener('click', async () => {
  const have = new Set(images.map(normUrl));
  const photos = await choosePhotos({ title: 'Фото для записи', skip: p => have.has(normUrl(p.url)) });
  if (photos.length) setImages([...new Set([...images, ...photos.map(p => p.url)])]);
});

// На телефоне текст и превью показываются по очереди
function showColumn(name) {
  dialog.dataset.column = name;
  for (const b of $$('[data-column-tab]')) b.setAttribute('aria-pressed', b.dataset.columnTab === name);
}
for (const b of $$('[data-column-tab]')) b.addEventListener('click', () => showColumn(b.dataset.columnTab));
