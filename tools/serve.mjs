// Сайт на своём компьютере, админка на /admin.html
// node tools/serve.mjs                     http://127.0.0.1:8011, настоящая база
// node tools/serve.mjs backup/файл.json    http://127.0.0.1:8010, данные из бэкапа, админка на /admin.html?demo
import fs from 'node:fs/promises';
import { startSite } from './browser.mjs';
import { startFakeDb } from './fake-db.mjs';

const [file] = process.argv.slice(2);
let dbUrl;
if (file) {
  const { version, exportedAt, ...state } = JSON.parse(await fs.readFile(file, 'utf8'));
  dbUrl = (await startFakeDb({ port: 0, state })).url;
}
const { url } = await startSite({ port: file ? 8010 : 8011, dbUrl });
console.log(`${url}\n${url}/admin.html${file ? '?demo' : ''}`);
