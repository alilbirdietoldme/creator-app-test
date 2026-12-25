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

  async function ensureFreshSession() {
    const cfg = loadConfig();
    if (!isSignedIn(cfg)) return null;

    const expiresAt = Number(cfg.session.expires_at || 0);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!expiresAt || expiresAt - nowSec > 90) {
      return cfg;
    }

    if (!cfg.session.refresh_token) return cfg;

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

  async function pushState(appState) {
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
   * Called automatically on every local save (debounced so rapid typing
   * doesn't spam the free cloud tier).
   */
  function schedulePush(appState) {
    if (!isSignedIn()) return;
    if (pushTimer) window.clearTimeout(pushTimer);
    pushTimer = window.setTimeout(() => {
      pushTimer = null;
      pushState(appState);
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
   * Initializes status label & pulls newer cloud snapshot when opening or
   * returning to the tab (if signed in).
   */
  async function initAutoSync(appState, onApplyRemote) {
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

    const res = await pullState();
    if (res.ok && res.empty) {
      await pushState(appState);
    } else if (res.ok && res.data) {
      const remoteMs = Date.parse(res.updatedAt || (res.data.meta && res.data.meta.lastSavedAt) || 0) || 0;
      const localMs = Date.parse((appState.meta && appState.meta.lastSavedAt) || 0) || 0;
      if (remoteMs > localMs + 1000) {
        onApplyRemote(window.Storage.normalizeState(res.data));
      } else if (localMs > remoteMs + 1000) {
        await pushState(appState);
      }
    }

    window.addEventListener('online', () => {
      if (isSignedIn()) pushState(appState);
    });
    window.addEventListener('offline', () => {
      if (isSignedIn()) updateStatus('offline', 'Offline — saved locally');
    });

    return { autoConfigured };
  }

  window.CloudSync = {
    SUPABASE_SETUP_SQL,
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
    schedulePush,
    buildSetupCode,
    applySetupCode,
    initAutoSync
  };
})(window);
