// Вкладка «Меню»: разделы галереи и показ журнала
import { escapeHtml, menuSections } from '../lib.js';
import { saveSections } from './ops.js';
import { store } from './store.js';
import { $, ask, fieldError, icon, listView } from './ui.js';

const list = $('#sectionList'), journal = $('#showJournal');
const sectionsOf = state => state.site?.sections ?? [];

const draw = listView(list, ({ id }) => `
  <article class="section-row" data-id="${escapeHtml(id)}">
    <div data-field>
      <fieldset class="duo duo--row"><legend class="sr">Название раздела</legend>
        <label><span>RU</span><input name="ru" autocomplete="off" aria-label="Название по-русски"></label>
        <label><span>EN</span><input name="en" autocomplete="off" aria-label="Название по-английски"></label>
      </fieldset>
      <p class="hint" data-note></p>
    </div>
    <div class="section-row__acts">
      <label class="tick"><input type="checkbox" name="on"> Показывать</label>
      <button type="button" class="ib" data-step="-1" aria-label="Выше">${icon('up')}</button>
      <button type="button" class="ib" data-step="1" aria-label="Ниже">${icon('down')}</button>
      <button type="button" class="ib" data-delete aria-label="Удалить раздел" title="Удалить раздел">${icon('x')}</button>
    </div>
  </article>`);

function noteFor(section, count) {
  if (!count) return 'Появится в меню, когда в нём будут фото';
  return section.en ? `${count} фото на сайте` : `${count} фото на сайте. Без английского названия раздел не виден в английской версии`;
}

store.onChange(state => {
  const sections = sectionsOf(state), names = ['Галерея', ...menuSections(state.site).map(s => s.ru)];
  draw(sections.map(({ id }) => ({ id })));
  sections.forEach((section, i) => {
    const row = list.children[i];
    for (const lang of ['ru', 'en']) {
      const input = $(`[name="${lang}"]`, row);
      if (input !== document.activeElement) input.value = section[lang] ?? '';   // то, что сейчас печатают, не трогаем
    }
    $('[name="on"]', row).checked = Boolean(section.on);
    $('[data-note]', row).textContent = noteFor(section, state.site.counts?.[section.id]);
  });
  journal.checked = Boolean(state.site?.journal);
  const line = (items, name) => `<span class="${name}">${items.map(text => `<span>${escapeHtml(text)}</span>`).join('')}</span>`;
  $('#menuPreview').innerHTML = `<b>M.Photo</b>${line(names, 'a')}${line([...(journal.checked ? ['Журнал'] : []), 'Обо мне', 'EN'], 'b')}`;
});

const change = (id, patch) => store.act(s => saveSections(s, sectionsOf(s).map(x => (x.id === id ? { ...x, ...patch } : x))));

list.addEventListener('change', async e => {
  const input = e.target, id = input.closest('.section-row').dataset.id;
  const old = sectionsOf(store.state).find(s => s.id === id);
  if (input.name === 'on') {
    if (!await change(id, { on: input.checked })) input.checked = Boolean(old.on);
    return;
  }
  const value = input.value.trim();
  if (input.name === 'ru' && !value) {
    input.value = old.ru;
    fieldError(input, 'Нужно название, поэтому осталось прежнее', { focus: false });
    return;
  }
  input.value = value;
  if (!await change(id, { [input.name]: value })) input.value = old[input.name] ?? '';
});

list.addEventListener('click', async e => {
  const button = e.target.closest('button'), id = e.target.closest('.section-row')?.dataset.id;
  if (!button) return;
  if (button.dataset.step) {
    store.act(s => {
      const sections = [...sectionsOf(s)], from = sections.findIndex(x => x.id === id), to = from + Number(button.dataset.step);
      if (from < 0 || to < 0 || to >= sections.length) return {};
      [sections[from], sections[to]] = [sections[to], sections[from]];
      return saveSections(s, sections);
    });
    return;
  }
  const { ru } = sectionsOf(store.state).find(s => s.id === id);
  if (await ask({ title: `Удалить раздел «${ru}»?`, text: 'Фото останутся в галерее', yes: 'Удалить' })) {
    store.act(s => saveSections(s, sectionsOf(s).filter(x => x.id !== id)), 'Раздел удалён');
  }
});

$('#addSection').addEventListener('click', async () => {
  const id = 's' + Date.now().toString(36);
  if (!await store.act(s => saveSections(s, [...sectionsOf(s), { id, ru: 'Новый раздел', en: '', on: true }]))) return;
  $(`.section-row[data-id="${id}"] [name="ru"]`, list).select();
});

journal.addEventListener('change', async () => {
  const on = journal.checked;
  if (!await store.act(() => ({ 'site/journal': on }))) journal.checked = !on;
});
