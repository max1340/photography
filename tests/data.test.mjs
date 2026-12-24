import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startFakeDb } from '../tools/fake-db.mjs';
import { createReader } from '../data.js';

let db, read;
before(async () => { db = await startFakeDb({ mode: 'seed', port: 0 }); read = createReader(db.url); });
after(() => db.close());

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

test('пустая база даёт пустые списки, а не ошибку', async () => {
  const empty = await startFakeDb({ mode: 'empty', port: 0 }), r = createReader(empty.url);
  assert.deepEqual(await r.getSite(), {});
  assert.deepEqual(await r.getPhotos(), []);
  assert.deepEqual(await r.getPosts('ru'), []);
  await empty.close();
});

test('сбой базы виден как ошибка', async () => {
  const down = await startFakeDb({ mode: 'down', port: 0 });
  await assert.rejects(createReader(down.url).getPhotos());
  await down.close();
});
