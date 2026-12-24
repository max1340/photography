// Вкладка «Меню»: разделы галереи и показ журнала
import { escapeHtml } from '../lib.js';
import { saveSections } from './ops.js';
import { store } from './store.js';
import { $, listView, toast } from './ui.js';

const list = $('#sectionList'), journal = $('#showJournal');
const sectionsOf = state => state.site?.sections ?? [];

const draw = listView(list, ({ id }) => `
  <article class="section-row" data-id="${escapeHtml(id)}">
    <div class="pair">
      <label>Название по-русски<input class="inp" name="ru" autocomplete="off"></label>
      <label>По-английски<input class="inp" name="en" autocomplete="off"></label>
    </div>
    <p class="field-hint" data-note></p>
    <div class="section-row__acts">
      <label class="tick"><input type="checkbox" name="on"> Показывать</label>
      <button type="button" class="btn btn-outline btn-icon" data-step="-1" aria-label="Выше">↑</button>
      <button type="button" class="btn btn-outline btn-icon" data-step="1" aria-label="Ниже">↓</button>
      <button type="button" class="btn btn-outline" data-delete>Удалить</button>
    </div>
  </article>`);

function noteFor(section, count) {
  if (!count) return 'Появится в меню, когда в нём будут фото';
  return section.en ? '' : 'Без английского названия раздел не виден в английской версии';
}

store.onChange(state => {
  const sections = sectionsOf(state);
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
  $('#menuEmpty').hidden = sections.length > 0;
  journal.checked = Boolean(state.site?.journal);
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
    toast('Нужно название');
    return;
  }
  input.value = value;
  if (!await change(id, { [input.name]: value })) input.value = old[input.name] ?? '';
});

list.addEventListener('click', e => {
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
  if (confirm(`Удалить раздел «${ru}»? Фото останутся в галерее`)) store.act(s => saveSections(s, sectionsOf(s).filter(x => x.id !== id)), 'Раздел удалён');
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
