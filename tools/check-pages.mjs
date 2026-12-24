// Проверка страниц в настоящем браузере, на базе для проверок.
// node tools/check-pages.mjs                 все проверки, части идут одновременно
// node tools/check-pages.mjs seed|big|down|empty [--only=часть названия] [--part=1/2] [--shots=папка]
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { startFakeDb } from './fake-db.mjs';
import { startEdge, startSite } from './browser.mjs';
import { addAdminChecks } from './check-admin.mjs';

const args = process.argv.slice(2), option = name => args.find(a => a.startsWith(`--${name}=`))?.split('=')[1];
const MODES = ['seed', 'big', 'down', 'empty', 'admin', 'admin-big'], mode = args.find(a => MODES.includes(a));
if (!mode) await runAll();
const checks = Object.fromEntries(MODES.map(m => [m, []]));
const check = (modes, name, fn) => modes.split(' ').forEach(m => checks[m].push({ name, fn }));

async function runAll() {
  const parts = [['seed', '--part=1/2'], ['seed', '--part=2/2'], ['big'], ['down'], ['empty'], ['admin', '--part=1/2'], ['admin', '--part=2/2'], ['admin-big']];
  const codes = await Promise.all(parts.map(part => new Promise(done => {
    let out = '';
    const child = spawn(process.execPath, [process.argv[1], ...part, ...args]);
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    child.on('exit', code => { console.log(out.trim()); done(code); });
  })));
  process.exit(codes.some(Boolean) ? 1 : 0);
}

/* ---------- помощники ---------- */
let db, site, edge, page;
const PHONE = 360, DESK = 1440;

async function open(address, { width = DESK, lang = 'ru', height, wait = true } = {}) {
  await page?.close();
  page = await edge.openPage({
    width, height: height ?? (width < 700 ? 740 : 900),
    before: `if (location.protocol === 'http:') {
      if (!sessionStorage.getItem('начато')) { sessionStorage.setItem('начато', '1'); localStorage.setItem('site_lang', '${lang}'); } }`
  });
  await page.goto(address.startsWith('http') ? address : `${site.url}/${address}`);
  if (wait) await ready();
}
const ready = () => page.until('страница загрузилась', () => document.readyState === 'complete' && document.querySelector('main') && !document.querySelector('main[aria-busy]'));

// Общее для всех страниц: нет ошибок, нет прокрутки вбок, видимые картинки загрузились
async function healthy() {
  await page.until('видимые картинки загрузились', () => [...document.images].every(i => {
    const r = i.getBoundingClientRect(), seen = r.width && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    return !seen || (i.complete && i.naturalWidth > 0);
  }));
  const wide = await page.run(() => {
    scrollTo({ left: 9999, top: scrollY, behavior: 'instant' });
    const x = scrollX;
    scrollTo({ left: 0, top: scrollY, behavior: 'instant' });
    return x;
  });
  assert.equal(wide, 0, 'есть прокрутка вбок');
  assert.deepEqual(page.errors, []);
}
const ids = selector => page.run(s => [...document.querySelectorAll(s)].map(a => a.getAttribute('href').replace('#p=', '')), selector);
const text = selector => page.run(s => document.querySelector(s)?.innerText.replace(/\s+/g, ' ').trim() ?? null, selector);
const count = selector => page.run(s => document.querySelectorAll(s).length, selector);
const menu = () => page.run(() => [...document.querySelectorAll('.top a, .top button')].map(e => e.innerText.trim()));
const hash = () => page.run(() => location.hash);
const viewerOpen = () => page.run(() => document.querySelector('.lb')?.open ?? false);

/* ---------- обычный сайт ---------- */
for (const width of [PHONE, DESK]) {
  for (const address of ['', 'gallery.html', 'gallery.html?s=people', 'journal.html', 'journal.html?p=item_1787565000000']) {
    check('seed', `${address || 'главная'} на ${width}`, async () => { await open(address, { width }); await healthy(); });
  }
  check('empty', `пустая база на ${width}`, async () => {
    for (const [address, note] of [['', 'Фотографий пока нет'], ['gallery.html', 'Фотографий пока нет'], ['journal.html', 'Записей пока нет']]) {
      await open(address, { width });
      await healthy();
      assert.equal(await text('main .note'), note);
    }
  });
  check('down', `база не ответила на ${width}`, async () => {
    db.mode = 'down';
    for (const address of ['', 'gallery.html', 'journal.html']) {
      await open(address, { width });
      assert.match(await text('main .note'), /^Не получилось загрузить (фотографии|записи) Обновить$/);
      assert.equal(await count('main img, main a'), 0);
    }
  });
  check('big', `1000 фото на ${width}`, async () => {
    await open('gallery.html', { width });
    await healthy();
    assert.equal(await count('.gal a'), 1000);
    assert.equal(await count('.years button'), 6);
    const tall = () => page.run(() => document.documentElement.scrollHeight), before = await tall();
    await page.click('.years button:nth-child(4)');
    await page.until('год встал вверх экрана', () => {
      const s = document.querySelectorAll('.sec')[3], top = s.getBoundingClientRect().top;
      return top > -5 && top < 80 && document.querySelector('.years [aria-current=true]').innerText === s.querySelector('h2').innerText;
    });
    await healthy();
    const first = await page.run(() => [...document.querySelectorAll('.gal a')].find(a => a.getBoundingClientRect().top > 0).hash);
    await page.run(() => document.querySelector('[data-size="-1"]').click());
    await page.until('страница стала короче', b => document.documentElement.scrollHeight < b * .8, before);
    const top = await page.run(h => document.querySelector(`.gal a[href="${h}"]`).getBoundingClientRect().top, first);
    assert.ok(top > -200 && top < page.height, `место потерялось: ${top}`);
    await healthy();
  });
}
check('big', 'главная не зависит от размера архива', async () => {
  db.requests.length = 0;
  await open('');
  await healthy();
  assert.ok(db.requests.filter(r => !r.startsWith('/image/')).length < 15);
  assert.equal(await text('.all b'), 'Вся галерея 1000');
});

check('seed', 'главная: избранное по порядку, весь архив не скачивается', async () => {
  db.requests.length = 0;
  await open('');
  assert.deepEqual(await ids('.hang a'), db.state.site.home);
  assert.equal(await text('.all b'), 'Вся галерея 31');
  assert.ok((await count('.all img')) > 5);
  assert.ok(!db.requests.includes('/photos.json'));
  assert.equal(await page.run(() => [...document.querySelectorAll('.hang img')].every(i => i.width / i.height - i.getAttribute('width') / i.getAttribute('height') < .02)), true);
});

check('seed', 'главная без пропавшего фото: дыры нет', async () => {
  const { home } = db.state.site, gone = home[3], keep = db.state.photos[gone];
  delete db.state.photos[gone];
  try {
    await open('');
    await healthy();
    assert.deepEqual(await ids('.hang a'), home.filter(id => id !== gone));
  } finally { db.state.photos[gone] = keep; }
});

check('seed', 'галерея: все фото, годов нет, маленькие картинки', async () => {
  await open('gallery.html');
  assert.equal(await count('.gal a'), 31);
  assert.equal(await count('.years'), 0);
  assert.equal(await text('.bar p'), '31 фото');
  assert.ok(await page.run(() => [...document.querySelectorAll('.gal img')].every(i => i.src.includes('w_600'))));
});

check('seed', 'раздел показывает своё, неизвестный раздел показывает всё', async () => {
  await open('gallery.html?s=people');
  assert.equal(await count('.gal a'), 1);
  assert.equal(await page.run(() => document.title), 'Люди, M.Photo');
  assert.equal(await text('.top [aria-current]'), 'Люди');
  await open('gallery.html?s=net-takogo');
  assert.equal(await count('.gal a'), 31);
  assert.equal(await text('.top [aria-current]'), 'Галерея');
});

check('seed', 'меню: пустой раздел и выключенный журнал не видны', async () => {
  await open('');
  assert.deepEqual(await menu(), ['M.Photo', 'Галерея', 'Люди', 'Журнал', 'Обо мне', 'EN']);
  db.state.site.counts.people = 0;
  db.state.site.journal = false;
  try {
    await open('');
    assert.deepEqual(await menu(), ['M.Photo', 'Галерея', 'Обо мне', 'EN']);
  } finally { db.state.site.counts.people = 1; db.state.site.journal = true; }
});

check('seed', 'просмотр: клик, стрелки, «Назад»', async () => {
  await open('gallery.html');
  const order = await ids('.gal a');
  await page.click('.gal a:nth-child(2)');
  await page.until('просмотр открылся', () => document.querySelector('.lb').open);
  assert.equal(await hash(), '#p=' + order[1]);
  await page.key('ArrowRight');
  assert.equal(await hash(), '#p=' + order[2]);
  assert.equal(await text('.lb .num'), '3 / 31');
  await healthy();
  await page.run(() => history.back());
  await page.until('просмотр закрылся', () => !document.querySelector('.lb').open && !location.hash);
  await page.run(() => history.forward());
  await page.until('«Вперёд» открывает снова', () => document.querySelector('.lb').open);
  await page.key('Escape');
  await page.until('Esc закрывает', () => !document.querySelector('.lb').open);
  await page.until('Esc чистит адрес', () => !location.hash);
});

check('seed', 'просмотр: прямая ссылка, край списка, крестик', async () => {
  const last = Object.keys(db.state.photos).at(-1);
  await open(`gallery.html#p=${last}`);
  assert.ok(await viewerOpen());
  assert.equal(await text('.lb .num'), '31 / 31');
  await page.click('.lb .next');
  assert.equal(await text('.lb .num'), '1 / 31');
  await page.click('.lb .x');
  await page.until('закрылся и адрес чистый', () => !document.querySelector('.lb').open && !location.hash);
  assert.equal(await page.run(() => location.pathname), '/gallery.html');
  await open('gallery.html#p=%E0%A4%A');
  assert.equal(await viewerOpen(), false);
  assert.deepEqual(page.errors, []);
});

check('seed', 'ссылка на фото, которое убрали с главной, ведёт в галерею', async () => {
  await open('#p=p0020');
  await page.until('открылось в галерее', () => location.pathname === '/gallery.html' && document.querySelector('.lb')?.open);
});

check('seed', 'просмотр и «Обо мне» открываются без рамки на крестике', async () => {
  await open('gallery.html#p=p0002');
  assert.equal(await page.run(() => document.activeElement.className), 'lb');
  await open('');
  await page.run(() => document.querySelector('[data-about]').click());
  assert.equal(await page.run(() => document.activeElement.className), 'info');
});

check('seed', 'сама проверка замечает прокрутку вбок', async () => {
  await open('');
  await page.run(() => { document.querySelector('main').insertAdjacentHTML('beforeend', '<div style="width:1445px;height:1px"></div>'); });
  await assert.rejects(healthy(), /прокрутка вбок/);
});
check('seed', 'просмотр на телефоне: фото целиком на экране', async () => {
  for (const id of ['p0000', 'p0001', 'p0004']) {
    await open(`gallery.html#p=${id}`, { width: PHONE });
    await healthy();
    const box = await page.run(() => { const r = document.querySelector('.lb .stage img').getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom, r.width / r.height]; });
    assert.ok(box[0] >= 0 && box[1] <= PHONE && box[2] >= 48 && box[3] <= 740, box.join(' '));
    const { w, h } = db.state.photos[id];
    assert.ok(Math.abs(box[4] - w / h) < .02 && box[1] - box[0] > 200, `пропорция ${box[4]}`);
  }
});

check('seed', 'с клавиатуры: фото открывается и фокус возвращается', async () => {
  await open('');
  await page.run(() => document.querySelector('.hang a').focus());
  await page.key('Enter');
  await page.until('просмотр открылся', () => document.querySelector('.lb').open);
  await page.key('Escape');
  await page.until('фокус вернулся на фото', () => document.activeElement === document.querySelector('.hang a'));
});

check('seed', 'код в названии и в записи виден буквами', async () => {
  await open('gallery.html#p=p0001');
  assert.match(await text('.lb .cap'), /<img src=x onerror="window\.hacked=1">/);
  await open('');
  await open('journal.html');
  assert.match(await text('main'), /Опасная <img src=x/);
  await open('journal.html?p=item_1787566000000');
  assert.match(await text('main'), /<script>window\.hacked=1<\/script> текст/);
  assert.equal(await page.run(() => window.hacked), undefined);
  assert.deepEqual(page.errors, []);
});

check('seed', 'английский: сохраняется, русского текста нет', async () => {
  await open('');
  await page.click('[data-lang]');
  await page.until('язык сменился', () => document.documentElement.lang === 'en' && !document.querySelector('main[aria-busy]'));
  assert.deepEqual(await menu(), ['M.Photo', 'Gallery', 'People', 'Journal', 'About', 'RU']);
  await page.goto(`${site.url}/journal.html`);
  await ready();
  assert.equal(await count('.posts article'), 2);
  delete db.state.photos.p0003.title.en;
  try {
    await page.goto(`${site.url}/gallery.html#p=p0003`);
    await ready();
    assert.doesNotMatch(await text('.lb .cap'), /[а-яё]/i);
  } finally { db.state.photos.p0003.title.en = 'Frame 3'; }
});

check('seed', 'журнал: список, запись, неизвестная запись', async () => {
  await open('journal.html');
  assert.equal(await count('.posts article'), 3);
  assert.match(await text('.posts article:nth-child(1)'), /28 августа 2026/);
  await page.click('.posts article:nth-child(1) a');
  await page.until('запись открылась', () => location.search.startsWith('?p=') && document.querySelector('.post h1'));
  await healthy();
  await open('journal.html?p=item_1787565000000');
  assert.equal(await text('.post h1'), 'Рассвет в Татрах');
  assert.equal(await count('.post img'), 2);
  assert.equal(await count('.post .words p'), 2);
  assert.equal(await text('.post .words em'), 'выделением');
  await open('journal.html?p=net-takoy');
  assert.equal(await count('.posts article'), 3);
});

check('seed', '«Обо мне»: контакты, Esc и клик мимо', async () => {
  for (const width of [DESK, PHONE]) {
    await open('', { width });
    await page.click('[data-about]');
    await page.until('окно открылось', () => document.querySelector('.info').open);
    assert.match(await text('.info'), /Снимаю горы и дороги\. Израиль @max\.photography_134$/);
    assert.equal(await page.run(() => document.querySelector('.info a').href), 'https://www.instagram.com/max.photography_134/');
    await healthy();
    await page.key('Escape');
    await page.until('Esc закрыл', () => !document.querySelector('.info').open);
  }
  await open('');
  await page.click('[data-about]');
  await page.clickAt(100, 400);
  await page.until('клик мимо закрыл', () => !document.querySelector('.info').open);
});

check('down', '«Обновить» загружает фото, когда база вернулась', async () => {
  for (const [address, found] of [['', '.hang a'], ['gallery.html', '.gal a'], ['journal.html', '.posts article']]) {
    db.mode = 'down';
    await open(address);
    db.mode = 'seed';
    await page.click('.note button');
    await page.until('появилось', s => document.querySelectorAll(s).length > 2, found);
  }
});

addAdminChecks(check, { get page() { return page; }, get site() { return site; }, open, healthy, text, count });

/* ---------- запуск ---------- */
const only = option('only'), shots = option('shots');
const [part, parts] = (option('part') ?? '1/1').split('/').map(Number);
const list = checks[mode].filter((c, i) => (!only || c.name.includes(only)) && i % parts === part - 1);
db = await startFakeDb({ mode: mode.replace('admin-', '').replace('admin', 'seed'), port: 0 });
[site, edge] = await Promise.all([startSite({ dbUrl: db.url }), startEdge()]);
let failed = 0;
for (const [i, { name, fn }] of list.entries()) {
  const t = Date.now();
  try { await fn(); console.log(`  ok  ${name} (${Date.now() - t} мс)`); }
  catch (e) { failed++; console.log(`СБОЙ  ${name}\n      ${e.message.split('\n').slice(0, 12).join('\n      ')}`); }
  if (shots && page) await page.shot(path.join(shots, `${mode}-${String(i).padStart(2, '0')}.jpg`)).catch(() => {});
}
await page?.close();
await Promise.all([edge.close(), db.close(), site.close()]);
console.log(failed || !list.length ? `${mode}: сбоев ${failed} из ${list.length}` : `${mode}: ok, проверок ${list.length}`);
process.exit(failed || !list.length ? 1 : 0);
