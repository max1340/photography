// Проверяет правила на настоящей базе, без входа. Ничего не записывает: все попытки записи должны быть отклонены
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { ADMIN_UID, DB_URL } from '../config.js';

const status = async (method, path, body = 'null') =>
  (await fetch(DB_URL + path, { method, ...(method === 'GET' ? {} : { body }), signal: AbortSignal.timeout(10000) })).status;

test('без входа закрыто всё лишнее', async () => {
  assert.equal(await status('GET', '/.json'), 401);
  assert.equal(await status('GET', '/hidden.json'), 401);
  for (const p of ['photos', 'hidden', 'site', 'posts_ru', 'posts_en'])
    assert.equal(await status('PUT', `/${p}/probe.json`), 401, p);
  assert.equal(await status('PATCH', '/.json', '{"site/probe":null,"hidden/probe":null}'), 401);
  for (const p of ['photos', 'site', 'posts_ru', 'posts_en'])
    assert.equal(await status('GET', `/${p}.json`), 200, p);
});

test('запрос последних фото работает: индекс по дате есть', async () => {
  assert.equal(await status('GET', '/photos.json?orderBy="date"&limitToLast=3'), 200);
});

test('в правилах и в админке один и тот же владелец', async () => {
  const text = await fs.readFile(new URL('../database.rules.json', import.meta.url), 'utf8');
  assert.deepEqual([...new Set(text.match(/=== '([^']+)'/g))], [`=== '${ADMIN_UID}'`]);
});