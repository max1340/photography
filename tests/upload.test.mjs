import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseExifDate, fitSize, inParallel } from '../admin/upload.js';

test('дата съёмки из файла', () => {
  assert.equal(parseExifDate('2024:05:12 18:30:00'), Date.UTC(2024, 4, 12, 18, 30));
  for (const bad of ['0000:00:00 00:00:00', '', undefined, null, 'вчера', '2024:13:40 10:00:00', '    :  :     :  :  '])
    assert.equal(parseExifDate(bad), null, String(bad));
});

test('размер уменьшается до нужного и никогда не увеличивается', () => {
  assert.deepEqual(fitSize(6000, 4000, 3000), { w: 3000, h: 2000 });
  assert.deepEqual(fitSize(4000, 6000, 3000), { w: 2000, h: 3000 });
  assert.deepEqual(fitSize(1200, 800, 3000), { w: 1200, h: 800 });
  assert.deepEqual(fitSize(9000, 1, 3000), { w: 3000, h: 1 });
});

test('файлы идут по три сразу, порядок результата прежний', async () => {
  let now = 0, most = 0;
  const out = await inParallel([5, 1, 4, 2, 3, 6, 7], 3, async n => {
    most = Math.max(most, ++now);
    await new Promise(done => setTimeout(done, n * 3));
    now--;
    return n * 10;
  });
  assert.deepEqual(out, [50, 10, 40, 20, 30, 60, 70]);
  assert.equal(most, 3);
});
