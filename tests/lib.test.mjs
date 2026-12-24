import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  pickText, escapeHtml, renderMarkup, normUrl, imageUrl, sortPhotos, groupByYear,
  showYears, splitRows, hangHome, menuSections
} from '../lib.js';

const day = 86400000;
const photos = (n, years) => Array.from({ length: n }, (_, i) => ({
  id: 'p' + String(i).padStart(4, '0'), date: Date.UTC(2026 - (i % years), 5, 1) + i * 1000
}));

test('нет перевода: строка пустая, другой язык не подставляется', () => {
  assert.equal(pickText({ ru: 'Вена' }, 'en'), '');
  assert.equal(pickText({ ru: ' Вена ' }, 'ru'), 'Вена');
  assert.equal(pickText(undefined, 'ru'), '');
});

test('текст из базы не становится кодом', () => {
  assert.equal(escapeHtml(`<img src=x onerror="a('b')">&`),
    '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
  assert.equal(escapeHtml(null), '');
});

test('в журнале работают только жирный, выделение и абзацы', () => {
  assert.equal(renderMarkup('<b>x</b> **y**'), '<p>&lt;b&gt;x&lt;/b&gt; <strong>y</strong></p>');
  assert.equal(renderMarkup('*a* и **b**'), '<p><em>a</em> и <strong>b</strong></p>');
  assert.equal(renderMarkup('a\n\nb\nc'), '<p>a</p><p>b<br>c</p>');
  assert.equal(renderMarkup('a\r\n \r\nb'), '<p>a</p><p>b</p>');
  assert.equal(renderMarkup(''), '');
});

test('адрес картинки нужного размера', () => {
  const plain = 'https://res.cloudinary.com/x/image/upload/v1/a.jpg';
  const auto = 'https://res.cloudinary.com/x/image/upload/f_auto,q_auto/v1/a.jpg';
  assert.equal(normUrl(auto), plain);
  assert.equal(imageUrl(auto, 's'), 'https://res.cloudinary.com/x/image/upload/f_auto,q_auto,c_limit,w_600,h_600/v1/a.jpg');
  assert.match(imageUrl(plain, 'm'), /w_1200,h_1200/);
  assert.match(imageUrl(plain, 'l'), /w_2400,h_2400/);
  assert.equal(imageUrl('data:image/png;base64,AA', 's'), 'data:image/png;base64,AA');
});

test('новые фото сверху, порядок при одинаковой дате постоянный', () => {
  const list = [{ id: 'a', date: 1 }, { id: 'b', date: 5 }, { id: 'c', date: 5 }];
  assert.deepEqual(sortPhotos(list).map(p => p.id), ['c', 'b', 'a']);
  assert.deepEqual(list.map(p => p.id), ['a', 'b', 'c']);
});

test('фото собираются по годам', () => {
  const list = [{ id: 'a', date: Date.UTC(2026, 0, 1) }, { id: 'b', date: Date.UTC(2025, 11, 31, 23, 59) }];
  assert.deepEqual(groupByYear(list).map(g => [g.year, g.items.length]), [[2026, 1], [2025, 1]]);
  assert.deepEqual(groupByYear([]), []);
});

test('годы появляются, когда фото больше 60 и лет больше одного', () => {
  assert.equal(showYears(photos(60, 2)), false);
  assert.equal(showYears(photos(61, 2)), true);
  assert.equal(showYears(photos(500, 1)), false);
});

test('ряды: каждое фото один раз, высота рядов близка к нужной', () => {
  const kinds = [.667, 1.5, .75, 1.333, 1.8, 2.3];
  const ratios = Array.from({ length: 1000 }, (_, i) => kinds[(i * 7 + (i >> 3)) % 6]);
  const W = 1300, target = 250, gap = 8;
  const t = performance.now(), rows = splitRows(ratios, W, target, gap);
  assert.ok(performance.now() - t < 200);
  let next = 0;
  rows.forEach(([a, b], i) => {
    assert.equal(a, next);
    next = b;
    if (i === rows.length - 1) return;
    const h = (W - gap * (b - a - 1)) / ratios.slice(a, b).reduce((s, r) => s + r, 0);
    assert.ok(h > target * .6 && h < target * 1.7, `ряд ${i}: ${h}`);
  });
  assert.equal(next, 1000);
  assert.deepEqual(splitRows([], W, target, gap), []);
  assert.deepEqual(splitRows([1.5], W, target, gap), [[0, 1]]);
});

test('главная раскладывается по форме снимков', () => {
  assert.deepEqual(hangHome([1.5, .67, .67, 1.5]),
    [{ kind: 'LP0', from: 0, to: 2 }, { kind: 'PL0', from: 2, to: 4 }]);
  assert.deepEqual(hangHome([1.5, 1.5, .67]).map(g => g.kind), ['L', 'LP0']);
  assert.deepEqual(hangHome([1.5, .67, 1.5, .67, 1.5, .67]).map(g => g.kind), ['LP0', 'LP1', 'LP0']);
  assert.deepEqual(hangHome([.67]).map(g => g.kind), ['P']);
  assert.deepEqual(hangHome([]), []);
});

test('в меню только включённые разделы, в которых есть фото', () => {
  const people = { id: 'people', ru: 'Люди', en: 'People', on: true };
  assert.deepEqual(menuSections({ sections: [people], counts: { people: 0 } }), []);
  assert.deepEqual(menuSections({ sections: [people], counts: { people: 1 } }), [people]);
  assert.deepEqual(menuSections({ sections: [{ ...people, on: false }], counts: { people: 1 } }), []);
  assert.deepEqual(menuSections({}), []);
  assert.deepEqual(menuSections(null), []);
});
