/**
 * Command Center Calendar & Business Tab Search + Disabled Button CSS test suite.
 * Zero npm dependencies; runs unit checks + real headless Chrome CDP E2E checks (desktop + 390px phone).
 * Run with: node tests/command-center-search.test.mjs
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
const businessJs = fs.readFileSync(path.join(REPO, 'js/business.js'), 'utf8');
const sheetImportJs = fs.readFileSync(path.join(REPO, 'js/sheet-import.js'), 'utf8');
const stylesCss = fs.readFileSync(path.join(REPO, 'css/styles.css'), 'utf8');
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

async function runChromeE2E(chromeBin) {
  const { server, baseUrl } = await startStaticServer(REPO);
  const debugPort = 21222 + Math.floor(Math.random() * 1000);
  const userDataDir = fs.mkdtempSync(path.join('/tmp', 'cc-search-test-'));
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
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false
    });
    await cdp('Page.navigate', { url: `${baseUrl}/index.html` });
    await new Promise((r) => setTimeout(r, 900));

    // Seed controlled posts across upcoming, undated, and past dates + links + collabs + boards
    await evalJs(`(() => {
      const app = window.CreatorApp;
      const S = window.Storage;
      const today = new Date();
      const iso = (delta) => S.addDays(today, delta);

      window.__copiedTexts = [];
      S.copyText = async (txt) => { window.__copiedTexts.push(txt); return true; };

      app.state.posts = [
        {
          id: 'post_past_older',
          isSample: false,
          date: iso(-12),
          title: 'Older Cat Review',
          platform: 'TikTok',
          platformRaw: 'TikTok',
          postTypeId: 'regular',
          pillar: 'Real Life & Reinvention',
          status: 'Posted',
          hook: 'My cat picked this blanket.',
          script: 'Full script about cozy winter mornings.',
          caption: 'Posted caption',
          notes: 'Old note with plain link https://www.walmart.com/ip/111111111',
          productBrand: 'CozyBrand'
        },
        {
          id: 'post_past_recent',
          isSample: false,
          date: iso(-2),
          title: 'Recent Cat Throw',
          platform: 'TikTok',
          platformRaw: 'TikTok',
          postTypeId: 'walmart-creator',
          pillar: 'Real Life & Reinvention',
          status: 'Posted',
          hook: 'The cat claimed this chair.',
          notes: 'Check https://walmrt.us/abc1234',
          productBrand: 'SoftNest'
        },
        {
          id: 'post_undated',
          isSample: false,
          date: '',
          title: 'Undated Cat Toy Idea',
          platform: 'YouTube',
          platformRaw: 'YouTube',
          postTypeId: 'regular',
          pillar: 'AI for Everyday Life',
          status: 'Idea',
          hook: 'Cat laser test',
          notes: 'Need to film later.',
          productBrand: 'PlayPaw'
        },
        {
          id: 'post_upcoming_later',
          isSample: false,
          date: iso(6),
          title: 'Later Cat Bed',
          platform: 'Pinterest',
          platformRaw: 'Pinterest, Facebook',
          platforms: ['Pinterest', 'Facebook'],
          postTypeId: 'walmart-creator',
          pillar: 'Real Life & Reinvention',
          status: 'Draft',
          hook: 'Will the cat sleep here?',
          notes: 'Plain listing https://www.walmart.com/ip/100000001 and extra link https://example.com/guide',
          postingPackRaw: '## Pinterest title\\nCozy Cat Bed\\n## First comment\\nAffiliate link https://walmrt.us/demoAff1',
          productBrand: 'LongBay'
        },
        {
          id: 'post_upcoming_soon',
          isSample: false,
          date: iso(1),
          title: 'Soonest Cat Groomer',
          platform: 'TikTok',
          platformRaw: 'TikTok',
          postTypeId: 'walmart-creator',
          pillar: 'Real Life & Reinvention',
          status: 'Ready',
          hook: 'Cat brushing trick',
          notes: 'Ready to post tomorrow',
          productBrand: 'SleekBrush'
        },
        {
          id: 'post_vacation_false_positive',
          isSample: false,
          date: iso(2),
          title: 'Vacation mode! Two-piece set',
          platform: 'Pinterest',
          platformRaw: 'Pinterest, Facebook, TikTok',
          platforms: ['Pinterest', 'Facebook', 'TikTok'],
          postTypeId: 'walmart-creator',
          pillar: 'Real Life & Reinvention',
          status: 'Ready',
          hook: 'Somebody book the trip for this location!',
          script: 'Packable resort outfit script',
          caption: 'Spring break ready',
          notes: 'Hold Facebook for now.',
          postingPackRaw: '## Pinterest title\\nResort Wear Special Pack Keyword',
          productBrand: 'PrettyGarden'
        }
      ];

      app.state.collabs = [
        { id: 'c1', brand: 'CozyMugs', product: 'Travel Mug', stage: 'Offer', notes: 'Warm ceramic' },
        { id: 'c2', brand: 'VacationGear', product: 'Suitcase', stage: 'Filming', notes: 'Beach location' }
      ];

      app.state.boards = [
        { id: 'b1', board: 'Hooks I Love', title: 'Cat Reaction Hook', note: 'Funny pause', link: '' },
        { id: 'b2', board: 'Vintage Aesthetics', title: 'Vacation Resort Look', note: 'Bright tones', link: '' }
      ];

      S.saveState(app.state, { skipSync: true });
      app.switchView('calendar');
      return true;
    })()`);

    // 1. Verify whole-word / word-start matching ("cat" must NOT match "Vacation mode!" / "location")
    //    AND verify exact sort order: upcoming (soonest -> later), undated, past (recent -> older)
    const catResult = await evalJs(`(() => {
      const app = window.CreatorApp;
      // Switch to week view and shift anchor date + scroll to test pre-search restore!
      app.ui.calView = 'week';
      app.ui.calAnchorDate = '2027-02-15';
      app.refresh();

      const inp = document.getElementById('calendarSearchInput');
      inp.value = 'cat';
      inp.dispatchEvent(new Event('input', { bubbles: true }));

      const cards = Array.from(document.querySelectorAll('.cal-search-card')).map((el) => el.dataset.searchPostId);
      const groups = Array.from(document.querySelectorAll('.cal-search-group')).map((el) => el.dataset.searchGroup);
      const stageHidden = document.getElementById('calendarStage').hidden;

      // Inspect links & badges on post_upcoming_later
      const laterCard = document.querySelector('[data-search-post-id="post_upcoming_later"]');
      const linkRows = Array.from(laterCard.querySelectorAll('.cal-link-row')).map((row) => ({
        badge: (row.querySelector('.link-badge')?.textContent || '').trim(),
        href: row.querySelector('.cal-link-url')?.getAttribute('href'),
        copyUrl: row.querySelector('[data-copy-link]')?.dataset.copyLink
      }));

      // Click Copy button on affiliate link and verify modal did NOT open!
      const copyBtn = laterCard.querySelector('[data-copy-link="https://walmrt.us/demoAff1"]');
      copyBtn.click();
      const modalOpenedOnCopy = Boolean(document.querySelector('#packBackdrop'));

      return { cards, groups, stageHidden, linkRows, copied: window.__copiedTexts.slice(), modalOpenedOnCopy };
    })()`);

    assert.deepEqual(
      catResult.cards,
      ['post_upcoming_soon', 'post_upcoming_later', 'post_undated', 'post_past_recent', 'post_past_older'],
      'Search must exclude Vacation/location and rank upcoming (asc), then undated, then past (desc)'
    );
    assert.deepEqual(catResult.groups, ['upcoming', 'undated', 'past']);
    assert.equal(catResult.stageHidden, true, 'Calendar grid should hide while search results are active');
    assert.equal(catResult.modalOpenedOnCopy, false, 'Clicking Copy link must NOT open Posting Pack modal');
    assert.deepEqual(catResult.copied, ['https://walmrt.us/demoAff1']);

    const affRow = catResult.linkRows.find((r) => r.href === 'https://walmrt.us/demoAff1');
    const plainRow = catResult.linkRows.find((r) => r.href === 'https://www.walmart.com/ip/100000001');
    const otherRow = catResult.linkRows.find((r) => r.href === 'https://example.com/guide');
    assert.equal(affRow?.badge, 'affiliate', 'walmrt.us links must be labeled "affiliate"');
    assert.equal(plainRow?.badge, 'not affiliate', 'Plain walmart.com links must be labeled "not affiliate"');
    assert.equal(otherRow?.badge, '', 'Non-Walmart links should not carry a Walmart affiliate badge');

    // 2. Verify searching EVERY post field: postingPackRaw, productBrand, script, caption, notes, platform, status
    const fieldMatches = await evalJs(`(() => {
      const check = (q) => {
        const inp = document.getElementById('calendarSearchInput');
        inp.value = q;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        return Array.from(document.querySelectorAll('.cal-search-card')).map((el) => el.dataset.searchPostId);
      };
      return {
        postingPack: check('Special Pack Keyword'),
        productBrand: check('PrettyGarden'),
        script: check('Packable resort'),
        caption: check('Spring break'),
        notes: check('Hold Facebook'),
        platform: check('YouTube'),
        status: check('Idea')
      };
    })()`);

    assert.deepEqual(fieldMatches.postingPack, ['post_vacation_false_positive']);
    assert.deepEqual(fieldMatches.productBrand, ['post_vacation_false_positive']);
    assert.deepEqual(fieldMatches.script, ['post_vacation_false_positive']);
    assert.deepEqual(fieldMatches.caption, ['post_vacation_false_positive']);
    assert.deepEqual(fieldMatches.notes, ['post_vacation_false_positive']);
    assert.deepEqual(fieldMatches.platform, ['post_undated']);
    assert.deepEqual(fieldMatches.status, ['post_undated']);

    // 3. Verify clearing search restores exact pre-search view ('week') and anchor ('2027-02-15')
    const restored = await evalJs(`(() => {
      const clearBtn = document.getElementById('calSearchClearBtn');
      clearBtn.click();
      return {
        query: window.CreatorApp.ui.filters.query,
        calView: window.CreatorApp.ui.calView,
        calAnchorDate: window.CreatorApp.ui.calAnchorDate,
        stageHidden: document.getElementById('calendarStage').hidden,
        hasWeekGrid: Boolean(document.querySelector('.week-grid'))
      };
    })()`);

    assert.equal(restored.query, '');
    assert.equal(restored.calView, 'week', 'Clearing search must restore pre-search calView');
    assert.equal(restored.calAnchorDate, '2027-02-15', 'Clearing search must restore pre-search calAnchorDate');
    assert.equal(restored.stageHidden, false);
    assert.equal(restored.hasWeekGrid, true);

    // 4. Verify Brand Collabs, Inspo Boards, and Results Tracker search bars with word-start matching
    const otherTabs = await evalJs(`(() => {
      const app = window.CreatorApp;

      app.switchView('collabs');
      const ci = document.getElementById('collabSearchInput');
      ci.value = 'cat';
      ci.dispatchEvent(new Event('input', { bubbles: true }));
      const collabCatCount = document.querySelectorAll('.collab-card').length;
      const ci2 = document.getElementById('collabSearchInput');
      ci2.value = 'CozyMugs';
      ci2.dispatchEvent(new Event('input', { bubbles: true }));
      const collabMatchCount = document.querySelectorAll('.collab-card').length;

      app.switchView('boards');
      const bi = document.getElementById('boardSearchInput');
      bi.value = 'cat';
      bi.dispatchEvent(new Event('input', { bubbles: true }));
      const boardCatTitles = Array.from(document.querySelectorAll('.pin-title')).map((el) => el.textContent.trim());

      app.switchView('results');
      const ri = document.getElementById('resultsSearchInput');
      ri.value = 'PrettyGarden';
      ri.dispatchEvent(new Event('input', { bubbles: true }));
      const resultsMatchCount = document.querySelectorAll('.results-table tbody tr').length;

      return { collabCatCount, collabMatchCount, boardCatTitles, resultsMatchCount };
    })()`);

    assert.equal(otherTabs.collabCatCount, 0, 'Collabs search must not match "cat" inside "VacationGear"');
    assert.equal(otherTabs.collabMatchCount, 1);
    assert.deepEqual(otherTabs.boardCatTitles, ['Cat Reaction Hook'], 'Boards search must match Cat and exclude Vacation');
    assert.equal(otherTabs.resultsMatchCount, 1, 'Results search must match productBrand PrettyGarden');

    // 5. Verify disabled button CSS in Settings (Sign In button disabled -> muted parchment, NOT active blue!)
    const disabledBtnCheck = await evalJs(`(() => {
      window.CreatorApp.switchView('settings');
      const btn = document.getElementById('syncSignInBtn');
      const cs = window.getComputedStyle(btn);
      return {
        disabled: btn.disabled,
        bg: cs.backgroundColor,
        cursor: cs.cursor
      };
    })()`);

    assert.equal(disabledBtnCheck.disabled, true, 'Sign In button must be disabled before Cloud Sync is configured');
    assert.equal(disabledBtnCheck.cursor, 'not-allowed');
    assert.equal(disabledBtnCheck.bg, 'rgb(230, 217, 198)', 'Disabled button must render muted parchment (#E6D9C6), not blue');

    // 6. Verify 390px one-handed phone layout: 0px horizontal overflow + >= 40px tap targets on search, Clear, Copy, Open
    await cdp('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true
    });
    await new Promise((r) => setTimeout(r, 150));

    const mobileCheck = await evalJs(`(() => {
      window.CreatorApp.switchView('calendar');
      const inp = document.getElementById('calendarSearchInput');
      inp.value = 'cat';
      inp.dispatchEvent(new Event('input', { bubbles: true }));

      const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
      const inpHeight = inp.getBoundingClientRect().height;
      const clearHeight = document.getElementById('calSearchClearBtn').getBoundingClientRect().height;
      const copyBtn = document.querySelector('.cal-link-copy-btn');
      const copyHeight = copyBtn ? copyBtn.getBoundingClientRect().height : 0;
      const openBtn = document.querySelector('.cal-search-open-btn');
      const openHeight = openBtn ? openBtn.getBoundingClientRect().height : 0;
      return { docOverflow, inpHeight, clearHeight, copyHeight, openHeight };
    })()`);

    assert.ok(mobileCheck.docOverflow <= 0, `390px phone search results must have 0px horizontal overflow (got ${mobileCheck.docOverflow}px)`);
    assert.ok(mobileCheck.inpHeight >= 40, `Search input height must be >= 40px (got ${mobileCheck.inpHeight})`);
    assert.ok(mobileCheck.clearHeight >= 40, `Clear button height must be >= 40px (got ${mobileCheck.clearHeight})`);
    assert.ok(mobileCheck.copyHeight >= 40, `Copy link button height must be >= 40px (got ${mobileCheck.copyHeight})`);
    assert.ok(mobileCheck.openHeight >= 40, `Open pack button height must be >= 40px (got ${mobileCheck.openHeight})`);

    // 7. Verify phone IME composition (CDP Input.imeSetComposition) at 390px on ALL FIVE search boxes
    await evalJs(`(() => {
      const app = window.CreatorApp;
      app.state.ideas = [
        { id: 'i_sleek', title: 'SleekEZ brush demo', hook: 'Watch this hair lift right off', pillar: 'Real Life & Reinvention', tags: ['sleekez'] },
        { id: 'i_other', title: 'Morning tea routine', hook: 'Quiet start', pillar: 'Real Life & Reinvention', tags: ['morning'] }
      ];
      app.state.collabs.push({ id: 'c_sleek', brand: 'SleekEZ', product: 'Grooming Brush', stage: 'Offer', notes: 'Pet brush' });
      app.state.boards.push({ id: 'b_sleek', board: 'Hooks I Love', title: 'SleekEZ Cover Inspo', note: 'Clean thumbnail', link: '' });
      app.state.posts.push({
        id: 'p_sleek',
        isSample: false,
        date: window.Storage.addDays(new Date(), 3),
        title: 'SleekEZ White Shirt',
        platform: 'TikTok',
        platformRaw: 'TikTok',
        postTypeId: 'regular',
        pillar: 'Real Life & Reinvention',
        status: 'Ready',
        productBrand: 'SleekEZ'
      });
      // Reset calendar search from previous step
      app.ui.filters.query = '';
      window.Storage.saveState(app.state, { skipSync: true });
      return true;
    })()`);

    const searchBoxes = [
      { view: 'calendar', inputId: 'calendarSearchInput', clearId: 'calSearchClearBtn' },
      { view: 'collabs', inputId: 'collabSearchInput', clearId: 'collabSearchClearBtn' },
      { view: 'ideas', inputId: 'ideaSearchInput', clearId: 'clearIdeaFiltersBtn' },
      { view: 'boards', inputId: 'boardSearchInput', clearId: 'boardSearchClearBtn' },
      { view: 'results', inputId: 'resultsSearchInput', clearId: 'resultsSearchClearBtn' }
    ];

    const imeSteps = ['s', 'sl', 'sle', 'slee', 'sleek', 'sleeke', 'sleekez'];
    for (const box of searchBoxes) {
      await evalJs(`(() => {
        window.CreatorApp.switchView(${JSON.stringify(box.view)});
        const inp = document.getElementById(${JSON.stringify(box.inputId)});
        inp.value = '';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.focus();
        window.__imeTargetEl = inp;
        return Boolean(inp);
      })()`);

      for (const partial of imeSteps) {
        await cdp('Input.imeSetComposition', {
          text: partial,
          selectionStart: partial.length,
          selectionEnd: partial.length
        });
      }
      await cdp('Input.insertText', { text: 'sleekez' });

      const imeRes = await evalJs(`(() => {
        const inp = document.getElementById(${JSON.stringify(box.inputId)});
        return {
          sameNode: inp === window.__imeTargetEl,
          focused: document.activeElement === inp,
          value: inp ? inp.value : null
        };
      })()`);

      assert.equal(imeRes.sameNode, true, `${box.view} (${box.inputId}) must NOT rebuild the search input during IME composition`);
      assert.equal(imeRes.focused, true, `${box.view} (${box.inputId}) must keep focus during IME composition`);
      assert.equal(imeRes.value, 'sleekez', `${box.view} (${box.inputId}) IME composition must produce exact "sleekez" (got ${JSON.stringify(imeRes.value)})`);

      // Also verify Clear button empties input without throwing
      const clearedVal = await evalJs(`(() => {
        const clr = document.getElementById(${JSON.stringify(box.clearId)});
        if (clr) clr.click();
        const inp = document.getElementById(${JSON.stringify(box.inputId)});
        return inp ? inp.value : null;
      })()`);
      assert.equal(clearedVal, '', `${box.view} Clear button must empty ${box.inputId}`);
    }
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
      // ignore race with Chrome exit
    }
  }
}

await test('Calendar & Business Search: zero green colors in added CSS', () => {
  const startIdx = stylesCss.indexOf('Calendar & Business Tab Search');
  assert.ok(startIdx > 0, 'Expected search CSS section in styles.css');
  const section = stylesCss.slice(startIdx);
  const hexes = section.match(/#[0-9a-fA-F]{6}\b/g) || [];
  for (const hex of hexes) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    assert.ok(!(g > r + 15 && g >= b), `Forbidden green color detected in search CSS: ${hex}`);
  }
  assert.match(stylesCss, /\.btn:disabled[\s\S]*cursor:\s*not-allowed/);
});

await test('Cache versions bumped in index.html for styles, sheet-import, business, and app', () => {
  assert.match(indexHtml, /css\/styles\.css\?v=([8-9]|\d{2,})/);
  assert.match(indexHtml, /js\/sheet-import\.js\?v=([4-9]|\d{2,})/);
  assert.match(indexHtml, /js\/business\.js\?v=([3-9]|\d{2,})/);
  assert.match(indexHtml, /js\/app\.js\?v=([8-9]|\d{2,})/);
});

await test('Public repo hygiene: no personal emails, keys, or private Sheet IDs in modified files', () => {
  const combined = `${appJs}\n${businessJs}\n${sheetImportJs}\n${stylesCss}\n${indexHtml}`;
  assert.equal(/[a-z0-9._%+-]+@gmail\.com/i.test(combined), false);
  assert.equal(/sb_publishable_[A-Za-z0-9_-]{8,}/.test(combined), false);
  assert.equal(/spreadsheets\/d\/[A-Za-z0-9_-]{20,}/.test(combined), false);
  assert.equal(/AIzaSy[A-Za-z0-9_-]{10,}/.test(combined), false);
});

await test('Real Chrome E2E: Calendar search (all fields, word-start, sort order, links/badges/Copy, clear restore), tab search, disabled button CSS, 390px phone layout', async () => {
  const chromeBin = findChromeBinary();
  assert.ok(chromeBin, 'Chrome binary required for E2E test');
  await runChromeE2E(chromeBin);
});

if (!process.exitCode) {
  console.log(`\nALL ${passed} COMMAND CENTER SEARCH TESTS PASSED!`);
}
