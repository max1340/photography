import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addHidden, publish, unpublish, removePhotos, savePhoto, addToHome, removeFromHome, moveHome,
  toggleSection, saveSections, setYear, applyUpdates, invert, validateBackup
} from '../admin/ops.js';

const photo = (id, extra = {}) => ({ id, url: `https://x/${id}.jpg`, w: 300, h: 200, name: id + '.jpg', date: Date.UTC(2024, 4, 12, 18, 30), ...extra });
const people = { id: 'people', ru: 'Люди', en: 'People', on: true };
const makeState = () => ({
  photos: { a: photo('a'), b: photo('b', { sections: { people: true } }), c: photo('c') },
  hidden: { d: photo('d', { sections: { people: true } }), e: photo('e') },
  site: { home: ['b', 'a', 'c'], sections: [people], counts: { all: 3, people: 1 }, journal: true },
  posts_ru: {}, posts_en: {}
});
const state = makeState();
const after = updates => applyUpdates(state, updates);

test('снять с сайта: фото уходит в скрытые и пропадает с главной', () => {
  const up = unpublish(state, ['a']);
  assert.equal(up['photos/a'], null);
  assert.equal(up['hidden/a'].id, 'a');
  assert.deepEqual(up['site/home'], ['b', 'c']);
  assert.equal(up['site/counts'].all, 2);
});

test('снять с сайта фото, которого нет на главной: главная не переписывается', () => {
  const s = applyUpdates(state, removeFromHome(state, ['c']));
  assert.ok(!('site/home' in unpublish(s, ['c'])));
});

test('на сайт: числа для меню пересчитаны, уже опубликованное не трогается', () => {
  const up = publish(state, ['d', 'a']);
  assert.equal(up['hidden/d'], null);
  assert.equal(up['photos/d'].id, 'd');
  assert.ok(!('photos/a' in up));
  assert.deepEqual(up['site/counts'], { all: 4, people: 2 });
});

test('новые фото лежат не на сайте', () => {
  const up = addHidden(state, [photo('n')]);
  assert.deepEqual(Object.keys(up), ['hidden/n']);
});

test('на главную: скрытое фото сразу публикуется, повторов нет', () => {
  const s = after(addToHome(state, ['e', 'a']));
  assert.deepEqual(s.site.home, ['b', 'a', 'c', 'e']);
  assert.ok(s.photos.e && !s.hidden.e);
  assert.equal(s.site.counts.all, 4);
});

test('порядок на главной', () => {
  assert.deepEqual(moveHome(state, 'a', -1)['site/home'], ['a', 'b', 'c']);
  assert.deepEqual(moveHome(state, 'a', 1)['site/home'], ['b', 'c', 'a']);
  assert.deepEqual(moveHome(state, 'b', -1), {});
  assert.deepEqual(moveHome(state, 'c', 1), {});
});

test('удаление убирает фото отовсюду', () => {
  const s = after(removePhotos(state, ['b', 'e']));
  assert.ok(!s.photos.b && !s.hidden.e);
  assert.deepEqual(s.site.home, ['a', 'c']);
  assert.deepEqual(s.site.counts, { all: 2, people: 0 });
});

test('правка фото сохраняется там, где оно лежит', () => {
  assert.equal(savePhoto(state, photo('a', { title: { ru: 'Х' } }))['photos/a'].title.ru, 'Х');
  assert.ok('hidden/e' in savePhoto(state, photo('e')));
  assert.equal(savePhoto(state, photo('a', { sections: { people: true } }))['site/counts'].people, 2);
});

test('раздел: добавить и убрать фото', () => {
  const on = after(toggleSection(state, ['a', 'e'], 'people', true));
  assert.ok(on.photos.a.sections.people && on.hidden.e.sections.people);
  assert.equal(on.site.counts.people, 2);
  const off = after(toggleSection(state, ['b'], 'people', false));
  assert.equal(off.photos.b.sections, undefined);
  assert.equal(off.site.counts.people, 0);
});

test('удалённый раздел: фото остаются, метка снимается', () => {
  const s = after(saveSections(state, []));
  assert.ok(s.photos.b && s.hidden.d);
  assert.equal(s.photos.b.sections, undefined);
  assert.equal(s.hidden.d.sections, undefined);
  assert.deepEqual(s.site.counts, { all: 3 });
});

test('год меняется, день и время прежние', () => {
  assert.equal(after(setYear(state, ['a'], 2021)).photos.a.date, Date.UTC(2021, 4, 12, 18, 30));
});

test('любое действие можно отменить', () => {
  const actions = [
    unpublish(state, ['a', 'b']), publish(state, ['d']), removePhotos(state, ['b', 'e']), addHidden(state, [photo('n')]),
    addToHome(state, ['e']), moveHome(state, 'a', 1), toggleSection(state, ['a', 'e'], 'people', true),
    saveSections(state, []), saveSections(state, [people, { id: 's1', ru: 'Х', en: 'X', on: true }]), setYear(state, ['a'], 2021)
  ];
  for (const up of actions) assert.deepEqual(applyUpdates(after(up), invert(state, up)), state);
  assert.deepEqual(state, makeState(), 'исходное состояние не изменилось');
});

test('действия работают на пустой базе', () => {
  const s = applyUpdates({}, addHidden({}, [photo('a')]));
  const s2 = applyUpdates(s, addToHome(s, ['a']));
  assert.deepEqual(s2.site.home, ['a']);
  assert.deepEqual(s2.site.counts, { all: 1 });
});

test('проверка бэкапа', () => {
  const good = () => ({ version: 2, exportedAt: '2026-12-24', ...makeState() });
  assert.deepEqual(validateBackup(good()), { ok: true, errors: [] });
  const bad = change => { const b = good(); change(b); return validateBackup(b); };
  for (const r of [
    validateBackup(null), validateBackup([]), validateBackup({}), bad(b => { b.version = 1; }),
    bad(b => { delete b.photos.a.url; }), bad(b => { b.photos.a.w = 0; }), bad(b => { b.hidden.e.h = 'x'; }),
    bad(b => { b.hidden.a = photo('a'); }), bad(b => { b.site.home.push('net'); }), bad(b => { b.photos.a.id = 'z'; }),
    bad(b => { delete b.photos.a.date; }), bad(b => { b.site = null; })
  ]) {
    assert.equal(r.ok, false);
    assert.ok(r.errors.length && r.errors.every(e => /[а-яё]/i.test(e)));
  }
  assert.ok(bad(b => { for (let i = 0; i < 50; i++) b.photos['q' + i] = {}; }).errors.length <= 6);
});
