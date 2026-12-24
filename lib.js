// Чистые функции: без страницы и без базы. Проверяются в tests/lib.test.mjs

export const pickText = (field, lang) => String(field?.[lang] ?? '').trim();

export const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Текст журнала: **жирный**, *выделение*, пустая строка начинает новый абзац. Остальное выводится буквами
export function renderMarkup(text) {
  return escapeHtml(text).split(/\r?\n[ \t]*\r?\n\s*/).map(p => p.trim()).filter(Boolean)
    .map(p => '<p>' + p
      .replace(/\*\*(.+?)\*\*/gs, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/gs, '<em>$1</em>')
      .replace(/\r?\n/g, '<br>') + '</p>')
    .join('');
}

/* ---------- картинки ---------- */
const SIZES = { s: 600, m: 1200, l: 2400 };
export const normUrl = url => String(url ?? '').replace('/upload/f_auto,q_auto/', '/upload/');
export function imageUrl(url, size) {
  const px = SIZES[size];
  return normUrl(url).replace('/image/upload/', `/image/upload/f_auto,q_auto,c_limit,w_${px},h_${px}/`);
}

// Список размеров для srcset. Маленькое фото Cloudinary не увеличивает, поэтому ширина настоящая
export function imageSet(photo) {
  const widths = new Map();
  for (const size of ['m', 'l']) {
    const width = Math.round(photo.w * Math.min(1, SIZES[size] / Math.max(photo.w, photo.h)));
    if (!widths.has(width)) widths.set(width, `${imageUrl(photo.url, size)} ${width}w`);
  }
  return [...widths.values()].join(', ');
}

/* ---------- журнал и контакты ---------- */
const MONTHS = ['янв jan', 'фев feb', 'мар mar', 'апр apr', 'мая май may', 'июн jun', 'июл jul', 'авг aug', 'сен sep', 'окт oct', 'ноя nov', 'дек dec'];

// Дата записи хранится строкой: «25 АВГУСТА 2026» или «AUGUST 03, 2026»
function parseDate(text) {
  const s = String(text ?? '').toLowerCase(), month = s.match(/[a-zа-яё]{3}/)?.[0];
  const index = MONTHS.findIndex(m => m.split(' ').includes(month)), year = s.match(/\d{4}/)?.[0], day = s.match(/\b\d{1,2}\b/)?.[0];
  return index < 0 || !year || !day ? null : Date.UTC(year, index, day);
}
export const postTime = post => parseDate(post.date) ?? Number(post.id?.match(/\d{13}/)?.[0] ?? 0);
const inWords = (time, lang) => new Date(time).toLocaleDateString(lang === 'en' ? 'en-US' : 'ru-RU',
  { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).replace(/\s*г\.$/, '');
export function postDate(post, lang) {
  const time = parseDate(post.date);
  return time === null ? post.date ?? '' : inWords(time, lang);
}
// День для поля календаря: '2026-08-05', и обратно словами
export const dayOf = time => new Date(time).toISOString().slice(0, 10);
export const dateText = (day, lang) => (day ? inWords(Date.parse(`${day}T00:00:00Z`), lang) : '');

export const instagramName = s =>
  String(s ?? '').trim().match(/^(?:(?:https?:\/\/)?(?:www\.)?instagram\.com\/|@)?([\w.]+)\/?(?:\?.*)?$/)?.[1] ?? '';

/* ---------- списки ---------- */
export const sortPhotos = list => [...list].sort((a, b) => b.date - a.date || (a.id < b.id ? 1 : -1));

export function groupByYear(list) {
  const groups = new Map();
  for (const p of sortPhotos(list)) {
    const year = new Date(p.date).getUTCFullYear();
    if (!groups.has(year)) groups.set(year, []);
    groups.get(year).push(p);
  }
  return [...groups].map(([year, items]) => ({ year, items }));
}

export const showYears = list => list.length > 60 && groupByYear(list).length > 1;

export const menuSections = site => (site?.sections ?? []).filter(s => s.on && site.counts?.[s.id] > 0);

/* ---------- раскладка ---------- */
// Делит снимки на ряды: каждый ряд заполняет ширину, а его высота близка к target
export function splitRows(ratios, width, target, gap) {
  const n = ratios.length, best = Array(n + 1).fill(Infinity), cut = Array(n + 1).fill(0), rows = [];
  best[0] = 0;
  for (let to = 1; to <= n; to++) {
    let sum = 0;
    for (let from = to - 1; from >= 0; from--) {
      sum += ratios[from];
      const height = (width - gap * (to - from - 1)) / sum;
      if (height < target * .45 && from < to - 1) break;
      const cost = best[from] + Math.log(height / target) ** 2;
      if (cost < best[to]) { best[to] = cost; cut[to] = from; }
    }
  }
  for (let to = n; to > 0; to = cut[to]) rows.unshift([cut[to], to]);
  return rows;
}

// Главная: соседние кадры встают парами, L горизонтальный, P вертикальный.
// Два горизонтальных подряд не спорят за место: первый висит один. Цифра меняет сторону у одинаковых пар
export function hangHome(ratios) {
  const shape = i => (i < ratios.length ? (ratios[i] > 1 ? 'L' : 'P') : ''), used = {}, groups = [];
  for (let from = 0; from < ratios.length;) {
    let kind = shape(from) + shape(from + 1);
    if (kind === 'LL') kind = 'L';
    const to = from + kind.length;
    if (kind.length === 2) {
      used[kind] = (used[kind] ?? -1) + 1;
      kind += used[kind] % 2;
    }
    groups.push({ kind, from, to });
    from = to;
  }
  return groups;
}
