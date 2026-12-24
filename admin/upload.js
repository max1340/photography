// Загрузка фото: дата съёмки из файла, уменьшение до 3000 px, отправка в Cloudinary
import { CLOUD, UPLOAD_PRESET } from '../config.js';

const EXIFR = 'https://cdn.jsdelivr.net/npm/exifr@7.1.3/dist/lite.esm.mjs';
const MAX_SIDE = 3000, QUALITY = .92, AT_ONCE = 3;

/* ---------- расчёты, проверяются в tests/upload.test.mjs ---------- */
// В файле дата записана без часового пояса, поэтому хранится как есть
export function parseExifDate(text) {
  const m = String(text ?? '').match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
  if (!m) return null;
  const [year, month, day, h, min, s] = m.slice(1).map(Number);
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return Date.UTC(year, month - 1, day, h, min, s);
}

export function fitSize(w, h, max) {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

export async function inParallel(items, limit, work) {
  const results = [];
  let next = 0;
  const worker = async () => { while (next < items.length) { const i = next++; results[i] = await work(items[i], i); } };
  await Promise.all(Array.from({ length: limit }, worker));
  return results;
}

/* ---------- один файл ---------- */
async function shotDate(file) {
  // Без библиотеки все фото молча получили бы сегодняшнюю дату, поэтому это ошибка
  const { default: exifr } = await import(EXIFR).catch(() => { throw new Error('Не загрузилось, проверьте интернет'); });
  try {
    // Облегчённая сборка падает, если просить отдельные поля (pick), поэтому читаются все
    const tags = await exifr.parse(file, { reviveValues: false });
    return parseExifDate(tags?.DateTimeOriginal) ?? parseExifDate(tags?.CreateDate);
  } catch { return null; }
}

async function shrink(file) {
  const source = URL.createObjectURL(file), img = new Image();
  try {
    img.src = source;
    await img.decode();
    const { w, h } = fitSize(img.naturalWidth, img.naturalHeight, MAX_SIDE);
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), c = canvas.getContext('2d');
    c.fillStyle = '#fff';   // у прозрачных картинок фон станет белым, а не чёрным
    c.fillRect(0, 0, w, h);
    c.imageSmoothingQuality = 'high';
    c.drawImage(img, 0, 0, w, h);
    // Новый файл не содержит координат съёмки и других данных о владельце
    const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', QUALITY));
    if (!blob) throw new Error('пустой файл');
    return { blob, w, h };
  } finally { URL.revokeObjectURL(source); }
}

export async function sendToCloudinary({ blob, name }) {
  const form = new FormData();
  form.append('file', blob, name);
  form.append('upload_preset', UPLOAD_PRESET);
  const data = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD}/image/upload`, { method: 'POST', body: form, signal: AbortSignal.timeout(180000) })
    .then(res => res.json())
    .catch(e => { console.warn(e); throw new Error('Не загрузилось, проверьте интернет'); });
  if (!data.secure_url) { console.warn(data); throw new Error('Cloudinary не принял этот файл'); }
  return { url: data.secure_url, w: data.width, h: data.height };
}

const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// onDone вызывается после каждого файла: { photo } или { name, reason }
export async function uploadFiles(files, { send = sendToCloudinary, onDone = () => {} } = {}) {
  const results = await inParallel([...files], AT_ONCE, async file => {
    let result;
    try {
      const small = await shrink(file).catch(() => { throw new Error('Браузер не открывает этот формат, сохраните фото в JPEG'); });
      const date = await shotDate(file) ?? Date.now();
      const sent = await send({ ...small, name: file.name });
      result = { photo: { id: newId(), url: sent.url, w: sent.w, h: sent.h, name: file.name, date } };
    } catch (e) { result = { name: file.name, reason: e.message }; }
    await onDone(result);
    return result;
  });
  return { photos: results.filter(r => r.photo).map(r => r.photo), failed: results.filter(r => !r.photo) };
}
