// База для проверок: отвечает на чтение так же, как REST Firebase. Настоящую базу не трогает.
// node tools/fake-db.mjs [seed|big|empty|down]   порт 8020
import http from 'node:http';
import { pathToFileURL } from 'node:url';

const RATIOS = [[1800, 1200], [1200, 1800], [1600, 1200], [1200, 1600], [2300, 1000]];
const TONES = ['8a9ba8', 'b9a48f', '6f7f6a', 'a3b8c2', '97877c'];

// Картинки рисует этот же сервер, поэтому проверки не ходят в интернет. Адрес устроен как у Cloudinary
function drawPicture(path) {
  const [, w, h, i] = path.match(/(\d+)x(\d+)-(\d+)\.svg$/).map(Number);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#${TONES[i % 5]}"/></svg>`;
}

function photo(i, date, base) {
  const [w, h] = RATIOS[i % RATIOS.length], id = 'p' + String(i).padStart(4, '0');
  const p = { id, url: `${base}/image/upload/v1/${w}x${h}-${i}.svg`, w, h, name: `IMG_${1000 + i}.JPG`, date };
  if (i % 3 === 0) p.title = { ru: `Кадр ${i}`, en: `Frame ${i}` };
  if (i % 4 === 0) p.place = { ru: 'Татры, Словакия', en: 'Tatras, Slovakia' };
  return p;
}
const byId = list => Object.fromEntries(list.map(p => [p.id, p]));

export function makeState(mode = 'seed', base = '') {
  if (mode === 'empty') return {};
  const big = mode === 'big', total = big ? 1000 : 31, start = Date.UTC(2026, 7, 28);
  const shown = Array.from({ length: total }, (_, i) => photo(i, start - i * (big ? 2 * 86400000 : 60000), base));
  const hidden = Array.from({ length: 12 }, (_, i) => photo(5000 + i, start - i * 1000, base));
  shown[1].title = { ru: '<img src=x onerror="window.hacked=1">', en: 'A & B' };
  shown[4].sections = { people: true };
  const post = (id, lang, title, content) => ({
    id, title, content, date: lang === 'ru' ? '28 АВГУСТА 2026' : 'AUGUST 28, 2026',
    excerpt: lang === 'ru' ? 'Коротко о походе' : 'A short note', img: shown[0].url, images: [shown[0].url, shown[1].url]
  });
  const posts = lang => byId([
    post('item_1787565000000', lang, lang === 'ru' ? 'Рассвет в Татрах' : 'Sunrise in the Tatras', 'Первый абзац с *выделением*.\n\nВторой **абзац**.'),
    post('item_1787566000000', lang, lang === 'ru' ? 'Опасная <img src=x onerror="window.hacked=1">' : '', '<script>window.hacked=1</script> текст'),
    post('item_1787567000000', lang, lang === 'ru' ? 'Дорога к озеру' : 'Road to the lake', 'Один абзац.')
  ]);
  return {
    photos: byId(shown),
    hidden: byId(hidden),
    site: {
      home: [3, 1, 0, 6, 7, 2, 5, 8, 10, 11].map(i => shown[i].id),
      sections: [{ id: 'people', ru: 'Люди', en: 'People', on: true }],
      counts: { all: total, people: 1 },
      journal: true,
      about: { ru: 'Снимаю горы и дороги.', en: 'I photograph mountains and roads.' },
      contacts: { place: { ru: 'Израиль', en: 'Israel' }, instagram: '@max.photography_134', email: '' }
    },
    posts_ru: posts('ru'),
    posts_en: posts('en')
  };
}

export async function startFakeDb({ mode = 'seed', port = 8020, state } = {}) {
  const requests = [], db = { mode };   // db.mode можно менять на ходу: 'down' изображает обрыв
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    requests.push(req.url);
    if (url.pathname.startsWith('/image/')) {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
      return res.end(drawPicture(url.pathname));
    }
    const send = (code, body) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      res.end(JSON.stringify(body));
    };
    if (db.mode === 'down') return send(503, { error: 'down' });
    if (req.method !== 'GET') return send(401, { error: 'Permission denied' });
    const path = decodeURIComponent(url.pathname).replace(/\.json$/, '').split('/').filter(Boolean);
    let value = path.reduce((v, key) => v?.[key], state) ?? null;
    const last = Number(url.searchParams.get('limitToLast'));
    if (value && last) value = Object.fromEntries(Object.entries(value).sort((a, b) => a[1].date - b[1].date).slice(-last));
    send(200, value);
  });
  await new Promise(done => server.listen(port, '127.0.0.1', done));
  const url = `http://127.0.0.1:${server.address().port}`;
  state ??= makeState(mode, url);
  Object.assign(db, {
    url, requests, state,
    close: () => new Promise(done => { server.close(done); server.closeAllConnections(); })
  });
  return db;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const mode = process.argv[2] ?? 'seed';
  console.log(`База для проверок (${mode}): ${(await startFakeDb({ mode })).url}`);
}
