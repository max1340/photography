// Проверки админки в демо-режиме: без входа, запись остаётся в памяти страницы. Запускаются из check-pages.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { wait } from './browser.mjs';

// Дата съёмки 3 февраля 2021, 10:20:30, записанная так, как её пишет фотоаппарат
function withShotDate(jpeg) {
  const tiff = Buffer.alloc(64);
  tiff.write('II'); tiff.writeUInt16LE(42, 2); tiff.writeUInt32LE(8, 4);
  const entry = (at, tag, type, count, value) => { tiff.writeUInt16LE(1, at); tiff.writeUInt16LE(tag, at + 2); tiff.writeUInt16LE(type, at + 4); tiff.writeUInt32LE(count, at + 6); tiff.writeUInt32LE(value, at + 10); };
  entry(8, 0x8769, 4, 1, 26);
  entry(26, 0x9003, 2, 20, 44);
  tiff.write('2021:02:03 10:20:30', 44);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]), head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), head, body, jpeg.subarray(2)]);
}

export function addAdminChecks(check, t) {
  const TABS = ['photos', 'home', 'menu', 'journal', 'texts'];
  const openAdmin = async (tab = 'photos', options) => { await t.open(`admin.html?demo#${tab}`, options); };
  const state = () => t.page.run(() => window.demo.state());
  const writes = () => t.page.run(() => window.demo.writes.flatMap(Object.keys));
  const toast = () => t.text('.toast.show');
  const toastSays = part => t.page.until(`сообщение «${part}»`, p => document.querySelector('.toast.show')?.innerText.includes(p), part);
  const press = selector => t.page.run(s => document.querySelector(s).click(), selector);
  const fill = (selector, value) => t.page.run((s, v) => {
    const el = document.querySelector(s);
    el.focus();
    if (el.type === 'checkbox') { if (el.checked !== v) el.click(); return; }
    el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, selector, value);
  const pick = async (...ids) => { for (const id of ids) await press(`.shot[data-id="${id}"]`); };
  const undo = async () => { await press('.toast .toast-act-btn'); await toastSays('Вернули как было'); };
  const setFiles = async (selector, files) => {
    const { root } = await t.page.send('DOM.getDocument');
    const { nodeId } = await t.page.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    await t.page.send('DOM.setFileInputFiles', { nodeId, files });
  };
  const inFolder = async fn => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mphoto-files-'));
    try { return await fn(dir); } finally { await fs.rm(dir, { recursive: true, force: true }); }
  };

  /* ---------- вход и вид ---------- */
  for (const width of [360, 1440]) {
    check('admin', `вкладки на ${width}`, async () => {
      for (const tab of TABS) {
        await openAdmin(tab, { width });
        assert.equal(await t.page.run(() => document.querySelector('.tab-content.active').id), 'tab-' + tab);
        await t.healthy();
        // Вертикальное фото не растягивает свою плитку
        assert.ok(await t.page.run(() => [...document.querySelectorAll('.tab-content.active .shot__img')].every(b => Math.abs(b.offsetWidth / b.offsetHeight - 1.5) < .03)), 'плитки разной высоты');
      }
    });
  }
  check('admin', 'на телефоне меню открывается и закрывается', async () => {
    await openAdmin('photos', { width: 360 });
    await t.page.click('#burgerAdminBtn');
    await wait(400);
    await t.page.click('.admin-nav [data-tab="home"]');
    await t.page.until('вкладка сменилась', () => document.querySelector('#tab-home.active') && !document.querySelector('.sidebar.open'));
  });
  check('admin', 'без демо нужен вход, на чужом адресе демо не работает', async () => {
    for (const address of ['admin.html', t.site.url.replace('127.0.0.1', 'mphoto.example') + '/admin.html?demo']) {
      await t.open(address, { wait: false });
      await t.page.until('виден вход', () => document.querySelector('#loginOverlay')?.classList.contains('active'));
      await wait(700);
      assert.equal(await t.page.run(() => getComputedStyle(document.querySelector('#dashboard')).display), 'none');
      assert.equal(await t.page.run(() => typeof window.demo), 'undefined');
    }
  });

  /* ---------- «Фото» ---------- */
  check('admin', 'три фото на сайт и «Отменить»', async () => {
    await openAdmin();
    assert.equal(await t.text('[data-filter="on"]'), 'На сайте 31');
    const before = await state();
    await pick('p5000', 'p5001', 'p5002');
    assert.equal(await t.text('#photoCount'), 'Выбрано 3');
    await press('[data-act="publish"]');
    await toastSays('На сайте');
    assert.equal(await t.text('[data-filter="on"]'), 'На сайте 34');
    assert.equal((await state()).site.counts.all, 34);
    await undo();
    assert.deepEqual(await state(), before);
    assert.equal(await t.text('[data-filter="on"]'), 'На сайте 31');
  });

  check('admin', 'Shift выделяет подряд, поиск и фильтры сужают список', async () => {
    await openAdmin();
    const second = { page: t.page };
    await t.page.click('.shot:nth-child(2)');
    await second.page.click('.shot:nth-child(5)', 8);
    assert.equal(await t.text('#photoCount'), 'Выбрано 4');
    await press('[data-filter="home"]');
    assert.equal(await t.count('.shot'), 10);
    assert.deepEqual(await t.page.run(() => [...document.querySelectorAll('.shot')].map(s => s.dataset.id)), (await state()).site.home);
    await press('[data-filter="all"]');
    await fill('#photoSearch', 'img_1007');
    assert.equal(await t.count('.shot'), 1);
    await fill('#photoSearch', 'кадр 12');
    assert.equal(await t.count('.shot'), 1);
    // Невидимые фото не остаются выделенными, чтобы их случайно не удалить
    assert.equal(await t.page.run(() => document.querySelector('#photoBar').hidden), true);
  });

  check('admin', 'на главную, раздел и год съёмки', async () => {
    await openAdmin();
    await pick('p5000', 'p0020');
    await press('[data-act="home"]');
    await toastSays('На главной');
    let s = await state();
    assert.deepEqual(s.site.home.slice(-2), ['p5000', 'p0020']);
    assert.ok(s.photos.p5000 && !s.hidden.p5000);
    await fill('#photoSection', 'people');
    await toastSays('Люди');
    s = await state();
    assert.ok(s.photos.p0020.sections.people);
    assert.equal(s.site.counts.people, 3);
    await fill('#photoSection', 'people');
    await t.page.until('убрано из раздела', () => window.demo.state().site.counts.people === 1);
    t.page.promptText = '2019';
    await press('[data-act="year"]');
    await toastSays('2019');
    assert.equal(new Date((await state()).photos.p0020.date).getUTCFullYear(), 2019);
    t.page.promptText = 'абв';
    const n = (await writes()).length;
    await press('[data-act="year"]');
    await wait(150);
    assert.equal((await writes()).length, n);
  });

  check('admin', 'фото из журнала удаляется только с подтверждением', async () => {
    await openAdmin();
    const before = await state();
    await pick('p0000');
    t.page.acceptDialogs = false;
    await press('[data-act="delete"]');
    await wait(150);
    assert.match(t.page.dialogs.at(-1), /журнал/i);
    assert.deepEqual(await state(), before);
    t.page.acceptDialogs = true;
    await press('[data-act="delete"]');
    await toastSays('Удалено');
    assert.equal((await state()).photos.p0000, undefined);
    assert.ok(!(await state()).site.home.includes('p0000'));
    await undo();
    assert.deepEqual(await state(), before);
    const asked = t.page.dialogs.length;
    await pick('p0009');
    await press('[data-act="delete"]');
    await toastSays('Удалено');
    assert.equal(t.page.dialogs.length, asked);
  });

  check('admin', 'запись не прошла: видно сообщение, список прежний', async () => {
    await openAdmin();
    const before = await state();
    await pick('p0009', 'p0010');
    await t.page.run(() => { window.demo.fail = true; });
    await press('[data-act="unpublish"]');
    await toastSays('Не сохранилось, проверьте интернет');
    assert.deepEqual(await state(), before);
    assert.equal(await t.text('[data-filter="on"]'), 'На сайте 31');
    assert.equal(await t.count('.shot'), 43);
  });

  check('admin', '«Изменить»: поля, дата, код виден буквами', async () => {
    await openAdmin();
    await pick('p0009');
    await press('[data-act="edit"]');
    await t.page.until('окно открылось', () => document.querySelector('#photoDialog').open);
    await fill('#photoForm [name="title_ru"]', '<img src=x onerror="window.hacked=2">');
    await fill('#photoForm [name="place_en"]', 'Vienna');
    await fill('#photoForm [name="day"]', '2020-05-06');
    await fill('#photoForm [name="section"][value="people"]', true);
    await press('#photoForm [type="submit"]');
    await toastSays('Сохранено');
    const p = (await state()).photos.p0009;
    assert.deepEqual([p.title.ru, p.place, new Date(p.date).toISOString().slice(0, 10), p.sections], ['<img src=x onerror="window.hacked=2">', { en: 'Vienna' }, '2020-05-06', { people: true }]);
    assert.match(await t.text('.shot[data-id="p0009"]'), /<img src=x/);
    assert.equal(await t.page.run(() => window.hacked), undefined);
    assert.equal(await t.page.run(() => document.querySelector('#photoDialog').open), false);
  });

  check('admin', 'из трёх файлов один сломан: два добавлены, про третий сказано', async () => inFolder(async dir => {
    await openAdmin();
    const { data } = await t.page.send('Page.captureScreenshot', { format: 'jpeg', quality: 60 });
    const jpeg = Buffer.from(data, 'base64'), file = name => path.join(dir, name);
    await Promise.all([fs.writeFile(file('one.jpg'), withShotDate(jpeg)), fs.writeFile(file('IMG_7.HEIC'), 'не картинка'), fs.writeFile(file('two.jpg'), jpeg)]);
    await setFiles('#uploadInput', ['one.jpg', 'IMG_7.HEIC', 'two.jpg'].map(file));
    await toastSays('Загружено 2');
    const { hidden } = await state(), added = Object.values(hidden).filter(p => !/^IMG_/.test(p.name));
    assert.deepEqual(added.map(p => p.name).sort(), ['one.jpg', 'two.jpg']);
    const one = added.find(p => p.name === 'one.jpg'), two = added.find(p => p.name === 'two.jpg');
    assert.equal(one.date, Date.UTC(2021, 1, 3, 10, 20, 30));
    assert.ok(Math.abs(two.date - Date.now()) < 60000 && two.w === 1440 && two.h === 900);
    assert.match(await t.text('#uploadReport'), /IMG_7\.HEIC.*сохраните фото в JPEG/);
    assert.equal(await t.text('#photoCount'), 'Выбрано 2');
  }));

  check('admin-big', '1000 фото: фильтр быстрый', async () => {
    await openAdmin();
    assert.equal(await t.count('.shot'), 1012);
    for (const filter of ['off', 'all']) {
      const ms = await t.page.run(async f => {
        const from = performance.now();
        document.querySelector(`[data-filter="${f}"]`).click();
        await new Promise(done => requestAnimationFrame(() => setTimeout(done)));
        return performance.now() - from;
      }, filter);
      assert.ok(ms < 500, `${filter}: ${ms} мс`);
    }
    await t.healthy();
  });

  check('admin', 'правки с другого устройства подхватываются, когда вкладка снова на экране', async () => {
    await openAdmin('home');
    await t.page.run(() => { window.demo.put({ 'site/home': ['p0007', 'p0002'] }); document.dispatchEvent(new Event('visibilitychange')); });
    await t.page.until('список обновился', () => document.querySelectorAll('.fav').length === 2);
    await press('.fav[data-id="p0002"] [data-step="-1"]');
    await t.page.until('порядок от нового списка', () => window.demo.state().site.home.join() === 'p0002,p0007');
  });

  /* ---------- «Главная» ---------- */
  check('admin', '«Главная»: порядок, убрать, подсказка', async () => {
    await openAdmin('home');
    const { home } = (await state()).site;
    await press(`.fav[data-id="${home[2]}"] [data-step="-1"]`);
    await t.page.until('переставлено', id => window.demo.state().site.home[1] === id, home[2]);
    assert.deepEqual(await t.page.run(() => [...document.querySelectorAll('.fav')].map(f => f.dataset.id)), (await state()).site.home);
    // Две быстрых стрелки подряд не теряются
    await t.page.run(id => { for (let i = 0; i < 2; i++) document.querySelector(`.fav[data-id="${id}"] [data-step="1"]`).click(); }, home[0]);
    await t.page.until('две стрелки', id => window.demo.state().site.home.indexOf(id) === 2, home[0]);
    await press(`.fav[data-id="${home[5]}"] [data-off]`);
    await toastSays('Убрано с главной');
    assert.ok((await state()).photos[home[5]] && !(await state()).site.home.includes(home[5]));
    assert.deepEqual([...new Set(await writes())], ['site/home']);
    assert.equal(await t.page.run(() => document.querySelector('#homeHint').hidden), true);
    await press('#homeAdd');
    await t.page.until('открылись фото', () => document.querySelector('#tab-photos.active'));
    await t.page.run(() => { [...document.querySelectorAll('.shot')].slice(0, 25).forEach(s => s.click()); document.querySelector('[data-act="home"]').click(); });
    await toastSays('На главной');
    await press('.admin-nav [data-tab="home"]');
    assert.match(await t.text('#homeHint'), /На главной лучше 8–12 кадров/);
  });

  /* ---------- «Меню» ---------- */
  check('admin', '«Меню»: добавить, назвать, скрыть, удалить раздел', async () => {
    await openAdmin('menu');
    await press('#addSection');
    await t.page.until('раздел появился', () => document.querySelectorAll('.section-row').length === 2);
    const id = await t.page.run(() => document.querySelectorAll('.section-row')[1].dataset.id);
    assert.match(id, /^s[a-z0-9]+$/);
    assert.match(await t.text(`.section-row[data-id="${id}"]`), /Появится в меню, когда в нём будут фото/);
    await fill(`.section-row[data-id="${id}"] [name="ru"]`, 'Город');
    await fill(`.section-row[data-id="${id}"] [name="en"]`, 'City');
    await t.page.until('названия записаны', i => { const s = window.demo.state().site.sections.find(x => x.id === i); return s.ru === 'Город' && s.en === 'City'; }, id);
    await fill(`.section-row[data-id="${id}"] [name="ru"]`, '  ');
    await toastSays('Нужно название');
    assert.equal(await t.page.run(i => document.querySelector(`.section-row[data-id="${i}"] [name="ru"]`).value, id), 'Город');
    await press(`.section-row[data-id="${id}"] [data-step="-1"]`);
    await t.page.until('раздел поднялся', i => window.demo.state().site.sections[0].id === i, id);
    await fill('.section-row[data-id="people"] [name="on"]', false);
    await t.page.until('раздел скрыт', () => window.demo.state().site.sections[1].on === false);
    await fill('#showJournal', false);
    await t.page.until('журнал скрыт', () => window.demo.state().site.journal === false);
    assert.ok((await writes()).every(p => ['site/sections', 'site/counts', 'site/journal'].includes(p)));
    await press('.section-row[data-id="people"] [data-delete]');
    await toastSays('Раздел удалён');
    assert.match(t.page.dialogs.at(-1), /Фото останутся в галерее/);
    assert.ok((await state()).photos.p0004 && !(await state()).photos.p0004.sections);
    await undo();
    assert.ok((await state()).photos.p0004.sections.people);
  });

  /* ---------- «Тексты» ---------- */
  check('admin', '«Тексты»: пишет только своё, несохранённое не теряется молча', async () => {
    await openAdmin('texts');
    assert.equal(await t.page.run(() => document.querySelector('#textsForm [name="about_ru"]').value), 'Снимаю горы и дороги.');
    await fill('#textsForm [name="about_en"]', 'Hello');
    await fill('#textsForm [name="email"]', 'a@b.co');
    t.page.acceptDialogs = false;
    await press('.admin-nav [data-tab="photos"]');
    assert.equal(t.page.dialogs.length, 1);
    assert.ok(await t.count('#tab-texts.active'));
    await press('#textsForm [type="submit"]');
    await toastSays('Сохранено');
    const { site } = await state();
    assert.deepEqual([site.about, site.contacts.email, site.contacts.place.ru], [{ ru: 'Снимаю горы и дороги.', en: 'Hello' }, 'a@b.co', 'Израиль']);
    assert.deepEqual(await writes(), ['site/about', 'site/contacts']);
    await press('.admin-nav [data-tab="photos"]');
    assert.ok(await t.count('#tab-photos.active'));
    assert.equal(t.page.dialogs.length, 1);
  });

  /* ---------- «Журнал» ---------- */
  check('admin', 'журнал: новая запись, перевод, удаление', async () => {
    await openAdmin('journal');
    assert.equal(await t.count('#postGrid .card'), 3);
    await press('#postGrid [data-post="edit"]');
    assert.equal(await t.page.run(() => document.querySelector('#postForm [name="date"]').value), '28 августа 2026');
    assert.ok(await t.page.run(() => document.querySelector('#postForm [name="title"]').parentElement.offsetTop > document.querySelector('#pickPhotos').offsetTop + 20), 'подпись прилипла к кнопке');
    await press('#postDialog [data-close]');
    await press('#addPost');
    await press('#postForm [type="submit"]');
    await toastSays('Нужен заголовок');
    await fill('#postForm [name="title"]', '<b>Весна</b> <img src=x onerror="window.hacked=3">');
    await press('#postForm [type="submit"]');
    await toastSays('Добавьте хотя бы одно фото');
    await fill('#postForm [name="content"]', 'Первый **абзац**.\n\nВторой <script>window.hacked=4</script>');
    assert.match(await t.text('#postPreview'), /<b>Весна<\/b>.*Первый абзац\. Второй <script>/);
    await press('#pickPhotos');
    await t.page.until('список фото', () => document.querySelectorAll('#pickerGrid .picker-tile').length === 43);
    await press('#pickerGrid .picker-tile:nth-child(3)');
    await press('#pickerGrid .picker-tile:nth-child(1)');
    await press('#pickerDone');
    await t.page.until('фото в записи', () => document.querySelectorAll('.thumb-tile').length === 2);
    await press('.thumb-tile:nth-child(2) [data-photo="cover"]');
    const images = await t.page.run(() => [...document.querySelectorAll('.thumb-tile img')].map(i => i.src));
    await press('#postForm [type="submit"]');
    await toastSays('Сохранено');
    let s = await state();
    const id = Object.keys(s.posts_ru).find(k => s.posts_ru[k].title.startsWith('<b>'));
    assert.equal(s.posts_ru[id].images.length, 2);
    assert.ok(images[0].endsWith(s.posts_ru[id].img.split('/').pop()));
    assert.equal(s.posts_ru[id].excerpt, 'Первый абзац. Второй <script>window.hacked=4</script>');
    assert.deepEqual([s.posts_en[id].title, s.posts_en[id].content, s.posts_en[id].images], ['', '', s.posts_ru[id].images]);
    assert.equal(await t.page.run(() => window.hacked), undefined);
    await press('[data-post-lang="en"]');
    assert.match(await t.text(`#postGrid .card[data-id="${id}"]`), /Нет перевода/);
    await press(`#postGrid .card[data-id="${id}"] [data-post="edit"]`);
    assert.equal(await t.page.run(() => document.querySelector('#postForm [name="title"]').value), '');
    await fill('#postForm [name="title"]', 'Spring');
    await press('#postForm [type="submit"]');
    await toastSays('Сохранено');
    s = await state();
    assert.equal(s.posts_en[id].title, 'Spring');
    assert.match(s.posts_ru[id].title, /Весна/);
    await press(`#postGrid .card[data-id="${id}"] [data-post="copy"]`);
    await toastSays('Копия');
    assert.equal(await t.count('#postGrid .card'), 5);
    await press(`#postGrid .card[data-id="${id}"] [data-post="delete"]`);
    await toastSays('Удалено');
    assert.equal((await state()).posts_ru[id], undefined);
    await undo();
    assert.deepEqual((await state()).posts_ru[id], s.posts_ru[id]);
  });

  check('admin', 'журнал: черновик не теряется, языки видны только здесь', async () => {
    await openAdmin('journal');
    await press('#addPost');
    await fill('#postForm [name="title"]', 'Недописанное');
    await wait(700);
    await press('#postDialog [data-close]');
    assert.equal(await t.page.run(() => document.querySelector('#postDialog').open), false);
    await press('#addPost');
    assert.equal(await t.page.run(() => document.querySelector('#postForm [name="title"]').value), 'Недописанное');
    assert.match(await toast(), /Черновик/);
    await press('.toast .toast-act-btn');
    assert.equal(await t.page.run(() => document.querySelector('#postForm [name="title"]').value), '');
    await press('#postDialog [data-close]');
    const seen = () => t.page.run(() => document.querySelector('[data-post-lang]').offsetParent !== null);
    assert.equal(await seen(), true);
    await press('.admin-nav [data-tab="photos"]');
    assert.equal(await seen(), false);
  });

  /* ---------- находки ревью ---------- */
  const writeJpegs = async (dir, ...names) => {
    const { data } = await t.page.send('Page.captureScreenshot', { format: 'jpeg', quality: 40 });
    const files = names.map(name => path.join(dir, name));
    await Promise.all(files.map(f => fs.writeFile(f, Buffer.from(data, 'base64'))));
    return files;
  };
  const addedNames = async () => Object.values((await state()).hidden).map(p => p.name).filter(n => !/^IMG_/.test(n)).sort();

  check('admin', 'вторая пачка фото во время загрузки не пропадает', async () => inFolder(async dir => {
    await openAdmin();
    const [first, second] = await writeJpegs(dir, 'a.jpg', 'b.jpg');
    await t.page.run(() => { window.demo.delay = 500; });
    await setFiles('#uploadInput', [first]);
    await t.page.until('загрузка идёт', () => /из 1/.test(document.querySelector('#uploadProgress').innerText));
    await setFiles('#uploadInput', [second]);
    await toastSays('Загружено 2');
    assert.deepEqual(await addedNames(), ['a.jpg', 'b.jpg']);
    assert.equal(await t.text('#photoCount'), 'Выбрано 2');
  }));

  check('admin', 'ответ базы потерялся: фото не просят загрузить второй раз', async () => inFolder(async dir => {
    await openAdmin();
    const files = await writeJpegs(dir, 'a.jpg');
    await t.page.run(() => { window.demo.lost = true; });
    await setFiles('#uploadInput', files);
    await toastSays('Загружено 1');
    assert.equal(await t.page.run(() => document.querySelector('#uploadReport').hidden), true);
    assert.deepEqual(await addedNames(), ['a.jpg']);
    await press('[data-act="reset"]');
    await pick('p0009');
    await press('[data-act="unpublish"]');
    await t.page.until('на экране то, что в базе', () => /30/.test(document.querySelector('[data-filter="on"]').innerText));
  }));

  check('admin', 'вкладка не скрывалась, а с телефона уже поменяли: правки не затираются', async () => {
    await openAdmin();
    await pick('p5000');
    await t.page.run(() => {
      const { hidden, site } = window.demo.state();
      window.demo.put({ 'hidden/p5000': null, 'photos/p5000': hidden.p5000, 'site/home': [...site.home, 'p5000'], 'site/counts': { all: 32, people: 1 } });
      const now = Date.now;
      Date.now = () => now() + 60000;
    });
    await fill('#photoSection', 'people');
    await toastSays('Люди');
    const s = await state();
    assert.equal(s.hidden.p5000, undefined);
    assert.ok(s.photos.p5000.sections.people);
    assert.deepEqual([s.site.counts, s.site.home.at(-1)], [{ all: 32, people: 2 }, 'p5000']);
  });

  check('admin', '«Отменить» остаётся, пока новое действие его не задевает', async () => inFolder(async dir => {
    await openAdmin();
    const files = await writeJpegs(dir, 'a.jpg');
    const before = await state();
    await pick('p5000');
    await press('[data-act="publish"]');
    await toastSays('На сайте');
    // Сообщение «Загружено» заменит кнопку, поэтому смотрим на неё в тот миг, когда фото уже записано
    await t.page.run(() => {
      const box = document.querySelector('#toast'), put = window.demo.writes.push.bind(window.demo.writes);
      window.demo.writes.push = (...x) => { window.sawUndo = Boolean(box.querySelector('.toast-act-btn') && box.classList.contains('show')); return put(...x); };
    });
    await setFiles('#uploadInput', files);
    await toastSays('Загружено 1');
    assert.equal(await t.page.run(() => window.sawUndo), true);
    assert.ok(before.hidden.p5000);
  }));

  check('admin', '«Отменить» не стирает то, что сделано после', async () => {
    await openAdmin('home');
    const { home } = (await state()).site;
    await press(`.fav[data-id="${home[5]}"] [data-off]`);
    await toastSays('Убрано с главной');
    await press(`.fav[data-id="${home[0]}"] [data-step="1"]`);
    await t.page.until('переставлено', id => window.demo.state().site.home[1] === id, home[0]);
    await t.page.until('кнопка ушла', () => !document.querySelector('.toast.show .toast-act-btn'));
  });

  check('admin', 'медленная связь: видно «Сохраняю», тексты считаются несохранёнными до ответа', async () => {
    await openAdmin('texts');
    await fill('#textsForm [name="email"]', 'a@b.co');
    await t.page.run(() => { window.demo.delay = 1500; });
    await press('#textsForm [type="submit"]');
    await toastSays('Сохраняю');
    t.page.acceptDialogs = false;
    await press('.admin-nav [data-tab="photos"]');
    assert.equal(t.page.dialogs.length, 1);
    await toastSays('Сохранено');
    await press('.admin-nav [data-tab="photos"]');
    assert.ok(await t.count('#tab-photos.active'));
  });

  check('admin', 'запись на двух языках удаляется только с подтверждением', async () => {
    await openAdmin('journal');
    await press('[data-post-lang="en"]');
    const before = await state(), selector = '#postGrid .card[data-id="item_1787566000000"]';
    assert.match(await t.text(selector), /Нет перевода/);
    t.page.acceptDialogs = false;
    await press(`${selector} [data-post="delete"]`);
    await wait(150);
    assert.match(t.page.dialogs.at(-1) ?? 'не спросили', /обеих версиях/);
    assert.deepEqual(await state(), before);
  });

  /* ---------- бэкап ---------- */
  check('admin', 'бэкап: туда и обратно одно и то же, испорченный файл ничего не меняет', async () => inFolder(async dir => {
    await openAdmin();
    await t.page.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
    const saved = async () => {
      for (let i = 0; i < 60; i++) {
        const name = (await fs.readdir(dir)).find(f => /^mphoto-.*\.json$/.test(f));
        if (name) { await wait(150); const file = path.join(dir, name), body = await fs.readFile(file, 'utf8'); await fs.rm(file); return body; }
        await wait(50);
      }
      throw new Error('файл не скачался');
    };
    await t.page.run(() => window.demo.put({ 'site/journal': false, 'site/contacts/email': 'new@phone.co' }));
    await t.page.run(() => { window.demo.fail = true; });
    await press('#exportBtn');
    await toastSays('Бэкап не скачан');
    await t.page.run(() => { window.demo.fail = false; });
    const before = await state();
    await press('#exportBtn');
    const backup = await saved(), good = path.join(dir, 'good.json'), bad = path.join(dir, 'bad.json');
    assert.equal(JSON.parse(backup).version, 2);
    assert.equal(JSON.parse(backup).site.contacts.email, 'new@phone.co', 'в бэкапе нет правки с телефона');
    await fs.writeFile(good, backup);
    await pick('p0009', 'p0010');
    await press('[data-act="delete"]');
    await toastSays('Удалено');
    const changed = await state(), broken = JSON.parse(backup);
    broken.photos.p0009.url = '';
    await fs.writeFile(bad, JSON.stringify(broken));
    await setFiles('#importInput', [bad]);
    await t.page.until('причина названа', () => /p0009.*нет адреса/.test(document.querySelector('#importReport').innerText));
    assert.deepEqual(await state(), changed);
    await fs.writeFile(bad, 'это не json');
    await setFiles('#importInput', [bad]);
    await t.page.until('причина названа', () => /не бэкап/i.test(document.querySelector('#importReport').innerText));
    assert.deepEqual(await state(), changed);
    await setFiles('#importInput', [good]);
    await toastSays('Данные заменены');
    assert.match(t.page.dialogs.at(-1), /Сейчас 41 фото, в файле 43/);
    assert.deepEqual(await state(), before);
    assert.equal(Object.keys(JSON.parse(await saved()).photos).length, 29);
  }));
}
