/**
 * Post It Now Phone Checklist + Calendar Search Focus-Preserving Sync verification suite.
 * Zero npm dependencies; runs unit + real headless Chrome CDP E2E checks (desktop + 390px phone).
 * Run with: node tests/post-it-now.test.mjs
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
  const debugPort = 22222 + Math.floor(Math.random() * 1000);
  const userDataDir = fs.mkdtempSync(path.join('/tmp', 'cc-postnow-test-'));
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

    // 1. Seed posts covering: ready affiliate post (p_aff), plain-Walmart-only post (p_plain), and Walmart missing disclosure
    const checklistUnit = await evalJs(`(() => {
      const app = window.CreatorApp;
      const S = window.Storage;
      const today = S.toISODate(new Date());

      window.__copied = [];
      S.copyText = async (txt) => { window.__copied.push(txt); return true; };

      const affPost = {
        id: 'p_aff',
        isSample: false,
        date: today,
        title: 'Vacation mode! Two-piece set',
        platform: 'Pinterest',
        platformRaw: 'Pinterest, Facebook, TikTok',
        platforms: ['Pinterest', 'Facebook', 'TikTok'],
        postTypeId: 'walmart-creator',
        pillar: 'Real Life & Reinvention',
        status: 'Ready',
        productBrand: 'PrettyGarden Set',
        hook: 'Somebody book the trip!',
        notes: 'Pinterest goes first. AI label on.',
        pinterestTitle: 'Vacation Outfit Idea: Two-Piece Set',
        pinterestDescription: '#WalmartPartner #WalmartCreator Easy vacation set.',
        caption: '#WalmartPartner #WalmartCreator Blue, khaki or pink? #alilbirdietoldme',
        pinnedComment: 'Link here -> https://walmrt.us/demoAff1 #WalmartPartner',
        altText: 'Collage of two-piece vacation set in three colors.',
        postedLink: 'https://www.pinterest.com/pin/existing-old/',
        metrics: { views: 420 },
        editBrief: { goal: 'Keep intro snappy', updatedAt: '2026-12-27T01:00:00.000Z' }
      };

      const plainPost = {
        id: 'p_plain',
        isSample: false,
        date: S.addDays(today, 2),
        title: 'Fluffy bootie slippers',
        platform: 'Pinterest',
        platformRaw: 'Pinterest, Facebook',
        postTypeId: 'walmart-creator',
        pillar: 'Real Life & Reinvention',
        status: 'Draft',
        productBrand: 'LongBay Slippers',
        notes: 'Open https://www.walmart.com/ip/100000001 and tap Copy affiliate link.',
        caption: 'Black, chestnut or pink? Cozy winter house shoes.'
      };

      app.state.posts = [affPost, plainPost];
      S.saveState(app.state, { skipSync: true });

      const cAff = app.searchHelpers.buildPostNowChecklist(affPost);
      const cPlain = app.searchHelpers.buildPostNowChecklist(plainPost);
      return { cAff, cPlain };
    })()`);

    assert.equal(checklistUnit.cAff.needsAffiliateWarning, false, 'Affiliate post with walmrt.us must NOT show plain-link warning');
    assert.equal(checklistUnit.cAff.needsDisclosureReminder, false, 'Post with #WalmartPartner must NOT show disclosure reminder');
    assert.equal(
      checklistUnit.cAff.links.some((l) => l.url.includes('pinterest.com/pin/existing-old')),
      false,
      'Step 1 links must exclude postedLink'
    );
    assert.equal(checklistUnit.cAff.links[0].badge, 'affiliate');
    assert.deepEqual(
      checklistUnit.cAff.copySteps.map((s) => s.id),
      ['pinterestTitle', 'pinterestDescription', 'caption', 'pinnedComment', 'altText', 'hook']
    );

    assert.equal(checklistUnit.cPlain.needsAffiliateWarning, true, 'Plain-Walmart-only post MUST show affiliate guardrail warning');
    assert.equal(checklistUnit.cPlain.needsDisclosureReminder, true, 'Walmart post missing #WalmartPartner MUST show disclosure reminder');

    // 2. Open Post It Now from Today Next Deadline card -> verify 390px layout, Copy steps, live link preservation, and Mark as Posted!
    const postNowFlow = await evalJs(`(async () => {
      const app = window.CreatorApp;
      app.switchView('today');
      const postNowBtn = document.getElementById('postNowDeadlineBtn');
      postNowBtn.click();
      await new Promise((r) => setTimeout(r, 220));
      if (typeof document.getAnimations === 'function') {
        await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {})));
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      const panel = document.getElementById('postItNowPanel');
      const editBody = document.getElementById('packEditBody');
      const initialHiddenEdit = editBody.hidden;
      const initialHiddenPanel = panel.hidden;

      // Measure 390px overflow & thumb target heights
      const modalPanel = document.querySelector('.modal-panel');
      const modalOverflow = modalPanel.scrollWidth - modalPanel.clientWidth;
      const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
      const modeBtnHeight = document.getElementById('packModePostNowBtn').getBoundingClientRect().height;
      const copyBtnHeight = panel.querySelector('.post-now-copy-btn').getBoundingClientRect().height;
      const markBtnHeight = document.getElementById('postNowMarkPostedBtn').getBoundingClientRect().height;

      // Type a live URL first, then tap Copy on link + caption to confirm live link draft survives re-renders!
      const liveInp = document.getElementById('postNowLiveLink');
      liveInp.value = 'https://www.pinterest.com/pin/999888777/';
      liveInp.dispatchEvent(new Event('input', { bubbles: true }));

      panel.querySelector('[data-postnow-copy-url="https://walmrt.us/demoAff1"]').click();
      await new Promise((r) => setTimeout(r, 20));
      panel.querySelector('[data-postnow-copy-step="caption"]').click();
      await new Promise((r) => setTimeout(r, 20));

      const progressAfter2 = document.getElementById('postNowProgress').textContent.trim();
      const liveLinkStillThere = document.getElementById('postNowLiveLink').value;

      // Switch to Edit Full Pack, edit Caption, switch back -> live edit appears AND checkmarks remain!
      document.getElementById('packModeEditBtn').click();
      const capEl = document.getElementById('field_caption');
      capEl.value = '#WalmartPartner #WalmartCreator Updated live caption!';
      document.getElementById('packModePostNowBtn').click();
      const updatedCaptionPreview = panel.querySelector('[data-postnow-step="caption"] .post-now-preview').textContent.trim();
      const progressAfterToggle = document.getElementById('postNowProgress').textContent.trim();

      // Tap Mark as Posted -> saves status='Posted', postedLink, edited caption, AND preserves editBrief & metrics!
      document.getElementById('postNowMarkPostedBtn').click();
      const modalClosed = !document.getElementById('packBackdrop');
      const savedPost = app.state.posts.find((p) => p.id === 'p_aff');

      return {
        initialHiddenEdit,
        initialHiddenPanel,
        modalOverflow,
        docOverflow,
        modeBtnHeight,
        copyBtnHeight,
        markBtnHeight,
        progressAfter2,
        liveLinkStillThere,
        updatedCaptionPreview,
        progressAfterToggle,
        modalClosed,
        copied: window.__copied.slice(),
        savedStatus: savedPost.status,
        savedPostedLink: savedPost.postedLink,
        savedCaption: savedPost.caption,
        savedMetrics: savedPost.metrics,
        savedEditBriefGoal: savedPost.editBrief && savedPost.editBrief.goal
      };
    })()`);

    assert.equal(postNowFlow.initialHiddenEdit, true, 'Post Now shortcut must hide Edit Full Pack body');
    assert.equal(postNowFlow.initialHiddenPanel, false, 'Post Now shortcut must show Post It Now panel');
    assert.ok(postNowFlow.modalOverflow <= 0, `390px Post It Now modal must have 0px overflow (got ${postNowFlow.modalOverflow}px)`);
    assert.ok(postNowFlow.docOverflow <= 0, `390px document must have 0px overflow (got ${postNowFlow.docOverflow}px)`);
    assert.ok(postNowFlow.modeBtnHeight >= 43.5, `Mode button must be >= 44px (got ${postNowFlow.modeBtnHeight})`);
    assert.ok(postNowFlow.copyBtnHeight >= 43.5, `Copy button must be >= 44px (got ${postNowFlow.copyBtnHeight})`);
    assert.ok(postNowFlow.markBtnHeight >= 47.5, `Mark as Posted button must be >= 48px (got ${postNowFlow.markBtnHeight})`);
    assert.equal(postNowFlow.progressAfter2, '2 / 7 copied');
    assert.equal(postNowFlow.liveLinkStillThere, 'https://www.pinterest.com/pin/999888777/', 'Live post URL draft must survive step toggles');
    assert.equal(postNowFlow.updatedCaptionPreview, '#WalmartPartner #WalmartCreator Updated live caption!');
    assert.equal(postNowFlow.progressAfterToggle, '2 / 7 copied', 'Checkmarks must persist when toggling modes');
    assert.equal(postNowFlow.modalClosed, true);
    assert.equal(postNowFlow.copied[0], 'https://walmrt.us/demoAff1');
    assert.ok(postNowFlow.copied[1].startsWith('#WalmartPartner #WalmartCreator'));
    assert.equal(postNowFlow.savedStatus, 'Posted');
    assert.equal(postNowFlow.savedPostedLink, 'https://www.pinterest.com/pin/999888777/');
    assert.equal(postNowFlow.savedCaption, '#WalmartPartner #WalmartCreator Updated live caption!');
    assert.deepEqual(postNowFlow.savedMetrics, { views: 420 }, 'Mark as Posted must preserve existing metrics');
    assert.equal(postNowFlow.savedEditBriefGoal, 'Keep intro snappy', 'Mark as Posted must preserve existing editBrief');

    // 3. Open plain-Walmart-only post in Post It Now -> verify affiliate guardrail + disclosure reminder + hidden Delete/Repurpose
    const warnCheck = await evalJs(`(() => {
      window.CreatorApp.openPostingPack('p_plain', null, null, { mode: 'post-now' });
      const hasAffWarn = Boolean(document.getElementById('postNowAffiliateWarn'));
      const hasDiscWarn = Boolean(document.getElementById('postNowDisclosureWarn'));
      const footerLeftHiddenInPostNow = window.getComputedStyle(document.getElementById('packFooterLeftActions')).display === 'none';
      document.getElementById('packModeEditBtn').click();
      const footerLeftVisibleInEdit = window.getComputedStyle(document.getElementById('packFooterLeftActions')).display !== 'none';
      document.getElementById('closePackBtn').click();
      return { hasAffWarn, hasDiscWarn, footerLeftHiddenInPostNow, footerLeftVisibleInEdit };
    })()`);
    assert.equal(warnCheck.hasAffWarn, true, 'Affiliate warning box must render for plain-Walmart-only post');
    assert.equal(warnCheck.hasDiscWarn, true, 'Disclosure reminder must render for Walmart post missing #WalmartPartner');
    assert.equal(warnCheck.footerLeftHiddenInPostNow, true, 'Delete Post & Repurpose must be hidden in Post It Now mode');
    assert.equal(warnCheck.footerLeftVisibleInEdit, true, 'Delete Post & Repurpose must reappear in Edit Full Pack mode');

    // 3b. FIX 1: Blocked clipboard (S.copyText returns false) must NOT check off step or show "Copied ✓"
    const blockedCopyCheck = await evalJs(`(async () => {
      const S = window.Storage;
      const origCopy = S.copyText;
      S.copyText = async () => false;
      try {
        window.CreatorApp.openPostingPack('p_plain', null, null, { mode: 'post-now' });
        const panel = document.getElementById('postItNowPanel');
        const linkBtn = panel.querySelector('[data-postnow-copy-url]');
        linkBtn.click();
        await new Promise((r) => setTimeout(r, 20));
        const linkBtnText = panel.querySelector('[data-postnow-copy-url]').textContent.trim();

        const capBtn = panel.querySelector('[data-postnow-copy-step="caption"]');
        capBtn.click();
        await new Promise((r) => setTimeout(r, 20));
        const capBtnText = panel.querySelector('[data-postnow-copy-step="caption"]').textContent.trim();

        const progress = document.getElementById('postNowProgress').textContent.trim();
        const toasts = Array.from(document.querySelectorAll('#toastStack .toast')).map((t) => ({
          text: t.textContent.trim(),
          warn: t.classList.contains('toast-warn')
        }));
        document.getElementById('closePackBtn').click();
        return { linkBtnText, capBtnText, progress, toasts };
      } finally {
        S.copyText = origCopy;
      }
    })()`);
    assert.equal(blockedCopyCheck.linkBtnText, 'Copy Link', 'Failed link copy must NOT show Copied ✓');
    assert.equal(blockedCopyCheck.capBtnText, 'Copy', 'Failed text copy must NOT show Copied ✓');
    assert.ok(blockedCopyCheck.progress.startsWith('0 / '), `Failed copies must keep 0 checked (got ${blockedCopyCheck.progress})`);
    assert.ok(
      blockedCopyCheck.toasts.some((t) => t.warn && /Couldn't copy/i.test(t.text)),
      'Blocked clipboard must show a plain-English warning toast'
    );

    // 3c. FIX 2: Pasting a link in #postNowLiveLink and tapping Save Post saves postedLink AND leaves status untouched
    const savePostLinkCheck = await evalJs(`(() => {
      const app = window.CreatorApp;
      app.openPostingPack('p_plain', null, null, { mode: 'post-now' });
      const liveInp = document.getElementById('postNowLiveLink');
      liveInp.value = 'https://www.pinterest.com/pin/saved-draft-link/';
      liveInp.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('savePackBtn').click();
      const saved = app.state.posts.find((p) => p.id === 'p_plain');
      return { status: saved.status, postedLink: saved.postedLink };
    })()`);
    assert.equal(savePostLinkCheck.postedLink, 'https://www.pinterest.com/pin/saved-draft-link/', 'Save Post must save pasted #postNowLiveLink');
    assert.equal(savePostLinkCheck.status, 'Draft', 'Save Post must leave status unchanged');

    // 3d. FIX 3: Untouched blank #postNowLiveLink must preserve a synced postedLink, while intentional clear must clear it
    const syncedLinkCheck = await evalJs(`(() => {
      const app = window.CreatorApp;
      const S = window.Storage;
      app.state.posts.push({
        id: 'p_sync_link',
        isSample: false,
        date: S.toISODate(new Date()),
        title: 'Synced Live Link Test',
        platform: 'Pinterest',
        postTypeId: 'regular',
        pillar: 'Real Life & Reinvention',
        status: 'Ready',
        caption: 'Cozy caption',
        postedLink: ''
      });
      S.saveState(app.state, { skipSync: true });

      // Open with blank postedLink
      app.openPostingPack('p_sync_link', null, null, { mode: 'post-now' });
      // Simulate Cloud Sync adding postedLink while modal is open
      const liveRec = app.state.posts.find((p) => p.id === 'p_sync_link');
      liveRec.postedLink = 'https://www.pinterest.com/pin/synced-from-laptop/';
      // Tap Mark as Posted WITHOUT editing #postNowLiveLink -> synced link MUST survive!
      document.getElementById('postNowMarkPostedBtn').click();
      const afterUntouched = app.state.posts.find((p) => p.id === 'p_sync_link').postedLink;

      // Now reopen, clear #postNowLiveLink on purpose, and tap Mark as Posted -> MUST clear to ''!
      app.openPostingPack('p_sync_link', null, null, { mode: 'post-now' });
      const liveInp = document.getElementById('postNowLiveLink');
      const shownBeforeClear = liveInp.value;
      liveInp.value = '';
      liveInp.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('postNowMarkPostedBtn').click();
      const afterIntentionalClear = app.state.posts.find((p) => p.id === 'p_sync_link').postedLink;

      return { afterUntouched, shownBeforeClear, afterIntentionalClear };
    })()`);
    assert.equal(
      syncedLinkCheck.afterUntouched,
      'https://www.pinterest.com/pin/synced-from-laptop/',
      'Untouched blank #postNowLiveLink must NOT erase a postedLink synced while modal was open'
    );
    assert.equal(syncedLinkCheck.shownBeforeClear, 'https://www.pinterest.com/pin/synced-from-laptop/');
    assert.equal(syncedLinkCheck.afterIntentionalClear, '', 'Intentionally clearing #postNowLiveLink must clear postedLink');

    // 3e. FIX 4 + Polish: Filter non-posting links (elevenlabs, claude.ai, live pinterest pin, tiktok video),
    //     label Pinterest Tag Topics, and check Walmart disclosure per public text field!
    const linkFilterAndPolish = await evalJs(`(() => {
      const h = window.CreatorApp.searchHelpers;
      const organicPin = {
        id: 'p48_organic',
        title: 'Organic Cat Quote Pin',
        platform: 'Pinterest',
        platformRaw: 'Pinterest',
        postTypeId: 'regular',
        status: 'Ready',
        notes: 'Picture in ElevenLabs: https://elevenlabs.io/app/flows/demoFlowId123 and doc https://claude.ai/artifact/abc123',
        pinterestTitle: 'Cozy Cat Quote',
        pinterestDescription: 'Morning inspiration for cat lovers.',
        seoKeywords: 'Cat quotes, Cozy morning, Daily inspo'
      };
      const affiliateWithLivePin = {
        id: 'p40_live',
        title: 'Vacation mode! Two-piece set',
        platform: 'Pinterest',
        platformRaw: 'Pinterest, Facebook, TikTok',
        postTypeId: 'walmart-creator',
        status: 'Posted',
        notes: 'Live pin: https://www.pinterest.com/pin/111222333444555/ and image https://elevenlabs.io/app/flows/demoFlowXyz and TikTok https://www.tiktok.com/@creator/video/987654321 and affiliate https://walmrt.us/demoAff1',
        pinterestTitle: 'Vacation Set',
        pinterestDescription: 'Cute vacation set without disclosure tag.',
        caption: '#WalmartPartner #WalmartCreator Vacation set caption WITH disclosure.',
        seoKeywords: 'Vacation outfits, Cruise outfits'
      };

      const cOrg = h.buildPostNowChecklist(organicPin);
      const cAffLive = h.buildPostNowChecklist(affiliateWithLivePin);
      return { cOrg, cAffLive };
    })()`);

    assert.equal(linkFilterAndPolish.cOrg.links.length, 0, 'Organic pin with only elevenlabs.io / claude.ai links must have 0 link copy steps');
    assert.ok(linkFilterAndPolish.cOrg.notes.includes('elevenlabs.io'), 'Tool links must still remain readable in notes');
    assert.equal(
      linkFilterAndPolish.cOrg.copySteps.find((s) => s.id === 'seoKeywords')?.label,
      'Pinterest Tag Topics',
      'Pinterest posts must label seoKeywords as "Pinterest Tag Topics"'
    );
    assert.deepEqual(
      linkFilterAndPolish.cAffLive.links.map((l) => l.url),
      ['https://walmrt.us/demoAff1'],
      'Post It Now link steps must keep walmrt.us and drop live Pinterest pin, TikTok video, and ElevenLabs links'
    );
    assert.equal(
      linkFilterAndPolish.cAffLive.needsDisclosureReminder,
      true,
      'Disclosure check must flag missing #WalmartPartner in Pinterest Description even when Caption has it'
    );
    assert.deepEqual(linkFilterAndPolish.cAffLive.disclosureMissingFields, ['Pinterest Description']);

    // 4. Verify Calendar search focus & IME composition survive a background Cloud Sync refresh (renderAll)!
    await evalJs(`(() => {
      window.CreatorApp.switchView('calendar');
      const inp = document.getElementById('calendarSearchInput');
      inp.focus();
      window.__calInpBeforeSync = inp;
      return true;
    })()`);

    await cdp('Input.imeSetComposition', { text: 's', selectionStart: 1, selectionEnd: 1 });
    await cdp('Input.imeSetComposition', { text: 'sl', selectionStart: 2, selectionEnd: 2 });

    // Simulate a Cloud Sync landing mid-typing with a new matching post!
    await evalJs(`(() => {
      const app = window.CreatorApp;
      app.state.posts.push({
        id: 'p_synced_mid_type',
        isSample: false,
        date: window.Storage.addDays(new Date(), 4),
        title: 'SleekEZ White Shirt Synced',
        platform: 'TikTok',
        status: 'Ready',
        productBrand: 'SleekEZ'
      });
      app.refresh();
      return true;
    })()`);

    for (const partial of ['sle', 'slee', 'sleek', 'sleeke', 'sleekez']) {
      await cdp('Input.imeSetComposition', { text: partial, selectionStart: partial.length, selectionEnd: partial.length });
    }
    await cdp('Input.insertText', { text: 'sleekez' });

    const syncFocusRes = await evalJs(`(() => {
      const inp = document.getElementById('calendarSearchInput');
      const cards = Array.from(document.querySelectorAll('.cal-search-card')).map((el) => el.dataset.searchPostId);
      return {
        sameNode: inp === window.__calInpBeforeSync,
        stillFocused: document.activeElement === inp,
        value: inp ? inp.value : null,
        cards
      };
    })()`);

    assert.equal(syncFocusRes.sameNode, true, 'Background sync refresh must NOT destroy #calendarSearchInput while typing');
    assert.equal(syncFocusRes.stillFocused, true, 'Background sync refresh must keep focus in #calendarSearchInput');
    assert.equal(syncFocusRes.value, 'sleekez', `IME text across sync must remain "sleekez" (got ${JSON.stringify(syncFocusRes.value)})`);
    assert.deepEqual(syncFocusRes.cards, ['p_synced_mid_type'], 'Newly synced post must appear immediately in search results');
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

await test('Post It Now CSS has zero green colors and explicit [hidden] guard', () => {
  const startIdx = stylesCss.indexOf('Post It Now');
  assert.ok(startIdx > 0, 'Expected Post It Now CSS section in styles.css');
  const section = stylesCss.slice(startIdx);
  const hexes = section.match(/#[0-9a-fA-F]{6}\b/g) || [];
  for (const hex of hexes) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    assert.ok(!(g > r + 15 && g >= b), `Forbidden green color detected in Post It Now CSS: ${hex}`);
  }
  assert.match(section, /\.post-now-panel\[hidden\]/);
});

await test('Cache versions bumped in index.html to v=9 or higher for styles.css and app.js', () => {
  assert.match(indexHtml, /css\/styles\.css\?v=([9]|\d{2,})/);
  assert.match(indexHtml, /js\/app\.js\?v=([9]|\d{2,})/);
});

await test('Public repo hygiene: zero personal emails or secrets in modified files', () => {
  const combined = `${appJs}\n${stylesCss}\n${indexHtml}`;
  assert.equal(/[a-z0-9._%+-]+@gmail\.com/i.test(combined), false);
  assert.equal(/sb_publishable_[A-Za-z0-9_-]{8,}/.test(combined), false);
  assert.equal(/AIzaSy[A-Za-z0-9_-]{10,}/.test(combined), false);
});

await test('Real Chrome 390px E2E: Post It Now checklist, affiliate/disclosure guardrails, Mark as Posted, and sync-safe Calendar search focus/IME', async () => {
  const chromeBin = findChromeBinary();
  assert.ok(chromeBin, 'Chrome binary required for E2E test');
  await runChromeE2E(chromeBin);
});

if (!process.exitCode) {
  console.log(`\nALL ${passed} POST IT NOW TESTS PASSED!`);
}
