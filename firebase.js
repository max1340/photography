// Вход и работа с базой от имени админа. Подключается только в админке
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.9.0/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'https://www.gstatic.com/firebasejs/10.9.0/firebase-auth.js';
import { DB_URL, firebaseConfig } from './config.js';
import { PARTS } from './admin/ops.js';

const auth = getAuth(initializeApp(firebaseConfig));
export const onUser = fn => onAuthStateChanged(auth, fn);
export const signIn = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const leave = () => signOut(auth);

// Обычный запрос вместо библиотеки базы: при обрыве она молча ждёт связи, а здесь сразу видно, что не сохранилось
async function request(path, options, timeout = 20000) {
  const key = await auth.currentUser.getIdToken();
  const res = await fetch(`${DB_URL}/${path}.json?auth=${key}`, { ...options, signal: AbortSignal.timeout(timeout) });
  if (!res.ok) throw Object.assign(new Error(`База ответила ${res.status}`), { status: res.status });
  return res.json();
}

export async function read() {
  const parts = await Promise.all(PARTS.map(async part => [part, await request(part)]));
  return Object.fromEntries(parts.filter(([, value]) => value !== null));
}

// Все изменения одним запросом: записываются целиком или никак
export const write = updates => request('', { method: 'PATCH', body: JSON.stringify(updates) }, 60000);
