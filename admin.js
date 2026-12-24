// Админка: вход и вкладки. Сами вкладки лежат в папке admin
import { ADMIN_UID } from './config.js';
import { demoBackend, isDemo } from './admin/demo.js';
import { store } from './admin/store.js';
import { $, $$ } from './admin/ui.js';
import { sendToCloudinary } from './admin/upload.js';
import { canLeaveTexts } from './admin/texts.js';
import './admin/photos.js';
import './admin/home.js';
import './admin/menu.js';
import './admin/journal.js';
import './admin/backup.js';

const overlay = $('#loginOverlay'), dashboard = $('#dashboard'), main = $('main'), loginError = $('#loginError');

/* ---------- вкладки ---------- */
async function openTab(name) {
  const current = $('.tab-content.active')?.id.slice(4);
  if (name !== current && current === 'texts' && !await canLeaveTexts()) return;
  for (const a of $$('.admin-nav a')) {
    a.classList.toggle('active', a.dataset.tab === name);
    if (a.dataset.tab === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  for (const tab of $$('.tab-content')) tab.classList.toggle('active', tab.id === `tab-${name}`);
  history.replaceState(null, '', `#${name}`);
  if (name !== current) scrollTo(0, 0);
}
document.addEventListener('click', e => {
  const name = e.target.closest('[data-tab]')?.dataset.tab;
  if (!name) return;
  e.preventDefault();
  openTab(name);
});

/* ---------- вход ---------- */
function showLogin(message = '') {
  overlay.classList.add('active');
  dashboard.hidden = true;
  loginError.textContent = message;
}

// Пока данные не загрузились, вкладок не видно: иначе можно записать пустоту поверх настоящего
async function enter(backend) {
  store.use(backend);
  overlay.classList.remove('active');
  dashboard.hidden = false;
  dashboard.dataset.state = 'loading';
  main.setAttribute('aria-busy', 'true');
  try {
    await store.load();
    dashboard.dataset.state = 'ready';
  } catch (e) {
    console.warn(e);
    dashboard.dataset.state = 'failed';
  }
  main.removeAttribute('aria-busy');
}
const loaded = () => dashboard.dataset.state === 'ready' && !dashboard.hidden;
$('#loadAgain').addEventListener('click', () => location.reload());
document.addEventListener('visibilitychange', () => { if (!document.hidden && loaded()) store.refresh(); });

const LOGIN_ERRORS = {
  'auth/invalid-credential': 'Неверная почта или пароль',
  'auth/invalid-email': 'Проверьте почту',
  'auth/network-request-failed': 'Нет связи, проверьте интернет',
  'auth/too-many-requests': 'Слишком много попыток, подождите несколько минут'
};

async function startLive() {
  let firebase;
  try { firebase = await import('./firebase.js'); } catch { showLogin('Вход не загрузился, проверьте интернет и обновите страницу'); return; }
  let refusal = '';
  firebase.onUser(async user => {
    if (!user) { showLogin(refusal); refusal = ''; return; }
    if (user.uid !== ADMIN_UID) {
      refusal = 'У этого аккаунта нет доступа';
      firebase.leave();
      return;
    }
    enter({ read: firebase.read, write: firebase.write, upload: sendToCloudinary });
  });
  $('#adminForm').addEventListener('submit', async e => {
    e.preventDefault();
    const button = $('#adminForm button');
    button.disabled = true;
    loginError.textContent = '';
    try { await firebase.signIn($('#adminEmail').value, $('#adminPassword').value); $('#adminForm').reset(); }
    catch (err) { loginError.textContent = LOGIN_ERRORS[err.code] ?? `Войти не получилось (${err.code ?? err.message})`; }
    button.disabled = false;
  });
  $('#logoutBtn').addEventListener('click', async () => { await firebase.leave(); location.reload(); });
}

const first = location.hash.slice(1);
openTab($(`#tab-${CSS.escape(first)}`) ? first : 'photos');
if (isDemo) { $('#logoutBtn').hidden = true; enter(await demoBackend()); } else startLive();
