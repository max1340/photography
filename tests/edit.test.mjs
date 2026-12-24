import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyUpdates, invert, editPhoto, postsUsing, savePost, duplicatePost, removePost, autoExcerpt, arrived, overlap, chain, moveBefore, moveHomeTo, savePhoto, publish, addToHome, removeFromHome
} from '../admin/ops.js';

const photo = (id, extra = {}) => ({ id, url: `https://x/upload/${id}.jpg`, w: 300, h: 200, name: id + '.jpg', date: Date.UTC(2024, 4, 12, 18, 30), ...extra });
const makeState = () => ({
  photos: { a: photo('a'), c: photo('c') }, hidden: {}, site: { home: [], sections: [], counts: { all: 2 } },
  posts_ru: { p1: { id: 'p1', title: 'Озеро', content: 'Т', excerpt: 'К', date: '25 АВГУСТА 2026', img: 'https://x/upload/f_auto,q_auto/a.jpg', images: ['https://x/upload/f_auto,q_auto/a.jpg'] } },
  posts_en: { p1: { id: 'p1', title: 'Lake', content: 'T', excerpt: 'S', date: 'AUGUST 03, 2026', img: 'old', images: ['old'] } }
});

test('правка фото: пустые поля не хранятся, время съёмки прежнее', () => {
  const p = photo('a', { title: { ru: 'Старое', en: 'Old' }, sections: { people: true } });
  const q = editPhoto(p, { title: { ru: ' Новое ', en: '' }, place: { ru: '', en: '' }, text: { ru: '', en: 'Text' }, day: '2021-02-03', sections: [] });
  assert.deepEqual(q, { ...photo('a'), date: Date.UTC(2021, 1, 3, 18, 30), title: { ru: 'Новое' }, text: { en: 'Text' } });
  const same = editPhoto(p, { day: '', sections: ['people'] });
  assert.equal(same.date, p.date);
  assert.deepEqual(same.sections, { people: true });
});

test('видно, в каких записях журнала стоит фото', () => {
  assert.deepEqual(postsUsing(makeState(), ['a', 'c']), ['Озеро']);
  assert.deepEqual(postsUsing(makeState(), ['c']), []);
  assert.deepEqual(postsUsing({}, ['c']), []);
});

test('новая запись: в другом языке только фото и дата', () => {
  const up = savePost(makeState(), 'ru', { id: 'n', title: 'Т', content: 'Текст', excerpt: 'К', date: '1 мая 2026', images: ['u1', 'u2'] });
  assert.deepEqual(up['posts_ru/n'], { id: 'n', title: 'Т', content: 'Текст', excerpt: 'К', date: '1 мая 2026', img: 'u1', images: ['u1', 'u2'] });
  assert.deepEqual(up['posts_en/n'], { id: 'n', title: '', content: '', excerpt: '', date: 'May 1, 2026', img: 'u1', images: ['u1', 'u2'] });
});

test('правка записи: перевод остаётся, фото и дата общие', () => {
  const s = makeState(), up = savePost(s, 'ru', { ...s.posts_ru.p1, title: 'Новое', images: ['z'] });
  assert.equal(up['posts_ru/p1'].title, 'Новое');
  assert.deepEqual(up['posts_en/p1'], { ...s.posts_en.p1, date: 'August 25, 2026', img: 'z', images: ['z'] });
  assert.equal(savePost(s, 'ru', { ...s.posts_ru.p1, date: 'Весна' })['posts_en/p1'].date, 'AUGUST 03, 2026');
});

test('копия и удаление записи работают в обоих языках и отменяются', () => {
  const s = makeState(), copy = duplicatePost(s, 'p1', 'p2');
  assert.equal(copy['posts_ru/p2'].title, 'Озеро (копия)');
  assert.equal(copy['posts_en/p2'].title, 'Lake (копия)');
  assert.equal(copy['posts_ru/p2'].id, 'p2');
  const untranslated = { ...s, posts_en: { p1: { ...s.posts_en.p1, title: '' } } };
  assert.equal(duplicatePost(untranslated, 'p1', 'p2')['posts_en/p2'].title, '');
  assert.deepEqual(removePost('p1'), { 'posts_ru/p1': null, 'posts_en/p1': null });
  for (const up of [copy, removePost('p1')]) assert.deepEqual(applyUpdates(applyUpdates(s, up), invert(s, up)), s);
});

test('краткое описание собирается из текста по целым словам', () => {
  assert.equal(autoExcerpt('Короткий **текст**'), 'Короткий текст');
  const long = autoExcerpt('слово '.repeat(40));
  assert.ok(long.length <= 101 && long.endsWith('слово…'), long);
  assert.equal(autoExcerpt(''), '');
});

test('дошла ли запись: порядок полей и пустые списки не важны', () => {
  const updates = { 'photos/n': { id: 'n', url: 'u', title: { ru: 'Я' }, tags: [] }, 'hidden/n': null, 'site/home': ['n', 'a'] };
  const inBase = { photos: { n: { title: { ru: 'Я' }, url: 'u', id: 'n' } }, site: { home: ['n', 'a'] } };
  assert.equal(arrived(inBase, updates), true);
  assert.equal(arrived({ ...inBase, hidden: { n: { id: 'n' } } }, updates), false);
  assert.equal(arrived({ ...inBase, site: { home: ['a', 'n'] } }, updates), false);
  assert.equal(arrived({}, { 'site/home': [], 'hidden/n': null }), true);
  assert.equal(arrived({ site: { journal: false } }, { 'site/journal': true }), false);
  assert.equal(arrived({}, { 'site/journal': false }), false);
});

test('какие изменения задевают друг друга', () => {
  assert.equal(overlap({ 'site/home': 1 }, { 'site/home': 2, 'photos/a': 1 }), true);
  assert.equal(overlap({ 'photos/a': 1 }, { photos: {} }), true);
  assert.equal(overlap({ photos: {} }, { 'photos/a': 1 }), true);
  assert.equal(overlap({ 'photos/a': 1 }, { 'photos/ab': 1, 'hidden/a': 1 }), false);
});

test('перестановка: перед другим, в конец, на своё место', () => {
  assert.deepEqual(moveBefore(['a', 'b', 'c'], 'c', 'a'), ['c', 'a', 'b']);
  assert.deepEqual(moveBefore(['a', 'b', 'c'], 'a', null), ['b', 'c', 'a']);
  assert.deepEqual(moveBefore(['a', 'b', 'c'], 'b', 'b'), ['a', 'b', 'c']);
  assert.deepEqual(moveBefore(['a', 'b'], 'нет', 'a'), ['a', 'b']);
  const state = { ...makeState(), site: { home: ['a', 'b', 'c'] } };
  assert.deepEqual(moveHomeTo(state, 'c', 'a'), { 'site/home': ['c', 'a', 'b'] });
  assert.deepEqual(moveHomeTo(state, 'a', 'b'), {}, 'порядок тот же, писать нечего');
});

test('несколько действий одним сохранением: правка, на сайт и на главную', () => {
  const state = { photos: {}, hidden: { n: photo('n') }, site: { home: [], sections: [], counts: { all: 0 } } };
  const updates = chain(state, s => savePhoto(s, { ...s.hidden.n, title: { ru: 'Новое' } }), s => publish(s, ['n']), s => addToHome(s, ['n']));
  assert.equal(updates['hidden/n'], null);
  assert.equal(updates['photos/n'].title.ru, 'Новое');
  assert.deepEqual([updates['site/home'], updates['site/counts']], [['n'], { all: 1 }]);
  assert.deepEqual(applyUpdates(applyUpdates(state, updates), invert(state, updates)), state);
  assert.deepEqual(chain(state, s => removeFromHome(s, ['n'])), {});
});
