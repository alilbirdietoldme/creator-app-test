/**
 * Step 2 Private Google Sheet Import verification suite (zero external dependencies).
 * Run with: node tests/sheet-import.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');
const storageSrc = fs.readFileSync(path.join(REPO, 'js/storage.js'), 'utf8');
const sheetImportSrc = fs.readFileSync(path.join(REPO, 'js/sheet-import.js'), 'utf8');
const sheetFnSrc = fs.readFileSync(path.join(REPO, 'supabase/functions/sheet-import/index.ts'), 'utf8');
const birdieFnSrc = fs.readFileSync(path.join(REPO, 'supabase/functions/birdie-ai/index.ts'), 'utf8');

function createHarness(opts = {}) {
  const ls = new Map();
  const toasts = [];
  let maxStorageBytes = opts.maxStorageBytes || Infinity;

  const totalBytes = () => {
    let sum = 0;
    for (const [k, v] of ls.entries()) sum += k.length + v.length;
    return sum;
  };

  const localStorage = {
    getItem: (k) => (ls.has(k) ? ls.get(k) : null),
    setItem: (k, v) => {
      const val = String(v);
      const prevLen = ls.has(k) ? (k.length + ls.get(k).length) : 0;
      const nextTotal = totalBytes() - prevLen + k.length + val.length;
      if (nextTotal > maxStorageBytes) {
        const err = new Error('QuotaExceededError: simulated storage full');
        err.name = 'QuotaExceededError';
        err.code = 22;
        throw err;
      }
      ls.set(k, val);
    },
    removeItem: (k) => { ls.delete(k); }
  };

  const windowObj = {
    localStorage,
    CreatorApp: { toast: (msg, o) => toasts.push({ msg, opts: o || {} }) },
    setTimeout,
    clearTimeout
  };
  windowObj.window = windowObj;

  const documentObj = { querySelector: () => null };
  const ctx = vm.createContext({
    window: windowObj,
    document: documentObj,
    console,
    Date,
    JSON,
    Math,
    Object,
    Array,
    Set,
    Map,
    String,
    Number,
    Boolean,
    Error,
    RegExp,
    setTimeout,
    clearTimeout
  });

  vm.runInContext(storageSrc, ctx, { filename: 'storage.js' });
  vm.runInContext(sheetImportSrc, ctx, { filename: 'sheet-import.js' });

  return {
    S: windowObj.Storage,
    SI: windowObj.SheetImport,
    ls,
    toasts,
    setMaxStorageBytes: (n) => { maxStorageBytes = n; }
  };
}

const SAMPLE_HEADERS = [
  'ID', 'Date', 'Title', 'Platform', 'Format', 'Series', 'Hook', 'Caption notes',
  'Status', 'Script by', 'Edit by', 'Posted link', 'Script', 'Pillar',
  'Post type', 'Product / brand', 'Due date', 'Checklist done', 'Posting pack'
];

function runTests() {
  // TEST 1: Preview does not mutate state and categorizes new, changed, unchanged, and skipped rows
  {
    const { S, SI } = createHarness();
    const state = S.loadState();
    state.posts.push({
      id: 'p1',
      sheetId: 'p1',
      isSample: false,
      date: '2026-12-21',
      title: 'Old Title',
      platform: 'TikTok',
      platformRaw: 'TikTok',
      status: 'Idea',
      pillar: 'Real Life & Reinvention',
      postTypeId: 'regular',
      postTypeLabel: 'Regular',
      metrics: { views: 1450, likes: 88, earnings: 12.5 },
      attachments: [{ id: 'att1', name: 'clip.mp4', source: 'link', url: 'https://example.test/clip' }],
      productLink: 'https://example.test/my-affiliate-link',
      hashtags: '#alilbirdietoldme'
    });
    S.saveState(state, { skipSync: true });
    const beforeStr = JSON.stringify(state);

    const payload = {
      headers: SAMPLE_HEADERS,
      fetchedAt: '2026-12-25T20:00:00.000Z',
      rows: [
        { rowNumber: 2, cells: ['p1', '2026-12-21', 'Updated Title', 'TikTok', 'Reel', 'Weekly Intro', 'New hook', 'Notes', 'Ready', 'Robin', 'Ana', '', 'Script text', 'Real Life & Reinvention', 'Regular', '', '', '', ''] },
        { rowNumber: 3, cells: ['p2', '2026-12-28', 'Brand New Walmart Post', 'Facebook, TikTok', 'Carousel', 'Birdie Nest Cart', 'Which color?', 'Post on Page', 'Draft', 'Robin', 'Robin', '', '', 'Real Life & Reinvention', 'Walmart Creator', 'Sample Lounge Set', '2026-12-27', '', '## Caption\n#WalmartPartner #WalmartCreator\nPick your color!\n#alilbirdietoldme\n\n## First comment\nLink here'] },
        { rowNumber: 4, cells: ['', '', '', ''] }, // blank row -> skipped
        { rowNumber: 5, cells: ['', '2026-12-30', 'Row Missing ID'] }, // missing ID -> skipped
        { rowNumber: 6, cells: ['p2', '2026-12-29', 'Duplicate P2'] } // duplicate ID -> skipped
      ]
    };

    const plan = SI.planImport(state, payload);
    assert.equal(JSON.stringify(state), beforeStr, 'planImport must NOT mutate appState');
    assert.equal(plan.newItems.length, 1);
    assert.equal(plan.changedItems.length, 1);
    assert.equal(plan.unchangedItems.length, 0);
    assert.equal(plan.skippedItems.length, 3);
    assert.ok(plan.changedItems[0].changedFields.includes('Title'));
    assert.ok(plan.changedItems[0].changedFields.includes('Status'));
    console.log('PASS 1: Preview accurately classifies new/changed/skipped without mutating state');
  }

  // TEST 2: Sheet wins for planning fields, NEVER touches app-only fields (metrics, attachments, productLink, hashtags)
  {
    const { S, SI } = createHarness();
    const state = S.loadState();
    state.posts.push({
      id: 'p10',
      sheetId: 'p10',
      isSample: false,
      date: '2026-12-21',
      title: 'Old Title',
      platform: 'TikTok',
      status: 'Idea',
      caption: 'My draft app caption',
      metrics: { views: 9800, saves: 142, earnings: 45.25 },
      attachments: [{ id: 'att_keep', name: 'final.mp4', source: 'supabase', storagePath: 'u/p10/final.mp4' }],
      productLink: 'https://example.test/affiliate-10',
      hashtags: '#alilbirdietoldme #walmartpartner',
      createdAt: '2026-12-19T00:00:00.000Z'
    });
    S.saveState(state, { skipSync: true });

    const payload = {
      headers: SAMPLE_HEADERS,
      fetchedAt: '2026-12-25T20:00:00.000Z',
      rows: [
        { rowNumber: 2, cells: ['p10', '2026-12-26', 'New Sheet Title', 'Facebook, TikTok', 'Carousel', 'Birdie Nest Cart', 'Hook!', 'Sheet notes', 'Ready', 'Robin', 'Robin', 'https://example.test/live', 'Full script', 'Real Life & Reinvention', 'Walmart Creator', 'Slippers', '2026-12-25', 'Yes', ''] }
      ]
    };

    const plan = SI.planImport(state, payload);
    const res = SI.applyImportPlan(state, plan, { skipSync: true });
    assert.equal(res.ok, true);
    assert.equal(res.updated, 1);

    const p10 = state.posts.find((p) => p.id === 'p10');
    assert.equal(p10.title, 'New Sheet Title');
    assert.equal(p10.status, 'Ready');
    assert.deepEqual(Array.from(p10.platforms), ['Facebook', 'TikTok']);
    assert.equal(p10.postTypeId, 'walmart-creator');
    assert.equal(p10.caption, 'My draft app caption', 'Empty Sheet Posting pack must not wipe existing app caption');
    assert.deepEqual(JSON.parse(JSON.stringify(p10.metrics)), { views: 9800, saves: 142, earnings: 45.25 }, 'Results metrics must stay untouched');
    assert.equal(p10.attachments.length, 1);
    assert.equal(p10.attachments[0].id, 'att_keep', 'Attachments must stay untouched');
    assert.equal(p10.productLink, 'https://example.test/affiliate-10', 'Local productLink must stay untouched');
    assert.equal(p10.hashtags, '#alilbirdietoldme #walmartpartner', 'Local hashtags must stay untouched');
    assert.equal(p10.createdAt, '2026-12-19T00:00:00.000Z');
    console.log('PASS 2: Sheet wins planning fields while app-only fields stay untouched');
  }

  // TEST 3: Posting Pack parser keeps #WalmartPartner #WalmartCreator at start of caption
  {
    const { S, SI } = createHarness();
    const state = S.loadState();
    const packText = [
      '## Caption',
      '#WalmartPartner #WalmartCreator',
      'Blue, khaki or pink? Wide-leg set with pockets.',
      '#alilbirdietoldme',
      '',
      '## First comment',
      'Link here -> https://example.test/set',
      '',
      '## Pinterest title',
      'Wide Leg Travel Set',
      '',
      '## Alt text',
      'Three travel outfit sets displayed side by side.'
    ].join('\n');

    const plan = SI.planImport(state, {
      headers: SAMPLE_HEADERS,
      rows: [{ rowNumber: 2, cells: ['p40', '2026-12-28', 'Vacation mode!', 'Facebook, TikTok', 'Carousel', 'Birdie Nest Cart', 'Hook', 'Notes', 'Ready', 'Robin', 'Robin', '', '', 'Real Life & Reinvention', 'Walmart Creator', 'Wide-leg set', '', '', packText] }]
    });
    const res = SI.applyImportPlan(state, plan, { skipSync: true });
    assert.equal(res.ok, true);
    const p40 = state.posts.find((p) => p.id === 'p40');
    assert.ok(p40.caption.startsWith('#WalmartPartner #WalmartCreator'), 'Walmart disclosures must remain at start of caption');
    assert.equal(p40.pinnedComment, 'Link here -> https://example.test/set');
    assert.equal(p40.pinterestTitle, 'Wide Leg Travel Set');
    assert.equal(p40.altText, 'Three travel outfit sets displayed side by side.');
    console.log('PASS 3: Posting Pack sections parsed cleanly with disclosures intact');
  }

  // TEST 4: Missing-from-Sheet row is flagged (NEVER auto-deleted), local-only post untouched, flag clears if row returns
  {
    const { S, SI } = createHarness();
    const state = S.loadState();
    state.posts.push({ id: 'p1', sheetId: 'p1', title: 'Still in Sheet', status: 'Ready', isSample: false });
    state.posts.push({ id: 'p2', sheetId: 'p2', title: 'Removed from Sheet', status: 'Draft', isSample: false, metrics: { views: 320 } });
    state.posts.push({ id: 'local_1', title: 'Local Only Post', status: 'Idea', isSample: false });
    S.saveState(state, { skipSync: true });

    // Import with only p1 (p2 missing!)
    const plan1 = SI.planImport(state, {
      headers: SAMPLE_HEADERS,
      rows: [{ rowNumber: 2, cells: ['p1', '2026-12-21', 'Still in Sheet', 'TikTok', '', '', '', '', 'Ready', '', '', '', '', '', 'Regular', '', '', '', ''] }]
    });
    assert.equal(plan1.missingFromSheet.length, 1);
    assert.equal(plan1.missingFromSheet[0].id, 'p2');

    const res1 = SI.applyImportPlan(state, plan1, { skipSync: true });
    assert.equal(res1.ok, true);
    assert.equal(state.posts.length, 3, 'Missing Sheet row must NEVER be auto-deleted');
    const p2 = state.posts.find((p) => p.id === 'p2');
    assert.equal(p2.missingFromSheet, true, 'Missing Sheet row must be flagged');
    assert.deepEqual(JSON.parse(JSON.stringify(p2.metrics)), { views: 320 });
    assert.equal(state.posts.find((p) => p.id === 'local_1').missingFromSheet, undefined, 'Local-only post must not be flagged');

    // Now p2 reappears in the Sheet -> flag clears!
    const plan2 = SI.planImport(state, {
      headers: SAMPLE_HEADERS,
      rows: [
        { rowNumber: 2, cells: ['p1', '2026-12-21', 'Still in Sheet', 'TikTok', '', '', '', '', 'Ready', '', '', '', '', '', 'Regular', '', '', '', ''] },
        { rowNumber: 3, cells: ['p2', '2026-12-29', 'Removed from Sheet', 'TikTok', '', '', '', '', 'Draft', '', '', '', '', '', 'Regular', '', '', '', ''] }
      ]
    });
    assert.equal(plan2.missingFromSheet.length, 0);
    assert.equal(plan2.changedItems.length, 1);
    const res2 = SI.applyImportPlan(state, plan2, { skipSync: true });
    assert.equal(res2.ok, true);
    assert.equal(state.posts.find((p) => p.id === 'p2').missingFromSheet, false, 'Flag should clear when row returns');
    console.log('PASS 4: Missing rows flagged without deleting, local posts untouched, flag clears on return');
  }

  // TEST 5: Storage quota failure aborts import before mutating appState
  {
    const harness = createHarness();
    const { S, SI } = harness;
    const state = S.loadState();
    state.posts.push({ id: 'p1', sheetId: 'p1', title: 'Existing Real Post', notes: 'x'.repeat(2000), isSample: false });
    S.saveState(state, { skipSync: true });

    const currentSize = Array.from(harness.ls.entries()).reduce((n, [k, v]) => n + k.length + v.length, 0);
    harness.setMaxStorageBytes(currentSize + 200);

    const plan = SI.planImport(state, {
      headers: SAMPLE_HEADERS,
      rows: [
        { rowNumber: 2, cells: ['p1', '2026-12-21', 'Changed Title', 'TikTok', '', '', '', '', 'Ready', '', '', '', '', '', 'Regular', '', '', '', ''] },
        { rowNumber: 3, cells: ['p2', '2026-12-22', 'New Post', 'TikTok', '', '', '', '', 'Idea', '', '', '', '', '', 'Regular', '', '', '', ''] }
      ]
    });

    const res = SI.applyImportPlan(state, plan, { skipSync: true });
    assert.equal(res.ok, false, 'Import must abort when pre-import safety backup cannot be saved');
    assert.equal(res.snapshotFailed, true);
    assert.equal(state.posts.length, 1, 'State must stay untouched on quota failure');
    assert.equal(state.posts[0].title, 'Existing Real Post');
    console.log('PASS 5: Storage quota failure aborts Sheet import cleanly without mutating state');
  }

  // TEST 6: Security checks on sheet-import and birdie-ai Edge Functions
  {
    assert.match(sheetFnSrc, /ALLOWED_USER_ID/, 'sheet-import must enforce ALLOWED_USER_ID');
    assert.match(sheetFnSrc, /auth\/spreadsheets\.readonly/, 'sheet-import must request readonly scope only');
    assert.doesNotMatch(sheetFnSrc, /auth\/spreadsheets(?!\.readonly)/, 'sheet-import must NOT request write scope');
    assert.match(sheetFnSrc, /status:\s*403/, 'sheet-import must reject non-owner logins with 403');
    assert.match(birdieFnSrc, /ALLOWED_USER_ID/, 'birdie-ai must also enforce ALLOWED_USER_ID');
    assert.match(birdieFnSrc, /status:\s*403/, 'birdie-ai must reject non-owner logins with 403');
    assert.doesNotMatch(birdieFnSrc, /if\s*\(!supabaseUrl\)\s*return\s*\{\s*ok:\s*true\s*\}/, 'birdie-ai must fail closed when SUPABASE_URL is missing');
    console.log('PASS 6: Both Edge Functions enforce exact ALLOWED_USER_ID, fail closed, and sheet-import is read-only');
  }

  console.log('\nALL 6 SHEET IMPORT TESTS PASSED!');
}

runTests();
