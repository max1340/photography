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
  const pick = async (...ids) => { for (const id of ids) await press(`.shot[data-id="${id}"] .shot__pick`); };
  // Вопросы задаёт сама админка, а не браузер
  const asks = part => t.page.until(`вопрос «${part}»`, p => { const d = document.querySelector('#askDialog'); return d?.open && d.innerText.replace(/\s+/g, ' ').includes(p); }, part);
  const answer = async yes => { await press(yes ? '#askYes' : '#askNo'); await t.page.until('вопрос закрылся', () => !document.querySelector('#askDialog').open); };
  const isOpen = selector => t.page.run(s => document.querySelector(s).open, selector);
  const toSection = async id => { await press('#sectionBtn'); await press(`#sectionMenu [data-section="${id}"]`); };
  const drag = (from, to) => t.page.run((a, b) => {
    const data = new DataTransfer(), one = document.querySelector(a), two = document.querySelector(b), r = two.getBoundingClientRect();
    const fire = (el, type, x) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data, clientX: x, clientY: r.top + r.height / 2 }));
    fire(one, 'dragstart', 0);
    fire(two, 'dragover', r.left + 2);
    fire(two, 'drop', r.left + 2);
    fire(one, 'dragend', 0);
  }, from, to);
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
        assert.ok(await t.page.run(() => [...document.querySelectorAll('.tab-content.active .mat')].every(b => Math.abs(b.offsetWidth / b.offsetHeight - 1) < .03)), 'плитки разной высоты');
        // Крестик одного фото не перекрывает стрелку соседнего
        const over = await t.page.run(() => {
          const all = [...document.querySelectorAll('.tab-content.active .ib')].map(b => b.getBoundingClientRect());
          return all.flatMap((a, i) => all.slice(i + 1).filter(b => Math.min(a.right, b.right) - Math.max(a.left, b.left) > .5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > .5)).length;
        });
        assert.equal(over, 0, `${tab}: кнопки перекрываются`);
      }
    });
  }
  check('admin', 'на телефоне все вкладки видны сразу', async () => {
    await openAdmin('photos', { width: 360 });
    await t.page.run(() => { document.querySelector('#logoutBtn').hidden = false; });   // в демо этой кнопки нет
    const boxes = await t.page.run(() => [...document.querySelectorAll('.top a, .top button')].filter(b => b.offsetParent).map(b => { const r = b.getBoundingClientRect(); return [b.innerText, r.left, r.right, r.height]; }));
    assert.equal(boxes.length, 8);
    for (const [name, left, right, height] of boxes) assert.ok(left >= 0 && right <= 360 && height >= 44, `${name}: ${left} ${right} ${height}`);
    await t.page.click('.admin-nav [data-tab="home"]');
    await t.page.until('вкладка сменилась', () => document.querySelector('#tab-home.active'));
  });
  check('admin', 'на телефоне фильтры не слипаются, выделенные не занимают пол-экрана', async () => {
    await openAdmin('photos', { width: 360 });
    const gaps = await t.page.run(() => [...document.querySelectorAll('#photoFilters button')].map(b => { const r = document.createRange(); r.selectNodeContents(b); return r.getBoundingClientRect(); }).map((r, i, all) => (i ? r.left - all[i - 1].right : 99)));
    assert.ok(Math.min(...gaps) >= 12, 'между фильтрами ' + gaps.map(Math.round));
    // Одно фото на сайте, другое нет: видны все действия сразу
    await pick('p5000', 'p0020');
    const bar = await t.page.run(() => { const r = document.querySelector('#photoBar').getBoundingClientRect(); return { top: r.top, height: r.height, all: [...document.querySelectorAll('#photoBar button')].every(b => b.offsetParent) }; });
    assert.ok(bar.all && bar.height <= 160, JSON.stringify(bar));
    await press('#sectionBtn');
    const menu = await t.page.run(() => { const r = document.querySelector('#sectionMenu').getBoundingClientRect(); return { left: r.left, right: r.right, bottom: r.bottom }; });
    assert.ok(menu.bottom <= bar.top && menu.left >= 0 && menu.right <= 360, 'меню разделов закрывает кнопки: ' + JSON.stringify([menu, bar]));
  });
  for (const [width, height] of [[360, 640], [1440, 900], [1024, 600]]) {
    check('admin', `окно фото на ${width}: любой кадр виден целиком`, async () => {
      await openAdmin('photos', { width, height });
      const all = Object.values((await state()).photos), tall = all.find(p => p.h > p.w), long = all.find(p => p.w > p.h);
      for (const { id, w, h } of [tall, long]) {
        await press(`.shot[data-id="${id}"] .shot__open`);
        await t.page.until('кадр загрузился', () => { const i = document.querySelector('#photoPreview'); return i.complete && i.naturalWidth; });
        const seen = await t.page.run(() => {
          const box = s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, r.width / r.height]; };
          return { img: box('#photoPreview'), place: box('.photo-win__img'), win: box('#photoDialog .win__body'), fields: box('.photo-win__fields') };
        });
        const [left, top, right, bottom, ratio] = seen.img, p = seen.place;
        assert.ok(left >= p[0] && top >= p[1] && right <= p[2] && bottom <= Math.min(p[3], seen.win[3]), `${id}: ${JSON.stringify(seen)}`);
        assert.ok(Math.abs(ratio - w / h) < .02, `${id}: кадр сплющен, ${ratio} вместо ${w / h}`);
        assert.ok(right - left > 60 && (right <= seen.fields[0] || bottom <= seen.fields[1]), `${id}: кадр на полях`);
        await press('#photoDialog [data-close]');
        await t.page.until('окно закрылось', () => !document.querySelector('dialog[open]'));
      }
    });
  }
  for (const [width, height] of [[360, 640], [1440, 900]]) {
    check('admin', `окна на ${width}: главная кнопка видна без прокрутки, вбок не прокручивается`, async () => {
      const windows = [
        ['photos', '#photoDialog', () => document.querySelector('.shot__open').click()],
        ['photos', '#yearDialog', () => { document.querySelector('.shot__pick').click(); document.querySelector('[data-act="year"]').click(); }],
        ['photos', '#askDialog', () => { document.querySelector('.shot[data-id="p0000"] .shot__pick').click(); document.querySelector('[data-act="delete"]').click(); }],
        ['photos', '#backupDialog', () => document.querySelector('#openBackup').click()],
        ['home', '#pickerDialog', () => document.querySelector('#homeAdd').click()],
        ['journal', '#postDialog', () => document.querySelector('[data-post="edit"]').click()]
      ];
      for (const [tab, selector, act] of windows) {
        await openAdmin(tab, { width, height });
        await t.page.run(act);
        await t.page.until(`открылось ${selector}`, s => document.querySelector(s).open, selector);
        const seen = await t.page.run(s => {
          const d = document.querySelector(s), box = b => { const r = b.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
          const main = [...d.querySelectorAll('.btn--main')].filter(b => b.offsetParent), small = [...d.querySelectorAll('button, .btn')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 40).map(b => b.className + b.innerText);
          // Надпись не прижата к краям кнопки, даже самая длинная
          if (main[0]?.id === 'pickerDone') [...d.querySelectorAll('.picker-tile')].slice(0, 20).forEach(b => b.click());
          const words = document.createRange();
          words.selectNodeContents(main[0]);
          const tight = Math.min(words.getBoundingClientRect().left - box(main[0]).left, box(main[0]).right - words.getBoundingClientRect().right);
          return { tight, main: main.map(box), wide: d.scrollWidth - d.clientWidth, focus: document.activeElement.matches('[data-close]'), inside: d.contains(document.activeElement), small };
        }, selector);
        assert.equal(seen.main.length, 1, `${selector}: главная кнопка должна быть одна`);
        const [b] = seen.main;
        assert.ok(b.top >= 0 && b.bottom <= height && b.left >= 0 && b.right <= width, `${selector}: ${JSON.stringify(b)}`);
        assert.ok(seen.tight >= 12, `${selector}: надпись прижата к краю кнопки, ${seen.tight}`);
        assert.ok(seen.wide <= 0, `${selector}: прокрутка вбок ${seen.wide}`);
        assert.ok(seen.inside && !seen.focus, `${selector}: фокус на крестике или снаружи`);
        assert.deepEqual(seen.small, [], `${selector}: мелкие кнопки`);
      }
    });
  }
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
    await t.page.click('.shot:nth-child(2) .shot__pick');
    // Когда уже что-то выделено, клик по самому фото тоже выделяет
    await second.page.click('.shot:nth-child(5) .shot__open', 8);
    assert.equal(await isOpen('#photoDialog'), false);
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
    await toSection('people');
    await toastSays('Люди');
    s = await state();
    assert.ok(s.photos.p0020.sections.people);
    assert.equal(s.site.counts.people, 3);
    assert.equal(await t.page.run(() => { document.querySelector('#sectionBtn').click(); return document.querySelector('#sectionMenu [data-section]').getAttribute('aria-checked'); }), 'true');
    await press('#sectionMenu [data-section="people"]');
    await t.page.until('убрано из раздела', () => window.demo.state().site.counts.people === 1);
    await press('[data-act="year"]');
    await fill('#yearForm [name="year"]', '2019');
    await press('#yearForm [type="submit"]');
    await toastSays('2019');
    assert.equal(new Date((await state()).photos.p0020.date).getUTCFullYear(), 2019);
    const n = (await writes()).length;
    await press('[data-act="year"]');
    await fill('#yearForm [name="year"]', '19');
    await press('#yearForm [type="submit"]');
    assert.match(await t.text('#yearDialog'), /четыре цифры/);
    assert.equal(await isOpen('#yearDialog'), true);
    await press('#yearDialog [data-close]');
    assert.equal((await writes()).length, n);
  });

  check('admin', 'фото из журнала удаляется только с подтверждением', async () => {
    await openAdmin();
    const before = await state();
    await pick('p0000');
    await press('[data-act="delete"]');
    await asks('Рассвет в Татрах');
    await answer(false);
    assert.deepEqual(await state(), before);
    await press('[data-act="delete"]');
    await asks('журнал');
    await answer(true);
    await toastSays('Удалено');
    assert.equal((await state()).photos.p0000, undefined);
    assert.ok(!(await state()).site.home.includes('p0000'));
    await undo();
    assert.deepEqual(await state(), before);
    await pick('p0009');
    await press('[data-act="delete"]');
    await toastSays('Удалено');
    assert.equal(await isOpen('#askDialog'), false);
    assert.deepEqual(t.page.dialogs, [], 'вопросы задаёт админка, а не браузер');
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

  check('admin', 'окно фото: поля, дата, код виден буквами', async () => {
    await openAdmin();
    await press('.shot[data-id="p0009"] .shot__open');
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

  check('admin', 'окно фото: на сайт и на главную одним сохранением', async () => {
    await openAdmin();
    const before = await state(), box = name => `#photoForm [name="${name}"]`, on = name => t.page.run(s => document.querySelector(s).checked, box(name));
    await press('.shot[data-id="p5000"] .shot__open');
    assert.deepEqual([await on('on'), await on('home')], [false, false]);
    await fill(box('home'), true);
    assert.equal(await on('on'), true, 'на главной бывает только то, что на сайте');
    await fill(box('title_ru'), 'Новое');
    await press('#photoForm [type="submit"]');
    await toastSays('Сохранено');
    let s = await state();
    assert.deepEqual([s.photos.p5000.title, s.hidden.p5000, s.site.home.at(-1), s.site.counts.all], [{ ru: 'Новое' }, undefined, 'p5000', 32]);
    await undo();
    assert.deepEqual(await state(), before);
    await press('.shot[data-id="p0003"] .shot__open');
    assert.deepEqual([await on('on'), await on('home')], [true, true]);
    await fill(box('on'), false);
    assert.equal(await on('home'), false);
    await press('#photoForm [type="submit"]');
    await toastSays('Сохранено');
    s = await state();
    assert.ok(s.hidden.p0003 && !s.photos.p0003 && !s.site.home.includes('p0003'));
    await press('.shot[data-id="p0009"] .shot__open');
    await press('#photoDelete');
    await toastSays('Удалено');
    assert.equal(await isOpen('#photoDialog'), false);
    assert.equal((await state()).photos.p0009, undefined);
  });

  check('admin', 'окно фото: несохранённое не теряется от Esc', async () => {
    await openAdmin();
    await t.page.click('.shot[data-id="p0009"] .shot__open');
    await t.page.until('окно открылось', () => document.querySelector('#photoDialog').open);
    await fill('#photoForm [name="title_ru"]', 'Не потеряй');
    await t.page.key('Escape');
    await asks('без сохранения');
    // Второй Esc отвечает «вернуться», третий снова спрашивает
    for (let i = 0; i < 3; i++) await t.page.key('Escape');
    await wait(150);
    assert.equal(await isOpen('#photoDialog'), true);
    assert.equal(await t.page.run(() => document.querySelector('#photoForm [name="title_ru"]').value), 'Не потеряй');
    if (!await isOpen('#askDialog')) await press('#photoDialog [data-close]');
    await asks('без сохранения');
    await answer(true);
    await t.page.until('окно фото закрылось', () => !document.querySelector('dialog[open]'));
    await press('.shot[data-id="p0009"] .shot__open');
    assert.notEqual(await t.page.run(() => document.querySelector('#photoForm [name="title_ru"]').value), 'Не потеряй');
    await t.page.key('Escape');
    await t.page.until('без правок закрывается сразу', () => !document.querySelector('dialog[open]'));
  });

  check('admin', 'фото можно бросить на страницу в любом месте', async () => {
    await openAdmin();
    const { data } = await t.page.send('Page.captureScreenshot', { format: 'jpeg', quality: 40 });
    await t.page.run(b64 => {
      const files = new DataTransfer();
      files.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'drop.jpg', { type: 'image/jpeg' }));
      const fire = type => document.querySelector('.top').dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: files }));
      fire('dragenter');
      window.sawNote = !document.querySelector('#dropNote').hidden;
      fire('dragover');
      fire('drop');
    }, data);
    assert.equal(await t.page.run(() => window.sawNote), true);
    await toastSays('Загружено 1');
    assert.equal(await t.page.run(() => document.querySelector('#dropNote').hidden), true);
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
    // Добавить можно прямо отсюда, и предлагается только то, чего на главной ещё нет
    await press('#homeAdd');
    await t.page.until('список фото', () => document.querySelectorAll('#pickerGrid .picker-tile').length === 34);
    assert.equal(await t.page.run(() => document.querySelector('#pickerDone').disabled), true);
    await t.page.run(() => [...document.querySelectorAll('.picker-tile')].slice(0, 15).forEach(s => s.click()));
    assert.equal(await t.text('#pickerDone'), 'Добавить 15 фото');
    await press('#pickerDone');
    await toastSays('На главной');
    assert.equal((await state()).site.home.length, 24);
    assert.match(await t.text('#homeHint'), /На главной лучше 8–12 кадров/);
  });

  check('admin', '«Главная»: фото переставляется мышкой', async () => {
    await openAdmin('home');
    const { home } = (await state()).site, tile = i => `.fav[data-id="${home[i]}"]`;
    await drag(tile(4), tile(1));
    await t.page.until('переставлено', id => window.demo.state().site.home[1] === id, home[4]);
    assert.deepEqual((await state()).site.home, [home[0], home[4], home[1], home[2], home[3], ...home.slice(5)]);
    await press(`${tile(0)} .shot__open`);
    assert.equal(await isOpen('#photoDialog'), true);
  });

  /* ---------- «Меню» ---------- */
  check('admin', '«Меню»: добавить, назвать, скрыть, удалить раздел', async () => {
    await openAdmin('menu');
    assert.equal(await t.text('#menuPreview'), 'M.Photo Галерея Люди Журнал Обо мне EN');
    await press('#addSection');
    await t.page.until('раздел появился', () => document.querySelectorAll('.section-row').length === 2);
    const id = await t.page.run(() => document.querySelectorAll('.section-row')[1].dataset.id);
    assert.match(id, /^s[a-z0-9]+$/);
    assert.match(await t.text(`.section-row[data-id="${id}"]`), /Появится в меню, когда в нём будут фото/);
    await fill(`.section-row[data-id="${id}"] [name="ru"]`, 'Город');
    await fill(`.section-row[data-id="${id}"] [name="en"]`, 'City');
    await t.page.until('названия записаны', i => { const s = window.demo.state().site.sections.find(x => x.id === i); return s.ru === 'Город' && s.en === 'City'; }, id);
    await fill(`.section-row[data-id="${id}"] [name="ru"]`, '  ');
    assert.match(await t.text(`.section-row[data-id="${id}"]`), /Нужно название/);
    assert.equal(await t.page.run(i => document.querySelector(`.section-row[data-id="${i}"] [name="ru"]`).value, id), 'Город');
    await press(`.section-row[data-id="${id}"] [data-step="-1"]`);
    await t.page.until('раздел поднялся', i => window.demo.state().site.sections[0].id === i, id);
    await fill('.section-row[data-id="people"] [name="on"]', false);
    await t.page.until('раздел скрыт', () => window.demo.state().site.sections[1].on === false);
    await fill('#showJournal', false);
    await t.page.until('журнал скрыт', () => window.demo.state().site.journal === false);
    await t.page.until('меню как на сайте', () => document.querySelector('#menuPreview').innerText.replace(/\s+/g, ' ').trim() === 'M.Photo Галерея Обо мне EN');
    assert.ok((await writes()).every(p => ['site/sections', 'site/counts', 'site/journal'].includes(p)));
    await press('.section-row[data-id="people"] [data-delete]');
    await asks('Фото останутся в галерее');
    await answer(true);
    await toastSays('Раздел удалён');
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
    assert.match(await t.text('#textsForm'), /Есть несохранённое/);
    await press('.admin-nav [data-tab="photos"]');
    await asks('не сохранены');
    await answer(false);
    assert.ok(await t.count('#tab-texts.active'));
    await press('#textsForm [type="submit"]');
    await toastSays('Сохранено');
    const { site } = await state();
    assert.deepEqual([site.about, site.contacts.email, site.contacts.place.ru], [{ ru: 'Снимаю горы и дороги.', en: 'Hello' }, 'a@b.co', 'Израиль']);
    assert.deepEqual(await writes(), ['site/about', 'site/contacts']);
    await press('.admin-nav [data-tab="photos"]');
    assert.ok(await t.count('#tab-photos.active'));
    assert.equal(await isOpen('#askDialog'), false);
    await press('.admin-nav [data-tab="texts"]');
    await fill('#textsForm [name="instagram"]', 'не имя');
    await press('#textsForm [type="submit"]');
    assert.match(await t.text('#textsForm'), /Проверьте имя, например @max\.photo/);
  });

  /* ---------- «Журнал» ---------- */
  check('admin', 'журнал: новая запись, перевод, удаление', async () => {
    await openAdmin('journal');
    assert.equal(await t.count('#postGrid .card'), 3);
    await press('#postGrid [data-post="edit"]');
    assert.equal(await t.page.run(() => document.querySelector('#postForm [name="date"]').value), '2026-08-28');
    await press('#postDialog [data-close]');
    await press('#addPost');
    await press('#postForm [type="submit"]');
    assert.match(await t.text('#postForm'), /Нужен заголовок/);
    await fill('#postForm [name="title"]', '<b>Весна</b> <img src=x onerror="window.hacked=3">');
    await press('#postForm [type="submit"]');
    assert.match(await t.text('#postForm'), /Добавьте хотя бы одно фото/);
    assert.doesNotMatch(await t.text('#postForm'), /Нужен заголовок/);
    await fill('#postForm [name="content"]', 'Первый **абзац**.\n\nВторой <script>window.hacked=4</script>');
    assert.match(await t.text('#postPreview'), /<b>Весна<\/b>.*Первый абзац\. Второй <script>/);
    await press('#pickPhotos');
    await t.page.until('список фото', () => document.querySelectorAll('#pickerGrid .picker-tile').length === 43);
    await press('#pickerGrid .picker-tile:nth-child(3)');
    await press('#pickerGrid .picker-tile:nth-child(1)');
    await press('#pickerDone');
    await t.page.until('фото в записи', () => document.querySelectorAll('.thumb-tile').length === 2);
    const order = () => t.page.run(() => [...document.querySelectorAll('.thumb-tile img')].map(i => i.src));
    const first = await order();
    await press('.thumb-tile:nth-child(2) [data-photo="left"]');
    assert.deepEqual(await order(), [...first].reverse());
    await drag('.thumb-tile:nth-child(2)', '.thumb-tile:nth-child(1)');
    assert.deepEqual(await order(), first);
    const images = await t.page.run(() => [...document.querySelectorAll('.thumb-tile img')].map(i => i.src));
    await press('#postForm [type="submit"]');
    await toastSays('Сохранено');
    let s = await state();
    const id = Object.keys(s.posts_ru).find(k => s.posts_ru[k].title.startsWith('<b>'));
    assert.equal(s.posts_ru[id].images.length, 2);
    assert.match(s.posts_ru[id].date, /^\d{1,2} [а-я]+ \d{4}$/);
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
    await asks('обеих версиях');
    await answer(true);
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
    await toSection('people');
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
    await press('.admin-nav [data-tab="photos"]');
    await asks('не сохранены');
    await answer(false);
    await toastSays('Сохранено');
    await press('.admin-nav [data-tab="photos"]');
    assert.ok(await t.count('#tab-photos.active'));
  });

  check('admin', 'запись на двух языках удаляется только с подтверждением', async () => {
    await openAdmin('journal');
    await press('[data-post-lang="en"]');
    const before = await state(), selector = '#postGrid .card[data-id="item_1787566000000"]';
    assert.match(await t.text(selector), /Нет перевода/);
    await press(`${selector} [data-post="delete"]`);
    await asks('обеих версиях');
    await answer(false);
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
    await asks('Сейчас 41 фото, в файле 43');
    await answer(true);
    await toastSays('Данные заменены');
    assert.deepEqual(await state(), before);
    assert.equal(Object.keys(JSON.parse(await saved()).photos).length, 29);
  }));
}
