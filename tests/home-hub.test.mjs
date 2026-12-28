/**
 * Home hub + Resources verification suite.
 * Zero npm dependencies; runs unit + real headless Chrome checks (390px phone + laptop).
 * Run with: node tests/home-hub.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');

const homeCss = fs.readFileSync(path.join(REPO, 'css/home.css'), 'utf8');
const homeJs = fs.readFileSync(path.join(REPO, 'js/home.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log(`PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ].filter(Boolean);
  for (const bin of candidates) {
    if (fs.existsSync(bin)) return bin;
  }
  try {
    return execFileSync('which', ['google-chrome'], { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

function startStaticServer(rootDir) {
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.webmanifest': 'application/manifest+json',
    '.json': 'application/json'
  };
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (cleanPath === '/__mock_scrubber__' || cleanPath === '/__mock_broll__') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><html><body>mock</body></html>');
        return;
      }
      const rel = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
      const full = path.join(rootDir, rel);
      if (!full.startsWith(rootDir) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(full);
      let body = fs.readFileSync(full);
      if (rel === 'js/app.js') {
        body = Buffer.from(
          body
            .toString('utf8')
            .replace("const COMMENT_SCRUBBER_URL = 'https://comment-scrubber.cloud.run';", "const COMMENT_SCRUBBER_URL = '/__mock_scrubber__';")
            .replace("const BROLL_BANK_URL = 'https://comment-scrubber.cloud.run/broll';", "const BROLL_BANK_URL = '/__mock_broll__';"),
          'utf8'
        );
      }
      res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' });
      res.end(body);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

async function withPage(chromeBin, body) {
  const { server, baseUrl } = await startStaticServer(REPO);
  const debugPort = 22222 + Math.floor(Math.random() * 1000);
  const userDataDir = fs.mkdtempSync(path.join('/tmp', 'cc-home-test-'));
  const chrome = spawn(
    chromeBin,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      'about:blank'
    ],
    { stdio: 'ignore' }
  );

  let ws;
  try {
    let target;
    for (let i = 0; i < 40; i++) {
      try {
        const listRes = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
        const pages = await listRes.json();
        target = pages.find((p) => p.type === 'page' && p.webSocketDebuggerUrl);
        if (target) break;
      } catch {
        // wait
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.ok(target, 'Headless Chrome CDP target must be available');

    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });

    let msgId = 0;
    const pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });

    const cdp = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++msgId;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });

    const evalJs = async (expression) => {
      const res = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (res.exceptionDetails) {
        throw new Error(`Page error: ${JSON.stringify(res.exceptionDetails)}`);
      }
      return res.result ? res.result.value : undefined;
    };

    await cdp('Page.enable');
    await cdp('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true
    });
    await cdp('Page.navigate', { url: `${baseUrl}/index.html` });
    await new Promise((r) => setTimeout(r, 900));

    await body({ cdp, evalJs, baseUrl });
  } finally {
    try {
      ws && ws.close();
    } catch {
      // ignore
    }
    chrome.kill('SIGKILL');
    server.close();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // ignore
    }
  }
}


const wait = (ms) => new Promise((r) => setTimeout(r, ms));

await test('Home CSS has zero green colors', () => {
  for (const hex of homeCss.match(/#[0-9a-fA-F]{6}\b/g) || []) {
    const [r, g, b] = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
    assert.ok(!(g > r + 15 && g >= b), `Forbidden green: ${hex}`);
  }
});

await test('Every picture the app points at exists, and no private links are in the code', () => {
  const named = [...homeCss.matchAll(/\.\.\/img\/([\w-]+\.webp)/g), ...homeJs.matchAll(/\/i, '([\w-]+)'\]/g)].map((m) => (m[1].endsWith('.webp') ? m[1] : `${m[1]}.webp`));
  const missing = [...new Set(named)].filter((n) => !fs.existsSync(path.join(REPO, 'img', n)));
  assert.deepEqual(missing, []);
  assert.equal(/drive\.google\.com\/[^'"\s]|docs\.google\.com/.test(homeJs + indexHtml), false);
});

await test('Real Chrome: every Home and Resources button does its job', async () => {
  const chromeBin = findChromeBinary();
  assert.ok(chromeBin, 'Chrome binary required');
  await withPage(chromeBin, async ({ cdp, evalJs }) => {
    await evalJs(`(() => {
      const app = CreatorApp, S = Storage_(), t = S.toISODate(new Date());
      const post = (id, title, status, d) => ({ id, title, status, date: S.addDays(t, d), platform: 'TikTok', platforms: ['TikTok'], postTypeId: 'regular', pillar: '', isSample: false });
      app.state.posts = [post('r1','Ready one','Ready',0), post('r2','Ready two','Ready',0), post('m1','Missed one','Ready',-2), post('m2','Missed two','Draft',-3), post('m3','Missed three','Idea',-4), post('i1','Idea one','Idea',3), post('d1','Draft one','Draft',4), post('p1','Posted one','Posted',-1)];
      app.state.collabs = [{ id: 'c1', brand: 'Acme', product: 'jar', stage: 'Filming', dueDate: S.addDays(t, 3) }, { id: 'c2', brand: 'OldCo', product: 'x', stage: 'Done', dueDate: S.addDays(t, 1) }];
      app.state.ideas = [{ id: 'k1', title: 'Parked idea' }];
      app.state.todayTasks = [{ id: 't1', text: 'Task A', done: false }];
      app.state.resources = [];
      app.state.settings.ownerName = 'Ana';
      app.save(); app.switchView('today');
      function Storage_() { return window.Storage; }
    })()`);
    await wait(200);
    const get = (id) => evalJs(`(() => { const p = CreatorApp.state.posts.find((x) => x.id === '${id}'); return { status: p.status, date: p.date }; })()`);
    const click = async (sel) => { assert.equal(await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`), true, `Missing ${sel}`); await wait(120); };
    const text = (sel) => evalJs(`(document.querySelector(${JSON.stringify(sel)}) || {}).innerText || ''`);
    const home = async () => { await evalJs(`(() => { document.querySelectorAll('.modal-backdrop [data-close], .modal-close').forEach((b) => b.click()); CreatorApp.switchView('today'); })()`); await wait(150); };
    const overflow = () => evalJs('document.documentElement.scrollWidth - innerWidth');
    const today = await evalJs('Storage.toISODate(new Date())');

    assert.match(await text('.main-content, main'), /Ana/);
    assert.ok((await overflow()) <= 0, 'Home must not scroll sideways at 390px');
    assert.match(await text('.main-content, main'), /Acme/);
    assert.doesNotMatch(await text('.main-content, main'), /OldCo/, 'Finished collabs stay off Home');

    const m1 = await get('m1');
    await click('[data-went-out="m1"]');
    assert.equal((await get('m1')).status, 'Posted');
    await click('#hubUndoBtn');
    assert.deepEqual(await get('m1'), m1, 'Undo puts the post back exactly');
    await click('[data-move-today="m1"]');
    assert.deepEqual(await get('m1'), { status: 'Ready', date: today });
    await click('#hubUndoBtn');
    assert.deepEqual(await get('m1'), m1);
    assert.equal(await evalJs(`!!document.querySelector('[data-went-out="m3"]')`), false);
    await click('#hubMoreMissed');
    assert.equal(await evalJs(`!!document.querySelector('[data-went-out="m3"]')`), true);

    const first = await text('.hub-next');
    await click('#hubSkipBtn');
    assert.notEqual(await text('.hub-next'), first, '"Not this one" shows something else');

    await click('[data-task="t1"]');
    assert.equal(await evalJs('CreatorApp.state.todayTasks[0].done'), true);
    await click('#hubEditTasks');
    await evalJs(`(() => { const f = document.getElementById('editTop3Form'); f.elements.task_1.value = 'Task B'; f.requestSubmit(); })()`);
    await wait(120);
    assert.deepEqual(await evalJs('CreatorApp.state.todayTasks.map((t) => t.text)'), ['Task A', 'Task B']);

    for (const stage of ['Ideas', 'Drafts', 'Ready', 'Posted']) {
      await click(`[data-stage="${stage}"]`);
      assert.equal(await evalJs('CreatorApp.ui.view'), 'calendar', `${stage} cassette opens the calendar`);
      await home();
    }
    for (const sel of ['#hubTypeBtn', '#hubLarkBtn', '#editVideoTodayBtn', '[data-open-post]', '[data-open-collab]', '[data-open-idea]', '#postNowDeadlineBtn']) {
      const before = await evalJs(`JSON.stringify([CreatorApp.ui.view, document.querySelectorAll('.modal, .modal-backdrop, dialog, [role=dialog]').length, document.body.innerText.length])`);
      await click(sel);
      assert.notEqual(await evalJs(`JSON.stringify([CreatorApp.ui.view, document.querySelectorAll('.modal, .modal-backdrop, dialog, [role=dialog]').length, document.body.innerText.length])`), before, `${sel} must open something`);
      await cdp('Page.reload'); await wait(900); await home();
    }
    for (const view of await evalJs(`[...new Set([...document.querySelectorAll('.hub-tile [data-go]')].map((e) => e.dataset.go))]`)) {
      await click(`.hub-tile [data-go="${view}"]`);
      assert.equal(await evalJs('CreatorApp.ui.view'), view);
      await home();
    }

    // Mail and Drive boxes: absent until connected, newest first, hide sticks, text is never run as HTML
    assert.equal(await evalJs(`!!document.getElementById('hubMail')`), false, 'No empty mail box before it is connected');
    await evalJs(`(() => { localStorage.birdie_feeds_v1 = JSON.stringify({ updatedAt: new Date().toISOString(), mail: [{ account: 'Main', from: 'Old', subject: 'a', at: '2026-01-01T00:00:00Z', url: 'https://mail.google.com/' }, { account: 'Brand deals', from: '<img src=x onerror=window.__bad=1>', subject: 'b', at: '2026-02-01T00:00:00Z', url: 'javascript:alert(1)' }], drive: [] }); CreatorApp.switchView('today'); })()`);
    await wait(200);
    assert.match(await text('#hubMail .hub-feed-item'), /onerror/, 'Newest first, shown as plain text');
    assert.equal(await evalJs('window.__bad || 0'), 0);
    assert.equal(await evalJs(`document.querySelector('#hubMail .hub-feed-item').getAttribute('href')`), 'https://mail.google.com/');
    assert.ok((await overflow()) <= 0, 'Feeds must not cause sideways scroll at 390px');
    await click('#hubMail [data-feeds-hide]');
    assert.equal(await evalJs(`document.querySelectorAll('.hub-feed-item').length`), 0, 'Hide clears both boxes');
    await click('#hubDrive [data-feeds-hide]');
    assert.equal(await evalJs(`document.querySelectorAll('#hubMail .hub-feed-item').length`), 2);
    assert.equal(await evalJs(`JSON.stringify(CreatorApp.state).includes('onerror')`), false, 'Mail never enters synced data');

    // Resources
    await evalJs(`CreatorApp.switchView('resources')`); await wait(150);
    assert.ok((await overflow()) <= 0, 'Resources must not scroll sideways at 390px');
    const submit = async (name, url) => { await evalJs(`(() => { const f = document.getElementById('resForm'); f.elements.name.value = ${JSON.stringify(name)}; f.elements.url.value = ${JSON.stringify(url)}; f.requestSubmit(); })()`); await wait(120); };
    await submit('Bad', 'javascript:alert(1)');
    assert.equal(await evalJs('CreatorApp.state.resources.length'), 0, 'Unsafe links are refused');
    await submit('Canva', 'canva.com');
    assert.equal(await evalJs('CreatorApp.state.resources[0].url'), 'https://canva.com/');
    const id = await evalJs('CreatorApp.state.resources[0].id');
    await click(`[data-edit="${id}"]`);
    await submit('Canva designs', 'canva.com');
    assert.equal(await evalJs('CreatorApp.state.resources[0].name'), 'Canva designs');
    const pin = await evalJs('!!CreatorApp.state.resources[0].pinned');
    await click(`[data-pin="${id}"]`);
    assert.equal(await evalJs('!!CreatorApp.state.resources[0].pinned'), !pin);
    await click(`[data-del="${id}"]`);
    assert.equal(await evalJs('CreatorApp.state.resources.length'), 0);
    await click('#resUndo');
    assert.equal(await evalJs('CreatorApp.state.resources[0].id'), id);
    const parsed = await evalJs(`HomeHub.parseResourceLines('* HQ | https://example.com/hq | My stuff\\nWalmart | walmart.com | money\\nnot a link')`);
    assert.deepEqual(parsed.good.map((g) => [g.name, g.group, g.pinned]), [['HQ', 'My stuff', true], ['Walmart', 'Money', false]]);
    assert.deepEqual(parsed.bad, ['not a link']);

    // Sync: a link added on the phone and one on the laptop both survive, a removed one stays gone.
    const names = await evalJs(`(() => {
      const base = JSON.parse(JSON.stringify(CreatorApp.state));
      const phone = JSON.parse(JSON.stringify(base)), laptop = JSON.parse(JSON.stringify(base));
      phone.resources.push({ id: 'x1', name: 'Phone', url: 'https://a.com/', group: 'Make', pinned: false });
      laptop.resources.push({ id: 'x2', name: 'Laptop', url: 'https://b.com/', group: 'Make', pinned: false });
      const m = Storage.mergeStates(phone, laptop); const out = m.state || m.merged || m;
      return out.resources.map((r) => r.name).sort();
    })()`);
    assert.deepEqual(names, ['Canva designs', 'Laptop', 'Phone']);
    await cdp('Page.reload'); await wait(900);
    assert.equal(await evalJs('CreatorApp.state.resources.length'), 1, 'Links survive a reload');

    // Filming mode: nothing private on any screen, and it all comes back afterwards
    await evalJs(`(() => { CreatorApp.state.resources.push({ id: 'g1', name: 'Secret HQ', url: 'https://drive.google.com/drive/x', group: 'My stuff', pinned: true }); CreatorApp.save(); CreatorApp.switchView('today'); })()`);
    await wait(150);
    const seen = () => evalJs(`(() => { let out = ''; ['today', 'resources', 'calendar'].forEach((v) => { CreatorApp.switchView(v); out += document.body.innerText; }); CreatorApp.switchView('more-menu'); out += document.body.innerText; document.querySelectorAll('.modal-backdrop').forEach((m) => m.click()); CreatorApp.switchView('today'); return out; })()`);
    assert.match(await seen(), /Secret HQ/);
    await click('#hubFilmBtn');
    const filmed = await seen();
    assert.doesNotMatch(filmed, /scrubber/i);
    assert.doesNotMatch(filmed, /Secret HQ|onerror/);
    assert.equal(await evalJs(`(CreatorApp.switchView('scrubber'), CreatorApp.ui.view)`), 'today', 'Scrubber cannot be opened by accident');
    await cdp('Page.reload'); await wait(900);
    assert.doesNotMatch(await seen(), /Secret HQ|scrubber/i, 'Stays on after a reload');
    await click('#hubFilmBtn');
    assert.match(await seen(), /scrubber/i);
    await evalJs(`(() => { CreatorApp.state.resources = CreatorApp.state.resources.filter((r) => r.id !== 'g1'); CreatorApp.save(); })()`);

    await cdp('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
    await home();
    assert.ok((await overflow()) <= 0, 'Home must not scroll sideways on a laptop');
    assert.match(await text('#quickRow'), /Ask Lark/);
    assert.match(await text('#quickRow'), pin ? /Ask Lark$/ : /Canva designs/, 'Shortcuts row follows what is pinned');
    await click('#quickLarkBtn');
    assert.match(await text('#birdieChatTitle'), /Chat with Lark/);
    await click('#closeBirdieChatBtn');
    await click('#focusTopBtn');
    assert.equal(await evalJs('CreatorApp.ui.view'), 'focus', 'Focus shortcut opens Focus Mode');
  });
});

if (!process.exitCode) console.log(`\nALL ${passed} HOME HUB TESTS PASSED!`);
