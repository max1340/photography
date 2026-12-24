// Действия админки. Каждое возвращает список изменений { 'путь/в/базе': значение }, null значит удалить.
// Сами ничего не записывают и состояние не меняют. Проверяются в tests/ops.test.mjs и tests/edit.test.mjs
import { normUrl, postDate } from '../lib.js';

// Всё, что хранится в базе. Бэкап и админка читают один и тот же список
export const PARTS = ['photos', 'hidden', 'site', 'posts_ru', 'posts_en'];

export function applyUpdates(state, updates) {
  const next = { ...state };
  for (const [path, value] of Object.entries(updates)) {
    const keys = path.split('/'), last = keys.pop();
    let node = next;
    for (const key of keys) node = node[key] = { ...node[key] };
    if (value === null) delete node[last]; else node[last] = value;
  }
  return next;
}

export const invert = (state, updates) => Object.fromEntries(
  Object.keys(updates).map(path => [path, path.split('/').reduce((v, key) => v?.[key], state) ?? null]));

// Задевают ли два списка изменений одно и то же место в базе
export function overlap(a, b) {
  const inside = (x, y) => x === y || x.startsWith(y + '/');
  return Object.keys(a).some(x => Object.keys(b).some(y => inside(x, y) || inside(y, x)));
}

// База не хранит пустые списки и отдаёт поля в своём порядке, поэтому сравнивается только содержание
function content(value) {
  if (value === null || typeof value !== 'object') return value ?? undefined;
  const filled = Object.entries(value).map(([key, v]) => [key, content(v)]).filter(([, v]) => v !== undefined);
  return filled.length ? filled.sort(([x], [y]) => (x < y ? -1 : 1)) : undefined;
}
export const arrived = (state, updates) => Object.entries(updates).every(([path, value]) =>
  same(content(path.split('/').reduce((v, key) => v?.[key], state)), content(value)));

// Несколько действий подряд одним списком изменений: каждое считается от результата предыдущего
export function chain(state, ...steps) {
  const all = {};
  for (const step of steps) {
    const updates = step(state);
    Object.assign(all, updates);
    state = applyUpdates(state, updates);
  }
  return all;
}

// Ставит item перед before, null значит в конец
export function moveBefore(list, item, before) {
  if (!list.includes(item) || item === before) return [...list];
  const next = list.filter(x => x !== item), at = next.indexOf(before);
  next.splice(at < 0 ? next.length : at, 0, item);
  return next;
}

/* ---------- помощники ---------- */
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const homeOf = state => state.site?.home ?? [];
const placeOf = (state, id) => (state.photos?.[id] ? 'photos' : state.hidden?.[id] ? 'hidden' : null);

export function countPhotos(state) {
  const list = Object.values(state.photos ?? {}), counts = { all: list.length };
  for (const s of state.site?.sections ?? []) counts[s.id] = list.filter(p => p.sections?.[s.id]).length;
  return counts;
}

// Числа для меню и главной записываются вместе с действием, поэтому не расходятся с фото
function withCounts(state, updates) {
  const counts = countPhotos(applyUpdates(state, updates));
  return same(counts, state.site?.counts) ? updates : { ...updates, 'site/counts': counts };
}

function eachPhoto(state, ids, change) {
  const updates = {};
  for (const id of ids) {
    const place = placeOf(state, id);
    if (place) updates[`${place}/${id}`] = change(state[place][id]);
  }
  return updates;
}

function setSection(photo, sectionId, on) {
  const { [sectionId]: _, ...sections } = photo.sections ?? {}, { sections: __, ...rest } = photo;
  if (on) sections[sectionId] = true;
  return Object.keys(sections).length ? { ...rest, sections } : rest;
}

/* ---------- фото ---------- */
export const addHidden = (state, photos) => Object.fromEntries(photos.map(p => [`hidden/${p.id}`, p]));

function move(state, ids, from, to) {
  const updates = {};
  for (const id of ids) {
    if (!state[from]?.[id]) continue;
    updates[`${from}/${id}`] = null;
    updates[`${to}/${id}`] = state[from][id];
  }
  return updates;
}
function withoutHome(state, ids, updates) {
  const home = homeOf(state).filter(id => !ids.includes(id));
  return home.length === homeOf(state).length ? updates : { ...updates, 'site/home': home };
}

export const publish = (state, ids) => withCounts(state, move(state, ids, 'hidden', 'photos'));
export const unpublish = (state, ids) => withCounts(state, withoutHome(state, ids, move(state, ids, 'photos', 'hidden')));
export const removePhotos = (state, ids) => withCounts(state, withoutHome(state, ids, eachPhoto(state, ids, () => null)));
export const savePhoto = (state, photo) => withCounts(state, eachPhoto(state, [photo.id], () => photo));

export const toggleSection = (state, ids, sectionId, on) =>
  withCounts(state, eachPhoto(state, ids, p => setSection(p, sectionId, on)));

export const setYear = (state, ids, year) =>
  eachPhoto(state, ids, p => ({ ...p, date: new Date(p.date).setUTCFullYear(year) }));

/* ---------- главная ---------- */
export function addToHome(state, ids) {
  const home = homeOf(state), fresh = ids.filter(id => placeOf(state, id) && !home.includes(id));
  if (!fresh.length) return {};
  return withCounts(state, { ...move(state, fresh, 'hidden', 'photos'), 'site/home': [...home, ...fresh] });
}
export const removeFromHome = (state, ids) => withoutHome(state, ids, {});

export function moveHome(state, id, step) {
  const home = [...homeOf(state)], from = home.indexOf(id), to = from + step;
  if (from < 0 || to < 0 || to >= home.length) return {};
  [home[from], home[to]] = [home[to], home[from]];
  return { 'site/home': home };
}

export function moveHomeTo(state, id, before) {
  const home = moveBefore(homeOf(state), id, before);
  return same(home, homeOf(state)) ? {} : { 'site/home': home };
}

/* ---------- разделы ---------- */
export function saveSections(state, sections) {
  const keep = new Set(sections.map(s => s.id)), updates = { 'site/sections': sections };
  for (const place of ['photos', 'hidden']) {
    for (const p of Object.values(state[place] ?? {})) {
      const gone = Object.keys(p.sections ?? {}).filter(id => !keep.has(id));
      if (gone.length) updates[`${place}/${p.id}`] = gone.reduce((q, id) => setSection(q, id, false), p);
    }
  }
  return withCounts(state, updates);
}

// Правка в окне «Изменить». day: '2024-05-12' или пусто, тогда дата прежняя
export function editPhoto(photo, { title, place, text, day, sections = [] }) {
  const { title: _t, place: _p, text: _x, sections: _s, ...next } = photo;
  for (const [key, field] of Object.entries({ title, place, text })) {
    const filled = Object.entries(field ?? {}).map(([lang, value]) => [lang, String(value ?? '').trim()]).filter(([, value]) => value);
    if (filled.length) next[key] = Object.fromEntries(filled);
  }
  if (sections.length) next.sections = Object.fromEntries(sections.map(id => [id, true]));
  const start = Date.parse(`${day}T00:00:00Z`), oneDay = 86400000;
  if (day && Number.isFinite(start)) next.date = start + ((photo.date % oneDay) + oneDay) % oneDay;
  return next;
}

/* ---------- журнал ---------- */
const LANGS = ['ru', 'en'];

// Названия записей, в которых стоят эти фото
export function postsUsing(state, ids) {
  const urls = new Set(ids.map(id => state[placeOf(state, id)]?.[id]?.url).filter(Boolean).map(normUrl)), found = new Map();
  for (const lang of LANGS) {
    for (const p of Object.values(state[`posts_${lang}`] ?? {})) {
      if ([p.img, ...(p.images ?? [])].some(url => url && urls.has(normUrl(url)))) found.set(p.id, found.get(p.id) || p.title);
    }
  }
  return [...found.values()];
}

// Фото и дата у записи общие, а текст в каждом языке свой: чужой текст не подставляется
export function savePost(state, lang, post) {
  const other = LANGS.find(l => l !== lang), old = state[`posts_${other}`]?.[post.id];
  const shared = { id: post.id, img: post.images[0] ?? '', images: post.images }, date = postDate(post, other);
  return {
    [`posts_${lang}/${post.id}`]: { ...post, ...shared },
    [`posts_${other}/${post.id}`]: { title: '', excerpt: '', content: '', ...old, ...shared, date: date === post.date && old ? old.date : date }
  };
}

export function duplicatePost(state, id, newId) {
  const updates = {};
  for (const lang of LANGS) {
    const p = state[`posts_${lang}`]?.[id];
    if (p) updates[`posts_${lang}/${newId}`] = { ...p, id: newId, title: p.title ? `${p.title} (копия)` : '' };
  }
  return updates;
}
export const removePost = id => Object.fromEntries(LANGS.map(lang => [`posts_${lang}/${id}`, null]));

export function autoExcerpt(content) {
  const plain = String(content ?? '').replaceAll('*', '').replace(/\s+/g, ' ').trim();
  return plain.length <= 100 ? plain : plain.slice(0, 101).replace(/\s+\S*$/, '') + '…';
}

/* ---------- бэкап ---------- */
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

export function validateBackup(data) {
  const errors = [];
  if (!isObject(data)) errors.push('Это не бэкап сайта');
  else if (data.version !== 2) errors.push('Бэкап другой версии, этот файл не подходит');
  else {
    if (!isObject(data.site)) errors.push('В файле нет настроек сайта');
    for (const place of ['photos', 'hidden']) {
      for (const [id, p] of Object.entries(data[place] ?? {})) {
        if (!p || p.id !== id || !/^[\w-]+$/.test(id)) errors.push(`Фото «${id}»: неверный номер`);
        else if (typeof p.url !== 'string' || !p.url) errors.push(`Фото «${id}»: нет адреса картинки`);
        else if (!(p.w > 0) || !(p.h > 0)) errors.push(`Фото «${id}»: нет размеров`);
        else if (!Number.isFinite(p.date)) errors.push(`Фото «${id}»: нет даты`);
        if (place === 'hidden' && data.photos?.[id]) errors.push(`Фото «${id}» записано дважды`);
      }
    }
    for (const id of data.site?.home ?? []) if (!data.photos?.[id]) errors.push(`На главной стоит фото «${id}», которого нет`);
    for (const key of ['posts_ru', 'posts_en']) if (data[key] != null && !isObject(data[key])) errors.push('Записи журнала повреждены');
  }
  const extra = errors.length - 5;
  return { ok: !errors.length, errors: extra > 0 ? [...errors.slice(0, 5), `И ещё ошибок: ${extra}`] : errors };
}
