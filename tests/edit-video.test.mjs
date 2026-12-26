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

  console.log('\nALL 10 EDIT A VIDEO TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
