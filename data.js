// Чтение базы для витрины: обычные запросы, без библиотеки Firebase
import { sortPhotos } from './lib.js';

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
    // Новые записи сверху: id начинается со времени создания
    getPosts: async lang => list(await get(`posts_${lang}`)).filter(p => p.title?.trim()).sort((a, b) => (a.id < b.id ? 1 : -1))
  };
}
