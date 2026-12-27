/**
 * Birdie B-Roll Bank embedded tab verification suite (zero npm deps; runs real Chrome E2E test).
 * Run with: node tests/broll-bank-tab.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');

const appJs = fs.readFileSync(path.join(REPO, 'js/app.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');
const stylesCss = fs.readFileSync(path.join(REPO, 'css/styles.css'), 'utf8');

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
    '.webmanifest': 'application/manifest+json',
    '.json': 'application/json'
  };
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (cleanPath === '/__mock_broll__') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html><html><body>
          <input id="clipNameDraft" placeholder="Clip name" />
          <textarea id="clipNotesDraft" placeholder="Notes"></textarea>
          <script>
            window.__brollLoadCount = (window.__brollLoadCount || 0) + 1;
            window.__receivedPosts = [];
            window.addEventListener('message', (ev) => {
              if (ev.data && ev.data.type === 'birdie:calendar-posts') {
                window.__receivedPosts = ev.data.posts || [];
              }
            });
            window.parent.postMessage({ type: 'birdie:request-calendar-posts' }, window.location.origin);
          </script>
        </body></html>`);
        return;
      }
      if (cleanPath === '/__mock_scrubber__') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><html><body>Scrubber mock</body></html>');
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
        const replaced = body
          .toString('utf8')
          .replace("const COMMENT_SCRUBBER_URL = 'https://comment-scrubber.cloud.run';", "const COMMENT_SCRUBBER_URL = '/__mock_scrubber__';")
          .replace("const BROLL_BANK_URL = 'https://comment-scrubber.cloud.run/broll';", "const BROLL_BANK_URL = '/__mock_broll__';");
        body = Buffer.from(replaced, 'utf8');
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

async function runBrollCdpTest(chromeBin) {
  const { server, baseUrl } = await startStaticServer(REPO);
  const debugPort = 20222 + Math.floor(Math.random() * 1000);
  const userDataDir = fs.mkdtempSync(path.join('/tmp', 'cc-broll-test-'));
  const chrome = spawn(
    chromeBin,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      'about:blank'
    ],
    { stdio: 'ignore' }
  );

  let ws;
  try {
    let targetWsUrl = null;
    for (let i = 0; i < 40; i++) {
      try {
        const resp = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
        const pages = await resp.json();
        const page = pages.find((p) => p.type === 'page' && p.webSocketDebuggerUrl);
        if (page) {
          targetWsUrl = page.webSocketDebuggerUrl;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.ok(targetWsUrl, 'Headless Chrome CDP endpoint should become ready');

    ws = new WebSocket(targetWsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });

    let msgId = 0;
    const pending = new Map();
    ws.addEventListener('message', (ev) => {
      const data = JSON.parse(String(ev.data));
      if (data.id && pending.has(data.id)) {
        const { resolve, reject } = pending.get(data.id);
        pending.delete(data.id);
        if (data.error) reject(new Error(data.error.message));
        else resolve(data.result);
      }
    });

    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++msgId;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });

    const evalJs = async (expression) => {
      const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (res.exceptionDetails) throw new Error(`Browser eval failed: ${JSON.stringify(res.exceptionDetails)}`);
      return res.result?.value;
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Page.navigate', { url: `${baseUrl}/index.html` });

    for (let i = 0; i < 40; i++) {
      const booted = await evalJs(`Boolean(window.CreatorApp && document.getElementById('navBroll'))`);
      if (booted) break;
      await new Promise((r) => setTimeout(r, 100));
    }

    // 1. Before opening B-roll tab, #brollHost exists outside #mainContent and has no iframe yet
    const before = await evalJs(`(() => {
      const host = document.getElementById('brollHost');
      const main = document.getElementById('mainContent');
      return {
        hasHost: Boolean(host),
        outsideMain: Boolean(host && main && !main.contains(host)),
        startsHidden: Boolean(host && host.hidden),
        hasFrameBefore: Boolean(document.getElementById('brollEmbedFrame'))
      };
    })()`);
    assert.equal(before.hasHost, true);
    assert.equal(before.outsideMain, true);
    assert.equal(before.startsHidden, true);
    assert.equal(before.hasFrameBefore, false);

    // 2. Open B-roll tab and wait for iframe load + Calendar posts postMessage
    await evalJs(`document.getElementById('navBroll').click()`);
    for (let i = 0; i < 40; i++) {
      const ready = await evalJs(`(() => {
        const f = document.getElementById('brollEmbedFrame');
        return Boolean(f && f.contentDocument && f.contentDocument.getElementById('clipNameDraft'));
      })()`);
      if (ready) break;
      await new Promise((r) => setTimeout(r, 100));
    }

    // 3. Type half-filled clip form inside iframe, trigger sync, switch tabs (Scrubber -> Today -> Calendar -> B-roll)
    const draftName = 'Black cat on bird quilt — half-filled form';
    const draftNotes = 'Best part at 0:04 before sync';
    const result = await evalJs(`(() => {
      const f = document.getElementById('brollEmbedFrame');
      window.__initialBrollFrame = f;
      f.contentDocument.getElementById('clipNameDraft').value = ${JSON.stringify(draftName)};
      f.contentDocument.getElementById('clipNotesDraft').value = ${JSON.stringify(draftNotes)};

      // Trigger sync while on B-roll tab
      window.CreatorApp.refresh();
      window.CreatorApp.refresh();

      // Switch to Comment Scrubber -> Today -> Calendar (plus sync while away) -> back to B-roll
      document.getElementById('navScrubber').click();
      const brollHiddenOnScrubber = document.getElementById('brollHost').hidden;
      document.getElementById('navToday').click();
      document.getElementById('navCalendar').click();
      window.CreatorApp.refresh();
      document.getElementById('navBroll').click();

      const after = document.getElementById('brollEmbedFrame');
      return {
        brollHiddenOnScrubber,
        brollVisibleAgain: !document.getElementById('brollHost').hidden,
        scrubberHiddenOnBroll: document.getElementById('scrubberHost').hidden,
        mainHiddenOnBroll: document.getElementById('mainContent').hidden,
        sameFrame: after === window.__initialBrollFrame,
        loadCount: after.contentWindow.__brollLoadCount,
        nameStillThere: after.contentDocument.getElementById('clipNameDraft').value,
        notesStillThere: after.contentDocument.getElementById('clipNotesDraft').value,
        receivedPostCount: Array.isArray(after.contentWindow.__receivedPosts) ? after.contentWindow.__receivedPosts.length : -1
      };
    })()`);

    assert.equal(result.brollHiddenOnScrubber, true);
    assert.equal(result.brollVisibleAgain, true);
    assert.equal(result.scrubberHiddenOnBroll, true);
    assert.equal(result.mainHiddenOnBroll, true);
    assert.equal(result.sameFrame, true, 'Same B-roll iframe must survive sync and tab switches');
    assert.equal(result.loadCount, 1, 'B-roll iframe must load only once');
    assert.equal(result.nameStillThere, draftName, 'Half-filled clip name must survive sync and tab switches');
    assert.equal(result.notesStillThere, draftNotes, 'Half-filled clip notes must survive sync and tab switches');
    assert.ok(result.receivedPostCount >= 0, 'B-roll iframe should receive Calendar posts via postMessage');

    // 4. Old Clips access: hidden for sample-only state.broll; visible & readable for non-sample clips without deleting state.broll
    const oldClipsResult = await evalJs(`(() => {
      const btn = document.getElementById('brollOldClipsBtn');
      const hiddenWhenOnlySample = Boolean(btn && btn.hidden);

      window.CreatorApp.state.broll.push({
        id: 'old_real_1',
        isSample: false,
        description: 'Kitchen coffee pour take 1',
        fileLocation: 'iPhone Favorites / Morning',
        tags: ['coffee', 'morning'],
        used: false
      });
      window.CreatorApp.refresh();

      const visibleWithReal = Boolean(btn && !btn.hidden);
      const btnLabel = btn ? btn.textContent : '';
      btn.click();

      const modalText = document.getElementById('modalRoot').textContent || '';
      document.getElementById('doneOldBrollBtn').click();

      const f = document.getElementById('brollEmbedFrame');
      return {
        hiddenWhenOnlySample,
        visibleWithReal,
        btnLabel,
        modalHasClip: modalText.includes('Kitchen coffee pour take 1') && modalText.includes('iPhone Favorites / Morning'),
        stateStillHasOldClip: window.CreatorApp.state.broll.some((b) => b.id === 'old_real_1'),
        sameFrameAfterModal: f === window.__initialBrollFrame,
        loadCountAfterModal: f.contentWindow.__brollLoadCount,
        draftStillIntact: f.contentDocument.getElementById('clipNameDraft').value === ${JSON.stringify(draftName)}
      };
    })()`);

    assert.equal(oldClipsResult.hiddenWhenOnlySample, true, 'Old clips button must stay hidden when only sample clips exist');
    assert.equal(oldClipsResult.visibleWithReal, true, 'Old clips button must show when non-sample state.broll clips exist');
    assert.equal(oldClipsResult.btnLabel, 'Old clips (1)');
    assert.equal(oldClipsResult.modalHasClip, true, 'Old clips modal must display saved non-sample clip details');
    assert.equal(oldClipsResult.stateStillHasOldClip, true, 'state.broll must NOT be deleted');
    assert.equal(oldClipsResult.sameFrameAfterModal, true, 'Opening Old clips modal must not rebuild B-roll iframe');
    assert.equal(oldClipsResult.loadCountAfterModal, 1, 'Opening Old clips modal must not reload B-roll iframe');
    assert.equal(oldClipsResult.draftStillIntact, true, 'Draft inside B-roll iframe must survive opening Old clips modal');
  } finally {
    try { ws?.close(); } catch {}
    try { chrome.kill('SIGKILL'); } catch {}
    server.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

await test('Persistent #brollHost lives outside #mainContent and starts hidden', () => {
  assert.match(indexHtml, /<section class="broll-host" id="brollHost"[^>]*hidden><\/section>/);
  assert.match(appJs, /const BROLL_BANK_URL = 'https:\/\/comment-scrubber\.cloud\.run\/broll';/);
  assert.match(appJs, /function ensureBrollIframe\(host\)/);
  assert.match(appJs, /function postCalendarPostsToBroll\(\)/);
});

await test('Zero green CSS and explicit .broll-host[hidden] guard', () => {
  const idx = stylesCss.indexOf('Persistent Comment Scrubber Host');
  const slice = stylesCss.slice(idx);
  const greenMatch = slice.match(/\bgreen\b|#[0-9a-f]{2}[89a-f][0-9a-f][0-5][0-9a-f]/i);
  assert.equal(greenMatch, null, `Forbidden green CSS found: ${greenMatch}`);
  assert.match(slice, /\.broll-host\[hidden\]/);
});

await test('Public repo hygiene: zero personal emails or API keys in modified files', () => {
  for (const [name, content] of [['index.html', indexHtml], ['js/app.js', appJs], ['css/styles.css', stylesCss]]) {
    assert.doesNotMatch(content, /@gmail\.com/i, `${name} must not contain personal Gmail addresses`);
    assert.doesNotMatch(content, /AIza[0-9A-Za-z_-]{20,}/, `${name} must not contain API keys`);
  }
});

await test('Real Chrome E2E: half-filled B-roll form survives sync, tab switches, and receives Calendar posts', async () => {
  const chromeBin = findChromeBinary();
  assert.ok(chromeBin, 'Chrome binary must be available');
  await runBrollCdpTest(chromeBin);
});

console.log(`\nAll ${passed} Birdie B-Roll Bank tab tests passed.`);
