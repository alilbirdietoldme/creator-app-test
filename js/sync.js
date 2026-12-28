/* ==========================================================================
   Cloud Sync (Option 2: Free Supabase Backend — Zero Build Tools)
   - Uses pure browser `fetch()` against Supabase Auth + PostgREST.
   - Offline-first: EVERY edit still saves immediately to localStorage.
   - Row Level Security ensures only YOUR signed-in account can read or
     write your row in `public.creator_sync`.
   - Zero passwords stored in code or localStorage (only Supabase session tokens).
   - No AI or external CDNs required.
   ========================================================================== */

(function (window) {
  'use strict';

  const SYNC_STORAGE_KEY = 'creator_cloud_sync_config_v1';

  const SUPABASE_SETUP_SQL = `-- Copy & paste this into Supabase -> SQL Editor -> New Query -> Run
create table if not exists public.creator_sync (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.creator_sync enable row level security;

drop policy if exists "Own sync row select" on public.creator_sync;
drop policy if exists "Own sync row insert" on public.creator_sync;
drop policy if exists "Own sync row update" on public.creator_sync;
drop policy if exists "Own sync row delete" on public.creator_sync;

create policy "Own sync row select" on public.creator_sync
  for select using (auth.uid() = user_id);
create policy "Own sync row insert" on public.creator_sync
  for insert with check (auth.uid() = user_id);
create policy "Own sync row update" on public.creator_sync
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Own sync row delete" on public.creator_sync
  for delete using (auth.uid() = user_id);`;

  let pushTimer = null;
  let syncInFlight = null;
  let queuedSync = null;
  let boundAppState = null;
  let boundOnApplyRemote = null;
  let listenersBound = false;
  let status = {
    state: 'local', // 'local' | 'ready' | 'syncing' | 'synced' | 'offline' | 'error'
    label: 'Saved in browser',
    detail: '',
    lastSyncedAt: null
  };

  function loadConfig() {
    try {
      const raw = window.localStorage.getItem(SYNC_STORAGE_KEY);
      if (!raw) return { url: '', anonKey: '', session: null, lastSyncedAt: null };
      const parsed = JSON.parse(raw);
      return {
        url: String(parsed.url || '').trim().replace(/\/+$/, ''),
        anonKey: String(parsed.anonKey || '').trim(),
        session: parsed.session || null,
        lastSyncedAt: parsed.lastSyncedAt || null
      };
    } catch (_err) {
      return { url: '', anonKey: '', session: null, lastSyncedAt: null };
    }
  }

  function saveConfig(cfg) {
    try {
      window.localStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify(cfg));
    } catch (err) {
      console.warn('Could not save sync config:', err);
    }
  }

  function isConfigured(cfg) {
    const c = cfg || loadConfig();
    return Boolean(c.url && c.anonKey && /^https?:\/\//i.test(c.url));
  }

  function isSignedIn(cfg) {
    const c = cfg || loadConfig();
    return Boolean(isConfigured(c) && c.session && c.session.access_token && c.session.user && c.session.user.id);
  }

  function updateStatus(nextState, label, detail) {
    status = {
      state: nextState,
      label,
      detail: detail || '',
      lastSyncedAt: loadConfig().lastSyncedAt
    };
    const dot = document.querySelector('#localSaveNote .save-dot');
    const txt = document.querySelector('#localSaveNote span:last-child');
    if (txt) txt.textContent = label;
    if (dot) {
      dot.classList.remove('status-dot-syncing', 'status-dot-error', 'status-dot-synced');
      if (nextState === 'syncing') dot.classList.add('status-dot-syncing');
      else if (nextState === 'error' || nextState === 'offline') dot.classList.add('status-dot-error');
      else if (nextState === 'synced') dot.classList.add('status-dot-synced');
    }
  }

  function getStatus() {
    return Object.assign({}, status);
  }

  function baseHeaders(cfg, bearerToken) {
    const h = {
      apikey: cfg.anonKey,
      'Content-Type': 'application/json'
    };
    if (bearerToken) h.Authorization = `Bearer ${bearerToken}`;
    return h;
  }

  async function parseJsonSafe(res) {
    const text = await res.text();
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch (_e) {
      return { message: text };
    }
  }

  async function ensureFreshSession(opts) {
    const silent = Boolean(opts && opts.silent);
    const cfg = loadConfig();
    if (!isSignedIn(cfg)) return null;

    const expiresAt = Number(cfg.session.expires_at || 0);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!expiresAt || expiresAt - nowSec > 90) {
      return cfg;
    }

    if (!cfg.session.refresh_token) return silent ? null : cfg;

    try {
      const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: baseHeaders(cfg),
        body: JSON.stringify({ refresh_token: cfg.session.refresh_token })
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data || !data.access_token) {
        throw new Error((data && (data.error_description || data.msg || data.message)) || 'Session expired. Please sign in again.');
      }
      cfg.session = {
        access_token: data.access_token,
        refresh_token: data.refresh_token || cfg.session.refresh_token,
        expires_at: data.expires_at || nowSec + Number(data.expires_in || 3600),
        user: data.user || cfg.session.user
      };
      saveConfig(cfg);
      return cfg;
    } catch (err) {
      if (silent) return null;
      updateStatus('error', 'Sign in needed', err.message);
      throw err;
    }
  }

  async function signUp(email, password) {
    const cfg = loadConfig();
    if (!isConfigured(cfg)) throw new Error('Save your Supabase Project URL and anon key first.');
    const res = await fetch(`${cfg.url}/auth/v1/signup`, {
      method: 'POST',
      headers: baseHeaders(cfg),
      body: JSON.stringify({ email: String(email || '').trim(), password: String(password || '') })
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error((data && (data.error_description || data.msg || data.message)) || 'Could not create account.');
    }
    if (data && data.access_token && data.user) {
      cfg.session = {
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_at: data.expires_at || Math.floor(Date.now() / 1000) + Number(data.expires_in || 3600),
        user: data.user
      };
      saveConfig(cfg);
      updateStatus('ready', 'Signed in — ready to sync');
      return { needsEmailConfirm: false, email: data.user.email };
    }
    return { needsEmailConfirm: true, email: String(email || '').trim() };
  }

  async function signIn(email, password) {
    const cfg = loadConfig();
    if (!isConfigured(cfg)) throw new Error('Save your Supabase Project URL and anon key first.');
    const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: baseHeaders(cfg),
      body: JSON.stringify({ email: String(email || '').trim(), password: String(password || '') })
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data || !data.access_token) {
      throw new Error((data && (data.error_description || data.msg || data.message)) || 'Wrong email or password.');
    }
    cfg.session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: data.expires_at || Math.floor(Date.now() / 1000) + Number(data.expires_in || 3600),
      user: data.user
    };
    saveConfig(cfg);
    updateStatus('ready', 'Signed in — syncing...');
    return cfg.session.user;
  }

  function signOut() {
    const cfg = loadConfig();
    cfg.session = null;
    saveConfig(cfg);
    updateStatus(isConfigured(cfg) ? 'ready' : 'local', isConfigured(cfg) ? 'Cloud set up (signed out)' : 'Saved in browser');
  }

  function disconnect() {
    try {
      window.localStorage.removeItem(SYNC_STORAGE_KEY);
    } catch (_e) {}
    if (pushTimer) {
      window.clearTimeout(pushTimer);
      pushTimer = null;
    }
    updateStatus('local', 'Saved in browser');
  }

  async function uploadRawState(appState) {
    if (!navigator.onLine) {
      updateStatus('offline', 'Offline — saved locally');
      return { ok: false, offline: true };
    }
    const cfg = await ensureFreshSession();
    if (!cfg) return { ok: false, skipped: true };

    updateStatus('syncing', 'Syncing to cloud...');
    const nowIso = new Date().toISOString();
    appState.meta = appState.meta || {};
    appState.meta.lastSavedAt = appState.meta.lastSavedAt || nowIso;

    try {
      const res = await fetch(`${cfg.url}/rest/v1/creator_sync?on_conflict=user_id`, {
        method: 'POST',
        headers: Object.assign({}, baseHeaders(cfg, cfg.session.access_token), {
          Prefer: 'resolution=merge-duplicates,return=minimal'
        }),
        body: JSON.stringify({
          user_id: cfg.session.user.id,
          data: appState,
          updated_at: nowIso
        })
      });
      if (!res.ok) {
        const errData = await parseJsonSafe(res);
        throw new Error((errData && (errData.message || errData.hint || errData.details)) || `Sync failed (${res.status}).`);
      }
      cfg.lastSyncedAt = nowIso;
      saveConfig(cfg);
      updateStatus('synced', 'Cloud synced');
      return { ok: true, syncedAt: nowIso };
    } catch (err) {
      updateStatus('error', 'Sync paused — saved locally', err.message);
      return { ok: false, error: err.message };
    }
  }

  async function pullState() {
    if (!navigator.onLine) {
      updateStatus('offline', 'Offline — saved locally');
      return { ok: false, offline: true };
    }
    const cfg = await ensureFreshSession();
    if (!cfg) return { ok: false, skipped: true };

    updateStatus('syncing', 'Checking cloud...');
    try {
      const uid = encodeURIComponent(cfg.session.user.id);
      const res = await fetch(`${cfg.url}/rest/v1/creator_sync?user_id=eq.${uid}&select=data,updated_at`, {
        method: 'GET',
        headers: baseHeaders(cfg, cfg.session.access_token)
      });
      const rows = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error((rows && (rows.message || rows.hint || rows.details)) || `Pull failed (${res.status}).`);
      }
      const row = Array.isArray(rows) ? rows[0] : null;
      if (!row || !row.data) {
        return { ok: true, empty: true };
      }
      cfg.lastSyncedAt = row.updated_at || new Date().toISOString();
      saveConfig(cfg);
      updateStatus('synced', 'Cloud synced');
      return { ok: true, data: row.data, updatedAt: row.updated_at };
    } catch (err) {
      updateStatus('error', 'Sync paused — saved locally', err.message);
      return { ok: false, error: err.message };
    }
  }

  /**
   * Safe two-way sync:
   * 1) Always pulls the latest cloud snapshot first.
   * 2) Saves an automatic local pre-sync backup before changing real local data
   *    (or on first sign-in on a device).
   * 3) Merges item-by-item via Storage.mergeStates so stale devices never wipe
   *    newer edits on another device.
   * 4) Applies merged changes locally (if any) and pushes merged state up only
   *    when the cloud needs updating (or forcePush is requested).
   */
  async function runSyncOnce(appState, onApplyRemote, opts) {
    const options = opts || {};
    const applyFn = typeof onApplyRemote === 'function' ? onApplyRemote : boundOnApplyRemote;
    const S = window.Storage;

    if (!navigator.onLine) {
      updateStatus('offline', 'Offline — saved locally');
      return { ok: false, offline: true };
    }
    let cfg;
    try {
      cfg = await ensureFreshSession();
    } catch (err) {
      return { ok: false, authError: true, error: err && err.message ? err.message : 'Session expired.' };
    }
    if (!cfg) return { ok: false, skipped: true };

    const pullRes = await pullState();
    if (!pullRes.ok) {
      return pullRes;
    }

    if (pullRes.empty) {
      const pushRes = await uploadRawState(appState);
      return Object.assign({
        emptyRemote: true,
        localChanged: false,
        remoteChanged: Boolean(pushRes.ok),
        backupSaved: false
      }, pushRes);
    }

    if (!S || typeof S.mergeStates !== 'function') {
      // Fallback if Storage.mergeStates is unavailable.
      if (applyFn) applyFn(pullRes.data);
      return { ok: true, localChanged: true, remoteChanged: false, backupSaved: false };
    }

    const remoteNormalized = S.normalizeState(pullRes.data);
    if (pullRes.updatedAt && (!remoteNormalized.meta.lastSavedAt || Date.parse(pullRes.updatedAt) > Date.parse(remoteNormalized.meta.lastSavedAt))) {
      remoteNormalized.meta.lastSavedAt = pullRes.updatedAt;
    }

    const mergedResult = S.mergeStates(appState, remoteNormalized);
    let backupSaved = false;
    let firstSignInBackupSaved = false;

    const needsFirstSignInBackup = Boolean(
      options.isFirstSignIn && (S.hasRealData(appState) || appState.posts.length > 0)
    );
    const needsMergeBackup = Boolean(
      mergedResult.localChanged && S.hasRealData(appState)
    );

    if (needsFirstSignInBackup && typeof S.saveFirstSignInBackup === 'function') {
      const hadFirst = typeof S.getFirstSignInBackup === 'function' && Boolean(S.getFirstSignInBackup());
      const firstRes = S.saveFirstSignInBackup(
        appState,
        'Automatic safety backup before first sign-in & cloud merge'
      );
      if (!firstRes || !firstRes.ok) {
        const errMsg = (firstRes && firstRes.error) || 'Could not save your first sign-in safety backup. Sync paused so your local data stays untouched.';
        updateStatus('error', 'Sync paused — storage full', errMsg);
        return {
          ok: false,
          snapshotFailed: true,
          quotaExceeded: Boolean(firstRes && firstRes.quotaExceeded),
          error: errMsg,
          localChanged: false,
          remoteChanged: false,
          backupSaved: false
        };
      }
      firstSignInBackupSaved = !hadFirst;
      backupSaved = true;

      // If a first sign-in snapshot already existed from an earlier sign-in and this
      // sign-in is about to merge cloud changes, also capture the rolling pre-merge slot.
      if (hadFirst && needsMergeBackup && typeof S.savePreSyncBackup === 'function') {
        const rollRes = S.savePreSyncBackup(appState, 'Automatic safety backup before signing in & merging cloud changes');
        if (!rollRes || !rollRes.ok) {
          const errMsg = (rollRes && rollRes.error) || 'Could not save your pre-merge safety backup. Sync paused so your local data stays untouched.';
          updateStatus('error', 'Sync paused — storage full', errMsg);
          return {
            ok: false,
            snapshotFailed: true,
            quotaExceeded: Boolean(rollRes && rollRes.quotaExceeded),
            error: errMsg,
            localChanged: false,
            remoteChanged: false,
            backupSaved: false
          };
        }
      }
    } else if (needsMergeBackup && typeof S.savePreSyncBackup === 'function') {
      const snapRes = S.savePreSyncBackup(appState, 'Automatic safety backup before merging cloud changes');
      if (!snapRes || !snapRes.ok) {
        const errMsg = (snapRes && snapRes.error) || 'Could not save a safety backup before merging. Sync paused so your local data stays untouched.';
        updateStatus('error', 'Sync paused — storage full', errMsg);
        return {
          ok: false,
          snapshotFailed: true,
          quotaExceeded: Boolean(snapRes && snapRes.quotaExceeded),
          error: errMsg,
          localChanged: false,
          remoteChanged: false,
          backupSaved: false
        };
      }
      backupSaved = true;
    }

    if (mergedResult.localChanged) {
      let appliedOk = true;
      if (applyFn) {
        const ret = applyFn(mergedResult.state, mergedResult);
        if (ret === false) appliedOk = false;
      } else {
        const prevBackup = JSON.parse(JSON.stringify(appState));
        Object.keys(appState).forEach((k) => delete appState[k]);
        Object.assign(appState, mergedResult.state);
        const savedOk = S.saveState(appState, { skipSync: true, preserveTimestamp: true, fromSync: true });
        if (!savedOk) {
          Object.keys(appState).forEach((k) => delete appState[k]);
          Object.assign(appState, prevBackup);
          appliedOk = false;
        }
      }
      if (!appliedOk) {
        const lastErr = typeof S.getLastStorageError === 'function' ? S.getLastStorageError() : null;
        const errMsg = (lastErr && lastErr.message) || 'Browser storage is full — merged changes could not be saved locally.';
        updateStatus('error', 'Sync paused — storage full', errMsg);
        return {
          ok: false,
          storageFailed: true,
          quotaExceeded: Boolean(lastErr && lastErr.quotaExceeded),
          error: errMsg,
          localChanged: false,
          remoteChanged: false,
          backupSaved
        };
      }
    }

    if (mergedResult.remoteChanged || options.forcePush) {
      const pushRes = await uploadRawState(mergedResult.state);
      if (!pushRes.ok) {
        return Object.assign({
          localChanged: mergedResult.localChanged,
          remoteChanged: false,
          backupSaved,
          firstSignInBackupSaved,
          summary: mergedResult.summary
        }, pushRes);
      }
      return {
        ok: true,
        syncedAt: pushRes.syncedAt,
        localChanged: mergedResult.localChanged,
        remoteChanged: true,
        backupSaved,
        firstSignInBackupSaved,
        summary: mergedResult.summary
      };
    }

    updateStatus('synced', 'Cloud synced');
    return {
      ok: true,
      syncedAt: pullRes.updatedAt || new Date().toISOString(),
      localChanged: mergedResult.localChanged,
      remoteChanged: false,
      backupSaved,
      firstSignInBackupSaved,
      summary: mergedResult.summary
    };
  }

  async function syncNow(appState, onApplyRemote, opts) {
    if (appState && !boundAppState) boundAppState = appState;
    if (typeof onApplyRemote === 'function' && !boundOnApplyRemote) boundOnApplyRemote = onApplyRemote;

    if (syncInFlight) {
      queuedSync = {
        appState: appState || boundAppState,
        onApplyRemote: onApplyRemote || boundOnApplyRemote,
        opts: Object.assign({}, (queuedSync && queuedSync.opts) || {}, opts || {})
      };
      return syncInFlight;
    }

    const targetState = appState || boundAppState;
    const targetApply = onApplyRemote || boundOnApplyRemote;
    syncInFlight = runSyncOnce(targetState, targetApply, opts).finally(() => {
      syncInFlight = null;
      if (queuedSync) {
        const next = queuedSync;
        queuedSync = null;
        syncNow(next.appState, next.onApplyRemote, next.opts);
      }
    });
    return syncInFlight;
  }

  async function pushState(appState, opts) {
    return syncNow(appState, boundOnApplyRemote, Object.assign({ forcePush: false }, opts || {}));
  }

  /**
   * Called automatically on every local save (debounced so rapid typing
   * doesn't spam the free cloud tier). Uses safe pull-merge-push so an older
   * device never overwrites newer cloud work.
   */
  function schedulePush(appState) {
    if (appState) boundAppState = appState;
    if (!isSignedIn()) return;
    if (pushTimer) window.clearTimeout(pushTimer);
    pushTimer = window.setTimeout(() => {
      pushTimer = null;
      syncNow(appState || boundAppState, boundOnApplyRemote, { reason: 'auto-save' });
    }, 1200);
  }

  /**
   * Builds a shareable phone setup string containing ONLY the public
   * Supabase Project URL and public anon key (NEVER password or tokens).
   */
  function buildSetupCode(cfg) {
    const c = cfg || loadConfig();
    if (!isConfigured(c)) return '';
    return btoa(JSON.stringify({ u: c.url, k: c.anonKey }));
  }

  function applySetupCode(code) {
    const decoded = JSON.parse(atob(String(code || '').trim()));
    if (!decoded || !decoded.u || !decoded.k) {
      throw new Error('That setup code looks incomplete.');
    }
    const cfg = loadConfig();
    cfg.url = String(decoded.u).trim().replace(/\/+$/, '');
    cfg.anonKey = String(decoded.k).trim();
    saveConfig(cfg);
    updateStatus('ready', 'Cloud set up — sign in to sync');
    return cfg;
  }

  /**
   * Automatically imports `#sync=<code_here>` if a user opens the app on
   * their phone using their copied Phone Setup Link.
   */
  function checkUrlHashForSetup() {
    try {
      const hash = window.location.hash || '';
      const match = hash.match(/sync=([A-Za-z0-9+/=_-]+)/);
      if (!match) return false;
      applySetupCode(decodeURIComponent(match[1]));
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
      return true;
    } catch (_err) {
      return false;
    }
  }

  /**
   * Initializes status label, binds online/offline safe merge handlers, and
   * performs a safe merge sync when opening the app (if signed in).
   */
  async function initAutoSync(appState, onApplyRemote) {
    boundAppState = appState;
    boundOnApplyRemote = onApplyRemote;

    if (!listenersBound) {
      listenersBound = true;
      window.addEventListener('online', () => {
        if (isSignedIn() && boundAppState) {
          syncNow(boundAppState, boundOnApplyRemote, { reason: 'reconnect' });
        }
      });
      window.addEventListener('offline', () => {
        if (isSignedIn()) updateStatus('offline', 'Offline — saved locally');
      });
    }

    const autoConfigured = checkUrlHashForSetup();
    const cfg = loadConfig();
    if (!isConfigured(cfg)) {
      updateStatus('local', 'Saved in browser');
      return { autoConfigured };
    }
    if (!isSignedIn(cfg)) {
      updateStatus('ready', 'Cloud set up — sign in');
      return { autoConfigured };
    }

    const syncRes = await syncNow(appState, onApplyRemote, { reason: 'init' });
    return { autoConfigured, syncRes };
  }

  const STORAGE_BUCKET = 'creator-media';

  const SUPABASE_STORAGE_SQL = `-- Optional: Enables direct audio/video/image uploads inside Posting Packs (1 GB free)
-- Run in Supabase -> SQL Editor -> New Query -> Run
insert into storage.buckets (id, name, public, file_size_limit)
values ('creator-media', 'creator-media', false, 52428800)
on conflict (id) do nothing;

drop policy if exists "Own creator media select" on storage.objects;
drop policy if exists "Own creator media insert" on storage.objects;
drop policy if exists "Own creator media update" on storage.objects;
drop policy if exists "Own creator media delete" on storage.objects;

create policy "Own creator media select" on storage.objects
  for select using (
    bucket_id = 'creator-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
create policy "Own creator media insert" on storage.objects
  for insert with check (
    bucket_id = 'creator-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
create policy "Own creator media update" on storage.objects
  for update using (
    bucket_id = 'creator-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
create policy "Own creator media delete" on storage.objects
  for delete using (
    bucket_id = 'creator-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );`;

  function encodeStoragePath(path) {
    return String(path || '')
      .split('/')
      .filter(Boolean)
      .map(encodeURIComponent)
      .join('/');
  }

  function sanitizeFilename(name) {
    return String(name || 'file')
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/_+/g, '_')
      .slice(-80);
  }

  function inferKind(mime, filename) {
    const m = String(mime || '').toLowerCase();
    const f = String(filename || '').toLowerCase();
    if (m.startsWith('audio/') || /\.(mp3|m4a|wav|aac|ogg|flac)$/i.test(f)) return 'audio';
    if (m.startsWith('video/') || /\.(mp4|mov|webm|m4v|avi)$/i.test(f)) return 'video';
    if (m.startsWith('image/') || /\.(png|jpe?g|gif|webp|heic)$/i.test(f)) return 'image';
    return 'other';
  }

  async function uploadMediaFile(postId, file) {
    if (!navigator.onLine) throw new Error('You appear to be offline. Reconnect to upload files.');
    const cfg = await ensureFreshSession();
    if (!cfg) throw new Error('Sign in to Cloud Sync in Settings first to upload files.');

    const maxBytes = 50 * 1024 * 1024; // Supabase free-tier single-file limit (50 MB)
    if (file.size > maxBytes) {
      throw new Error('This file is over 50 MB (Supabase free plan limit). Upload it to Google Drive/iCloud and attach the link instead!');
    }

    const safeName = sanitizeFilename(file.name);
    const storagePath = `${cfg.session.user.id}/${sanitizeFilename(postId)}/${Date.now()}_${safeName}`;
    const url = `${cfg.url}/storage/v1/object/${STORAGE_BUCKET}/${encodeStoragePath(storagePath)}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${cfg.session.access_token}`,
        'Content-Type': file.type || 'application/octet-stream',
        'x-upsert': 'true'
      },
      body: file
    });

    if (!res.ok) {
      const errData = await parseJsonSafe(res);
      const msg = (errData && (errData.message || errData.error || errData.msg)) || `Upload failed (${res.status}).`;
      if (/bucket/i.test(msg) || res.status === 404) {
        throw new Error('Storage bucket not set up yet. Open Settings → Automatic Cloud Sync → File Uploads Setup and run the one-time SQL in Supabase.');
      }
      throw new Error(msg);
    }

    return {
      source: 'supabase',
      storagePath,
      name: file.name,
      mime: file.type || '',
      size: file.size,
      kind: inferKind(file.type, file.name)
    };
  }

  async function getSignedMediaUrl(storagePath, expiresIn) {
    if (!navigator.onLine) throw new Error('Offline — cannot load cloud file right now.');
    const cfg = await ensureFreshSession();
    if (!cfg) throw new Error('Sign in to Cloud Sync in Settings to play or download uploaded files.');

    const url = `${cfg.url}/storage/v1/object/sign/${STORAGE_BUCKET}/${encodeStoragePath(storagePath)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: baseHeaders(cfg, cfg.session.access_token),
      body: JSON.stringify({ expiresIn: expiresIn || 3600 })
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data || (!data.signedURL && !data.signedUrl)) {
      throw new Error((data && (data.message || data.error)) || 'Could not open this cloud file.');
    }
    const rawSigned = data.signedURL || data.signedUrl;
    if (/^https?:\/\//i.test(rawSigned)) return rawSigned;
    const pathPart = rawSigned.startsWith('/storage/v1') ? rawSigned : `/storage/v1${rawSigned.startsWith('/') ? '' : '/'}${rawSigned}`;
    return `${cfg.url}${pathPart}`;
  }

  async function deleteMediaFile(storagePath) {
    if (!navigator.onLine) throw new Error('Offline — reconnect to delete the cloud file.');
    const cfg = await ensureFreshSession();
    if (!cfg) return { ok: false, skipped: true };

    const url = `${cfg.url}/storage/v1/object/${STORAGE_BUCKET}/${encodeStoragePath(storagePath)}`;
    const res = await fetch(url, {
      method: 'DELETE',
      headers: baseHeaders(cfg, cfg.session.access_token)
    });
    if (!res.ok && res.status !== 404) {
      const errData = await parseJsonSafe(res);
      throw new Error((errData && (errData.message || errData.error)) || `Could not delete cloud file (${res.status}).`);
    }
    return { ok: true };
  }

  const AI_TIMEOUT_MS = 35000;
  const AI_PACK_TIMEOUT_MS = 70000;
  const AI_SLOW_MESSAGE = 'Lark is taking too long to think right now. Try again in a minute!';

  async function invokeBirdieAI(payload) {
    if (!navigator.onLine) {
      throw new Error('You appear to be offline. Reconnect to ask Lark AI!');
    }
    const cfg = await ensureFreshSession();
    if (!cfg) {
      throw new Error('Sign in to Cloud Sync in Settings first so Lark AI can stay private to your account.');
    }

    const url = `${cfg.url}/functions/v1/birdie-ai`;
    // Always stop waiting eventually, a little after the function's own limit, so Send can never get stuck.
    const waitMs = payload && payload.mode === 'draft_pack' ? AI_PACK_TIMEOUT_MS : AI_TIMEOUT_MS;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), waitMs);
    let res;
    let data;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: baseHeaders(cfg, cfg.session.access_token),
        body: JSON.stringify(payload || {}),
        signal: ctrl.signal
      });
      data = await parseJsonSafe(res);
    } catch (err) {
      if (ctrl.signal.aborted) throw new Error(AI_SLOW_MESSAGE);
      throw err;
    } finally {
      clearTimeout(timer);
    }
    if (ctrl.signal.aborted) throw new Error(AI_SLOW_MESSAGE);
    if (res.status === 404) {
      throw new Error('The birdie-ai function is not deployed in Supabase yet. Open Settings → Lark AI to finish the 2-minute setup!');
    }
    if (!res.ok || (data && data.error)) {
      throw new Error((data && (data.error || data.message)) || `Lark AI error (${res.status}).`);
    }
    return data;
  }

  async function invokeSheetImport(opts) {
    const silent = Boolean(opts && opts.silent);
    if (!navigator.onLine) {
      if (silent) return null;
      throw new Error('You appear to be offline. Reconnect to import from your Google Sheet.');
    }
    const cfg = await ensureFreshSession({ silent });
    if (!cfg) {
      if (silent) return null;
      throw new Error('Sign in to Cloud Sync in Settings first so your Sheet import stays private to your account.');
    }

    const url = `${cfg.url}/functions/v1/sheet-import`;
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: baseHeaders(cfg, cfg.session.access_token),
        body: JSON.stringify({})
      });
    } catch (err) {
      if (silent) return null;
      throw err;
    }

    const data = await parseJsonSafe(res);
    if (res.status === 404) {
      if (silent) return null;
      throw new Error('The sheet-import function is not deployed in Supabase yet. Open Settings -> Private Google Sheet Import to finish setup.');
    }
    if (!res.ok || (data && data.error)) {
      if (silent) return null;
      throw new Error((data && (data.error || data.message)) || `Sheet import error (${res.status}).`);
    }
    return data;
  }

  window.CloudSync = {
    STORAGE_BUCKET,
    SUPABASE_SETUP_SQL,
    SUPABASE_STORAGE_SQL,
    loadConfig,
    saveConfig,
    isConfigured,
    isSignedIn,
    getStatus,
    updateStatus,
    signUp,
    signIn,
    signOut,
    disconnect,
    pushState,
    pullState,
    syncNow,
    schedulePush,
    uploadMediaFile,
    getSignedMediaUrl,
    deleteMediaFile,
    invokeBirdieAI,
    invokeSheetImport,
    buildSetupCode,
    applySetupCode,
    initAutoSync
  };
})(window);
