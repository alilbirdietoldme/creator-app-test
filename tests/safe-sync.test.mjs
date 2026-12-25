/**
 * Multi-device Safe Sync verification suite (zero external dependencies).
 * Run with: node tests/safe-sync.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');
const storageSrc = fs.readFileSync(path.join(REPO, 'js/storage.js'), 'utf8');
const sampleSrc = fs.readFileSync(path.join(REPO, 'js/sample-data.js'), 'utf8');
const syncSrc = fs.readFileSync(path.join(REPO, 'js/sync.js'), 'utf8');

function createDevice(name, cloudStore, opts = {}) {
  const ls = new Map();
  const listeners = new Map();
  const toasts = [];
  let isOnline = true;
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
    CreatorApp: {
      toast: (msg, toastOpts) => { toasts.push({ msg, opts: toastOpts || {} }); }
    },
    location: { hash: '', pathname: '/', search: '', href: 'https://example.test/' },
    history: { replaceState: () => {} },
    navigator: { get onLine() { return isOnline; } },
    setTimeout,
    clearTimeout,
    btoa: (s) => Buffer.from(s, 'utf8').toString('base64'),
    atob: (s) => Buffer.from(s, 'base64').toString('utf8'),
    addEventListener: (evt, fn) => {
      if (!listeners.has(evt)) listeners.set(evt, []);
      listeners.get(evt).push(fn);
    },
    fetch
  };
  windowObj.window = windowObj;

  const documentObj = {
    querySelector: () => null,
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
  vm.runInContext(sampleSrc, ctx, { filename: 'sample-data.js' });
  vm.runInContext(syncSrc, ctx, { filename: 'sync.js' });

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

  const setOnline = (val) => {
    isOnline = val;
    const fns = listeners.get(val ? 'online' : 'offline') || [];
    fns.forEach((fn) => fn());
  };

  const setMaxStorageBytes = (limit) => {
    maxStorageBytes = limit;
  };

  return {
    name,
    window: windowObj,
    S: windowObj.Storage,
    Sample: windowObj.SampleData,
    CS: windowObj.CloudSync,
    ls,
    toasts,
    configureSignedIn,
    setOnline,
    setMaxStorageBytes
  };
}

const tick = (ms = 15) => new Promise((r) => setTimeout(r, ms));

async function runTests() {
  // TEST 1: Concurrent edits on different items (Laptop online, Phone offline -> reconnects)
  {
    const cloud = { row: null, writes: 0 };
    const laptop = createDevice('laptop', cloud);
    const phone = createDevice('phone', cloud);
    laptop.configureSignedIn();
    phone.configureSignedIn();

    const laptopState = laptop.S.loadState();
    laptopState.posts.push({ id: 'p1', title: 'Original A', updatedAt: '2026-12-25T10:00:00.000Z' });
    laptopState.posts.push({ id: 'p2', title: 'Original B', updatedAt: '2026-12-25T10:00:00.000Z' });
    laptop.S.saveState(laptopState, { skipSync: true });
    await laptop.CS.syncNow(laptopState, null, { reason: 'init' });

    const phoneState = phone.S.loadState();
    await phone.CS.syncNow(phoneState, null, { reason: 'init' });
    assert.equal(phoneState.posts.length, 2);

    // Phone goes offline, edits p2 & adds idea1
    phone.setOnline(false);
    phoneState.posts.find((p) => p.id === 'p2').title = 'Phone Edit B';
    phoneState.ideas.push({ id: 'idea1', title: 'Phone Offline Idea' });
    phone.S.saveState(phoneState, { skipSync: true });

    // Laptop edits p1 and syncs
    await tick();
    laptopState.posts.find((p) => p.id === 'p1').title = 'Laptop Edit A';
    laptop.S.saveState(laptopState, { skipSync: true });
    await laptop.CS.syncNow(laptopState, null, { reason: 'auto-save' });

    // Phone reconnects and syncs
    phone.setOnline(true);
    const res = await phone.CS.syncNow(phoneState, null, { reason: 'reconnect' });
    assert.equal(res.ok, true);
    assert.equal(phoneState.posts.find((p) => p.id === 'p1').title, 'Laptop Edit A');
    assert.equal(phoneState.posts.find((p) => p.id === 'p2').title, 'Phone Edit B');
    assert.equal(phoneState.ideas.find((i) => i.id === 'idea1').title, 'Phone Offline Idea');

    // Laptop syncs and receives Phone's offline edits too
    await laptop.CS.syncNow(laptopState, null, { reason: 'focus' });
    assert.equal(laptopState.posts.find((p) => p.id === 'p1').title, 'Laptop Edit A');
    assert.equal(laptopState.posts.find((p) => p.id === 'p2').title, 'Phone Edit B');
    assert.equal(laptopState.ideas.find((i) => i.id === 'idea1').title, 'Phone Offline Idea');
    console.log('PASS 1: Concurrent edits on different items preserved across devices');
  }

  // TEST 2: Same item edited on both devices -> newer edit wins
  {
    const cloud = { row: null, writes: 0 };
    const dev = createDevice('merge', cloud);
    const local = dev.S.createEmptyState();
    local.posts.push({ id: 'p1', title: 'Older Laptop Title', updatedAt: '2026-12-25T12:00:00.000Z' });
    const remote = dev.S.createEmptyState();
    remote.posts.push({ id: 'p1', title: 'Newer Phone Title', updatedAt: '2026-12-25T12:05:00.000Z' });

    const merged = dev.S.mergeStates(local, remote);
    assert.equal(merged.state.posts.find((p) => p.id === 'p1').title, 'Newer Phone Title');
    assert.equal(merged.localChanged, true);
    assert.equal(merged.remoteChanged, false);
    console.log('PASS 2: Same-item conflict picks newer item updatedAt');
  }

  // TEST 3: Delete propagation via tombstone (deleted item does NOT resurrect from stale device)
  {
    const cloud = { row: null, writes: 0 };
    const laptop = createDevice('laptop', cloud);
    const phone = createDevice('phone', cloud);
    laptop.configureSignedIn();
    phone.configureSignedIn();

    const laptopState = laptop.S.loadState();
    laptopState.posts.push({ id: 'p1', title: 'Keep Me' });
    laptopState.posts.push({ id: 'p2', title: 'Delete Me' });
    laptop.S.saveState(laptopState, { skipSync: true });
    await laptop.CS.syncNow(laptopState);

    const phoneState = phone.S.loadState();
    await phone.CS.syncNow(phoneState);
    assert.equal(phoneState.posts.length, 2);

    await tick();
    laptopState.posts = laptopState.posts.filter((p) => p.id !== 'p2');
    laptop.S.saveState(laptopState, { skipSync: true });
    assert.ok(laptopState.meta.deletedItems.posts.p2, 'Tombstone should be recorded on delete');
    await laptop.CS.syncNow(laptopState);

    await phone.CS.syncNow(phoneState);
    assert.equal(phoneState.posts.length, 1);
    assert.equal(phoneState.posts[0].id, 'p1');
    console.log('PASS 3: Deleted item stays deleted across stale devices via tombstone');
  }

  // TEST 4: First sign-in on second device with real local data saves First Sign-In snapshot & merges
  {
    const cloud = { row: null, writes: 0 };
    const laptop = createDevice('laptop', cloud);
    const phone = createDevice('phone', cloud);
    laptop.configureSignedIn();

    const laptopState = laptop.S.loadState();
    laptopState.posts.push({ id: 'p_laptop', title: 'Laptop Post' });
    laptop.S.saveState(laptopState, { skipSync: true });
    await laptop.CS.syncNow(laptopState);

    const phoneState = phone.S.loadState();
    phoneState.posts.push({ id: 'p_phone', title: 'Phone Local Post' });
    phone.S.saveState(phoneState, { skipSync: true });

    phone.configureSignedIn();
    const res = await phone.CS.syncNow(phoneState, null, { isFirstSignIn: true });
    assert.equal(res.ok, true);
    assert.equal(res.firstSignInBackupSaved, true, 'First sign-in snapshot must be saved in its own slot');
    assert.equal(phoneState.posts.length, 2);
    assert.ok(phoneState.posts.some((p) => p.id === 'p_laptop'));
    assert.ok(phoneState.posts.some((p) => p.id === 'p_phone'));

    const firstSnap = phone.S.getFirstSignInBackup();
    assert.ok(firstSnap && firstSnap.data.posts.some((p) => p.id === 'p_phone'));
    console.log('PASS 4: First sign-in on second device saves first sign-in backup and merges');
  }

  // TEST 5: Brand-new device with untouched sample data does NOT pollute real cloud data
  {
    const cloud = { row: null, writes: 0 };
    const laptop = createDevice('laptop', cloud);
    const phone = createDevice('phone', cloud);
    laptop.configureSignedIn();

    const laptopState = laptop.S.loadState();
    laptop.Sample.seedPhase1IfNeeded(laptopState);
    laptop.Sample.seedPhase2IfNeeded(laptopState);
    laptop.S.clearSampleData(laptopState);
    laptopState.posts.push({ id: 'p_real', title: 'Real Birdie Post' });
    laptopState.settings.brandName = 'A Little Birdie Told Me';
    laptop.S.saveState(laptopState, { skipSync: true });
    await laptop.CS.syncNow(laptopState);

    const phoneState = phone.S.loadState();
    phone.Sample.seedPhase1IfNeeded(phoneState);
    phone.Sample.seedPhase2IfNeeded(phoneState);
    assert.ok(phoneState.posts.some((p) => p.isSample));

    phone.configureSignedIn();
    const res = await phone.CS.syncNow(phoneState, null, { isFirstSignIn: true });
    assert.equal(res.ok, true);
    assert.equal(phoneState.posts.length, 1);
    assert.equal(phoneState.posts[0].id, 'p_real');
    assert.equal(phoneState.settings.brandName, 'A Little Birdie Told Me');
    console.log('PASS 5: Brand-new device sample seed does not overwrite or pollute real cloud data');
  }

  // TEST 6: Legacy unstamped items — editing p7 on stale phone must NOT revert Laptop's edit to p5
  {
    const cloud = { row: null, writes: 0 };
    const laptop = createDevice('laptop', cloud);
    const phone = createDevice('phone', cloud);
    laptop.configureSignedIn();
    phone.configureSignedIn();

    // Seed legacy unstamped state (no updatedAt on p5 or p7) on both devices & cloud
    const legacyState = {
      version: 1,
      settings: laptop.S.getDefaultSettings(),
      posts: [
        { id: 'p5', title: 'Old P5' },
        { id: 'p7', title: 'Old P7' }
      ],
      todayTasks: [],
      ideas: [],
      collabs: [],
      broll: [],
      boards: [],
      weeklyRhythm: { postsPerDay: 1 },
      meta: { seededPhase1: true, seededPhase2: true, lastSavedAt: '2026-12-20T10:00:00.000Z' }
    };
    laptop.ls.set(laptop.S.STORAGE_KEY, JSON.stringify(legacyState));
    phone.ls.set(phone.S.STORAGE_KEY, JSON.stringify(legacyState));
    cloud.row = { data: structuredClone(legacyState), updated_at: '2026-12-20T10:00:00.000Z' };

    const laptopState = laptop.S.loadState();
    const phoneState = phone.S.loadState();

    // Laptop edits p5 and syncs
    laptopState.posts.find((p) => p.id === 'p5').title = 'New Laptop P5';
    laptop.S.saveState(laptopState, { skipSync: true });
    await laptop.CS.syncNow(laptopState);

    // Later, stale Phone edits p7 (bumping Phone's lastSavedAt) and syncs
    await tick();
    phoneState.posts.find((p) => p.id === 'p7').title = 'New Phone P7';
    phone.S.saveState(phoneState, { skipSync: true });
    await phone.CS.syncNow(phoneState);

    assert.equal(phoneState.posts.find((p) => p.id === 'p5').title, 'New Laptop P5', 'Unstamped p5 on phone must NOT overwrite Laptop edit');
    assert.equal(phoneState.posts.find((p) => p.id === 'p7').title, 'New Phone P7', 'Phone edit to p7 must survive');
    console.log('PASS 6: Legacy unstamped item on stale device does not overwrite newer edit');
  }

  // TEST 7: Legacy unstamped items — editing p7 on stale phone must NOT resurrect deleted p5
  {
    const cloud = { row: null, writes: 0 };
    const laptop = createDevice('laptop', cloud);
    const phone = createDevice('phone', cloud);
    laptop.configureSignedIn();
    phone.configureSignedIn();

    const legacyState = {
      version: 1,
      settings: laptop.S.getDefaultSettings(),
      posts: [
        { id: 'p5', title: 'Old P5 To Delete' },
        { id: 'p7', title: 'Old P7' }
      ],
      todayTasks: [],
      ideas: [],
      collabs: [],
      broll: [],
      boards: [],
      weeklyRhythm: { postsPerDay: 1 },
      meta: { seededPhase1: true, seededPhase2: true, lastSavedAt: '2026-12-20T10:00:00.000Z' }
    };
    laptop.ls.set(laptop.S.STORAGE_KEY, JSON.stringify(legacyState));
    phone.ls.set(phone.S.STORAGE_KEY, JSON.stringify(legacyState));
    cloud.row = { data: structuredClone(legacyState), updated_at: '2026-12-20T10:00:00.000Z' };

    const laptopState = laptop.S.loadState();
    const phoneState = phone.S.loadState();

    // Laptop deletes p5 and syncs
    laptopState.posts = laptopState.posts.filter((p) => p.id !== 'p5');
    laptop.S.saveState(laptopState, { skipSync: true });
    await laptop.CS.syncNow(laptopState);

    // Later, stale Phone edits p7 and syncs
    await tick();
    phoneState.posts.find((p) => p.id === 'p7').title = 'New Phone P7';
    phone.S.saveState(phoneState, { skipSync: true });
    await phone.CS.syncNow(phoneState);

    assert.equal(phoneState.posts.some((p) => p.id === 'p5'), false, 'Deleted legacy p5 must NOT come back');
    assert.equal(phoneState.posts.find((p) => p.id === 'p7').title, 'New Phone P7');
    console.log('PASS 7: Legacy unstamped item on stale device does not resurrect deleted item');
  }

  // TEST 8: First sign-in snapshot stays preserved separately even after later routine merges
  {
    const cloud = { row: null, writes: 0 };
    const laptop = createDevice('laptop', cloud);
    const phone = createDevice('phone', cloud);
    laptop.configureSignedIn();

    const laptopState = laptop.S.loadState();
    laptopState.posts.push({ id: 'p_cloud_1', title: 'Cloud Post 1' });
    laptop.S.saveState(laptopState, { skipSync: true });
    await laptop.CS.syncNow(laptopState);

    // Phone has unique local post before first sign-in
    const phoneState = phone.S.loadState();
    phoneState.posts.push({ id: 'p_phone_orig', title: 'Phone Original Before SignIn' });
    phone.S.saveState(phoneState, { skipSync: true });

    phone.configureSignedIn();
    await phone.CS.syncNow(phoneState, null, { isFirstSignIn: true });
    const firstSnapBefore = phone.S.getFirstSignInBackup();
    assert.ok(firstSnapBefore, 'First sign-in snapshot should exist');
    assert.equal(firstSnapBefore.data.posts.length, 1);
    assert.equal(firstSnapBefore.data.posts[0].id, 'p_phone_orig');

    // Now Laptop adds another post and syncs; Phone does a routine merge
    await tick();
    laptopState.posts.push({ id: 'p_cloud_2', title: 'Cloud Post 2' });
    laptop.S.saveState(laptopState, { skipSync: true });
    await laptop.CS.syncNow(laptopState);
    await phone.CS.syncNow(phoneState, null, { reason: 'focus' });

    const firstSnapAfter = phone.S.getFirstSignInBackup();
    const mergeSnapAfter = phone.S.getPreSyncBackup();
    assert.equal(firstSnapAfter.savedAt, firstSnapBefore.savedAt, 'First sign-in snapshot must NOT be overwritten');
    assert.equal(firstSnapAfter.data.posts.length, 1);
    assert.equal(firstSnapAfter.data.posts[0].id, 'p_phone_orig');
    assert.ok(mergeSnapAfter && mergeSnapAfter.data.posts.length === 2, 'Routine pre-merge snapshot saved in separate slot');
    console.log('PASS 8: First sign-in snapshot stays separate from rolling pre-merge snapshots');
  }

  // TEST 9: Storage quota failure when saving required safety snapshot aborts merge & warns user
  {
    const cloud = { row: null, writes: 0 };
    const laptop = createDevice('laptop', cloud);
    const phone = createDevice('phone', cloud);
    laptop.configureSignedIn();

    const laptopState = laptop.S.loadState();
    laptopState.posts.push({ id: 'p_cloud', title: 'Cloud Post' });
    laptop.S.saveState(laptopState, { skipSync: true });
    await laptop.CS.syncNow(laptopState);

    const phoneState = phone.S.loadState();
    phoneState.posts.push({ id: 'p_local_big', title: 'Local Post', notes: 'x'.repeat(2000) });
    phone.S.saveState(phoneState, { skipSync: true });
    phone.configureSignedIn();

    // Tighten storage quota so saving a second full snapshot copy fails
    const currentSize = Array.from(phone.ls.entries()).reduce((n, [k, v]) => n + k.length + v.length, 0);
    phone.setMaxStorageBytes(currentSize + 200);

    const res = await phone.CS.syncNow(phoneState, null, { isFirstSignIn: true });
    assert.equal(res.ok, false, 'Sync must abort when required safety snapshot cannot be saved');
    assert.equal(res.snapshotFailed, true);
    assert.equal(res.quotaExceeded, true);
    assert.equal(phoneState.posts.length, 1, 'Local data must remain untouched when merge aborts');
    assert.equal(phoneState.posts[0].id, 'p_local_big');
    assert.ok(phone.toasts.some((t) => /storage is full/i.test(t.msg)), 'User must see a clear storage-full warning');
    console.log('PASS 9: Storage quota failure aborts merge cleanly and warns user');
  }

  // TEST 10: Restoring samples after clearing them survives the next cloud sync
  {
    const cloud = { row: null, writes: 0 };
    const laptop = createDevice('laptop', cloud);
    laptop.configureSignedIn();

    const laptopState = laptop.S.loadState();
    laptop.Sample.seedPhase1IfNeeded(laptopState);
    laptop.Sample.seedPhase2IfNeeded(laptopState);
    laptop.S.clearSampleData(laptopState);
    await laptop.CS.syncNow(laptopState);
    assert.equal(laptopState.posts.length, 0);

    // Explicitly restore samples after a tick, then sync with cloud (which still has old sampleClearedAt)
    await tick();
    laptop.Sample.restorePhase1Samples(laptopState);
    const restoredCount = laptopState.posts.length;
    assert.ok(restoredCount > 0, 'Samples should be restored locally');
    assert.ok(laptopState.posts.every((p) => Boolean(p.updatedAt)), 'Restored samples must be stamped with updatedAt');

    const syncRes = await laptop.CS.syncNow(laptopState);
    assert.equal(syncRes.ok, true);
    assert.equal(laptopState.posts.length, restoredCount, 'Restored samples must survive the next cloud sync');
    console.log('PASS 10: Restored samples carry updatedAt and survive cloud sync');
  }

  // TEST 11: Restoring a backup containing a previously deleted post survives the next cloud sync
  {
    const cloud = { row: null, writes: 0 };
    const laptop = createDevice('laptop', cloud);
    laptop.configureSignedIn();

    const laptopState = laptop.S.loadState();
    laptopState.posts.push({ id: 'p_restore', title: 'Important Post' });
    laptop.S.saveState(laptopState, { skipSync: true });
    await laptop.CS.syncNow(laptopState);

    // Take a backup copy of the state while p_restore still exists
    const backupText = JSON.stringify({ data: structuredClone(laptopState) });

    // Delete p_restore and sync (cloud now holds a newer delete tombstone)
    await tick();
    laptopState.posts = laptopState.posts.filter((p) => p.id !== 'p_restore');
    laptop.S.saveState(laptopState, { skipSync: true });
    await laptop.CS.syncNow(laptopState);
    assert.equal(laptopState.posts.length, 0);
    assert.ok(cloud.row.data.meta.deletedItems.posts.p_restore, 'Cloud should hold delete tombstone');

    // Restore the older backup (just like openImportConfirmModal does) and sync again
    await tick();
    const imported = laptop.S.parseBackupFileText(backupText);
    Object.keys(laptopState).forEach((k) => delete laptopState[k]);
    Object.assign(laptopState, imported);
    laptop.S.saveState(laptopState, { skipSync: true });

    const syncRes = await laptop.CS.syncNow(laptopState);
    assert.equal(syncRes.ok, true);
    assert.equal(laptopState.posts.length, 1, 'Restored post must survive sync despite cloud tombstone');
    assert.equal(laptopState.posts[0].id, 'p_restore');
    assert.equal(laptopState.posts[0].title, 'Important Post');
    assert.equal(cloud.row.data.posts.length, 1, 'Restored post must also sync back to cloud');
    console.log('PASS 11: Restored backup post overrides cloud delete tombstone and survives sync');
  }

  console.log('\nALL 11 SAFE SYNC TESTS PASSED!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
