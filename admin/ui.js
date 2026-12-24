// Общие мелочи админки: уведомления, окна, списки
export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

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
// canClose спрашивает, можно ли закрыть: крестиком, кнопкой или Esc
export function bindDialog(dialog, canClose = () => true) {
  dialog.addEventListener('click', e => { if (e.target.closest('[data-close]') && canClose()) dialog.close(); });
  dialog.addEventListener('cancel', e => { if (e.target === dialog && !canClose()) e.preventDefault(); });
}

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
