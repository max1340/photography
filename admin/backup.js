// Бэкап: скачать всё одним файлом и вернуть обратно
import { countPhotos, PARTS, validateBackup } from './ops.js';
import { store } from './store.js';
import { $, toast } from './ui.js';

const input = $('#importInput'), report = $('#importReport');
const photosIn = data => Object.keys(data.photos ?? {}).length + Object.keys(data.hidden ?? {}).length;

function download() {
  const parts = Object.fromEntries(PARTS.map(part => [part, store.state[part] ?? {}]));
  const file = new Blob([JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), ...parts }, null, 2)], { type: 'application/json' });
  const now = new Date(), two = n => String(n).padStart(2, '0');
  const link = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(file),
    download: `mphoto-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}.json`
  });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

function explain(errors) {
  report.hidden = !errors.length;
  report.replaceChildren(...errors.map(text => Object.assign(document.createElement('p'), { textContent: text })));
}

async function restore(file) {
  explain([]);
  let data;
  try { data = JSON.parse(await file.text()); } catch { return explain(['Это не бэкап сайта']); }
  const { ok, errors } = validateBackup(data);
  if (!ok) return explain(errors);
  if (!await store.refresh()) return explain(['Нет связи с базой, проверьте интернет']);
  if (!confirm(`Заменить все данные? Сейчас ${photosIn(store.state)} фото, в файле ${photosIn(data)}`)) return;
  if (Object.keys(store.state).length) download();   // нынешние данные на всякий случай остаются в файле
  await store.act(() => {
    const site = { ...data.site, counts: countPhotos(data) };
    return Object.fromEntries(PARTS.map(part => [part, part === 'site' ? site : Object.keys(data[part] ?? {}).length ? data[part] : null]));
  }, 'Данные заменены');
}

$('#exportBtn').addEventListener('click', async () => {
  if (await store.refresh()) download(); else toast('Бэкап не скачан, проверьте интернет');
});
$('#importBtn').addEventListener('click', () => input.click());
input.addEventListener('change', () => { const [file] = input.files; input.value = ''; if (file) restore(file); });
