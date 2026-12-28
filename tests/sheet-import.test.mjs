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

  // TEST 7: Stale preview Repro A — metrics & attachments synced while preview is open stay intact on Apply
  {
    const { S, SI } = createHarness();
    const state = S.loadState();
    state.posts.push({ id: 'p43', sheetId: 'p43', title: 'Old Title', status: 'Draft', isSample: false, attachments: [] });
    S.saveState(state, { skipSync: true });

    const payload = {
      headers: SAMPLE_HEADERS,
      rows: [{ rowNumber: 2, cells: ['p43', '2026-12-30', 'Updated Sheet Title', 'TikTok', 'Reel', '', 'Hook', 'Notes', 'Ready', 'Robin', 'Robin', '', 'Script', 'AI for Everyday Life', 'Regular', '', '', '', ''] }]
    };

    const plan = SI.planImport(state, payload);
    assert.equal(plan.ok, true);

    // While preview is open, another device syncs metrics & an attachment onto p43
    state.posts[0].metrics = { views: 4200, earnings: 18.5 };
    state.posts[0].attachments = [{ id: 'att_new', name: 'final.mp4', source: 'link', url: 'https://example.test/final' }];

    const res = SI.applyImportPlan(state, plan, { skipSync: true });
    assert.equal(res.ok, true);
    assert.equal(state.posts[0].title, 'Updated Sheet Title');
    assert.deepEqual(JSON.parse(JSON.stringify(state.posts[0].metrics)), { views: 4200, earnings: 18.5 }, 'Newly synced metrics must survive Apply');
    assert.equal(state.posts[0].attachments.length, 1);
    assert.equal(state.posts[0].attachments[0].id, 'att_new', 'Newly synced attachment must survive Apply');
    console.log('PASS 7: Stale preview Repro A preserves metrics & attachments synced while preview was open');
  }

  // TEST 8: Stale preview Repro B — another device imports while preview is open -> returns stale + freshPlan (no duplicates!)
  {
    const { S, SI } = createHarness();
    const state = S.loadState();
    S.saveState(state, { skipSync: true });

    const payload = {
      headers: SAMPLE_HEADERS,
      rows: [
        { rowNumber: 2, cells: ['p1', '2026-12-21', 'Post One', 'TikTok', 'Reel', '', '', '', 'Ready', '', '', '', '', '', 'Regular', '', '', '', ''] },
        { rowNumber: 3, cells: ['p2', '2026-12-22', 'Post Two', 'TikTok', 'Reel', '', '', '', 'Draft', '', '', '', '', '', 'Regular', '', '', '', ''] }
      ]
    };

    const plan = SI.planImport(state, payload);
    assert.equal(plan.ok, true);
    assert.equal(plan.newItems.length, 2);

    // While preview is open, another device imports p1 & p2 and syncs them into state
    state.posts.push(
      { id: 'p1', sheetId: 'p1', title: 'Post One', date: '2026-12-21', platform: 'TikTok', platformRaw: 'TikTok', format: 'Reel', status: 'Ready', postTypeId: 'regular', postTypeLabel: 'Regular', isSample: false },
      { id: 'p2', sheetId: 'p2', title: 'Post Two', date: '2026-12-22', platform: 'TikTok', platformRaw: 'TikTok', format: 'Reel', status: 'Draft', postTypeId: 'regular', postTypeLabel: 'Regular', isSample: false }
    );

    const res = SI.applyImportPlan(state, plan, { skipSync: true });
    assert.equal(res.ok, false, 'Stale preview must not blindly apply');
    assert.equal(res.stale, true);
    assert.ok(res.freshPlan && res.freshPlan.ok);
    assert.equal(res.freshPlan.newItems.length, 0, 'Refreshed plan should recognize p1 & p2 already exist');
    assert.equal(state.posts.length, 2, 'Must NOT duplicate posts when another device synced first');
    console.log('PASS 8: Stale preview Repro B detects concurrent import, returns refreshed preview, prevents duplicates');
  }

  // TEST 9: Missing/renamed column headers and empty Sheet responses stop cleanly (no positional fallback!)
  {
    const { S, SI } = createHarness();
    const state = S.loadState();
    state.posts.push({ id: 'p43', sheetId: 'p43', title: 'Keep Script', script: 'Real script', isSample: false });

    // 9a: Rename "Script" header -> must stop with error (must NOT overwrite script with "")
    const renamedHeaders = SAMPLE_HEADERS.map((h) => (h === 'Script' ? 'Script Copy' : h));
    const badHeaderPlan = SI.planImport(state, {
      headers: renamedHeaders,
      rows: [{ rowNumber: 2, cells: ['p43', '2026-12-30', 'Keep Script', 'TikTok', 'Reel', '', '', '', 'Ready', '', '', '', 'Moved script', '', 'Regular', '', '', '', ''] }]
    });
    assert.equal(badHeaderPlan.ok, false);
    assert.deepEqual(Array.from(badHeaderPlan.missingHeaders), ['Script']);
    assert.match(badHeaderPlan.error, /Script/);

    // 9b: Reorder columns while keeping exact header names -> reads by header name cleanly
    const reorderedHeaders = SAMPLE_HEADERS.slice().reverse();
    const origCells = ['p43', '2026-12-30', 'Keep Script', 'TikTok', 'Reel', '', '', '', 'Ready', '', '', '', 'Reordered script!', '', 'Regular', '', '', '', ''];
    const reorderedPlan = SI.planImport(state, {
      headers: reorderedHeaders,
      rows: [{ rowNumber: 2, cells: origCells.slice().reverse() }]
    });
    assert.equal(reorderedPlan.ok, true);
    assert.equal(reorderedPlan.changedItems[0].post.script, 'Reordered script!');

    // 9c: Empty rows response -> must stop instead of flagging all posts missing
    const emptyPlan = SI.planImport(state, { headers: SAMPLE_HEADERS, rows: [] });
    assert.equal(emptyPlan.ok, false);
    assert.match(emptyPlan.error, /0 rows/i);
    console.log('PASS 9: Missing headers & empty Sheet responses stop safely; reordered valid headers map cleanly');
  }

  // TEST 10: Preview includes App value -> Sheet value diffs for Date, Status, and Caption
  {
    const { S, SI } = createHarness();
    const state = S.loadState();
    state.posts.push({
      id: 'p20',
      sheetId: 'p20',
      title: 'Test Diffs',
      date: '2026-12-20',
      status: 'Idea',
      caption: 'Old App Caption',
      isSample: false
    });

    const plan = SI.planImport(state, {
      headers: SAMPLE_HEADERS,
      rows: [{ rowNumber: 2, cells: ['p20', '2026-12-28', 'Test Diffs', 'TikTok', '', '', '', '', 'Ready', '', '', '', '', '', 'Regular', '', '', '', '## Caption\nNew Sheet Caption'] }]
    });
    assert.equal(plan.ok, true);
    const diffs = JSON.parse(JSON.stringify(plan.changedItems[0].fieldDiffs));
    assert.deepEqual(diffs, [
      { field: 'date', label: 'Date', before: '2026-12-20', after: '2026-12-28' },
      { field: 'status', label: 'Status', before: 'Idea', after: 'Ready' },
      { field: 'caption', label: 'Caption', before: 'Old App Caption', after: 'New Sheet Caption' }
    ]);
    console.log('PASS 10: Preview exposes App -> Sheet diffs for Date, Status, and Caption');
  }

  // TEST 11: Post deleted in app (tombstoned) but still in Sheet is labeled Deleted in app & unchecked by default
  {
    const { S, SI } = createHarness();
    const state = S.loadState();
    state.posts.push({ id: 'p1', sheetId: 'p1', title: 'Stay', isSample: false });
    state.posts.push({ id: 'p9', sheetId: 'p9', title: 'Deleted By Ana', isSample: false });
    S.saveState(state, { skipSync: true });

    // Ana deletes p9 in the app -> tombstone recorded in meta.deletedItems.posts.p9
    state.posts = state.posts.filter((p) => p.id !== 'p9');
    S.saveState(state, { skipSync: true });
    assert.ok(state.meta.deletedItems.posts.p9);

    const payload = {
      headers: SAMPLE_HEADERS,
      rows: [
        { rowNumber: 2, cells: ['p1', '2026-12-21', 'Stay', 'TikTok', '', '', '', '', 'Ready', '', '', '', '', '', 'Regular', '', '', '', ''] },
        { rowNumber: 3, cells: ['p9', '2026-12-29', 'Deleted By Ana', 'TikTok', '', '', '', '', 'Idea', '', '', '', '', '', 'Regular', '', '', '', ''] }
      ]
    };

    const plan = SI.planImport(state, payload);
    assert.equal(plan.ok, true);
    assert.equal(plan.newItems.length, 0, 'Deleted-in-app post must NOT appear as New');
    assert.equal(plan.deletedInAppItems.length, 1);
    assert.equal(plan.deletedInAppItems[0].id, 'p9');

    // Apply without checking p9 -> p9 stays deleted!
    const resKeepDeleted = SI.applyImportPlan(state, plan, { skipSync: true, restoreDeletedIds: [] });
    assert.equal(resKeepDeleted.ok, true);
    assert.equal(resKeepDeleted.restored, 0);
    assert.equal(state.posts.some((p) => p.id === 'p9'), false, 'Unchecked Deleted-in-app post must stay deleted');

    // Apply WITH p9 checked -> p9 comes back and tombstone is cleared!
    const plan2 = SI.planImport(state, payload);
    const resRestore = SI.applyImportPlan(state, plan2, { skipSync: true, restoreDeletedIds: ['p9'] });
    assert.equal(resRestore.ok, true);
    assert.equal(resRestore.restored, 1);
    assert.equal(state.posts.some((p) => p.id === 'p9'), true, 'Checked Deleted-in-app post should restore');
    assert.equal(Boolean(state.meta.deletedItems.posts && state.meta.deletedItems.posts.p9), false, 'Tombstone should clear on explicit restore');
    console.log('PASS 11: Deleted-in-app post stays unchecked by default and only restores when checked');
  }

  // TEST 12: Caption notes update surfaces in fieldDiffs, stamps updatedAt, and beats older cloud copies during merge
  {
    const { S, SI } = createHarness();
    const state = S.loadState();
    state.posts.push({
      id: 'p39',
      sheetId: 'p39',
      isSample: false,
      date: '2026-12-29',
      title: 'Which pair? Fluffy bootie slippers',
      platform: 'Facebook',
      platformRaw: 'Facebook, TikTok',
      status: 'Draft',
      notes: 'Old Dec 24 note before plan changed.',
      updatedAt: '2026-12-24T12:00:00.000Z'
    });
    S.saveState(state, { skipSync: true, preserveTimestamp: true });

    const olderCloudCopy = JSON.parse(JSON.stringify(state));

    const packText = [
      '## Pinterest title',
      'Fluffy Bootie Slippers for Women',
      '',
      '## Pinterest description',
      '#WalmartPartner #WalmartCreator Cozy bootie slippers.',
      '',
      '## Pinterest alt text',
      'Shopping cart collage with fluffy bootie slippers.',
      '',
      '## Pinterest tag topics',
      'Slippers, House shoes, Cozy winter',
      '',
      '## Caption (Facebook, TikTok)',
      '#WalmartPartner #WalmartCreator',
      'Black, chestnut or pink? Fluffy collar.'
    ].join('\n');

    const payload = {
      headers: SAMPLE_HEADERS,
      fetchedAt: '2026-12-27T06:00:00.000Z',
      rows: [
        {
          rowNumber: 40,
          cells: [
            'p39', '2026-12-29', 'Which pair? Fluffy bootie slippers', 'Pinterest, Facebook, TikTok',
            'Carousel', 'Birdie Nest Cart', 'Black, chestnut or pink?',
            'PLAN CHANGED Dec 27: Pinterest goes first.', 'Draft', 'Claude', 'Claude', '', '',
            'Real Life & Reinvention', 'Walmart Creator', 'Bootie slippers', '', '', packText
          ]
        }
      ]
    };

    const plan = SI.planImport(state, payload);
    assert.equal(plan.ok, true);
    assert.equal(plan.changedItems.length, 1);
    const notesDiff = plan.changedItems[0].fieldDiffs.find((d) => d.field === 'notes');
    assert.ok(notesDiff, 'Preview fieldDiffs must include Caption notes');
    assert.equal(notesDiff.before, 'Old Dec 24 note before plan changed.');
    assert.equal(notesDiff.after, 'PLAN CHANGED Dec 27: Pinterest goes first.');

    const res = SI.applyImportPlan(state, plan, { skipSync: true });
    assert.equal(res.ok, true);
    const updated = state.posts.find((p) => p.id === 'p39');
    assert.equal(updated.notes, 'PLAN CHANGED Dec 27: Pinterest goes first.');
    assert.ok(updated.caption.includes('Black, chestnut or pink?'), 'Caption (Facebook, TikTok) section must populate caption');
    assert.equal(updated.altText, 'Shopping cart collage with fluffy bootie slippers.', 'Pinterest alt text must populate altText');
    assert.equal(updated.seoKeywords, 'Slippers, House shoes, Cozy winter', 'Pinterest tag topics must populate seoKeywords');
    assert.ok(Date.parse(updated.updatedAt) > Date.parse('2026-12-24T12:00:00.000Z'), 'applyImportPlan must stamp fresh updatedAt');

    // Merge against older cloud snapshot -> newly imported notes MUST win!
    const merged = S.mergeStates(state, olderCloudCopy);
    const mergedP39 = merged.state.posts.find((p) => p.id === 'p39');
    assert.equal(mergedP39.notes, 'PLAN CHANGED Dec 27: Pinterest goes first.', 'Freshly imported Sheet notes must win over older cloud copy');
    console.log('PASS 12: Caption notes diff, Caption (Facebook, TikTok) / Pinterest alt text parsing, and cloud-merge timestamp win verified');
  }

  // TEST 13: applyImportPlan({ newOnly: true }) adds ONLY new rows, leaves changed/missing/deleted untouched, and is idempotent
  {
    const { S, SI } = createHarness();
    const state = S.loadState();
    state.posts = [
      {
        id: 'p10',
        sheetId: 'p10',
        title: 'Original Local Title',
        date: '2026-12-28',
        platform: 'Pinterest',
        platformRaw: 'Pinterest',
        status: 'Draft',
        notes: 'Keep local notes untouched',
        postTypeId: 'regular',
        isSample: false
      },
      {
        id: 'p11',
        sheetId: 'p11',
        title: 'Removed From Sheet Locally',
        date: '2026-12-29',
        platform: 'TikTok',
        platformRaw: 'TikTok',
        status: 'Ready',
        postTypeId: 'regular',
        isSample: false
      }
    ];
    state.meta.deletedItems = {
      posts: { p12: '2026-12-26T10:00:00.000Z' }
    };
    S.saveState(state, { skipSync: true });

    const payload = {
      headers: SAMPLE_HEADERS,
      rows: [
        // p10 changed in Sheet
        { rowNumber: 2, cells: ['p10', '2026-12-28', 'Edited In Sheet Title', 'Pinterest', 'Pin', '', '', 'Changed sheet notes', 'Ready', '', '', '', '', '', 'Regular', '', '', '', ''] },
        // p12 deleted in app -> must stay deleted and NOT count as new
        { rowNumber: 3, cells: ['p12', '2026-12-30', 'Deleted In App Post', 'Pinterest', 'Pin', '', '', '', 'Draft', '', '', '', '', '', 'Regular', '', '', '', ''] },
        // p48, p49 new rows
        { rowNumber: 4, cells: ['p48', '2026-12-31', 'Brand New Pin 48', 'Pinterest', 'Pin', '', '', '', 'Ready', '', '', '', '', '', 'Regular', '', '', '', ''] },
        { rowNumber: 5, cells: ['p49', '2027-01-01', 'Brand New Pin 49', 'Pinterest', 'Pin', '', '', '', 'Ready', '', '', '', '', '', 'Regular', '', '', '', ''] }
      ]
    };

    const plan = SI.planImport(state, payload);
    assert.equal(plan.ok, true);
    assert.equal(plan.newItems.length, 2);
    assert.equal(plan.changedItems.length, 1);
    assert.equal(plan.deletedInAppItems.length, 1);
    assert.equal(plan.missingFromSheet.length, 1);

    const res1 = SI.applyImportPlan(state, plan, { newOnly: true, skipSync: true });
    assert.equal(res1.ok, true);
    assert.equal(res1.added, 2);
    assert.equal(res1.updated, 0);
    assert.equal(res1.restored, 0);
    assert.equal(res1.flaggedMissing, 0);

    // Existing posts untouched
    const p10 = state.posts.find((p) => p.id === 'p10');
    assert.equal(p10.title, 'Original Local Title', 'newOnly must NOT overwrite existing changed post');
    assert.equal(p10.notes, 'Keep local notes untouched');
    const p11 = state.posts.find((p) => p.id === 'p11');
    assert.ok(!p11.missingFromSheet, 'newOnly must NOT flag existing posts missingFromSheet');
    assert.ok(!state.posts.some((p) => p.id === 'p12'), 'newOnly must NOT restore deleted post');
    assert.ok(state.meta.deletedItems.posts.p12, 'Deleted tombstone must remain intact');

    // New posts appended
    assert.ok(state.posts.some((p) => p.id === 'p48'));
    assert.ok(state.posts.some((p) => p.id === 'p49'));
    assert.equal(state.posts.length, 4);

    // Second immediate call with SAME plan must be a clean no-op (zero duplicates!)
    const res2 = SI.applyImportPlan(state, plan, { newOnly: true, skipSync: true });
    assert.equal(res2.ok, true);
    assert.equal(res2.added, 0);
    assert.equal(state.posts.length, 4, 'Second newOnly apply with same plan must NOT duplicate posts');
    console.log('PASS 13: applyImportPlan({ newOnly: true }) appends only new rows, leaves changed/missing/deleted untouched, and prevents duplicates');
  }

  // TEST 14: Posted wins — manual import never flips Posted back to Ready or erases the live link
  {
    const { S, SI } = createHarness();
    const state = S.loadState();
    const row = (id, status, link) => ({
      rowNumber: 2,
      cells: [id, '2026-12-28', 'Cozy slippers pin', 'Pinterest', 'Pin', '', 'Hook', 'Notes', status, 'Robin', 'Ana', link, '', '', 'Regular', '', '', '', '']
    });
    state.posts.push({
      id: 'p48', sheetId: 'p48', isSample: false, date: '2026-12-28', title: 'Cozy slippers pin',
      platform: 'Pinterest', platformRaw: 'Pinterest', format: 'Pin', hook: 'Hook', notes: 'Notes',
      status: 'Posted', postedLink: 'https://example.test/pin/demo48', scriptBy: 'Robin', editBy: 'Ana',
      postTypeId: 'regular', postTypeLabel: 'Regular', editBrief: { updatedAt: '2026-12-27T10:00:00.000Z', notes: 'keep me' }
    });
    state.posts.push({
      id: 'p49', sheetId: 'p49', isSample: false, date: '2026-12-28', title: 'Old title',
      platform: 'Pinterest', status: 'Posted', postedLink: 'https://example.test/pin/demo49'
    });
    state.posts.push({ id: 'p50', sheetId: 'p50', isSample: false, date: '2026-12-28', title: 'Cozy slippers pin', status: 'Draft' });
    S.saveState(state, { skipSync: true });

    const payload = {
      headers: SAMPLE_HEADERS,
      rows: [
        row('p48', 'Ready', ''), // Sheet is behind: still Ready, no link
        { ...row('p49', 'Ready', ''), rowNumber: 3, cells: row('p49', 'Ready', '').cells.map((c, i) => (i === 2 ? 'New Sheet title' : c)) },
        { ...row('p50', 'Ready', ''), rowNumber: 4 }
      ]
    };

    const plan = SI.planImport(state, payload);
    assert.equal(plan.changedItems.some((i) => i.id === 'p48'), false, 'Posted post with an older Sheet status must not be listed as changed');
    const p49Item = plan.changedItems.find((i) => i.id === 'p49');
    assert.ok(p49Item, 'p49 still gets its other Sheet updates');
    assert.equal(p49Item.changedFields.includes('Status'), false, 'Status must not be offered for a Posted post');
    assert.equal(p49Item.changedFields.includes('Posted link'), false, 'Blank Sheet link must not be offered over a live link');

    const res = SI.applyImportPlan(state, plan, { skipSync: true });
    assert.equal(res.ok, true);
    const p48 = state.posts.find((p) => p.id === 'p48');
    const p49 = state.posts.find((p) => p.id === 'p49');
    const p50 = state.posts.find((p) => p.id === 'p50');
    assert.equal(p48.status, 'Posted', 'p48 must stay Posted');
    assert.equal(p48.postedLink, 'https://example.test/pin/demo48', 'p48 live link must survive');
    assert.equal(p48.editBrief.notes, 'keep me');
    assert.equal(p49.status, 'Posted', 'p49 must stay Posted');
    assert.equal(p49.postedLink, 'https://example.test/pin/demo49', 'p49 live link must survive');
    assert.equal(p49.title, 'New Sheet title', 'Other Sheet planning updates still apply');
    assert.equal(p50.status, 'Ready', 'Non-posted posts still take the Sheet status');

    // Re-import is a no-op (nothing flips on the second pass either).
    const plan2 = SI.planImport(state, payload);
    assert.equal(plan2.changedItems.length, 0, 'Second import must find nothing to change');

    // A real, non-blank Sheet link is still allowed through on a Posted post.
    const plan3 = SI.planImport(state, { headers: SAMPLE_HEADERS, rows: [row('p48', 'Ready', 'https://example.test/pin/demo48-new'), { ...row('p49', 'Ready', ''), rowNumber: 3, cells: row('p49', 'Ready', '').cells.map((c, i) => (i === 2 ? 'New Sheet title' : c)) }, { ...row('p50', 'Ready', ''), rowNumber: 4 }] });
    SI.applyImportPlan(state, plan3, { skipSync: true });
    const p48b = state.posts.find((p) => p.id === 'p48');
    assert.equal(p48b.status, 'Posted');
    assert.equal(p48b.postedLink, 'https://example.test/pin/demo48-new');
    console.log('PASS 14: Posted wins — import keeps Posted status and live link; other Sheet updates still apply');
  }

  console.log('\nALL 14 SHEET IMPORT TESTS PASSED!');

}

runTests();
