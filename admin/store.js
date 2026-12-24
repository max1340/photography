// Состояние админки. Сначала запись в базу, потом экран, поэтому на экране только то, что сохранено
import { applyUpdates, arrived, invert, overlap } from './ops.js';
import { toast } from './ui.js';

const FRESH = 20000;      // столько мс прочитанное считается свежим
const PATIENCE = 500;     // дольше этого без ответа, и появляется «Сохраняю»
const listeners = [];
let backend, queue = Promise.resolve(), readAt = 0;
let undo = null;          // последнее «Отменить»: { updates, hide }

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
  readAt = Date.now();
  if (JSON.stringify(fresh) !== JSON.stringify(store.state)) show(fresh);
}

// Ответ мог потеряться уже после записи, поэтому перед «Не сохранилось» смотрим, что в базе
async function lostAnswer(error, updates) {
  if (error.status < 500) return false;
  try { await reread(); } catch { return false; }
  return arrived(store.state, updates);
}

async function perform(make, message, nothing) {
  let before, updates;
  try {
    // Данные могли поменять с телефона, поэтому действие считается от свежих
    if (Date.now() - readAt > FRESH) await reread();
    before = store.state;
    updates = make(before);
    if (!Object.keys(updates).length) {
      if (nothing) toast(nothing);
      return true;
    }
    // Старое «Отменить» вернуло бы и то, что меняется сейчас
    if (undo && overlap(undo.updates, updates)) { undo.hide(); undo = null; }
    await backend.write(updates);
    show(applyUpdates(before, updates));
  } catch (e) {
    console.warn(e);
    const saved = updates && await lostAnswer(e, updates);
    if (!saved) {
      readAt = 0;   // запись ещё может дойти, поэтому перед следующим действием база читается заново
      toast(e.status === 401 ? 'Не сохранилось, войдите заново' : 'Не сохранилось, проверьте интернет');
      return false;
    }
  }
  if (message) {
    const back = () => store.act(() => invert(before, updates), null).then(ok => ok && toast('Вернули как было'));
    undo = { updates, hide: toast(message, { label: 'Отменить', run: back }) };
  }
  return true;
}

export const store = {
  state: {},
  use(source) { backend = source; },
  upload: file => backend.upload(file),
  onChange(fn) { listeners.push(fn); },
  load: () => enqueue(async () => { show(await backend.read()); readAt = Date.now(); }),
  // Перечитать базу. Ответ: получилось или нет
  refresh: () => enqueue(() => reread().then(() => true, () => { readAt = 0; return false; })),
  // make(state) возвращает изменения из ops.js. Ответ: сохранилось или нет
  async act(make, message, nothing, { quiet = false } = {}) {
    let hide = () => {};
    const timer = quiet ? 0 : setTimeout(() => { hide = toast('Сохраняю', null, { stay: true }); }, PATIENCE);
    try { return await enqueue(() => perform(make, message, nothing)); }
    finally { clearTimeout(timer); hide(); }
  }
};
