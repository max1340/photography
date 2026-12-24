// Перенос со старой базы. Старую базу только читает, результат складывает в backup/ (в git не попадает).
// node tools/migrate.mjs
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { normUrl } from '../lib.js';
import { countPhotos, validateBackup } from '../admin/ops.js';

const OLD_DB = 'https://pc-building-b3d74-default-rtdb.europe-west1.firebasedatabase.app/kadr_website';

// Кадры главной из утверждённого макета, по порядку
const HOME = [
  'yl77ipsho5ffnr0murzx.jpg', 'u4v9ya4dvcteb1ikoetd.jpg', 'ons7gx4hbywditpiruw7.jpg', 'tzep7sufptnwh1bo4mrc.jpg',
  'alxlg6uiwsjqc7iy1olh.jpg', 'wzbdq0dejzjmgstogu0k.jpg', 'wy5ztwxj5dg9gzj5y6ov.jpg', 'uqxouiuqxvslpaqlmpfr.jpg',
  'gwp3ik8undchmylrec2g.jpg', 'gwzcacttggvhrsvvenyi.jpg'
];
// Почти одинаковый кадр Триглава и повтор деревянного дома: остаются в админке, на сайт не идут
const HIDE = ['item_1787569247760_x4tnk', 'item_1787927357326_w7npi'];

const fileOf = url => url.split('/').pop();
const clean = s => String(s ?? '').trim();
const cyrillic = /[\u0400-\u04FF]/;

// Два языка в одно поле. Русский текст, попавший в английскую версию, отбрасывается
function both(ru, en) {
  const field = {};
  if (clean(ru)) field.ru = clean(ru);
  if (clean(en) && !cyrillic.test(en)) field.en = clean(en);
  return Object.keys(field).length ? field : null;
}

// Запись, которую так и не перевели, в английском журнале остаётся без текста и потому не показывается
const untranslated = p => (cyrillic.test(p.title ?? '') ? { ...p, title: '', content: '', excerpt: '' } : p);

export function convert(old, sizes, { home, hide }) {
  const bank = Object.values(old.bank ?? {}), bankByUrl = new Map(bank.map(b => [normUrl(b.url), b]));
  const photos = {}, hidden = {}, used = new Set();

  function make(id, url, stored) {
    const size = sizes[url];
    if (!size?.w || !size?.h) throw new Error(`Не узнал размер фото ${fileOf(url)}`);
    used.add(url);
    return { id, url, w: size.w, h: size.h, name: stored?.name ?? '', date: stored?.addedAt ?? Number(id.match(/\d{13}/)?.[0] ?? 0) };
  }

  for (const ru of Object.values(old.works_ru ?? {})) {
    const en = old.works_en?.[ru.id] ?? {}, url = normUrl(ru.url), photo = make(ru.id, url, bankByUrl.get(url));
    const fields = { title: both(ru.title, en.title), place: both(ru.place, en.place), text: both(ru.sub, en.sub) };
    for (const [key, value] of Object.entries(fields)) if (value) photo[key] = value;
    (hide.includes(ru.id) ? hidden : photos)[ru.id] = photo;
  }
  for (const [url, b] of bankByUrl) {
    if (!used.has(url)) (home.includes(fileOf(url)) ? photos : hidden)[b.id] = make(b.id, url, b);
  }

  const idByFile = new Map(Object.values(photos).map(p => [fileOf(p.url), p.id]));
  const ru = old.settings?.main_ru ?? {}, en = old.settings?.main_en ?? {};
  const site = {
    home: home.map(file => {
      if (!idByFile.has(file)) throw new Error(`Кадра для главной ${file} нет среди фото`);
      return idByFile.get(file);
    }),
    sections: [{ id: 'people', ru: 'Люди', en: 'People', on: true }],
    journal: true,
    about: both(ru.aboutText, en.aboutText) ?? {},
    contacts: { place: both(ru.contactLoc, en.contactLoc) ?? {}, instagram: clean(ru.contactInsta), email: clean(ru.contactEmail) }
  };
  site.counts = countPhotos({ photos, site });
  return {
    version: 2, exportedAt: new Date().toISOString(), photos, hidden, site,
    posts_ru: old.posts_ru ?? {}, posts_en: Object.fromEntries(Object.entries(old.posts_en ?? {}).map(([id, p]) => [id, untranslated(p)]))
  };
}

async function run() {
  const getJson = async url => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return res.json();
  };
  const old = await getJson(`${OLD_DB}.json`), stamp = new Date().toISOString().slice(0, 10);
  await fs.mkdir('backup', { recursive: true });
  await fs.writeFile(`backup/old-${stamp}.json`, JSON.stringify(old, null, 2));

  const urls = new Set([...Object.values(old.works_ru), ...Object.values(old.bank)].map(x => normUrl(x.url))), sizes = {};
  await Promise.all([...urls].map(async url => {
    const { input } = await getJson(url.replace('/upload/', '/upload/fl_getinfo/'));
    sizes[url] = { w: input.width, h: input.height };
  }));

  const backup = convert(old, sizes, { home: HOME, hide: HIDE }), check = validateBackup(backup);
  await fs.writeFile(`backup/new-${stamp}.json`, JSON.stringify(backup, null, 2));
  const n = x => Object.keys(x).length;
  console.log(`на сайте ${n(backup.photos)}, не на сайте ${n(backup.hidden)}, на главной ${backup.site.home.length}, ` +
    `записей ${n(backup.posts_ru)} и ${n(backup.posts_en)}, ошибок ${check.errors.length}`);
  if (!check.ok) { console.log(check.errors.join('\n')); process.exitCode = 1; }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await run();
