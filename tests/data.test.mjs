import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startFakeDb } from '../tools/fake-db.mjs';
import { createReader } from '../data.js';

let db, read;
before(async () => { db = await startFakeDb({ mode: 'seed', port: 0 }); read = createReader(db.url); });
after(() => db.close());

// Своя база на один тест: закрывается и тогда, когда тест упал
async function own(t, options) {
  const own = await startFakeDb({ port: 0, ...options });
  t.after(() => own.close());
  return own;
}

test('главная берёт только избранные фото и в своём порядке', async () => {
  const site = await read.getSite();
  db.requests.length = 0;
  const list = await read.getHomePhotos(site);
  assert.deepEqual(list.map(p => p.id), site.home);
  assert.ok(!db.requests.some(r => r.startsWith('/photos.json')));
});

test('пропавшее из базы фото не оставляет дыры на главной', async () => {
  const site = await read.getSite();
  const list = await read.getHomePhotos({ home: [site.home[0], 'net-takogo', site.home[1]] });
  assert.deepEqual(list.map(p => p.id), [site.home[0], site.home[1]]);
  assert.deepEqual(await read.getHomePhotos({}), []);
});

test('последние фото приходят новыми вперёд', async () => {
  const all = await read.getPhotos(), last = await read.getLatest(5);
  assert.deepEqual(last.map(p => p.id), all.slice(0, 5).map(p => p.id));
});

test('записи журнала без заголовка на этом языке не показываются', async () => {
  const ru = await read.getPosts('ru'), en = await read.getPosts('en');
  assert.ok(ru.length > 0);
  assert.ok(en.length > 0 && en.every(p => p.title.trim()));
});

test('пустая база даёт пустые списки, а не ошибку', async t => {
  const empty = await own(t, { mode: 'empty' }), r = createReader(empty.url);
  assert.deepEqual(await r.getSite(), {});
  assert.deepEqual(await r.getPhotos(), []);
  assert.deepEqual(await r.getPosts('ru'), []);
});

test('сбой базы виден как ошибка', async t => {
  const down = await own(t, { mode: 'down' });
  await assert.rejects(createReader(down.url).getPhotos());
});

test('записи журнала идут от новых к старым по дате, а не по номеру', async t => {
  const rec = (id, date) => ({ id, date, title: id, content: '', images: [] });
  const state = { posts_ru: { post_2: rec('post_2', '25 АВГУСТА 2026'), post_3: rec('post_3', '21 ИЮЛЯ 2026'), item_1787660518115: rec('item_1787660518115', '01 ФЕВРАЛЯ 2026') } };
  const db2 = await own(t, { state });
  assert.deepEqual((await createReader(db2.url).getPosts('ru')).map(p => p.id), ['post_2', 'post_3', 'item_1787660518115']);
});