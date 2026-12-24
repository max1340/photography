# План переделки M.Photo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Новая витрина по концепту «Выставка», упрощённая админка и переезд данных в отдельный Firebase `photosite-b0951`.

**Architecture:** Статические страницы без сборки. Витрина читает базу обычными запросами (REST), админка пишет через Firebase SDK одной операцией `update` по нескольким путям. Все расчёты лежат в чистых функциях, поэтому проверяются без браузера и без настоящей базы.

**Tech Stack:** HTML, CSS, JavaScript (ES-модули), Firebase JS SDK 10.9.0 (только админка), Cloudinary, `node --test` (Node 24), exifr 7.1.3 (только админка).

**Spec:** `docs/superpowers/specs/2026-12-24-photosite-redesign-design.md`
**Образец вида и поведения витрины:** `concepts/vystavka.html`, `concepts/site.css`, `concepts/site.js` (в git не входят).

## Global Constraints

- Работа в ветке `redesign`. Ничего не отправлять на GitHub и не менять на Netlify без отдельного «да» Максима.
- Репозиторий публичный. Не коммитить `review-2026-12-24.md`, `concepts/`, `backup/` и любые выгрузки базы. Коммитить только файлы своей задачи, по именам.
- Старую базу `pc-building-b3d74` только читать.
- Пароли вводит только Максим. Проверки админки идут в демо-режиме (задача 2).
- Белый фон `#fff`, чёрный текст, `border-radius: 0`, без теней. Шрифт Ysabeau Office. Фото на витрине не обрезаются.
- Весь текст из базы выводится через `escapeHtml` или `renderMarkup`, на витрине и в админке.
- Если перевода нет, строка не показывается. Другой язык вместо неё не подставляется.
- Языки: `ru` и `en`, выбор хранится в `localStorage.site_lang`, по умолчанию `ru`.
- Ни на 360, ни на 1440 px нет горизонтальной прокрутки. Всё доступно с клавиатуры.
- Тексты интерфейса короткие, без технических слов.

## Review Focus

1. **Телефонное фото HEIC.** Браузер его не откроет. Остальные файлы должны загрузиться, а про этот нужно сказать имя и причину. → задача 7
2. **Фото с главной сняли с сайта или удалили.** На главной не должно остаться дыры, порядок остальных сохраняется. → задачи 3 и 5
3. **`<`, `&` и кавычки в названии или записи журнала.** Показываются как есть, код не выполняется. → задачи 2 и 6
4. **Удалили раздел, а ссылка на него осталась у кого-то.** Открывается вся галерея, а фото раздела не пропадают. → задачи 3 и 5
5. **Обрыв сети посреди действия в админке.** Видно, что не сохранилось, а на экране остаётся то, что реально в базе. → задача 7

## Структура файлов

| Файл | За что отвечает |
|---|---|
| `config.js` | адрес новой базы, настройки Firebase, UID админа, имя облака Cloudinary |
| `lib.js` | чистые функции витрины и общие для админки |
| `data.js` | чтение базы для витрины |
| `site.css`, `site.js` | вид, шапка, языки, просмотр фото, «Обо мне», сообщение об ошибке |
| `index.html` + `home.js`, `gallery.html` + `gallery.js`, `journal.html` + `journal.js` | страницы |
| `admin.html`, `admin.css`, `admin.js` | вход, вкладки, редактор журнала |
| `firebase.js` | вход и запись в новую базу, подключается только в админке |
| `admin/ops.js` | чистые функции: действие → список изменений в базе |
| `admin/store.js` | состояние админки, запись, отмена, демо-режим |
| `admin/photos.js`, `admin/upload.js`, `admin/home.js`, `admin/menu.js`, `admin/texts.js`, `admin/backup.js`, `admin/ui.js` | вкладки, загрузка, бэкап, уведомления |
| `database.rules.json` | правила базы, копия того, что стоит в консоли |
| `tools/migrate.mjs`, `tools/fake-db.mjs`, `tools/check-pages.mjs` | перенос, база для проверок, проверка страниц в Edge |
| `tests/*.test.mjs` | тесты |

Удаляются: `main.js`, `style.css`, `code_review.html`, шесть `test_*.cjs`.

**Два уточнения к проекту.** В `site` добавляется `counts { all, people, ... }`: шапка и главная узнают число фото и пустые разделы, не скачивая весь архив. Перевод старых данных в новые лежит в `tools/migrate.mjs`, а не в `lib.js`, чтобы не отдавать его посетителям.

---

### Task 1: Новый Firebase

**Files:** Create `config.js`, `database.rules.json`, `tests/rules.test.mjs`

**Interfaces — Produces:** `config.js` экспортирует `firebaseConfig`, `DB_URL: string` (без `/` в конце), `ADMIN_UID: string`, `CLOUD = 'vi68bvcr'`, `UPLOAD_PRESET = 'Photosite'`.

Задачи 2–9 её не ждут: они работают на базе для проверок.

- [ ] **Step 1:** В консоли `photosite-b0951` создать Realtime Database: `europe-west1`, закрытый режим.
- [ ] **Step 2:** Зарегистрировать веб-приложение `M.Photo` без Hosting, перенести его настройки в `config.js`.
- [ ] **Step 3:** Включить вход Email/Password. Максим сам добавляет себя в Authentication → Users. Его UID идёт в `ADMIN_UID` и в правила.
- [ ] **Step 4:** Опубликовать правила из проекта с настоящим UID, ту же копию сохранить в `database.rules.json`.
- [ ] **Step 5:** Тест на живой базе без входа:

```js
test('без входа закрыто всё лишнее', async () => {
  assert.equal(await status('GET', '/.json'), 401);
  assert.equal(await status('GET', '/hidden.json'), 401);
  for (const p of ['photos', 'hidden', 'site', 'posts_ru', 'posts_en'])
    assert.equal(await status('PUT', `/${p}/probe.json`), 401);
  for (const p of ['photos', 'site', 'posts_ru', 'posts_en'])
    assert.equal(await status('GET', `/${p}.json`), 200);
});
```

Run: `node --test tests/rules.test.mjs`. Expected: PASS.
- [ ] **Step 6:** Commit `config.js database.rules.json tests/rules.test.mjs`.

### Task 2: Расчёты витрины и база для проверок

**Files:** Create `lib.js`, `data.js`, `tools/fake-db.mjs`, `tests/lib.test.mjs`

**Interfaces — Produces:**

```
Photo = { id, url, w, h, name, date, title?, place?, text?, sections? }   // поля проекта
pickText(field, lang) -> string            // '' если нет перевода
escapeHtml(s) -> string
renderMarkup(text) -> string               // экранирует, затем **strong**, *em*, <p>, <br>
normUrl(url) -> string                     // без f_auto,q_auto
imageUrl(url, 's'|'m'|'l') -> string       // f_auto,q_auto,c_limit, квадрат 600 / 1200 / 2400
sortPhotos(list) -> Photo[]                // date по убыванию, при равенстве id по убыванию
groupByYear(list) -> [{ year, items }]     // год по UTC
showYears(list) -> boolean                 // больше 60 фото и не меньше двух лет
splitRows(ratios, width, target, gap) -> [[from, to], ...]
hangHome(ratios) -> [{ kind, from, to }]   // kind: LP0 LP1 PL0 PL1 PP0 PP1 L P
menuSections(site) -> section[]            // on === true и counts[id] > 0
```

`data.js`: `getSite()`, `getHomePhotos(site) -> Photo[]`, `getPhotos() -> Photo[]`, `getLatest(n) -> Photo[]`, `getPosts(lang)`. Каждая функция бросает ошибку, если ответ не 200 или нет ответа 10 секунд.

`tools/fake-db.mjs [seed|big|empty|down]`: порт 8020, отвечает как REST Firebase, включая `orderBy="date"&limitToLast`. `big` даёт 1000 фото за 6 лет. На `localhost` адрес базы можно заменить через `localStorage.db`, на любом другом домене эта замена не действует.

- [ ] **Step 1:** Тесты `tests/lib.test.mjs`. Обязательные проверки:

```js
assert.equal(pickText({ ru: 'Вена' }, 'en'), '');
assert.equal(renderMarkup('<b>x</b> **y**'), '<p>&lt;b&gt;x&lt;/b&gt; <strong>y</strong></p>');
assert.equal(renderMarkup('a\n\nb\nc'), '<p>a</p><p>b<br>c</p>');
assert.match(imageUrl('https://res.cloudinary.com/x/image/upload/f_auto,q_auto/v1/a.jpg', 's'),
  /\/upload\/f_auto,q_auto,c_limit,w_600,h_600\/v1\/a\.jpg$/);
assert.deepEqual(hangHome([1.5, .67, .67, 1.5]).map(g => g.kind), ['LP0', 'PL0']);
assert.deepEqual(hangHome([1.5, 1.5, .67]).map(g => g.kind), ['L', 'LP0']);
assert.equal(showYears(photos(60, 2)), false);
assert.equal(showYears(photos(61, 2)), true);
assert.equal(showYears(photos(500, 1)), false);
assert.deepEqual(menuSections({ sections: [{ id: 'people', on: true }], counts: { people: 0 } }), []);
```

Для `splitRows`: 1000 случайных пропорций считаются быстрее 200 мс, каждый снимок входит ровно один раз, высота всех рядов кроме последнего от 0.6 до 1.7 от `target`. Пустой список даёт `[]`.
Для `getHomePhotos`: если в `site.home` есть id, которого нет в `photos`, он пропускается, порядок остальных прежний.
- [ ] **Step 2:** `node --test tests/lib.test.mjs`. Expected: FAIL, модуля нет.
- [ ] **Step 3:** Написать `lib.js`, `data.js`, `tools/fake-db.mjs`. Алгоритм рядов взять из `rows()` в `concepts/site.js`, раскладку главной из `home()` в `concepts/vystavka.html`.
- [ ] **Step 4:** Тот же запуск. Expected: PASS.
- [ ] **Step 5:** Commit.

### Task 3: Действия админки

**Files:** Create `admin/ops.js`, `tests/ops.test.mjs`

**Interfaces — Produces:** состояние `State = { photos, hidden, site, posts_ru, posts_en }`, первые два это объекты по id. Каждая функция возвращает `Updates`: объект `путь → значение`, `null` значит удалить.

```
addHidden(state, photos[])            publish(state, ids)       unpublish(state, ids)
removePhotos(state, ids)              savePhoto(state, photo)
addToHome(state, ids)                 removeFromHome(state, ids)   moveHome(state, id, step)
toggleSection(state, ids, sectionId, on)
saveSections(state, sections)         // удалённый раздел снимается и с фото
setYear(state, ids, year)             // день и месяц прежние
applyUpdates(state, updates) -> State // не меняет исходный state
invert(state, updates) -> Updates     // для «Отменить»
validateBackup(obj) -> { ok, errors: string[] }
```

Любое изменение, которое меняет состав `photos` или разделы, кладёт в тот же список новые `site/counts`. `addToHome` для фото из `hidden` сразу публикует его.

- [ ] **Step 1:** Тесты:

```js
const up = unpublish(state, ['a']);           // home: ['b','a','c']
assert.equal(up['photos/a'], null);
assert.equal(up['hidden/a'].id, 'a');
assert.deepEqual(up['site/home'], ['b', 'c']);
assert.equal(up['site/counts'].all, 2);

const del = saveSections(state, []);          // был раздел people с фото 'b'
assert.equal(applyUpdates(state, del).photos.b.sections?.people, undefined);
assert.ok(applyUpdates(state, del).photos.b);

for (const u of [up, del, removePhotos(state, ['b']), setYear(state, ['a'], 2021)])
  assert.deepEqual(applyUpdates(applyUpdates(state, u), invert(state, u)), state);
```

`validateBackup` отклоняет: не объект, нет `version: 2`, фото без `url`, `w` или `h`, одно и то же id в `photos` и `hidden`, id в `home`, которого нет в `photos`. Ошибки на русском.
- [ ] **Step 2:** `node --test tests/ops.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Написать `admin/ops.js`.
- [ ] **Step 4:** Expected: PASS. Commit.

### Task 4: Перенос данных

**Files:** Create `tools/migrate.mjs`, `tests/migrate.test.mjs`; Modify `.gitignore` (добавить `backup/`, `concepts/`, `review-*.md`)

**Interfaces — Consumes:** `validateBackup`, `normUrl`. **Produces:** `convert(old, sizes) -> Backup`, где `Backup = { version: 2, exportedAt, photos, hidden, site, posts_ru, posts_en }`. Запуск пишет `backup/old-2026-12-24.json` и `backup/new-2026-12-24.json`.

Правила перевода:
- Название, место и описание берутся из `works_ru` и `works_en` (`sub` → `text`). Английская строка с кириллицей отбрасывается.
- `date` это `addedAt`, `w` и `h` узнаются у Cloudinary через `fl_getinfo`.
- Из 29 работ в `hidden` уходят повтор деревянного дома и почти одинаковый кадр Триглава. В `photos` добавляются 4 кадра из банка, которые стоят в `FAV` макета. Все эти id записать в скрипте списком, сверив по `concepts/data.js`.
- `site.home` повторяет порядок `FAV` из `concepts/data.js`. `site.sections = [{ id: 'people', ru: 'Люди', en: 'People', on: true }]`, `site.journal = true`.
- `about` и `contacts` из `settings/main_ru` и `settings/main_en`. Записи журнала без изменений.

- [ ] **Step 1:** Тест на маленьком наборе: кириллица в английском отброшена, `f_auto,q_auto` убрано из `url`, фото без работы попало в `hidden`, `validateBackup(convert(...)).ok === true`.
- [ ] **Step 2:** FAIL → написать → PASS.
- [ ] **Step 3:** `node tools/migrate.mjs`. Expected: `на сайте 31, не на сайте 56, на главной 10, записей 3 и 3, ошибок 0`. Другие числа значат остановиться и разобраться.
- [ ] **Step 4:** `git status` не показывает `backup/`. Commit.

### Task 5: Главная и галерея

**Files:** Create `site.css`, `site.js`, `home.js`, `gallery.js`, `tools/check-pages.mjs`; Rewrite `index.html`, `gallery.html`

**Interfaces — Consumes:** `lib.js`, `data.js`. **Produces:** `site.js` экспортирует `lang`, `ui(key)`, `startPage({ page, section? }) -> Promise<site>`, `openPhoto(list, index)`, `showError(el, retry)`.

- [ ] **Step 1:** `tools/check-pages.mjs [seed|big|down|empty]`: сам поднимает `fake-db` и сервер, открывает страницы в Edge без окна на 360 и 1440 px, по одной вкладке на переднем плане. Проверяет: нет ошибок в консоли, нет горизонтальной прокрутки, все видимые картинки загрузились. Плюс проверки из шагов ниже. Код выхода 1 при любом сбое. Edge запускается с `--headless=new --remote-debugging-port`, команды идут по встроенному в Node `WebSocket`, новых зависимостей нет.
- [ ] **Step 2:** Проверки, которые сначала должны упасть:
  - главная `seed`: 10 фото в порядке `site.home`, внизу «Вся галерея 31», запроса ко всему `photos.json` нет;
  - галерея `seed`: 31 фото, лет нет. `big`: 1000 фото, 6 лет, клик по году прокручивает к нему, «−» уменьшает высоту страницы;
  - `gallery.html?s=people`: только фото раздела. `?s=net-takogo`: вся галерея;
  - «Люди» нет в меню при `counts.people = 0` и есть при `1`;
  - просмотр: стрелка меняет фото и адрес `#p=id`, «Назад» закрывает, прямая ссылка `#p=id` открывает то же фото;
  - `down`: видно «Не получилось загрузить фотографии» и кнопку «Обновить», карточек нет;
  - `empty`: страницы открываются без ошибок, в галерее «Фотографий пока нет».
- [ ] **Step 3:** Собрать страницы по образцу. Размеры: сетка `s`, главная `srcset` из `m` и `l`, просмотр `l`. У каждой картинки известны размеры. В `<head>` описание, `og:title`, `og:description`, `og:image`.
- [ ] **Step 4:** `node tools/check-pages.mjs seed`, `big`, `down`, `empty`. Expected: четыре раза `ok`. Снимки экрана сверить глазами с концептом.
- [ ] **Step 5:** Commit.

### Task 6: Журнал и «Обо мне»

**Files:** Create `journal.html`, `journal.js`; Modify `site.js`, `site.css`, `tools/check-pages.mjs`

- [ ] **Step 1:** Проверки: список из 3 записей; `?p=id` показывает дату, заголовок, все фото и текст; `<img onerror>` в заголовке и тексте виден буквами; запись без заголовка на текущем языке в списке не появляется; несуществующий `?p` показывает список; при `site.journal = false` пункта в меню нет.
- [ ] **Step 2:** «Обо мне»: боковой `<dialog>`, закрывается Esc и кликом мимо. Пустая почта не показывается. Ссылка на Instagram собирается из `@имени`.
- [ ] **Step 3:** FAIL → написать → `ok`. Commit.

### Task 7: Админка, вкладка «Фото»

**Files:** Rewrite `firebase.js` (новый проект, настройки из `config.js`); Create `admin/store.js`, `admin/ui.js`, `admin/upload.js`, `admin/photos.js`, `tests/upload.test.mjs`; Modify `admin.html`, `admin.css`, `admin.js`, `tools/check-pages.mjs`

**Interfaces — Produces:**

```
store.load() ; store.state ; store.onChange(fn)
store.commit(updates, message) -> Promise<boolean>  // сначала база, потом экран; тост с «Отменить»
parseExifDate('2024:05:12 18:30:00') -> ms | null   // UTC
fitSize(w, h, 3000) -> { w, h }                     // не увеличивает
uploadFiles(files, onProgress) -> { photos: Photo[], failed: [{ name, reason }] }
```

Демо-режим: `admin.html?demo` на `localhost` работает без входа, на данных `fake-db`, запись остаётся в памяти, загрузка в Cloudinary заменена. На другом домене `?demo` не действует.

- [ ] **Step 1:** Тесты: `parseExifDate('0000:00:00 00:00:00') === null`, `fitSize(6000, 4000, 3000)` даёт `3000 × 2000`, `fitSize(1200, 800, 3000)` без изменений.
- [ ] **Step 2:** `upload.js`: дата через exifr 7.1.3 (`https://cdn.jsdelivr.net/npm/exifr@7.1.3/dist/lite.esm.mjs`, без преобразования в `Date`), JPEG 0.92, по три файла одновременно. Файл, который не открылся, попадает в `failed` с причиной «Браузер не открывает этот формат, сохраните фото в JPEG».
- [ ] **Step 3:** Вход: если `user.uid !== ADMIN_UID`, сразу выход и сообщение «У этого аккаунта нет доступа».
- [ ] **Step 4:** Вкладка: зона загрузки, сетка с маленькими превью (`imageUrl(…, 's')`, `loading="lazy"`), фильтры «Все», «На сайте», «Не на сайте», «На главной», по разделу, поиск по имени файла и названию. Клик выделяет, Shift+клик выделяет подряд. Панель: «На сайт», «Снять с сайта», «На главную», «В раздел», «Год съёмки», «Удалить». «Изменить» открывает название, место и описание RU и EN рядом, дату и разделы.
- [ ] **Step 5:** Проверки в демо: выделить 3 и нажать «На сайт» → счётчик вырос на 3, «Отменить» вернул как было; из трёх файлов один сломан → два добавлены, про третий сообщение с именем; запись отклонена → «Не сохранилось, проверьте интернет», сетка прежняя; фото из записи журнала при удалении требует подтверждения; 1000 фото, фильтр отвечает быстрее 500 мс; 360 px без прокрутки вбок.
- [ ] **Step 6:** FAIL → написать → `ok`. Commit.

### Task 8: «Главная», «Меню», «Тексты»

**Files:** Create `admin/home.js`, `admin/menu.js`, `admin/texts.js`; Modify `admin.html`, `admin.js`, `admin.css`, `tools/check-pages.mjs`

- [ ] **Step 1:** «Главная»: избранное по порядку, ↑ ↓ и «Убрать», кнопка «Добавить фото» ведёт на вкладку «Фото». Если кадров больше 20, подсказка «На главной лучше 8–12 кадров».
- [ ] **Step 2:** «Меню»: разделы с названиями RU и EN, ↑ ↓, «Показывать», «Удалить» (с текстом «Фото останутся в галерее»), «Добавить раздел», отдельно «Показывать журнал». У пустого раздела пометка «Появится в меню, когда в нём будут фото». id нового раздела: `s` + `Date.now().toString(36)`.
- [ ] **Step 3:** «Тексты»: «Обо мне» и место RU и EN рядом, Instagram, почта. Кнопка «Сохранить», автосохранения нет. Уход с несохранённым спрашивает.
- [ ] **Step 4:** Проверки в демо: порядок на «Главной» после ↑ совпадает с `site.home`; новый раздел с одним фото появляется в `menuSections`; каждая вкладка пишет только свои пути. FAIL → написать → `ok`. Commit.

### Task 9: Журнал в админке и бэкап

**Files:** Create `admin/backup.js`; Modify `admin.js`, `admin.html`, `tools/check-pages.mjs`

- [ ] **Step 1:** Убрать из `admin.js` слайды, портфолио, фотобанк и тексты. Остаются вход, вкладки, меню на телефоне и редактор журнала. Переключатель RU/EN показывать только на вкладке «Журнал».
- [ ] **Step 2:** Редактор: превью через `renderMarkup`, карточки через `escapeHtml`. Новая запись в другом языке создаётся с фото и датой, но с пустыми заголовком и текстом. Фото выбираются из `photos` и `hidden`.
- [ ] **Step 3:** Экспорт скачивает `Backup` версии 2 вместе с `hidden`. Импорт: `validateBackup`, затем «Заменить все данные? Сейчас N фото, в файле M», затем одна запись. Перед импортом сам скачивает текущий бэкап, если база не пустая.
- [ ] **Step 4:** Проверки в демо: экспорт → импорт даёт то же состояние; испорченный файл ничего не меняет и показывает причину; новая русская запись не видна в английском журнале. FAIL → написать → `ok`. Commit.

### Task 10: Уборка, перенос и общая проверка

**Files:** Delete `main.js`, `style.css`, `code_review.html`, `test_*.cjs`

- [ ] **Step 1:** Удалить старые файлы. Поиск по проекту не находит ссылок на них и на `pc-building-b3d74` (кроме `tools/migrate.mjs`).
- [ ] **Step 2:** `node --test tests/` и `check-pages` во всех режимах. Expected: всё проходит.
- [ ] **Step 3:** Максим входит в админку на `localhost`, импортирует `backup/new-2026-12-24.json`. Сверить: 31 на сайте, 56 не на сайте, 10 на главной.
- [ ] **Step 4:** Максим загружает одно настоящее фото. Проверить в Cloudinary: 3000 px, без координат съёмки, дата верная. Если вышло 1920 px, ограничение стоит в самом пресете, его меняет Максим.
- [ ] **Step 5:** Проверить витрину на новой базе на компьютере и на телефоне.
- [ ] **Step 6:** Ревью всей ветки свежим агентом, исправить найденное. Commit.

### Task 11: Замена сайта

- [ ] **Step 1:** Узнать у Максима, как Netlify берёт сайт: сам из GitHub или вручную. От этого зависит, что сделает отправка ветки `main`.
- [ ] **Step 2:** Только после отдельного «да»: слить `redesign` в `main` и отправить.
- [ ] **Step 3:** Проверить живой сайт. Как вернуть назад: старая версия осталась в git, старая база не менялась.
