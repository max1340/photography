// Общие детали админки: уведомления, окна, вопросы, ошибки у полей, списки
export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

// Сами рисунки лежат в начале admin.html
export const icon = name => `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`;

/* ---------- уведомления ---------- */
const box = $('#toast');
let timer, current;

// Пока открыто окно, нажать можно только внутри него, поэтому уведомление переезжает туда
const placeToast = () => ($$('dialog[open]').at(-1) ?? document.body).append(box);

// Возвращает функцию, которая убирает именно это уведомление, если его ещё не сменило другое.
// stay: не исчезает само
export function toast(text, action, { stay = false } = {}) {
  const mine = current = {};
  clearTimeout(timer);
  placeToast();
  box.replaceChildren(text);
  if (action) {
    const button = Object.assign(document.createElement('button'), { type: 'button', className: 'toast-act-btn', textContent: action.label });
    button.onclick = () => { hideToast(); action.run(); };
    box.append(button);
  }
  box.classList.add('show');
  if (!stay) timer = setTimeout(hideToast, action ? 8000 : 4000);
  return () => { if (current === mine) hideToast(); };
}
function hideToast() {
  clearTimeout(timer);
  box.classList.remove('show');
}
document.addEventListener('close', placeToast, true);

/* ---------- окна ---------- */
// Фокус встаёт на само окно, а не на крестик. focusOn: поле, с которого удобно начать
export function openWindow(dialog, focusOn = dialog) {
  dialog.showModal();
  focusOn.focus();
}

// unsaved говорит, есть ли в окне несохранённое, forget вызывается, если его решили бросить
export function bindDialog(dialog, { unsaved = () => false, forget = () => {}, text = '' } = {}) {
  async function leave() {
    if (unsaved()) {
      if (!await ask({ title: 'Закрыть без сохранения?', text, yes: 'Закрыть', no: 'Вернуться' })) return;
      forget();
    }
    dialog.close();
  }
  dialog.addEventListener('click', e => { if (e.target.closest('[data-close]')) leave(); });
  dialog.addEventListener('cancel', e => { if (e.target === dialog) { e.preventDefault(); leave(); } });
  // Повторный Esc браузер отменить не даёт, поэтому окно с несохранённым открывается снова
  dialog.addEventListener('close', () => { if (unsaved()) { openWindow(dialog); leave(); } });
}

// Свой вопрос вместо окошка браузера. Ответ: true, если согласились
const asking = $('#askDialog');
export function ask({ title, text = '', yes, no = 'Отмена' }) {
  if (asking.open) return Promise.resolve(false);
  $('#askTitle').textContent = title;
  $('#askText').textContent = text;
  $('#askYes').textContent = yes;
  $('#askNo').textContent = no;
  asking.returnValue = '';
  openWindow(asking, $('#askNo'));
  return new Promise(done => asking.addEventListener('close', () => done(asking.returnValue === 'yes'), { once: true }));
}

/* ---------- ошибки у полей ---------- */
// Сообщение появляется под полем и исчезает, когда его начинают исправлять. Пустой text убирает ошибку
export function fieldError(el, text, { focus = true } = {}) {
  const field = el.closest('[data-field]');
  $('.err', field)?.remove();
  el.toggleAttribute('data-wrong', Boolean(text));
  if (!text) { el.removeAttribute('aria-invalid'); return; }
  const note = Object.assign(document.createElement('p'), { className: 'err', textContent: text });
  note.setAttribute('role', 'alert');
  field.append(note);
  el.setAttribute('aria-invalid', 'true');
  if (focus) el.focus();
}
document.addEventListener('input', e => { if (e.target.hasAttribute?.('data-wrong')) fieldError(e.target, ''); });

/* ---------- списки ---------- */
// Меняет только то, что изменилось: картинки не мигают, фокус остаётся на месте
export function listView(container, draw) {
  let nodes = new Map();
  return items => {
    const next = new Map(), active = document.activeElement;
    for (const item of items) {
      const sign = JSON.stringify(item), old = nodes.get(item.id);
      if (old?.sign === sign) { next.set(item.id, old); continue; }
      const holder = document.createElement('template');
      holder.innerHTML = draw(item).trim();
      next.set(item.id, { sign, node: holder.content.firstElementChild });
    }
    nodes = next;
    const list = [...next.values()].map(n => n.node);
    if (list.length !== container.children.length || list.some((node, i) => node !== container.children[i])) container.replaceChildren(...list);
    if (container.contains(active) && document.activeElement !== active) active.focus({ preventScroll: true });
  };
}

// Перестановка мышкой. onMove(id, before): поставить id перед before, null значит в конец
export function sortable(container, selector, onMove) {
  let moving = null, target = null;
  const clear = () => { target?.el.classList.remove('drop-before', 'drop-after'); target = null; };
  container.addEventListener('dragstart', e => {
    moving = e.target.closest?.(selector) ?? null;
    if (!moving) return;
    e.dataTransfer.effectAllowed = 'move';
    moving.classList.add('is-moving');
  });
  container.addEventListener('dragover', e => {
    const el = moving && e.target.closest(selector);
    if (!moving) return;
    e.preventDefault();
    clear();
    if (!el || el === moving) return;
    const r = el.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2;
    el.classList.add(after ? 'drop-after' : 'drop-before');
    target = { el, after };
  });
  container.addEventListener('drop', e => {
    if (!moving) return;
    e.preventDefault();
    if (target) onMove(moving.dataset.id, target.after ? target.el.nextElementSibling?.dataset.id ?? null : target.el.dataset.id);
  });
  container.addEventListener('dragend', () => { clear(); moving?.classList.remove('is-moving'); moving = null; });
}
