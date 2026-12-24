// Журнал: список записей и сама запись (journal.html?p=номер)
import { db } from './data.js';
import { escapeHtml, imageUrl, postDate, renderMarkup } from './lib.js';
import { lang, run, setTitle, startPage, ui } from './site.js';

const date = post => `<time>${escapeHtml(postDate(post, lang))}</time>`;
const picture = (url, size, more = '') => `<img src="${escapeHtml(imageUrl(url, size))}" alt=""${more}>`;

const card = post => {
  const cover = post.img || post.images?.[0];
  return `<article><a href="journal.html?p=${encodeURIComponent(post.id)}">${cover ? picture(cover, 'm') : ''}
    <div class="words">${date(post)}<h2>${escapeHtml(post.title)}</h2><p>${escapeHtml(post.excerpt)}</p></div></a></article>`;
};

function entry(post) {
  const images = post.images?.length ? post.images : [post.img].filter(Boolean);
  return `<article class="post"><div class="words">${date(post)}<h1>${escapeHtml(post.title)}</h1>${renderMarkup(post.content)}</div>
    <div class="shots">${images.map(url => picture(url, 'm')).join('')}</div></article>`;
}

run(async main => {
  const [, posts] = await Promise.all([startPage({ page: 'journal' }), db.getPosts(lang)]);
  const wanted = new URLSearchParams(location.search).get('p'), post = posts.find(p => p.id === wanted);
  if (post) setTitle(post.title);
  main.innerHTML = post ? entry(post)
    : posts.length ? `<h1 class="sr">${ui('journal')}</h1><div class="posts">${posts.map(card).join('')}</div>`
      : `<p class="note">${ui('noPosts')}</p>`;
}, ui('failPosts'));
