// Состояние админки. Сначала запись в базу, потом экран, поэтому на экране только то, что сохранено
import { applyUpdates, invert } from './ops.js';
import { toast } from './ui.js';

const listeners = [];
let backend, queue = Promise.resolve(), stale = false;

// Действия идут строго по очереди: второй быстрый клик считается от результата первого
function enqueue(job) {
  const result = queue.then(job);
  queue = result.catch(() => {});
  return result;
}

function show(state) {
  store.state = state;
  for (const fn of listeners) fn(state);
}

async function reread() {
  const fresh = await backend.read();
  stale = false;
  if (JSON.stringify(fresh) !== JSON.stringify(store.state)) show(fresh);
}

async function perform(make, message, nothing) {
  let before, updates;
  try {
    // После обрыва неизвестно, дошла ли запись, поэтому сначала база читается заново
    if (stale) await reread();
    before = store.state;
    updates = make(before);
    if (Object.keys(updates).length) await backend.write(updates);
  } catch (e) {
    console.warn(e);
    stale = true;
    toast(e.status === 401 ? 'Не сохранилось, войдите заново' : 'Не сохранилось, проверьте интернет');
    return false;
  }
  if (!Object.keys(updates).length) {
    if (nothing) toast(nothing);
    return true;
  }
  show(applyUpdates(before, updates));
  if (message) toast(message, { label: 'Отменить', run: () => store.act(() => invert(before, updates), null).then(ok => ok && toast('Вернули как было')) });
  return true;
}

export const store = {
  state: {},
  use(source) { backend = source; },
  upload: file => backend.upload(file),
  onChange(fn) { listeners.push(fn); },
  load: () => enqueue(async () => show(await backend.read())),
  // Данные могли поменяться с другого устройства
  refresh: () => enqueue(() => reread().catch(() => { stale = true; })),
  // make(state) возвращает изменения из ops.js. Ответ: сохранилось или нет
  act: (make, message, nothing) => enqueue(() => perform(make, message, nothing))
};
