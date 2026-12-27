/**
 * Comment Scrubber persistent iframe & small Birdie icon verification suite
 * (zero external npm dependencies; runs real Chromium E2E iframe survival test when Chrome/Chromium is available).
 * Run with: node tests/comment-scrubber-tab.test.mjs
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

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.toString('ascii', 1, 4), 'PNG', `${path.basename(filePath)} must be a valid PNG`);
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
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
      if (cleanPath === '/__mock_scrubber__') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html><html><body>
          <textarea id="draftComments" placeholder="Paste comments"></textarea>
          <script>window.__scrubberLoadCount = (window.__scrubberLoadCount || 0) + 1;</script>
        </body></html>`);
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
      // In test mode only, point the iframe src to our same-server mock scrubber page so CDP can type inside it
      if (rel === 'js/app.js') {
        const replaced = body
          .toString('utf8')
          .replace("const COMMENT_SCRUBBER_URL = 'https://comment-scrubber.cloud.run';", "const COMMENT_SCRUBBER_URL = '/__mock_scrubber__';");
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

async function runCdpSurvivalTest(chromeBin) {
  const { server, baseUrl } = await startStaticServer(REPO);
  const debugPort = 19222 + Math.floor(Math.random() * 1000);
  const userDataDir = fs.mkdtempSync(path.join('/tmp', 'cc-scrubber-test-'));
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
    // Wait for Chrome CDP endpoint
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
      } catch {
        // retry
      }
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
      const res = await send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true
      });
      if (res.exceptionDetails) {
        throw new Error(`Browser eval failed: ${JSON.stringify(res.exceptionDetails)}`);
      }
      return res.result?.value;
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Page.navigate', { url: `${baseUrl}/index.html` });

    // Wait for Command Center boot
    for (let i = 0; i < 40; i++) {
      const booted = await evalJs(`Boolean(window.CreatorApp && document.getElementById('navScrubber'))`);
      if (booted) break;
      await new Promise((r) => setTimeout(r, 100));
    }

    // 1. Before opening scrubber tab, iframe must NOT exist yet (lazy-created)
    const beforeState = await evalJs(`(() => {
      const host = document.getElementById('scrubberHost');
      const main = document.getElementById('mainContent');
      return {
        hasHost: Boolean(host),
        hostOutsideMain: Boolean(host && main && !main.contains(host)),
        hostHidden: Boolean(host && host.hidden),
        hasFrameBeforeOpen: Boolean(document.getElementById('scrubberEmbedFrame'))
      };
    })()`);
    assert.equal(beforeState.hasHost, true, '#scrubberHost must exist');
    assert.equal(beforeState.hostOutsideMain, true, '#scrubberHost must be outside #mainContent');
    assert.equal(beforeState.hostHidden, true, '#scrubberHost must start hidden');
    assert.equal(beforeState.hasFrameBeforeOpen, false, 'Iframe must not be created until Scrubber tab opens');

    // 2. Open Comment Scrubber tab and wait for iframe load
    await evalJs(`document.getElementById('navScrubber').click()`);
    for (let i = 0; i < 40; i++) {
      const loaded = await evalJs(`(() => {
        const f = document.getElementById('scrubberEmbedFrame');
        return Boolean(f && f.contentDocument && f.contentDocument.getElementById('draftComments'));
      })()`);
      if (loaded) break;
      await new Promise((r) => setTimeout(r, 100));
    }

    // 3. Record iframe reference and type unsaved text inside the iframe
    const typedText = 'Unsaved draft comment: SleekEZ brush pulled SO much fur off my cat!';
    const afterType = await evalJs(`(() => {
      const f = document.getElementById('scrubberEmbedFrame');
      window.__initialScrubberFrame = f;
      window.__initialScrubberWin = f.contentWindow;
      const ta = f.contentDocument.getElementById('draftComments');
      ta.focus();
      ta.value = ${JSON.stringify(typedText)};
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return {
        hostHidden: document.getElementById('scrubberHost').hidden,
        mainHidden: document.getElementById('mainContent').hidden,
        value: ta.value,
        loadCount: f.contentWindow.__scrubberLoadCount
      };
    })()`);
    assert.equal(afterType.hostHidden, false, '#scrubberHost must be visible on scrubber tab');
    assert.equal(afterType.mainHidden, true, '#mainContent must be hidden on scrubber tab');
    assert.equal(afterType.value, typedText);
    assert.equal(afterType.loadCount, 1);

    // 4. Trigger sync / renderAll while staying on Comment Scrubber tab
    const afterSync = await evalJs(`(() => {
      // Simulate incoming cloud sync triggering renderAll via CreatorApp.refresh()
      window.CreatorApp.refresh();
      window.CreatorApp.refresh();
      const f = document.getElementById('scrubberEmbedFrame');
      return {
        sameElement: f === window.__initialScrubberFrame,
        sameWindow: f.contentWindow === window.__initialScrubberWin,
        value: f.contentDocument.getElementById('draftComments').value,
        loadCount: f.contentWindow.__scrubberLoadCount
      };
    })()`);
    assert.equal(afterSync.sameElement, true, 'Same iframe element must survive sync/renderAll');
    assert.equal(afterSync.sameWindow, true, 'Same iframe contentWindow must survive sync/renderAll');
    assert.equal(afterSync.value, typedText, 'Typed text inside iframe must survive sync/renderAll');
    assert.equal(afterSync.loadCount, 1, 'Iframe must not reload on sync/renderAll');

    // 5. Switch tabs away (Today -> Calendar), trigger another sync, then switch back to Scrubber
    const afterTabRoundTrip = await evalJs(`(() => {
      document.getElementById('navToday').click();
      const hiddenOnToday = document.getElementById('scrubberHost').hidden;
      const mainVisibleOnToday = !document.getElementById('mainContent').hidden;

      document.getElementById('navCalendar').click();
      window.CreatorApp.refresh(); // sync while away on Calendar

      document.getElementById('navScrubber').click();
      const f = document.getElementById('scrubberEmbedFrame');
      return {
        hiddenOnToday,
        mainVisibleOnToday,
        visibleBackOnScrubber: !document.getElementById('scrubberHost').hidden,
        mainHiddenBackOnScrubber: document.getElementById('mainContent').hidden,
        sameElement: f === window.__initialScrubberFrame,
        sameWindow: f.contentWindow === window.__initialScrubberWin,
        value: f.contentDocument.getElementById('draftComments').value,
        loadCount: f.contentWindow.__scrubberLoadCount
      };
    })()`);
    assert.equal(afterTabRoundTrip.hiddenOnToday, true, '#scrubberHost must hide when switching to Today');
    assert.equal(afterTabRoundTrip.mainVisibleOnToday, true, '#mainContent must show on Today');
    assert.equal(afterTabRoundTrip.visibleBackOnScrubber, true, '#scrubberHost must show again on Scrubber');
    assert.equal(afterTabRoundTrip.mainHiddenBackOnScrubber, true, '#mainContent must hide again on Scrubber');
    assert.equal(afterTabRoundTrip.sameElement, true, 'Same iframe element must survive switching tabs and coming back');
    assert.equal(afterTabRoundTrip.sameWindow, true, 'Same iframe contentWindow must survive tab round-trip');
    assert.equal(afterTabRoundTrip.value, typedText, 'Typed text inside iframe must still be there after sync + tab switch');
    assert.equal(afterTabRoundTrip.loadCount, 1, 'Iframe must never reload on tab round-trip');
  } finally {
    try { ws?.close(); } catch {}
    try { chrome.kill('SIGKILL'); } catch {}
    server.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

await test('Persistent #scrubberHost lives outside #mainContent and starts hidden', () => {
  assert.match(indexHtml, /<main class="main-content" id="mainContent"[^>]*><\/main>/);
  assert.match(indexHtml, /<section class="scrubber-host" id="scrubberHost"[^>]*hidden><\/section>/);
  const mainIdx = indexHtml.indexOf('id="mainContent"');
  const hostIdx = indexHtml.indexOf('id="scrubberHost"');
  assert.ok(hostIdx > mainIdx, '#scrubberHost must be a sibling after #mainContent');
});

await test('ensureScrubberIframe mounts iframe once with small backup link and no misleading tips', () => {
  assert.match(appJs, /const COMMENT_SCRUBBER_URL = 'https:\/\/comment-scrubber\.cloud\.run';/);
  assert.match(appJs, /function ensureScrubberIframe\(host\)/);
  assert.match(appJs, /scrubberIframeMounted && host\.querySelector\('#scrubberEmbedFrame'\)/);
  assert.match(appJs, /Open in its own tab/);
  assert.match(appJs, /identity-credentials-get/);
  assert.doesNotMatch(appJs, /Signed out inside this frame/i, 'No misleading frame sign-in tip');
  assert.doesNotMatch(appJs, /Opens in its own tab so Google Sign-In/i, 'Old launcher tip removed');
});

await test('Desktop sidebar and mobile More menu both navigate to scrubber view', () => {
  assert.match(indexHtml, /data-view="scrubber"\s+id="navScrubber"/);
  assert.match(appJs, /data-jump="scrubber"/);
  assert.match(appJs, /if \(ui\.view === 'scrubber'\)/);
});

await test('Zero green CSS in persistent Comment Scrubber host styles and explicit [hidden] guard', () => {
  const idx = stylesCss.indexOf('Persistent Comment Scrubber Host');
  assert.ok(idx !== -1, 'Persistent Comment Scrubber Host CSS section must exist');
  const slice = stylesCss.slice(idx);
  const greenMatch = slice.match(/\bgreen\b|#[0-9a-f]{2}[89a-f][0-9a-f][0-5][0-9a-f]/i);
  assert.equal(greenMatch, null, `Found forbidden green CSS token: ${greenMatch}`);
  assert.match(slice, /\.scrubber-host\[hidden\][^{]*\{\s*display:\s*none\s*!important;/);
});

await test('Icon PNGs have expected dimensions and cache-busted links in index.html', () => {
  assert.deepEqual(readPngDimensions(path.join(REPO, 'icons/favicon-32.png')), { width: 32, height: 32 });
  assert.deepEqual(readPngDimensions(path.join(REPO, 'icons/favicon-64.png')), { width: 64, height: 64 });
  assert.deepEqual(readPngDimensions(path.join(REPO, 'icons/icon-192.png')), { width: 192, height: 192 });
  assert.deepEqual(readPngDimensions(path.join(REPO, 'icons/apple-touch-icon.png')), { width: 180, height: 180 });
  assert.deepEqual(readPngDimensions(path.join(REPO, 'icons/icon-512.png')), { width: 512, height: 512 });

  assert.match(indexHtml, /href="css\/styles\.css\?v=([7-9]|\d{2,})"/);
  assert.match(indexHtml, /src="js\/app\.js\?v=([7-9]|\d{2,})"/);
});

await test('Public repo hygiene: no personal email addresses or API keys in modified files', () => {
  for (const [name, content] of [['index.html', indexHtml], ['js/app.js', appJs], ['css/styles.css', stylesCss]]) {
    assert.doesNotMatch(content, /@gmail\.com/i, `${name} must not contain personal Gmail addresses`);
    assert.doesNotMatch(content, /AIza[0-9A-Za-z_-]{20,}/, `${name} must not contain Google API keys`);
  }
});

await test('Real Chrome E2E: text typed inside scrubber iframe survives sync, tab switch, and returning', async () => {
  const chromeBin = findChromeBinary();
  assert.ok(chromeBin, 'Chrome/Chromium binary must be available to run real iframe survival test');
  await runCdpSurvivalTest(chromeBin);
});

console.log(`\nAll ${passed} Comment Scrubber tab tests passed.`);
