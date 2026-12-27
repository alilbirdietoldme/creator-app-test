/**
 * Edit a Video verification suite (zero external dependencies).
 * Run with: node tests/edit-video.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');
const storageSrc = fs.readFileSync(path.join(REPO, 'js/storage.js'), 'utf8');
const syncSrc = fs.readFileSync(path.join(REPO, 'js/sync.js'), 'utf8');
const sheetImportSrc = fs.readFileSync(path.join(REPO, 'js/sheet-import.js'), 'utf8');
const editVideoSrc = fs.readFileSync(path.join(REPO, 'js/edit-video.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');
const stylesCss = fs.readFileSync(path.join(REPO, 'css/styles.css'), 'utf8');

const SAMPLE_HEADERS = [
  'ID', 'Date', 'Title', 'Platform', 'Format', 'Series', 'Hook', 'Caption notes',
  'Status', 'Script by', 'Edit by', 'Posted link', 'Script', 'Pillar',
  'Post type', 'Product / brand', 'Due date', 'Checklist done', 'Posting pack'
];

function createDevice(name, cloudStore) {
  const ls = new Map();
  let isOnline = true;

  const localStorage = {
    getItem: (k) => (ls.has(k) ? ls.get(k) : null),
    setItem: (k, v) => { ls.set(k, String(v)); },
    removeItem: (k) => { ls.delete(k); }
  };

  const fetch = async (url, fetchOpts = {}) => {
    const method = (fetchOpts.method || 'GET').toUpperCase();
    if (url.includes('/rest/v1/creator_sync')) {
      if (method === 'GET') {
        const rows = cloudStore.row ? [structuredClone(cloudStore.row)] : [];
        return { ok: true, status: 200, text: async () => JSON.stringify(rows) };
      }
      if (method === 'POST') {
        const body = JSON.parse(fetchOpts.body);
        cloudStore.row = { data: structuredClone(body.data), updated_at: body.updated_at };
        cloudStore.writes += 1;
        return { ok: true, status: 201, text: async () => '' };
      }
    }
    throw new Error(`Unexpected fetch: ${method} ${url}`);
  };

  const windowObj = {
    localStorage,
    CreatorApp: { toast: () => {} },
    location: { hash: '', pathname: '/', search: '', href: 'https://example.test/' },
    history: { replaceState: () => {} },
    navigator: { get onLine() { return isOnline; } },
    setTimeout,
    clearTimeout,
    btoa: (s) => Buffer.from(s, 'utf8').toString('base64'),
    atob: (s) => Buffer.from(s, 'base64').toString('utf8'),
    addEventListener: () => {},
    fetch
  };
  windowObj.window = windowObj;

  const documentObj = {
    querySelector: () => null,
    getElementById: () => null,
    addEventListener: () => {},
    removeEventListener: () => {},
    createElement: () => ({ style: {}, click: () => {}, remove: () => {}, focus: () => {}, select: () => {} }),
    body: { appendChild: () => {} }
  };

  const ctx = vm.createContext({
    window: windowObj,
    document: documentObj,
    navigator: windowObj.navigator,
    fetch,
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
    btoa: windowObj.btoa,
    atob: windowObj.atob,
    encodeURIComponent,
    decodeURIComponent,
    setTimeout,
    clearTimeout
  });

  vm.runInContext(storageSrc, ctx, { filename: 'storage.js' });
  vm.runInContext(syncSrc, ctx, { filename: 'sync.js' });
  vm.runInContext(sheetImportSrc, ctx, { filename: 'sheet-import.js' });
  vm.runInContext(editVideoSrc, ctx, { filename: 'edit-video.js' });

  const configureSignedIn = () => {
    windowObj.CloudSync.saveConfig({
      url: 'https://demo.supabase.co',
      anonKey: 'sb_publishable_demo',
      session: {
        access_token: 'tok',
        refresh_token: 'ref',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id: 'user-1', email: 'ana@example.com' }
      },
      lastSyncedAt: null
    });
  };

  return {
    name,
    window: windowObj,
    S: windowObj.Storage,
    CS: windowObj.CloudSync,
    SI: windowObj.SheetImport,
    EV: windowObj.EditVideo,
    ls,
    configureSignedIn,
    setOnline: (v) => { isOnline = v; }
  };
}

const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

async function runTests() {
  // TEST 1: editBrief survives a two-device sync
  {
    const cloud = { row: null, writes: 0 };
    const phone = createDevice('phone', cloud);
    const laptop = createDevice('laptop', cloud);
    phone.configureSignedIn();
    laptop.configureSignedIn();

    const phoneState = phone.S.loadState();
    phoneState.posts.push({
      id: 'p1',
      sheetId: 'p1',
      title: 'Slippers Try-On',
      platform: 'TikTok',
      status: 'Filmed',
      caption: 'Cozy slippers!',
      editBrief: {
        about: 'Cozy winter slippers try-on',
        platform: 'TikTok',
        length: '30-60 sec',
        rawClipMode: 'chat',
        rawClipLink: '',
        styleId: 'birdie-finds',
        hook: 'These slippers sold out twice!',
        mustKeep: 'Close-up of the fuzzy lining',
        avoid: 'Dog barking at the end',
        productLink: 'https://example.test/slippers',
        blooper: true,
        captions: true,
        softMusic: false,
        anythingElse: ''
      }
    });
    phone.S.saveState(phoneState, { skipSync: true });
    assert.ok(phoneState.posts[0].editBrief.updatedAt, 'saveState should stamp editBrief.updatedAt');

    await phone.CS.syncNow(phoneState);

    const laptopState = laptop.S.loadState();
    await laptop.CS.syncNow(laptopState);

    const syncedPost = laptopState.posts.find((p) => p.id === 'p1');
    assert.ok(syncedPost && syncedPost.editBrief, 'Laptop should receive editBrief after sync');
    assert.equal(syncedPost.editBrief.styleId, 'birdie-finds');
    assert.equal(syncedPost.editBrief.mustKeep, 'Close-up of the fuzzy lining');
    assert.equal(syncedPost.editBrief.blooper, true);
    console.log('PASS 1: editBrief survives a two-device sync');
  }

  // TEST 2: Phone edits brief first, Laptop edits caption second -> BOTH survive
  {
    const cloud = { row: null, writes: 0 };
    const phone = createDevice('phone', cloud);
    const laptop = createDevice('laptop', cloud);
    phone.configureSignedIn();
    laptop.configureSignedIn();

    // Start in sync on both devices
    const laptopState = laptop.S.loadState();
    laptopState.posts.push({
      id: 'p2',
      title: 'Porch Chat',
      platform: 'TikTok',
      status: 'Filmed',
      caption: 'Original caption'
    });
    laptop.S.saveState(laptopState, { skipSync: true });
    await laptop.CS.syncNow(laptopState);

    const phoneState = phone.S.loadState();
    await phone.CS.syncNow(phoneState);

    // 11:00 - Phone goes offline and saves editBrief
    phone.setOnline(false);
    await tick();
    phoneState.posts.find((p) => p.id === 'p2').editBrief = {
      about: 'Porch story about slowing down',
      platform: 'TikTok',
      length: '60-90 sec',
      rawClipMode: 'chat',
      styleId: 'porch-talk',
      captions: true
    };
    phone.S.saveState(phoneState, { skipSync: true });

    // 12:00 - Laptop edits caption and syncs
    await tick();
    laptopState.posts.find((p) => p.id === 'p2').caption = 'Updated laptop caption at 12:00';
    laptop.S.saveState(laptopState, { skipSync: true });
    await laptop.CS.syncNow(laptopState);

    // Phone reconnects and syncs -> BOTH caption and editBrief must survive
    phone.setOnline(true);
    await phone.CS.syncNow(phoneState);
    await laptop.CS.syncNow(laptopState);

    const onPhone = phoneState.posts.find((p) => p.id === 'p2');
    const onLaptop = laptopState.posts.find((p) => p.id === 'p2');

    assert.equal(onPhone.caption, 'Updated laptop caption at 12:00');
    assert.equal(onPhone.editBrief.styleId, 'porch-talk');
    assert.equal(onPhone.editBrief.about, 'Porch story about slowing down');

    assert.equal(onLaptop.caption, 'Updated laptop caption at 12:00');
    assert.equal(onLaptop.editBrief.styleId, 'porch-talk');
    assert.equal(onLaptop.editBrief.about, 'Porch story about slowing down');
    console.log('PASS 2: Phone edits brief first, Laptop edits caption second -> both survive');
  }

  // TEST 3: Reverse order! Laptop edits caption first, Phone edits brief second -> BOTH survive
  {
    const cloud = { row: null, writes: 0 };
    const phone = createDevice('phone', cloud);
    const laptop = createDevice('laptop', cloud);
    phone.configureSignedIn();
    laptop.configureSignedIn();

    const laptopState = laptop.S.loadState();
    laptopState.posts.push({
      id: 'p3',
      title: 'Staff Meeting Update',
      platform: 'TikTok',
      status: 'Filmed',
      caption: 'Initial caption'
    });
    laptop.S.saveState(laptopState, { skipSync: true });
    await laptop.CS.syncNow(laptopState);

    const phoneState = phone.S.loadState();
    await phone.CS.syncNow(phoneState);

    // Phone goes offline before Laptop edits caption
    phone.setOnline(false);

    // 11:00 - Laptop edits caption and syncs
    await tick();
    laptopState.posts.find((p) => p.id === 'p3').caption = 'Laptop caption edited first';
    laptop.S.saveState(laptopState, { skipSync: true });
    await laptop.CS.syncNow(laptopState);

    // 12:00 - Phone edits ONLY editBrief (later timestamp)
    await tick();
    phoneState.posts.find((p) => p.id === 'p3').editBrief = {
      about: 'Quick girly catch-up',
      platform: 'TikTok',
      length: 'Under 30 sec',
      rawClipMode: 'chat',
      styleId: 'staff-meeting',
      blooper: true
    };
    phone.S.saveState(phoneState, { skipSync: true });

    // Phone reconnects and syncs -> BOTH caption and editBrief must survive
    phone.setOnline(true);
    await phone.CS.syncNow(phoneState);
    await laptop.CS.syncNow(laptopState);

    const onPhone = phoneState.posts.find((p) => p.id === 'p3');
    const onLaptop = laptopState.posts.find((p) => p.id === 'p3');

    assert.equal(onPhone.caption, 'Laptop caption edited first');
    assert.equal(onPhone.editBrief.styleId, 'staff-meeting');
    assert.equal(onPhone.editBrief.blooper, true);

    assert.equal(onLaptop.caption, 'Laptop caption edited first');
    assert.equal(onLaptop.editBrief.styleId, 'staff-meeting');
    assert.equal(onLaptop.editBrief.blooper, true);
    console.log('PASS 3: Laptop edits caption first, Phone edits brief second -> both survive');
  }

  // TEST 4: Explicit timestamps in mergeStates (11:00 brief vs 12:00 caption, and cleared brief stays cleared)
  {
    const cloud = { row: null, writes: 0 };
    const dev = createDevice('merge', cloud);

    // Phone saved brief at 11:00 (post updatedAt 11:00), Laptop edited caption at 12:00 (no brief)
    const phoneState = dev.S.createEmptyState();
    phoneState.posts.push({
      id: 'p4',
      title: 'Test Post',
      caption: 'Old caption',
      updatedAt: '2026-12-26T11:00:00.000Z',
      editBrief: {
        about: 'Phone brief at 11:00',
        styleId: 'staff-meeting',
        updatedAt: '2026-12-26T11:00:00.000Z'
      }
    });
    const laptopState = dev.S.createEmptyState();
    laptopState.posts.push({
      id: 'p4',
      title: 'Test Post',
      caption: 'New caption at 12:00',
      updatedAt: '2026-12-26T12:00:00.000Z'
    });

    const merged = dev.S.mergeStates(phoneState, laptopState);
    const p4 = merged.state.posts.find((p) => p.id === 'p4');
    assert.equal(p4.caption, 'New caption at 12:00', 'Newer caption wins');
    assert.equal(p4.editBrief.about, 'Phone brief at 11:00', 'Phone brief survives even when post winner is Laptop');

    // Now Laptop clears the brief at 12:30 -> Phone with stale 11:00 brief syncs -> stays cleared!
    const phoneWithOldBrief = dev.S.createEmptyState();
    phoneWithOldBrief.posts.push({
      id: 'p4',
      title: 'Test Post',
      caption: 'Even newer phone caption at 13:00',
      updatedAt: '2026-12-26T13:00:00.000Z',
      editBrief: {
        about: 'Old brief from 11:00',
        styleId: 'staff-meeting',
        updatedAt: '2026-12-26T11:00:00.000Z'
      }
    });
    const laptopWithClearedBrief = dev.S.createEmptyState();
    laptopWithClearedBrief.posts.push({
      id: 'p4',
      title: 'Test Post',
      caption: 'New caption at 12:00',
      updatedAt: '2026-12-26T12:00:00.000Z',
      editBrief: {
        cleared: true,
        updatedAt: '2026-12-26T12:30:00.000Z'
      }
    });

    const afterClear = dev.S.mergeStates(phoneWithOldBrief, laptopWithClearedBrief);
    const p4Cleared = afterClear.state.posts.find((p) => p.id === 'p4');
    assert.equal(p4Cleared.caption, 'Even newer phone caption at 13:00');
    assert.equal(dev.S.isEditBriefCleared(p4Cleared.editBrief), true, 'Cleared brief must stay cleared after sync');
    assert.equal(dev.EV.hasActiveBrief(p4Cleared), false, 'Cleared brief must not count as active');

    // And if Ana writes a brand-new brief at 14:00 (after 12:30 clear), the new brief wins!
    const phoneWithNewBrief = dev.S.createEmptyState();
    phoneWithNewBrief.posts.push({
      id: 'p4',
      title: 'Test Post',
      caption: 'Even newer phone caption at 13:00',
      updatedAt: '2026-12-26T13:00:00.000Z',
      editBrief: {
        about: 'Fresh brief at 14:00',
        styleId: 'birdie-finds',
        updatedAt: '2026-12-26T14:00:00.000Z'
      }
    });
    const afterReadd = dev.S.mergeStates(phoneWithNewBrief, laptopWithClearedBrief);
    const p4Readded = afterReadd.state.posts.find((p) => p.id === 'p4');
    assert.equal(dev.S.isEditBriefCleared(p4Readded.editBrief), false);
    assert.equal(p4Readded.editBrief.about, 'Fresh brief at 14:00');
    console.log('PASS 4: Cleared brief stays cleared across sync (and newer brief can replace an older clear)');
  }

  // TEST 5: Saving an open Posting Pack keeps the newest brief (never overwrites with stale draft)
  {
    const cloud = { row: null, writes: 0 };
    const dev = createDevice('modal-save', cloud);

    // Post when Posting Pack modal opened (stale draft has older brief)
    const staleDraftFromModal = {
      id: 'p5',
      title: 'Updated Title In Posting Pack',
      caption: 'Updated caption in Posting Pack',
      status: 'Filmed',
      editBrief: {
        about: 'OLD brief from before modal opened',
        styleId: 'staff-meeting',
        updatedAt: '2026-12-26T10:00:00.000Z'
      }
    };

    // Live post in appState was updated with a newer editBrief while Posting Pack was open
    const livePostInState = {
      id: 'p5',
      title: 'Original Title',
      caption: 'Original caption',
      status: 'Filmed',
      editBrief: {
        about: 'NEW brief edited via Edit a Video',
        styleId: 'porch-talk',
        captions: true,
        updatedAt: '2026-12-26T12:00:00.000Z'
      }
    };

    const saved = dev.S.mergePostSave(livePostInState, staleDraftFromModal);
    assert.equal(saved.title, 'Updated Title In Posting Pack');
    assert.equal(saved.caption, 'Updated caption in Posting Pack');
    assert.equal(saved.editBrief.about, 'NEW brief edited via Edit a Video');
    assert.equal(saved.editBrief.styleId, 'porch-talk');

    // Also when live post had its brief cleared while Posting Pack was open
    const liveCleared = Object.assign({}, livePostInState, {
      editBrief: { cleared: true, updatedAt: '2026-12-26T12:15:00.000Z' }
    });
    const savedAfterClear = dev.S.mergePostSave(liveCleared, staleDraftFromModal);
    assert.equal(dev.S.isEditBriefCleared(savedAfterClear.editBrief), true, 'Posting Pack Save must keep cleared brief state');
    console.log('PASS 5: Saving an open Posting Pack keeps the newest (or cleared) editBrief');
  }

  // TEST 6: Duplicating / repurposing a post starts with no editBrief
  {
    const cloud = { row: null, writes: 0 };
    const dev = createDevice('repurpose', cloud);

    const original = {
      id: 'p6',
      title: 'Cozy Cardigan',
      platform: 'TikTok',
      status: 'Filmed',
      hook: 'Wait until you see the pockets',
      editBrief: {
        about: 'Cardigan try-on',
        styleId: 'birdie-finds',
        updatedAt: '2026-12-26T12:00:00.000Z'
      }
    };

    const duplicated = dev.S.clonePostForRepurpose(original, {
      id: 'p6_copy',
      title: 'Cozy Cardigan (YouTube)',
      platform: 'YouTube',
      status: 'Idea'
    });

    assert.equal(duplicated.id, 'p6_copy');
    assert.equal(duplicated.platform, 'YouTube');
    assert.equal(duplicated.hook, 'Wait until you see the pockets');
    assert.equal('editBrief' in duplicated, false, 'Duplicated post must start with no editBrief');
    assert.equal(original.editBrief.styleId, 'birdie-finds', 'Original post keeps its editBrief untouched');
    console.log('PASS 6: Duplicated / repurposed post starts with no editBrief');
  }

  // TEST 7: editBrief survives a Google Sheet import (and Sheet import leaves status/columns intact)
  {
    const cloud = { row: null, writes: 0 };
    const dev = createDevice('sheet', cloud);
    const state = dev.S.loadState();
    state.posts.push({
      id: 'p10',
      sheetId: 'p10',
      isSample: false,
      date: '2026-12-26',
      title: 'Old Sheet Title',
      platform: 'TikTok',
      status: 'Filmed',
      hook: 'Old hook',
      productLink: 'https://example.test/item',
      editBrief: {
        about: 'Keep my brief safe during import',
        platform: 'TikTok',
        length: '30-60 sec',
        styleId: 'staff-meeting',
        blooper: true,
        updatedAt: '2026-12-26T11:30:00.000Z'
      }
    });
    dev.S.saveState(state, { skipSync: true });

    const payload = {
      headers: SAMPLE_HEADERS,
      fetchedAt: '2026-12-26T15:00:00.000Z',
      rows: [
        {
          rowNumber: 2,
          cells: [
            'p10', '2026-12-28', 'Updated Title From Sheet', 'TikTok', 'Reel', 'Staff Meeting',
            'New Hook From Sheet', 'Notes', 'Ready', 'Robin', 'Robin', '', 'Updated script text',
            'Real Life & Reinvention', 'Regular', '', '', '', ''
          ]
        }
      ]
    };

    const plan = dev.SI.planImport(state, payload);
    assert.equal(plan.ok, true);
    assert.equal(plan.changedItems.length, 1);
    assert.equal(plan.changedItems[0].changedFields.includes('editBrief'), false);

    const res = dev.SI.applyImportPlan(state, plan, { skipSync: true });
    assert.equal(res.ok, true);

    const p10 = state.posts.find((p) => p.id === 'p10');
    assert.equal(p10.title, 'Updated Title From Sheet');
    assert.equal(p10.status, 'Ready');
    assert.equal(p10.editBrief.about, 'Keep my brief safe during import', 'Sheet import must preserve editBrief');
    assert.equal(p10.editBrief.blooper, true);
    console.log('PASS 7: editBrief survives a Google Sheet import untouched');
  }

  // TEST 8: Old posts without editBrief still work cleanly across sync, Sheet import, and Edit a Video
  {
    const cloud = { row: null, writes: 0 };
    const dev = createDevice('legacy', cloud);

    const legacyPost = {
      id: 'old_1',
      sheetId: 'old_1',
      title: 'Legacy Post Without Brief',
      platform: 'Facebook',
      status: 'Scripted',
      hook: 'Have you tried this?',
      script: 'Hey friends, quick story today.',
      productLink: 'https://example.test/legacy'
    };

    const local = dev.S.createEmptyState();
    local.posts.push(structuredClone(legacyPost));
    const remote = dev.S.createEmptyState();
    remote.posts.push(Object.assign({}, structuredClone(legacyPost), { updatedAt: '2026-12-26T09:00:00.000Z' }));

    const merged = dev.S.mergeStates(local, remote);
    const mergedOld = merged.state.posts.find((p) => p.id === 'old_1');
    assert.equal('editBrief' in mergedOld, false, 'Old posts without editBrief stay clean without extra keys');

    const prefilled = dev.EV.buildInitialBrief(mergedOld, null, 'TikTok');
    assert.equal(prefilled.about, 'Legacy Post Without Brief');
    assert.equal(prefilled.platform, 'Facebook');
    assert.equal(prefilled.hook, 'Have you tried this?');
    assert.equal(prefilled.productLink, 'https://example.test/legacy');
    assert.equal(prefilled.styleId, 'staff-meeting');
    assert.equal(prefilled.rawClipMode, 'chat');
    console.log('PASS 8: Old posts without editBrief work cleanly across sync and pre-fill');
  }

  // TEST 9: Request formatter omits blanks, never invents details, honors unsaved Posting Pack edits
  {
    const cloud = { row: null, writes: 0 };
    const dev = createDevice('format', cloud);

    // Quick edit with minimal answers -> omits empty lines
    const quickBrief = dev.EV.createBlankBrief('TikTok');
    quickBrief.about = 'Morning coffee chat';
    const quickText = dev.EV.formatEditRequest(quickBrief, null);
    assert.ok(quickText.startsWith('EDIT REQUEST FOR ROBIN\n'));
    assert.ok(quickText.endsWith('Please show Ana a short edit plan before editing. Nothing gets posted without her OK.'));
    assert.ok(quickText.includes('About: Morning coffee chat'));
    assert.ok(quickText.includes('Platform: TikTok'));
    assert.ok(quickText.includes('Style: Staff Meeting'));
    assert.ok(quickText.includes("Raw clip: I'll attach it in chat"));
    assert.equal(quickText.includes('Post ID:'), false, 'Quick edit must omit empty Post ID');
    assert.equal(quickText.includes('Title:'), false, 'Quick edit must omit empty Title');
    assert.equal(quickText.includes('Length:'), false, 'Blank Length must be omitted');
    assert.equal(quickText.includes('Hook:'), false, 'Blank Hook must be omitted');
    assert.equal(quickText.includes('Script:'), false, 'Blank Script must be omitted');
    assert.equal(quickText.includes('Must keep:'), false, 'Blank Must keep must be omitted');
    assert.equal(quickText.includes('Avoid:'), false, 'Blank Avoid must be omitted');
    assert.equal(quickText.includes('Product link:'), false, 'Blank Product link must be omitted');
    assert.equal(quickText.includes('Extras:'), false, 'Blank Extras must be omitted');

    // Linked post with unsaved on-screen Posting Pack edits
    const savedPost = {
      id: 'p22',
      sheetId: 'p22',
      title: 'Old Title',
      platform: 'TikTok',
      hook: 'Old Hook',
      script: 'Old Script',
      productLink: ''
    };
    const unsavedOnScreen = {
      id: 'p22',
      sheetId: 'p22',
      title: 'Brand New Unsaved Title',
      platform: 'YouTube',
      hook: 'Unsaved Hook Line',
      script: 'Unsaved Script Line',
      productLink: 'https://example.test/new-link'
    };
    const prefilledFromScreen = dev.EV.buildInitialBrief(savedPost, unsavedOnScreen, 'TikTok');
    assert.equal(prefilledFromScreen.about, 'Brand New Unsaved Title');
    assert.equal(prefilledFromScreen.platform, 'YouTube');
    assert.equal(prefilledFromScreen.hook, 'Unsaved Hook Line');
    assert.equal(prefilledFromScreen.productLink, 'https://example.test/new-link');

    prefilledFromScreen.length = '30-60 sec';
    prefilledFromScreen.blooper = true;
    prefilledFromScreen.captions = true;
    prefilledFromScreen.anythingElse = 'Keep it light and fun';
    const fullText = dev.EV.formatEditRequest(prefilledFromScreen, unsavedOnScreen);
    assert.ok(fullText.includes('Post ID: p22'));
    assert.ok(fullText.includes('Title: Brand New Unsaved Title'));
    assert.ok(fullText.includes('Script: Unsaved Script Line'));
    assert.ok(fullText.includes('Extras: Save a blooper for the end; Captions; Keep it light and fun'));

    // Quick edit local-only persistence
    dev.EV.saveQuickDraft(quickBrief);
    const loadedQuick = dev.EV.loadQuickDraft('TikTok');
    assert.equal(loadedQuick.about, 'Morning coffee chat');
    dev.EV.clearQuickDraft();
    assert.equal(dev.EV.loadQuickDraft('TikTok').about, '');
    console.log('PASS 9: Request formatter omits empty lines, honors unsaved edits, and persists Quick edits locally');
  }

  // TEST 10: Guardrails — no new nav items, no green colors in Edit a Video CSS, single style list
  {
    const desktopNavMatch = indexHtml.match(/<nav class="nav-list" id="desktopNav">([\s\S]*?)<\/nav>/);
    const mobileNavMatch = indexHtml.match(/<nav class="mobile-nav"[\s\S]*?id="mobileNav">([\s\S]*?)<\/nav>/);
    assert.ok(desktopNavMatch && !desktopNavMatch[1].includes('Edit a Video'), 'No new desktop sidebar nav item');
    assert.ok(mobileNavMatch && !mobileNavMatch[1].includes('Edit a Video'), 'No new mobile bottom nav item');

    const evCssMarker = stylesCss.indexOf('Edit a Video — 3-Step Request Studio');
    assert.ok(evCssMarker > -1, 'Edit a Video CSS section should exist');
    const evCssStart = stylesCss.lastIndexOf('/*', evCssMarker);
    const evCss = stylesCss.slice(evCssStart).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.equal(/\bgreen\b|#[0-9a-f]{2}[89a-f][0-9a-f][0-5][0-9a-f]/i.test(evCss), false, 'No green hex or keyword in Edit a Video CSS');

    assert.equal(editVideoSrc.includes('fetch('), false, 'No network or AI calls in edit-video.js');
    console.log('PASS 10: Guardrails verified (no new nav items, zero green, zero AI/network calls)');
  }

  // Lightweight zero-dependency DOM harness to run EditVideo.openModal() end-to-end in Node
  function createModalHarness(opts = {}) {
    const ls = new Map();
    const toasts = [];
    let failSetItem = Boolean(opts.failSetItem);
    let failRemoveItem = Boolean(opts.failRemoveItem);
    let confirmResult = true;

    const decodeEntities = (s) => String(s || '')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');

    const localStorage = {
      getItem: (k) => (ls.has(k) ? ls.get(k) : null),
      setItem: (k, v) => {
        if (failSetItem) {
          const err = new Error('QuotaExceededError: simulated storage full');
          err.name = 'QuotaExceededError';
          err.code = 22;
          throw err;
        }
        ls.set(k, String(v));
      },
      removeItem: (k) => {
        if (failRemoveItem) {
          throw new Error('SecurityError: storage unavailable');
        }
        ls.delete(k);
      }
    };

    const docState = {
      activeElement: null,
      elements: [],
      byId: new Map()
    };

    const makeElement = (tag, attrs, innerText) => {
      const listeners = new Map();
      const classes = new Set((attrs.class || '').split(/\s+/).filter(Boolean));
      const dataset = {};
      Object.keys(attrs).forEach((k) => {
        if (k.startsWith('data-')) {
          const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
          dataset[camel] = attrs[k];
        }
      });

      const el = {
        tagName: tag.toUpperCase(),
        id: attrs.id || '',
        attrs,
        dataset,
        value: tag === 'textarea' ? decodeEntities(innerText) : decodeEntities(attrs.value || ''),
        textContent: decodeEntities(innerText || ''),
        scrollTop: 0,
        isConnected: true,
        classList: {
          add: (c) => classes.add(c),
          remove: (c) => classes.delete(c),
          contains: (c) => classes.has(c),
          toggle: (c, force) => {
            const on = force === undefined ? !classes.has(c) : Boolean(force);
            if (on) classes.add(c);
            else classes.delete(c);
            return on;
          }
        },
        getAttribute: (name) => (Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null),
        addEventListener: (evt, fn) => {
          if (!listeners.has(evt)) listeners.set(evt, []);
          listeners.get(evt).push(fn);
        },
        dispatchEvent: (evt) => {
          const list = listeners.get(evt.type) || [];
          list.forEach((fn) => fn(evt));
        },
        click: () => {
          docState.activeElement = el;
          const list = listeners.get('click') || [];
          list.forEach((fn) => fn({ target: el, currentTarget: el, preventDefault: () => {} }));
        },
        focus: () => {
          docState.activeElement = el;
        },
        remove: () => {
          el.isConnected = false;
          if (el.id) docState.byId.delete(el.id);
          const idx = docState.elements.indexOf(el);
          if (idx !== -1) docState.elements.splice(idx, 1);
        }
      };

      Object.defineProperty(el, 'innerHTML', {
        get: () => el._innerHTML || '',
        set: (html) => {
          el._innerHTML = String(html || '');
          // Re-parse any child button/span inserted dynamically (e.g. #evFinishHeadAction)
          parseFragment(el._innerHTML, false);
        }
      });

      return el;
    };

    function parseAttrs(attrStr) {
      const attrs = {};
      const re = /([a-zA-Z0-9_-]+)\s*=\s*"([^"]*)"/g;
      let m;
      while ((m = re.exec(attrStr)) !== null) {
        attrs[m[1]] = decodeEntities(m[2]);
      }
      return attrs;
    }

    function parseFragment(html, replaceAll) {
      if (replaceAll) {
        docState.elements = [];
        docState.byId.clear();
        docState.activeElement = null;
      }
      const str = String(html || '');

      // Parse textareas with their inner text first so their content is captured accurately
      const taRe = /<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/gi;
      let m;
      while ((m = taRe.exec(str)) !== null) {
        const attrs = parseAttrs(m[1]);
        const el = makeElement('textarea', attrs, m[2]);
        docState.elements.push(el);
        if (el.id) docState.byId.set(el.id, el);
      }

      // Parse all other elements carrying an id or data-ev-* attribute
      const tagRe = /<(div|button|input|select|span)\b([^>]*)>/gi;
      while ((m = tagRe.exec(str)) !== null) {
        const tag = m[1].toLowerCase();
        const attrs = parseAttrs(m[2]);
        const hasEvData = Object.keys(attrs).some((k) => k.startsWith('data-ev-'));
        if (!attrs.id && !hasEvData) continue;
        const el = makeElement(tag, attrs, '');
        docState.elements.push(el);
        if (el.id) docState.byId.set(el.id, el);
      }
    }

    const rootEl = {
      id: 'editVideoModalRoot',
      _html: '',
      contains: (node) => Boolean(node && docState.elements.includes(node)),
      querySelectorAll: (selector) => {
        const attrMatch = selector.match(/^\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]$/);
        if (!attrMatch) return [];
        const [, attrName, attrVal] = attrMatch;
        return docState.elements.filter((el) => {
          const v = el.getAttribute(attrName);
          if (v === null) return false;
          return attrVal === undefined ? true : v === attrVal;
        });
      }
    };
    Object.defineProperty(rootEl, 'innerHTML', {
      get: () => rootEl._html,
      set: (val) => {
        rootEl._html = String(val || '');
        parseFragment(rootEl._html, true);
      }
    });

    const documentObj = {
      get activeElement() { return docState.activeElement; },
      getElementById: (id) => (id === 'editVideoModalRoot' ? rootEl : (docState.byId.get(id) || null)),
      querySelector: () => null,
      addEventListener: () => {},
      removeEventListener: () => {},
      createElement: () => ({ style: {}, click: () => {}, remove: () => {}, focus: () => {}, select: () => {} }),
      body: { appendChild: () => {} }
    };

    const windowObj = {
      localStorage,
      confirm: () => confirmResult,
      CreatorApp: {
        state: null,
        toast: (msg, o) => toasts.push({ msg, opts: o || {} }),
        refresh: () => {}
      },
      Birdie: { getSVG: () => '' },
      setTimeout,
      clearTimeout
    };
    windowObj.window = windowObj;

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
    vm.runInContext(editVideoSrc, ctx, { filename: 'edit-video.js' });

    const state = windowObj.Storage.loadState();
    windowObj.CreatorApp.state = state;

    return {
      S: windowObj.Storage,
      EV: windowObj.EditVideo,
      state,
      doc: documentObj,
      root: rootEl,
      toasts,
      setFailSetItem: (v) => { failSetItem = Boolean(v); },
      setFailRemoveItem: (v) => { failRemoveItem = Boolean(v); },
      setConfirm: (v) => { confirmResult = Boolean(v); },
      getEl: (id) => documentObj.getElementById(id),
      findByAttr: (attr, val) => rootEl.querySelectorAll(`[${attr}="${val}"]`)[0] || null
    };
  }

  // TEST 11 (Review Fix #1): Storage-full save/clear failures show "Not saved" and keep answers on screen
  {
    const h = createModalHarness();
    h.state.posts.push({
      id: 'p_full',
      sheetId: 'p_full',
      title: 'Storage Full Test',
      platform: 'TikTok',
      status: 'Filmed',
      editBrief: {
        about: 'Existing saved brief',
        styleId: 'staff-meeting',
        updatedAt: '2026-12-26T10:00:00.000Z'
      }
    });
    h.S.saveState(h.state, { skipSync: true });

    // Linked post: fail S.saveState via localStorage QuotaExceededError
    h.EV.openModal({ postId: 'p_full', lockedToPost: true });
    h.setFailSetItem(true);

    const aboutEl = h.getEl('evAboutInput');
    aboutEl.value = 'Unsaved edit when storage is full';
    aboutEl.dispatchEvent({ type: 'input' });

    const saveNote = h.getEl('evSaveNote');
    assert.ok(saveNote.textContent.includes('Not saved'), `Expected "Not saved" on post save failure, got "${saveNote.textContent}"`);
    assert.equal(saveNote.classList.contains('is-error'), true, 'Save note should carry error styling');
    assert.equal(h.state.posts[0].editBrief.about, 'Existing saved brief', 'Failed save must roll back appState post.editBrief');

    // Step forward -> Finish still keeps her on-screen answers!
    h.getEl('evNextBtn').click(); // Step 2
    h.getEl('evNextBtn').click(); // Step 3
    h.getEl('evNextBtn').click(); // Finish
    assert.ok(h.getEl('evFinalRequestBox').value.includes('About: Unsaved edit when storage is full'), 'Answers must stay on screen after failed save');
    assert.ok(h.getEl('evSaveNote').textContent.includes('Not saved'), '"Not saved" status must persist across steps while failing');

    // Clear brief while storage is full -> must show "Not saved" and NOT wipe answers on screen
    h.getEl('evClearBtn').click();
    assert.ok(h.getEl('evSaveNote').textContent.includes('Not saved'), 'Failed clear must report "Not saved"');
    assert.ok(h.getEl('evFinalRequestBox').value.includes('About: Unsaved edit when storage is full'), 'Failed clear must keep answers on screen');
    assert.equal(h.state.posts[0].editBrief.cleared, undefined, 'Failed clear must not mark post brief cleared');

    // Quick edit: fail saveQuickDraft AND fail clearQuickDraft
    const qh = createModalHarness();
    qh.EV.openModal();
    qh.setFailSetItem(true);
    const qAbout = qh.getEl('evAboutInput');
    qAbout.value = 'Quick edit while storage full';
    qAbout.dispatchEvent({ type: 'input' });
    assert.ok(qh.getEl('evSaveNote').textContent.includes('Not saved'), 'Quick edit save failure must say "Not saved"');
    qh.getEl('evNextBtn').click();
    qh.getEl('evNextBtn').click();
    qh.getEl('evNextBtn').click();
    assert.ok(qh.getEl('evFinalRequestBox').value.includes('About: Quick edit while storage full'), 'Quick edit answers stay on screen on failed save');

    qh.setFailRemoveItem(true);
    qh.getEl('evClearBtn').click();
    assert.ok(qh.getEl('evSaveNote').textContent.includes('Not saved'), 'Quick edit clear failure must say "Not saved"');
    assert.ok(qh.getEl('evFinalRequestBox').value.includes('About: Quick edit while storage full'), 'Quick edit clear failure keeps answers on screen');
    console.log('PASS 11: Storage-full save/clear failures show "Not saved" and keep answers on screen');
  }

  // TEST 12 (Review Fix #2): Editing answers never wipes custom notes in Finish; only "Update from my answers" replaces
  {
    const h = createModalHarness();
    h.state.posts.push({
      id: 'p_notes',
      sheetId: 'p_notes',
      title: 'Slippers Video',
      platform: 'TikTok',
      status: 'Filmed'
    });
    h.S.saveState(h.state, { skipSync: true });

    h.EV.openModal({ postId: 'p_notes', lockedToPost: true });
    h.getEl('evNextBtn').click(); // Step 2
    h.getEl('evNextBtn').click(); // Step 3
    h.getEl('evNextBtn').click(); // Finish

    const box = h.getEl('evFinalRequestBox');
    const customNote = `${box.value}\nP.S. Please keep the laugh right at 0:04!`;
    box.value = customNote;
    box.dispatchEvent({ type: 'input' });

    // Go back to Step 2 and change style -> must NOT wipe her custom note!
    h.getEl('evBackBtn').click(); // Step 3
    h.getEl('evBackBtn').click(); // Step 2
    h.findByAttr('data-ev-style', 'porch-talk').click();
    h.getEl('evNextBtn').click(); // Step 3
    h.getEl('evNextBtn').click(); // Finish

    assert.equal(h.getEl('evFinalRequestBox').value, customNote, 'Changing an answer must NOT wipe Ana’s custom Finish note');
    assert.ok(h.getEl('evStaleBanner'), 'Finish must notify that answers changed since editing the box');
    const updateBtn = h.getEl('evUpdateFromAnswersBtn');
    assert.ok(updateBtn, 'Finish must offer "Update from my answers" button');

    // Only when Ana explicitly taps "Update from my answers" should it replace her text
    updateBtn.click();
    const updatedBoxVal = h.getEl('evFinalRequestBox').value;
    assert.ok(updatedBoxVal.includes('Style: Porch Talk (Test style)'), 'Updated text must reflect new style');
    assert.equal(updatedBoxVal.includes('P.S. Please keep the laugh'), false, 'Custom note replaced only after tapping Update from my answers');
    assert.equal(h.getEl('evStaleBanner'), null, 'Stale banner clears after updating from answers');
    console.log('PASS 12: Custom Finish notes survive answer edits until "Update from my answers" is tapped');
  }

  // TEST 13 (Review Fix #3): Later changes to post Script or Title are detected and offer "Update from my answers"
  {
    const h = createModalHarness();
    h.state.posts.push({
      id: 'p_script',
      sheetId: 'p_script',
      title: 'Original Post Title',
      platform: 'TikTok',
      status: 'Scripted',
      script: 'Original script line one.'
    });
    h.S.saveState(h.state, { skipSync: true });

    // Ana tweaks the final box and closes
    h.EV.openModal({ postId: 'p_script', lockedToPost: true });
    h.getEl('evNextBtn').click(); // Step 2
    h.getEl('evNextBtn').click(); // Step 3
    h.getEl('evNextBtn').click(); // Finish

    const box = h.getEl('evFinalRequestBox');
    const tweaked = `${box.value}\nExtra note: keep cozy lighting.`;
    box.value = tweaked;
    box.dispatchEvent({ type: 'input' });
    h.getEl('evCloseBtn').click();

    // Later, post's Script and Title change (e.g. Posting Pack edit or Sheet import)
    h.state.posts[0].title = 'Updated Post Title v2';
    h.state.posts[0].script = 'Brand new updated script line two!';
    h.S.saveState(h.state, { skipSync: true });

    // Verify helper detects staleness cleanly
    const finishState = h.EV.getFinishTextState(h.state.posts[0].editBrief, h.state.posts[0]);
    assert.equal(finishState.sourceChangedSinceEdit, true, 'getFinishTextState must detect changed Script/Title');
    assert.equal(finishState.showUpdateButton, true);

    // Reopen Edit a Video -> Finish keeps tweaked text AND offers "Update from my answers"
    h.EV.openModal({ postId: 'p_script', lockedToPost: true });
    h.getEl('evNextBtn').click(); // Step 2
    h.getEl('evNextBtn').click(); // Step 3
    h.getEl('evNextBtn').click(); // Finish

    assert.equal(h.getEl('evFinalRequestBox').value, tweaked, 'Custom text stays preserved until user taps update');
    assert.ok(h.getEl('evStaleBanner'), 'Finish must flag that post script/title changed');
    h.getEl('evUpdateFromAnswersBtn').click();

    const refreshed = h.getEl('evFinalRequestBox').value;
    assert.ok(refreshed.includes('Title: Updated Post Title v2'), 'Refreshed request includes updated post Title');
    assert.ok(refreshed.includes('Script: Brand new updated script line two!'), 'Refreshed request includes updated post Script');
    console.log('PASS 13: Later changes to post Script or Title trigger "Update from my answers" on Finish');
  }

  // TEST 14 (Review Fix #4): Preserves scroll position and button focus within a step; scrolls to top only on step change
  {
    const h = createModalHarness();
    h.EV.openModal();

    // Step 1: scroll down, tap a length pill -> scrollTop AND focus must stay intact
    h.getEl('evBody').scrollTop = 240;
    const lenBtn = h.findByAttr('data-ev-length', '30-60 sec');
    lenBtn.focus();
    lenBtn.click();

    assert.equal(h.getEl('evBody').scrollTop, 240, 'Tapping a length chip must NOT jump evBody scrollTop to 0');
    assert.equal(h.doc.activeElement.getAttribute('data-ev-length'), '30-60 sec', 'Button focus must stay on tapped length chip');

    // Step 1 -> Step 2: step change MUST scroll to top
    h.getEl('evNextBtn').click();
    assert.equal(h.getEl('evBody').scrollTop, 0, 'Advancing to Step 2 must reset scrollTop to 0');

    // Step 2: scroll down, tap a style card -> scrollTop AND focus stay intact
    h.getEl('evBody').scrollTop = 120;
    const styleCard = h.findByAttr('data-ev-style', 'birdie-finds');
    styleCard.focus();
    styleCard.click();
    assert.equal(h.getEl('evBody').scrollTop, 120, 'Tapping a style card must NOT jump scrollTop to 0');
    assert.equal(h.doc.activeElement.getAttribute('data-ev-style'), 'birdie-finds', 'Button focus must stay on tapped style card');

    // Step 2 -> Step 3: step change MUST scroll to top
    h.getEl('evNextBtn').click();
    assert.equal(h.getEl('evBody').scrollTop, 0, 'Advancing to Step 3 must reset scrollTop to 0');

    // Step 3: scroll down, tap a toggle -> scrollTop AND focus stay intact
    h.getEl('evBody').scrollTop = 315;
    const musicToggle = h.findByAttr('data-ev-toggle', 'softMusic');
    musicToggle.focus();
    musicToggle.click();
    assert.equal(h.getEl('evBody').scrollTop, 315, 'Tapping an extras toggle must NOT jump scrollTop to 0');
    assert.equal(h.doc.activeElement.getAttribute('data-ev-toggle'), 'softMusic', 'Button focus must stay on tapped toggle');

    // Step 3 -> Step 2 (Back): step change MUST scroll to top
    h.getEl('evBackBtn').click();
    assert.equal(h.getEl('evBody').scrollTop, 0, 'Going back to Step 2 must reset scrollTop to 0');
    console.log('PASS 14: Scroll position and button focus preserved within a step; step changes scroll to top');
  }

  // TEST 15 (Review Fix #5): Changed JS files and styles.css have bumped cache-busting query versions
  {
    assert.ok(/css\/styles\.css\?v=([3-9]|\d{2,})/.test(indexHtml), 'styles.css must have bumped version >= v=3');
    assert.ok(/js\/storage\.js\?v=([3-9]|\d{2,})/.test(indexHtml), 'storage.js must have bumped version ?v=3');
    assert.ok(/js\/sheet-import\.js\?v=([3-9]|\d{2,})/.test(indexHtml), 'sheet-import.js must have bumped version >= v=3');
    assert.ok(indexHtml.includes('js/edit-video.js?v=3'), 'edit-video.js must have bumped version ?v=3');
    assert.ok(/js\/app\.js\?v=([3-9]|\d{2,})/.test(indexHtml), 'app.js must have bumped version >= v=3');
    console.log('PASS 15: Cache-busting versions (>= v=3) confirmed on all changed JS files and styles.css');
  }

  console.log('\nALL 15 EDIT A VIDEO TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
