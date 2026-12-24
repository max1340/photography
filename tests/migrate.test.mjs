import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convert } from '../tools/migrate.mjs';
import { validateBackup } from '../admin/ops.js';

const url = n => `https://res.cloudinary.com/x/image/upload/v1/${n}.jpg`;
const auto = n => url(n).replace('/upload/', '/upload/f_auto,q_auto/');
const old = {
  works_ru: {
    w1: { id: 'w1', url: url('one'), title: ' Вена ', place: 'Вена, Австрия', sub: 'Вечер', tags: ['город'], order: 0 },
    w2: { id: 'w2', url: url('two'), title: 'Дерево', place: '', sub: '' },
    w3: { id: 'w3', url: url('dup'), title: 'Повтор' }
  },
  works_en: {
    w1: { id: 'w1', url: url('one'), title: 'Vienna', place: 'Vienna, Austria', sub: 'Evening' },
    w2: { id: 'w2', url: url('two'), title: 'Дерево', place: 'Tatras' }
  },
  bank: {
    b1: { id: 'b1', url: auto('one'), name: 'a.jpg', addedAt: 100, w: 0, h: 0 },
    b2: { id: 'b2', url: auto('two'), name: '', addedAt: 200, w: 10, h: 20 },
    b3: { id: 'b3', url: auto('dup'), name: '', addedAt: 300, w: 10, h: 20 },
    b4: { id: 'b4', url: auto('fav'), name: '', addedAt: 400, w: 10, h: 20 },
    b5: { id: 'b5', url: auto('rest'), name: 'r.jpg', addedAt: 500, w: 10, h: 20 }
  },
  posts_ru: { p1: { id: 'p1', title: 'Т' } },
  posts_en: { p1: { id: 'p1', title: 'T' } },
  settings: {
    main_ru: { aboutText: 'О себе', contactLoc: 'Israel', contactInsta: '@max', contactEmail: '', marqueeText: 'X' },
    main_en: { aboutText: 'About', contactLoc: 'Israel', contactInsta: '@max', contactEmail: '' }
  }
};
const sizes = Object.fromEntries(['one', 'two', 'dup', 'fav', 'rest'].map((n, i) => [url(n), { w: 300 + i, h: 200 }]));
const result = convert(old, sizes, { home: ['fav.jpg', 'one.jpg'], hide: ['w3'] });

test('перенос проходит проверку бэкапа и ничего не теряет', () => {
  assert.deepEqual(validateBackup(result), { ok: true, errors: [] });
  assert.equal(Object.keys(result.photos).length + Object.keys(result.hidden).length, 5);
});

test('на сайте работы и кадры с главной, повторы и остальной банк скрыты', () => {
  assert.deepEqual(Object.keys(result.photos).sort(), ['b4', 'w1', 'w2']);
  assert.deepEqual(Object.keys(result.hidden).sort(), ['b5', 'w3']);
  assert.deepEqual(result.site.home, ['b4', 'w1']);
  assert.deepEqual(result.site.counts, { all: 3, people: 0 });
});

test('запись фото собрана из двух языков', () => {
  assert.deepEqual(result.photos.w1, {
    id: 'w1', url: url('one'), w: 300, h: 200, name: 'a.jpg', date: 100,
    title: { ru: 'Вена', en: 'Vienna' }, place: { ru: 'Вена, Австрия', en: 'Vienna, Austria' }, text: { ru: 'Вечер', en: 'Evening' }
  });
});

test('русский текст из английской версии отброшен, пустые поля не пишутся', () => {
  assert.deepEqual(result.photos.w2.title, { ru: 'Дерево' });
  assert.deepEqual(result.photos.w2.place, { en: 'Tatras' });
  assert.ok(!('text' in result.photos.w2) && !('title' in result.photos.b4));
});

test('тексты сайта, разделы и журнал', () => {
  assert.deepEqual(result.site.about, { ru: 'О себе', en: 'About' });
  assert.deepEqual(result.site.contacts, { place: { ru: 'Israel', en: 'Israel' }, instagram: '@max', email: '' });
  assert.deepEqual(result.site.sections, [{ id: 'people', ru: 'Люди', en: 'People', on: true }]);
  assert.equal(result.site.journal, true);
  assert.deepEqual(result.posts_ru, old.posts_ru);
});

test('работа без фото в банке не теряется, а нехватка размеров видна сразу', () => {
  const lone = { ...old, bank: { b4: old.bank.b4 } };
  assert.ok(convert(lone, sizes, { home: ['fav.jpg'], hide: [] }).photos.w1);
  assert.throws(() => convert(old, {}, { home: [], hide: [] }), /размер/);
  assert.throws(() => convert(old, sizes, { home: ['net.jpg'], hide: [] }), /net\.jpg/);
});

test('русская запись в английском журнале не показывается: фото остаются, текст пустой', () => {
  const ru = { id: 'p9', title: 'Озеро', content: 'Текст', excerpt: 'Коротко', date: '01 ФЕВРАЛЯ 2026', img: 'u', images: ['u'] };
  const both = convert({ ...old, posts_ru: { p9: ru }, posts_en: { p9: ru } }, sizes, { home: [], hide: [] });
  assert.deepEqual(both.posts_ru.p9, ru);
  assert.deepEqual(both.posts_en.p9, { ...ru, title: '', content: '', excerpt: '' });
});