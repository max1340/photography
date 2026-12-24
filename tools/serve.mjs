// Сайт на своём компьютере: http://127.0.0.1:8010, админка на /admin.html
// node tools/serve.mjs                     с настоящей базой
// node tools/serve.mjs backup/файл.json    на данных из бэкапа, настоящая база не участвует, админка на /admin.html?demo
import fs from 'node:fs/promises';
import { startSite } from './browser.mjs';
import { startFakeDb } from './fake-db.mjs';

const [file] = process.argv.slice(2);
let dbUrl;
if (file) {
  const { version, exportedAt, ...state } = JSON.parse(await fs.readFile(file, 'utf8'));
  dbUrl = (await startFakeDb({ port: 0, state })).url;
}
const { url } = await startSite({ port: 8010, dbUrl });
console.log(`${url}\n${url}/admin.html${file ? '?demo' : ''}`);
