// Сайт на своём компьютере и Edge без окна для проверок. Новых программ ставить не нужно
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
export const wait = ms => new Promise(done => setTimeout(done, ms));

// dbUrl подменяет адрес базы в config.js на лету, сам файл не меняется
export async function startSite({ port = 0, dbUrl } = {}) {
  const server = http.createServer(async (req, res) => {
    let name = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (name.endsWith('/')) name += 'index.html';
    const file = path.join(ROOT, name), type = TYPES[path.extname(file)];
    try {
      if (!type || !file.startsWith(ROOT + path.sep)) throw new Error('нет');
      let body = await fs.readFile(file, 'utf8');
      if (dbUrl && name === '/config.js') body = body.replace(/export const DB_URL = .*/, `export const DB_URL = '${dbUrl}';`);
      res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(done => server.listen(port, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => { server.close(); server.closeAllConnections(); }
  };
}

export async function startEdge() {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'mphoto-edge-'));
  const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--host-resolver-rules=MAP mphoto.example 127.0.0.1',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  let port;
  for (let i = 0; i < 100 && !port; i++) {
    await wait(100);
    port = (await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')[0];
  }
  if (!port) { edge.kill(); throw new Error('Edge не запустился'); }

  async function openPage({ width = 1440, height = 900, before = '' } = {}) {
    const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    const socket = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
    const waiting = new Map(), errors = [], dialogs = [];
    let id = 0, loaded = () => {};
    const send = (method, params = {}) => new Promise((done, fail) => {
      if (socket.readyState !== WebSocket.OPEN) { fail(new Error('вкладка закрыта')); return; }
      waiting.set(++id, { done, fail });
      socket.send(JSON.stringify({ id, method, params }));
    });
    // Вкладка может исчезнуть раньше, чем ответит. Без этого проверка ждала бы вечно
    socket.onclose = () => { for (const w of waiting.values()) w.fail(new Error('вкладка закрылась')); waiting.clear(); };
    socket.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.id) {
        const w = waiting.get(m.id);
        waiting.delete(m.id);
        if (m.error) w.fail(new Error(m.error.message)); else w.done(m.result);
      } else if (m.method === 'Page.loadEventFired') loaded();
      else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '));
      else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/fonts\.g/.test(m.params.entry.url ?? '')) errors.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`);
      else if (m.method === 'Page.javascriptDialogOpening') {
        dialogs.push(m.params.message);
        send('Page.handleJavaScriptDialog', { accept: page.acceptDialogs, promptText: page.promptText });
      }
    };
    await Promise.all(['Runtime.enable', 'Page.enable', 'Log.enable', 'Page.bringToFront'].map(m => send(m)));
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 });
    if (width < 700) await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    if (before) await send('Page.addScriptToEvaluateOnNewDocument', { source: before });

    const page = {
      errors, dialogs, send, width, height, acceptDialogs: true, promptText: '',
      async goto(url) {
        const load = new Promise(done => { loaded = done; });
        // Смена одного только хвоста адреса страницу не перезагружает, поэтому сначала пустая
        await send('Page.navigate', { url: 'about:blank' });
        await load;
        const real = new Promise(done => { loaded = done; });
        await send('Page.navigate', { url });
        await real;
      },
      async run(fn, ...args) {
        const r = await send('Runtime.evaluate', {
          expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, userGesture: true
        });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
        return r.result.value;
      },
      async until(what, fn, ...args) {
        for (let i = 0; i < 100; i++) {
          if (await page.run(fn, ...args).catch(() => false)) return;
          await wait(50);
        }
        throw new Error(`не дождался: ${what}`);
      },
      async click(selector, modifiers = 0) {
        await page.until(selector, s => !!document.querySelector(s), selector);
        const [x, y] = await page.run(s => {
          const el = document.querySelector(s);
          el.scrollIntoView({ block: 'nearest' });
          const r = el.getBoundingClientRect();
          return [r.x + r.width / 2, r.y + r.height / 2];
        }, selector);
        await page.clickAt(x, y, modifiers);
      },
      async clickAt(x, y, modifiers = 0) {
        for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, modifiers });
      },
      async key(key, code = key) {
        const codes = { Enter: 13, Escape: 27, Tab: 9, ArrowLeft: 37, ArrowRight: 39, ' ': 32 };
        const text = key === 'Enter' ? '\r' : key === ' ' ? ' ' : undefined;
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, text, windowsVirtualKeyCode: codes[key] });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: codes[key] });
      },
      async shot(file, full = 0) {
        const clip = full && { captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: full, scale: 1 } };
        const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80, ...clip });
        await fs.writeFile(file, Buffer.from(data, 'base64'));
      },
      async close() { await send('Page.close').catch(() => {}); socket.close(); }
    };
    return page;
  }

  return {
    openPage,
    async close() {
      const gone = new Promise(done => edge.once('exit', done));
      edge.kill();
      await gone;
      await fs.rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {});
    }
  };
}
