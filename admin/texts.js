// Вкладка «Тексты»: «Обо мне» и контакты
import { instagramName } from '../lib.js';
import { store } from './store.js';
import { $, toast } from './ui.js';

const form = $('#textsForm'), field = name => form.elements.namedItem(name);
let dirty = false, edits = 0;

function fill({ site }) {
  if (dirty) return;
  const { about, contacts } = site ?? {};
  for (const lang of ['ru', 'en']) {
    field(`about_${lang}`).value = about?.[lang] ?? '';
    field(`place_${lang}`).value = contacts?.place?.[lang] ?? '';
  }
  field('instagram').value = contacts?.instagram ?? '';
  field('email').value = contacts?.email ?? '';
}
store.onChange(fill);

// Спрашивает перед уходом с вкладки, если есть несохранённое
export function canLeaveTexts() {
  if (!dirty) return true;
  if (!confirm('Тексты не сохранены. Уйти без сохранения?')) return false;
  dirty = false;
  fill(store.state);
  return true;
}
addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });

form.addEventListener('input', () => { dirty = true; edits++; });
form.addEventListener('submit', async e => {
  e.preventDefault();
  const value = name => field(name).value.trim(), instagram = value('instagram');
  if (instagram && !instagramName(instagram)) {
    field('instagram').focus();
    toast('Проверьте имя в Instagram, например @max.photo');
    return;
  }
  const updates = {
    'site/about': { ru: value('about_ru'), en: value('about_en') },
    'site/contacts': { place: { ru: value('place_ru'), en: value('place_en') }, instagram, email: value('email') }
  };
  // До ответа базы тексты считаются несохранёнными, а дописанное за это время остаётся несохранённым и дальше
  const sent = edits;
  if (await store.act(() => updates, 'Сохранено') && sent === edits) dirty = false;
});
