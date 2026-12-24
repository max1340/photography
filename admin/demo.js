// Демо-режим для проверок: admin.html?demo на своём компьютере. Без входа, запись остаётся в памяти страницы
import { DB_URL } from '../config.js';
import { applyUpdates } from './ops.js';

export const isDemo = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('demo');

export async function demoBackend() {
  let state = await (await fetch(`${DB_URL}/.json`)).json() ?? {};
  const demo = window.demo = {
    fail: false,      // true изображает обрыв связи
    writes: [],
    state: () => structuredClone(state),
    put(updates) { state = applyUpdates(state, updates); }   // правка с другого устройства
  };
  const online = () => { if (demo.fail) throw new Error('Обрыв связи'); };
  return {
    async read() { online(); return structuredClone(state); },
    async write(updates) {
      online();
      const sent = JSON.parse(JSON.stringify(updates));
      demo.writes.push(sent);
      state = applyUpdates(state, sent);
    },
    async upload({ blob, w, h }) { return { url: URL.createObjectURL(blob), w, h }; }
  };
}
