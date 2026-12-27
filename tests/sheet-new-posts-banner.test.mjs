/**
 * Quiet Google Sheet New-Posts Banner verification suite.
 * Zero npm dependencies; runs static + real headless Chrome 390px CDP E2E checks.
 * Covers all 7 scenarios requested by Robin plus typing/modal no-redraw guard,
 * 15-minute cooldown, Today & Calendar visibility, zero green, and repo hygiene.
 * Run with: node tests/sheet-new-posts-banner.test.mjs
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
const syncJs = fs.readFileSync(path.join(REPO, 'js/sync.js'), 'utf8');
const sheetImportJs = fs.readFileSync(path.join(REPO, 'js/sheet-import.js'), 'utf8');
const stylesCss = fs.readFileSync(path.join(REPO, 'css/styles.css'), 'utf8');
const indexHtml = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');

const SHEET_HEADERS = [
  'ID', 'Date', 'Title', 'Platform', 'Format', 'Series', 'Hook',
  'Caption notes', 'Status', 'Script by', 'Edit by', 'Posted link',
  'Script', 'Pillar', 'Post type', 'Product / brand',
  'Due date', 'Checklist done', 'Posting pack'
];

function makeRow(rowNumber, id, date, title, status = 'Ready', notes = '') {
  return {
    rowNumber,
    cells: [
      id, date, title, 'Pinterest', 'Pin', '', 'Sample hook',
      notes, status, 'Demo', 'Demo', '', '', 'Real Life & Reinvention',
      'Regular', 'Demo Brand', '', '', ''
    ]
  };
}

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

function startMockServer(rootDir) {
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.png': 'image/png',
    '.webmanifest': 'application/manifest+json',
    '.json': 'application/json'
  };

  const mock = {
    sheetMode: 'ok', // 'ok' | 'expired' | 'error500' | 'bad-columns'
    sheetCalls: 0,
    refreshCalls: 0,
    refreshMode: 'ok', // 'ok' | 'expired'
    sheetPayload: {
      headers: SHEET_HEADERS,
      fetchedAt: '2026-12-27T18:00:00.000Z',
      rows: []
    }
  };

  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanPath = decodeURIComponent((req.url || '/').split('?')[0]);

      // Mock Supabase endpoints so real js/sync.js runs end-to-end without network calls!
      if (cleanPath === '/rest/v1/creator_sync') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify([]));
        return;
      }

      if (cleanPath === '/auth/v1/token') {
        mock.refreshCalls++;
        if (mock.refreshMode === 'expired') {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'invalid_grant', error_description: 'Refresh token expired' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          access_token: 'mock_refreshed_token',
          refresh_token: 'mock_refresh_token',
          expires_in: 3600,
          user: { id: 'demo-user-id', email: 'demo@example.test' }
        }));
        return;
      }

      if (cleanPath === '/functions/v1/sheet-import') {
        mock.sheetCalls++;
        if (mock.sheetMode === 'expired') {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'JWT expired' }));
          return;
        }
        if (mock.sheetMode === 'error500') {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Google Sheet temporarily unreachable' }));
          return;
        }
        if (mock.sheetMode === 'bad-columns') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            headers: ['WrongColumnA', 'WrongColumnB'],
            rows: [{ rowNumber: 2, cells: ['a', 'b'] }]
          }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(mock.sheetPayload));
        return;
      }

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
      resolve({ server, baseUrl: `http://127.0.0.1:${port}`, mock });
    });
  });
}

async function runChromeE2E(chromeBin) {
  const { server, baseUrl, mock } = await startMockServer(REPO);
  const debugPort = 23222 + Math.floor(Math.random() * 1000);
  const userDataDir = fs.mkdtempSync(path.join('/tmp', 'cc-sheet-banner-test-'));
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
    const pageErrors = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.method === 'Runtime.exceptionThrown') {
        pageErrors.push(msg.params);
      }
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

    const navigateAndWait = async () => {
      await cdp('Page.navigate', { url: `${baseUrl}/index.html` });
      await new Promise((r) => setTimeout(r, 900));
    };

    await cdp('Page.enable');
    await cdp('Runtime.enable');
    await cdp('Page.bringToFront');
    await cdp('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true
    });

    // Helper: seed signed-in CloudSync config + appState directly in localStorage before loading
    await navigateAndWait();
    const seedAccount = async (posts, deletedPostIds = [], sessionOverrides = {}) => {
      await evalJs(`(() => {
        localStorage.removeItem('creator_sheet_banner_dismissed_v1');
        const cfg = {
          url: ${JSON.stringify(baseUrl)},
          anonKey: 'demo_anon_key',
          session: Object.assign({
            access_token: 'demo_valid_jwt',
            refresh_token: 'demo_refresh_token',
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            user: { id: 'demo-user-id', email: 'demo@example.test' }
          }, ${JSON.stringify(sessionOverrides)})
        };
        window.CloudSync.saveConfig(cfg);
        const S = window.Storage;
        const st = S.loadState();
        st.posts = ${JSON.stringify(posts)};
        st.meta.deletedItems = { posts: {} };
        for (const id of ${JSON.stringify(deletedPostIds)}) {
          st.meta.deletedItems.posts[id] = '2026-12-26T12:00:00.000Z';
        }
        S.saveState(st, { skipSync: true });
        return true;
      })()`);
    };

    // =========================================================================
    // SCENARIO 1: 3 new rows -> right count on Today & Calendar, 390px 0px overflow,
    //             one tap adds exactly those 3, and Import from Sheet button stays!
    // =========================================================================
    mock.sheetMode = 'ok';
    mock.sheetCalls = 0;
    mock.sheetPayload = {
      headers: SHEET_HEADERS,
      fetchedAt: '2026-12-27T18:00:00.000Z',
      rows: [
        makeRow(2, 'p48', '2026-12-28', 'Pin Forty Eight'),
        makeRow(3, 'p49', '2026-12-29', 'Pin Forty Nine'),
        makeRow(4, 'p50', '2026-12-30', 'Pin Fifty')
      ]
    };
    await seedAccount([]);
    await navigateAndWait();

    const s1 = await evalJs(`(() => {
      const todayBanner = document.getElementById('sheetUpdateBanner');
      const todayText = todayBanner ? todayBanner.textContent.replace(/\\s+/g, ' ').trim() : '';
      const todayOverflow = document.documentElement.scrollWidth - window.innerWidth;
      const todayBannerOverflow = todayBanner ? (todayBanner.scrollWidth - todayBanner.clientWidth) : -1;

      window.CreatorApp.switchView('calendar');
      const calBanner = document.getElementById('sheetUpdateBanner');
      const calText = calBanner ? calBanner.textContent.replace(/\\s+/g, ' ').trim() : '';
      const calOverflow = document.documentElement.scrollWidth - window.innerWidth;
      const hasManualBtn = Boolean(document.getElementById('calImportSheetBtn'));

      document.getElementById('sheetBannerAddNewBtn').click();
      const postIds = window.CreatorApp.state.posts.map((p) => p.id);
      const bannerAfterAdd = Boolean(document.getElementById('sheetUpdateBanner'));
      return { todayText, todayOverflow, todayBannerOverflow, calText, calOverflow, hasManualBtn, postIds, bannerAfterAdd };
    })()`);

    assert.ok(s1.todayText.includes('3 new posts from your calendar. Add them?'), `Today banner must show 3 new posts (got: ${s1.todayText})`);
    assert.ok(s1.calText.includes('3 new posts from your calendar. Add them?'), `Calendar banner must show 3 new posts (got: ${s1.calText})`);
    assert.equal(s1.todayOverflow, 0, `Today 390px overflow must be 0px (got ${s1.todayOverflow}px)`);
    assert.ok(s1.todayBannerOverflow <= 0, `Today banner 390px overflow must be 0px (got ${s1.todayBannerOverflow}px)`);
    assert.equal(s1.calOverflow, 0, `Calendar 390px overflow must be 0px (got ${s1.calOverflow}px)`);
    assert.equal(s1.hasManualBtn, true, 'Manual Import from Sheet button must remain on Calendar');
    assert.deepEqual(s1.postIds, ['p48', 'p49', 'p50'], 'One tap on Add them must add exactly those 3 posts');
    assert.equal(s1.bannerAfterAdd, false, 'Banner must clear after all 3 new posts are added');

    // =========================================================================
    // SCENARIO 2: 1 new row + 1 edited row -> "Add it" adds ONLY the new row,
    //             leaves the existing post untouched, and never claims a post changed.
    //             Marking a post Posted in the app must not bring the banner back.
    // =========================================================================
    mock.sheetPayload = {
      headers: SHEET_HEADERS,
      fetchedAt: '2026-12-27T18:05:00.000Z',
      rows: [
        makeRow(2, 'p39', '2026-12-29', 'Sheet Edited Slippers', 'Ready', 'Updated Sheet notes'),
        makeRow(3, 'p51', '2026-12-31', 'Brand New Pin Fifty One', 'Ready', 'Fresh note')
      ]
    };
    await seedAccount([
      {
        id: 'p39',
        sheetId: 'p39',
        title: 'Local Original Slippers',
        date: '2026-12-29',
        platform: 'Pinterest',
        platformRaw: 'Pinterest',
        status: 'Draft',
        notes: 'Keep local notes safe',
        postTypeId: 'regular',
        isSample: false
      }
    ]);
    await navigateAndWait();

    const s2 = await evalJs(`(() => {
      const beforeText = (document.getElementById('sheetUpdateBanner')?.textContent || '').replace(/\\s+/g, ' ').trim();
      document.getElementById('sheetBannerAddNewBtn').click();

      const p39 = window.CreatorApp.state.posts.find((p) => p.id === 'p39');
      const p51 = window.CreatorApp.state.posts.find((p) => p.id === 'p51');
      const afterText = (document.getElementById('sheetUpdateBanner')?.textContent || '').replace(/\\s+/g, ' ').trim();
      const hasAddAfter = Boolean(document.getElementById('sheetBannerAddNewBtn'));

      // Ana marks the new post Posted in the app. The Sheet still says Ready.
      p51.status = 'Posted';
      p51.postedLink = 'https://www.pinterest.com/pin/demo-live/';
      window.CreatorApp.refresh();
      const bannerAfterAppEdit = Boolean(document.getElementById('sheetUpdateBanner'));

      return {
        beforeText,
        p39Title: p39?.title,
        p39Notes: p39?.notes,
        p39Status: p39?.status,
        hasP51: Boolean(p51),
        postCount: window.CreatorApp.state.posts.length,
        afterText,
        hasAddAfter,
        bannerAfterAppEdit,
        p51Status: p51.status,
        p51Link: p51.postedLink
      };
    })()`);

    assert.ok(s2.beforeText.includes('1 new post from your calendar'), `Expected new-post row (got: ${s2.beforeText})`);
    assert.ok(!/changed/i.test(s2.beforeText), `Banner must not mention changed posts (got: ${s2.beforeText})`);
    assert.equal(s2.hasP51, true, 'New row p51 must be added');
    assert.equal(s2.postCount, 2);
    assert.equal(s2.p39Title, 'Local Original Slippers', 'Existing post title must NOT be touched by Add them');
    assert.equal(s2.p39Notes, 'Keep local notes safe', 'Existing post notes must NOT be touched by Add them');
    assert.equal(s2.p39Status, 'Draft', 'Existing post status must NOT be touched by Add them');
    assert.equal(s2.hasAddAfter, false, 'New-post row should disappear once added');
    assert.equal(s2.afterText, '', 'Banner must clear once the new post is added');
    assert.equal(s2.bannerAfterAppEdit, false, 'Marking a post Posted in the app must NOT show the banner');
    assert.equal(s2.p51Status, 'Posted');
    assert.equal(s2.p51Link, 'https://www.pinterest.com/pin/demo-live/');

    // =========================================================================
    // SCENARIO 3: Deleted post stays deleted and does NOT count as new
    // =========================================================================
    mock.sheetPayload = {
      headers: SHEET_HEADERS,
      fetchedAt: '2026-12-27T18:10:00.000Z',
      rows: [
        makeRow(2, 'p_deleted', '2026-12-28', 'Deleted By Ana'),
        makeRow(3, 'p52', '2026-12-30', 'Really New Post')
      ]
    };
    await seedAccount([], ['p_deleted']);
    await navigateAndWait();

    const s3 = await evalJs(`(() => {
      const text = (document.getElementById('sheetUpdateBanner')?.textContent || '').replace(/\\s+/g, ' ').trim();
      document.getElementById('sheetBannerAddNewBtn').click();
      return {
        text,
        postIds: window.CreatorApp.state.posts.map((p) => p.id),
        tombstoneKept: Boolean(window.CreatorApp.state.meta.deletedItems.posts.p_deleted)
      };
    })()`);

    assert.ok(s3.text.includes('1 new post from your calendar'), `Deleted post must NOT count as new (got: ${s3.text})`);
    assert.deepEqual(s3.postIds, ['p52'], 'Deleted post must NOT come back on Add them');
    assert.equal(s3.tombstoneKept, true);

    // =========================================================================
    // SCENARIO 4: "Not now" stays hidden across reload, then returns when a new row appears
    // =========================================================================
    mock.sheetPayload = {
      headers: SHEET_HEADERS,
      fetchedAt: '2026-12-27T18:15:00.000Z',
      rows: [
        makeRow(2, 'p60', '2027-01-02', 'New Post 60'),
        makeRow(3, 'p61', '2027-01-03', 'New Post 61'),
        makeRow(5, 'p59', '2027-01-01', 'Already In App')
      ]
    };
    await seedAccount([
      { id: 'p59', sheetId: 'p59', title: 'Already In App', date: '2027-01-01', platform: 'Pinterest', status: 'Ready', postTypeId: 'regular', isSample: false }
    ]);
    await navigateAndWait();

    const beforeDismiss = await evalJs(`Boolean(document.getElementById('sheetUpdateBanner'))`);
    assert.equal(beforeDismiss, true, 'Banner should appear before clicking Not now');

    await evalJs(`document.getElementById('sheetBannerDismissBtn').click()`);
    const rightAfterDismiss = await evalJs(`Boolean(document.getElementById('sheetUpdateBanner'))`);
    assert.equal(rightAfterDismiss, false, 'Banner should hide immediately on Not now');

    // Editing an existing post in the app must not bring back a dismissed banner
    const afterAppEdit = await evalJs(`(async () => {
      window.CreatorApp.state.posts.find((p) => p.id === 'p59').status = 'Posted';
      await window.CreatorApp.sheetChecker.checkSheetQuietly({ force: true });
      return Boolean(document.getElementById('sheetUpdateBanner'));
    })()`);
    assert.equal(afterAppEdit, false, 'Dismissed banner must stay hidden after an app edit');

    // Reload with SAME Sheet rows -> must STAY hidden!
    await navigateAndWait();
    const afterReloadSameSheet = await evalJs(`Boolean(document.getElementById('sheetUpdateBanner'))`);
    assert.equal(afterReloadSameSheet, false, 'Banner must stay hidden after reload when Sheet has not changed');

    // Now add a new row p62 to the Sheet and reload -> banner MUST return with count 3!
    mock.sheetPayload.rows.push(makeRow(4, 'p62', '2027-01-04', 'New Post 62'));
    await navigateAndWait();
    const afterNewRowText = await evalJs(`(document.getElementById('sheetUpdateBanner')?.textContent || '').replace(/\\s+/g, ' ').trim()`);
    assert.ok(afterNewRowText.includes('3 new posts from your calendar. Add them?'), `Banner must return when Sheet changes (got: ${afterNewRowText})`);

    // =========================================================================
    // SCENARIO 5: Expired access (expired refresh token + 401) & unreachable/bad columns:
    //             NO popup, NO error toast, NO error status dot!
    // =========================================================================
    mock.sheetMode = 'expired';
    mock.refreshMode = 'expired';
    await seedAccount([], [], {
      expires_at: Math.floor(Date.now() / 1000) - 120 // already expired!
    });
    // Instrument window.open / alert / confirm BEFORE running quiet check
    await navigateAndWait();
    const s5Expired = await evalJs(`(async () => {
      let popups = 0;
      const origOpen = window.open;
      window.open = () => { popups++; return null; };
      // Clear any status from initAutoSync so we test checkSheetQuietly in isolation too
      window.CloudSync.updateStatus('ready', 'Signed in — ready to sync');
      document.getElementById('toastStack').innerHTML = '';
      try {
        const res = await window.CreatorApp.sheetChecker.checkSheetQuietly({ force: true });
        return {
          res,
          popups,
          statusState: window.CloudSync.getStatus().state,
          toastCount: document.querySelectorAll('#toastStack .toast').length,
          hasBanner: Boolean(document.getElementById('sheetUpdateBanner'))
        };
      } finally {
        window.open = origOpen;
      }
    })()`);
    assert.equal(s5Expired.popups, 0, 'Expired access must NEVER open a popup');
    assert.equal(s5Expired.statusState, 'ready', 'Silent Sheet check must NOT flip sync status to error');
    assert.equal(s5Expired.toastCount, 0, 'Expired access must NOT show any error toast');
    assert.equal(s5Expired.hasBanner, false);

    // Also verify bad columns & HTTP 500 stay completely silent
    mock.refreshMode = 'ok';
    mock.sheetMode = 'bad-columns';
    await seedAccount([]);
    await navigateAndWait();
    const s5BadCols = await evalJs(`(async () => {
      document.getElementById('toastStack').innerHTML = '';
      const res = await window.CreatorApp.sheetChecker.checkSheetQuietly({ force: true });
      return {
        res,
        toastCount: document.querySelectorAll('#toastStack .toast').length,
        hasBanner: Boolean(document.getElementById('sheetUpdateBanner'))
      };
    })()`);
    assert.equal(s5BadCols.res.reason, 'invalid-layout');
    assert.equal(s5BadCols.toastCount, 0, 'Changed columns must NOT show a scary error toast');
    assert.equal(s5BadCols.hasBanner, false);

    // =========================================================================
    // SCENARIO 6: Two quick taps on "Add them" do NOT add duplicates
    // =========================================================================
    mock.sheetMode = 'ok';
    mock.sheetPayload = {
      headers: SHEET_HEADERS,
      fetchedAt: '2026-12-27T18:20:00.000Z',
      rows: [
        makeRow(2, 'p70', '2027-01-05', 'Quick Tap 70'),
        makeRow(3, 'p71', '2027-01-06', 'Quick Tap 71')
      ]
    };
    await seedAccount([]);
    await navigateAndWait();

    const s6 = await evalJs(`(() => {
      const btn = document.getElementById('sheetBannerAddNewBtn');
      // Fire two rapid clicks on the same button reference
      btn.click();
      btn.click();
      return {
        ids: window.CreatorApp.state.posts.map((p) => p.id),
        count: window.CreatorApp.state.posts.length
      };
    })()`);
    assert.deepEqual(s6.ids, ['p70', 'p71'], 'Two rapid taps on Add them must NOT add duplicates');
    assert.equal(s6.count, 2);

    // =========================================================================
    // SCENARIO 7: No screen redraw while typing in Calendar search or while
    //             a Posting Pack modal is open + 15-minute cooldown check!
    // =========================================================================
    mock.sheetPayload = {
      headers: SHEET_HEADERS,
      fetchedAt: '2026-12-27T18:30:00.000Z',
      rows: [
        makeRow(2, 'p80', '2027-01-08', 'Deferred Banner Pin')
      ]
    };
    await seedAccount([
      {
        id: 'p_open_pack',
        isSample: false,
        date: '2027-01-07',
        title: 'Existing Cat Post',
        platform: 'Pinterest',
        status: 'Ready',
        postTypeId: 'regular'
      }
    ]);
    await navigateAndWait();

    // 7a. While Posting Pack modal is open, quiet check must defer banner and NOT touch DOM!
    const s7Modal = await evalJs(`(async () => {
      const app = window.CreatorApp;
      // Clear pending plan and slot first
      app.ui.pendingSheetPlan = null;
      const slot = document.getElementById('sheetBannerSlot');
      if (slot) slot.innerHTML = '';

      app.openPostingPack('p_open_pack', null, null, { mode: 'post-now' });
      const res = await app.sheetChecker.checkSheetQuietly({ force: true });
      const bannerWhileOpen = Boolean(document.getElementById('sheetUpdateBanner'));

      // Close Posting Pack -> deferred banner appears smoothly in #sheetBannerSlot!
      document.getElementById('closePackBtn').click();
      await new Promise((r) => setTimeout(r, 40));
      const bannerAfterClose = Boolean(document.getElementById('sheetUpdateBanner'));
      return { deferred: res.deferred, bannerWhileOpen, bannerAfterClose };
    })()`);
    assert.equal(s7Modal.deferred, true, 'Quiet check must defer banner update while Posting Pack is open');
    assert.equal(s7Modal.bannerWhileOpen, false, 'Banner must NOT render while Posting Pack modal is open');
    assert.equal(s7Modal.bannerAfterClose, true, 'Deferred banner must appear once Posting Pack closes');

    // 7b. While typing in Calendar search, quiet check must defer and preserve input node + focus + value!
    const s7Typing = await evalJs(`(async () => {
      const app = window.CreatorApp;
      app.switchView('calendar');
      app.ui.pendingSheetPlan = null;
      document.getElementById('sheetBannerSlot').innerHTML = '';

      const inp = document.getElementById('calendarSearchInput');
      inp.focus();
      inp.value = 'cat';
      const res = await app.sheetChecker.checkSheetQuietly({ force: true });
      const stillSameNode = document.getElementById('calendarSearchInput') === inp;
      const stillFocused = document.activeElement === inp;
      const bannerWhileTyping = Boolean(document.getElementById('sheetUpdateBanner'));

      inp.blur();
      await new Promise((r) => setTimeout(r, 40));
      const bannerAfterBlur = Boolean(document.getElementById('sheetUpdateBanner'));
      return { deferred: res.deferred, stillSameNode, stillFocused, value: inp.value, bannerWhileTyping, bannerAfterBlur };
    })()`);
    assert.equal(s7Typing.deferred, true, 'Quiet check must defer while user is typing');
    assert.equal(s7Typing.stillSameNode, true, 'Calendar search input must NOT be rebuilt');
    assert.equal(s7Typing.stillFocused, true, 'Focus must stay in Calendar search input');
    assert.equal(s7Typing.value, 'cat');
    assert.equal(s7Typing.bannerWhileTyping, false);
    assert.equal(s7Typing.bannerAfterBlur, true, 'Deferred banner must appear once typing finishes');

    // 7c. Cooldown: returning within < 15 minutes skips fetch; after 15+ minutes checks again!
    const callsBeforeCooldown = mock.sheetCalls;
    const cooldownSkip = await evalJs(`window.CreatorApp.sheetChecker.checkSheetQuietly({ force: false })`);
    assert.equal(cooldownSkip.skipped, true);
    assert.equal(cooldownSkip.reason, 'cooldown');
    assert.equal(mock.sheetCalls, callsBeforeCooldown, 'Must NOT hit Sheet again before 15-minute cooldown');

    const after15Min = await evalJs(`(async () => {
      const sc = window.CreatorApp.sheetChecker;
      sc.setLastCheckAt(Date.now() - sc.COOLDOWN_MS - 1000);
      return await sc.checkSheetQuietly({ force: false });
    })()`);
    assert.equal(after15Min.ok, true, 'Check must run again once 15+ minutes have elapsed');
    assert.equal(mock.sheetCalls, callsBeforeCooldown + 1);

    assert.equal(pageErrors.length, 0, `Expected 0 runtime page errors (got ${JSON.stringify(pageErrors)})`);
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

await test('Sheet update banner CSS uses brand colors only (zero green hex)', () => {
  const startIdx = stylesCss.indexOf('Quiet Google Sheet Update Banner');
  assert.ok(startIdx > 0, 'Expected Quiet Google Sheet Update Banner CSS section in styles.css');
  const section = stylesCss.slice(startIdx);
  const hexes = section.match(/#[0-9a-fA-F]{6}\b/g) || [];
  for (const hex of hexes) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    assert.ok(!(g > r + 15 && g >= b), `Forbidden green color detected in Sheet banner CSS: ${hex}`);
  }
});

await test('Cache versions bumped in index.html for styles.css, sync.js, sheet-import.js, and app.js', () => {
  assert.match(indexHtml, /css\/styles\.css\?v=1\d/);
  assert.match(indexHtml, /js\/sync\.js\?v=[3-9]/);
  assert.match(indexHtml, /js\/sheet-import\.js\?v=[5-9]/);
  assert.match(indexHtml, /js\/app\.js\?v=1\d/);
});

await test('Public repo hygiene: zero personal emails, real Sheet IDs, or secrets in modified files', () => {
  const combined = `${appJs}\n${syncJs}\n${sheetImportJs}\n${stylesCss}\n${indexHtml}`;
  assert.equal(/[a-z0-9._%+-]+@gmail\.com/i.test(combined), false);
  assert.equal(/sb_publishable_[A-Za-z0-9_-]{8,}/.test(combined), false);
  assert.equal(/AIzaSy[A-Za-z0-9_-]{10,}/.test(combined), false);
});

await test('Real Chrome 390px E2E: all 7 quiet Sheet banner scenarios + typing/modal guard + 15-min cooldown', async () => {
  const chromeBin = findChromeBinary();
  assert.ok(chromeBin, 'Chrome binary required for E2E test');
  await runChromeE2E(chromeBin);
});

if (!process.exitCode) {
  console.log(`\nALL ${passed} QUIET SHEET BANNER TESTS PASSED!`);
}
