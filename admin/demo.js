// Демо-режим для проверок: admin.html?demo на своём компьютере. Без входа, запись остаётся в памяти страницы
import { DB_URL } from '../config.js';
import { applyUpdates } from './ops.js';

export const isDemo = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('demo');

export async function demoBackend() {
  let state = await (await fetch(`${DB_URL}/.json`)).json() ?? {};
  const demo = window.demo = {
    fail: false,      // true изображает обрыв связи
    lost: false,      // запись дошла, а ответ потерялся
    delay: 0,         // медленная связь, мс
    writes: [],
    state: () => structuredClone(state),
    put(updates) { state = applyUpdates(state, updates); }   // правка с другого устройства
  };
  const online = () => { if (demo.fail) throw new Error('Обрыв связи'); };
  const slow = () => new Promise(done => (demo.delay ? setTimeout(done, demo.delay) : done()));
  return {
    async read() { online(); return structuredClone(state); },
    async write(updates) {
      await slow();
      online();
      const sent = JSON.parse(JSON.stringify(updates));
      demo.writes.push(sent);
      state = applyUpdates(state, sent);
      if (demo.lost) throw new Error('Ответ потерялся');
    },
    async upload({ blob, w, h }) {
      await slow();
      return { url: URL.createObjectURL(blob), w, h };
    }
  };
}
