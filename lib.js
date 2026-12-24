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
