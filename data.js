// Чтение базы для витрины: обычные запросы, без библиотеки Firebase
import { DB_URL } from './config.js';
import { postTime, sortPhotos } from './lib.js';

export function createReader(base) {
  async function get(path, query = '') {
    const res = await fetch(`${base}/${path}.json${query}`, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`База ответила ${res.status}`);
    return res.json();
  }
  const list = obj => Object.values(obj ?? {}).filter(Boolean);
  return {
    getSite: async () => (await get('site')) ?? {},
    getPhotos: async () => sortPhotos(list(await get('photos'))),
    getLatest: async n => sortPhotos(list(await get('photos', `?orderBy="date"&limitToLast=${n}`))),
    getHomePhotos: async site =>
      (await Promise.all((site.home ?? []).map(id => get(`photos/${encodeURIComponent(id)}`)))).filter(Boolean),
    getPosts: async lang => list(await get(`posts_${lang}`)).filter(p => p.title?.trim()).sort((a, b) => postTime(b) - postTime(a))
  };
}

// На своём компьютере адрес базы можно подменить для проверок, на настоящем сайте подмена не действует
export const isLocal = ['localhost', '127.0.0.1'].includes(globalThis.location?.hostname);
export const dbUrl = (isLocal && localStorage.getItem('db')) || DB_URL;
export const db = createReader(dbUrl);
