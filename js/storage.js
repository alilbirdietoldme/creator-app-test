/* ==========================================================================
   Storage, Settings, Backup Export/Import & Safe Utilities
   Persists everything in browser localStorage so it survives refreshes
   and works completely offline (including double-clicking index.html).
   ========================================================================== */

(function (window) {
  'use strict';

  const STORAGE_KEY = 'creator_command_center_v1';
  const PRESYNC_BACKUP_KEY = 'creator_command_center_presync_backup_v1';
  const COLLECTION_KEYS = ['posts', 'todayTasks', 'ideas', 'collabs', 'broll', 'boards'];
  const TOMBSTONE_TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90 days

  let lastPersistedSnapshot = null;

  const DEFAULT_STATUSES = [
    'Idea',
    'Scripted',
    'Filmed',
    'Edited',
    'Scheduled',
    'Posted'
  ];

  const DEFAULT_COLORS = {
    blue: '#74BFE0',
    cream: '#FAF1E1',
    tan: '#DCC096',
    brown: '#4A2F22',
    red: '#C84038'
  };

  function getDefaultSettings() {
    return {
      brandName: 'My Creator Brand',
      handle: '@mycreatorbrand',
      colors: Object.assign({}, DEFAULT_COLORS),
      platforms: ['TikTok', 'YouTube', 'Facebook', 'Pinterest'],
      pillars: [
        'Nostalgia & Rediscovery',
        'AI for Everyday Life',
        'Creator Growth',
        'Real Life & Reinvention'
      ],
      postTypes: [
        { id: 'regular', label: 'Regular', color: '#347798' },
        { id: 'tiktok-shop', label: 'TikTok Shop', color: '#C84038' },
        { id: 'walmart-creator', label: 'Walmart Creator', color: '#B57935' },
        { id: 'brand-collab', label: 'Brand Collab', color: '#6E4B37' }
      ],
      statuses: DEFAULT_STATUSES.slice()
    };
  }

  function createEmptyState() {
    return {
      version: 1,
      settings: getDefaultSettings(),
      posts: [],
      todayTasks: [],
      ideas: [],
      collabs: [],
      broll: [],
      boards: [],
      weeklyRhythm: { postsPerDay: 1 },
      meta: {
        seededPhase1: false,
        seededPhase2: false,
        lastSavedAt: null,
        settingsUpdatedAt: null,
        weeklyRhythmUpdatedAt: null,
        sampleClearedAt: null,
        deletedItems: {}
      }
    };
  }

  function uid(prefix) {
    return `${prefix || 'id'}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function toISODate(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseISODate(iso) {
    if (!iso || typeof iso !== 'string') return new Date();
    const parts = iso.split('-').map(Number);
    return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
  }

  function addDays(baseDate, delta) {
    const d = baseDate instanceof Date ? new Date(baseDate) : parseISODate(baseDate);
    d.setDate(d.getDate() + delta);
    return toISODate(d);
  }

  function formatReadableDate(iso) {
    if (!iso) return 'No date';
    const d = parseISODate(iso);
    return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  }

  function formatMonthYear(dateObj) {
    return dateObj.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }

  function escapeHTML(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Count hashtags cleanly (#tag tokens, or comma/space-separated non-empty tokens if user forgets #).
   */
  function countHashtags(text) {
    const raw = String(text || '').trim();
    if (!raw) return 0;
    const explicit = raw.match(/#[\p{L}\p{N}_]+/gu);
    if (explicit && explicit.length > 0) {
      return explicit.length;
    }
    return raw.split(/[\s,]+/).filter(Boolean).length;
  }

  function slugify(str) {
    return String(str || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || uid('type');
  }

  function deepClone(obj) {
    try {
      return JSON.parse(JSON.stringify(obj));
    } catch (_err) {
      return obj;
    }
  }

  function parseTs(iso) {
    if (!iso) return 0;
    const ms = Date.parse(iso);
    return Number.isFinite(ms) ? ms : 0;
  }

  function maxIso() {
    let best = null;
    let bestMs = 0;
    for (let i = 0; i < arguments.length; i += 1) {
      const val = arguments[i];
      const ms = parseTs(val);
      if (ms > bestMs) {
        bestMs = ms;
        best = val;
      }
    }
    return best;
  }

  function canonicalize(value, omitKeys) {
    if (value === null || typeof value !== 'object') {
      return JSON.stringify(value);
    }
    if (Array.isArray(value)) {
      return '[' + value.map((v) => canonicalize(v, null)).join(',') + ']';
    }
    const keys = Object.keys(value)
      .filter((k) => (!omitKeys || !omitKeys[k]) && value[k] !== undefined)
      .sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalize(value[k], null)).join(',') + '}';
  }

  function itemSignature(item) {
    return canonicalize(item, { updatedAt: true });
  }

  function normalizeDeletedItems(rawDeleted) {
    const out = {};
    if (!rawDeleted || typeof rawDeleted !== 'object') return out;
    const cutoff = Date.now() - TOMBSTONE_TTL_MS;
    COLLECTION_KEYS.forEach((col) => {
      const bucket = rawDeleted[col];
      if (!bucket || typeof bucket !== 'object') return;
      const clean = {};
      Object.keys(bucket).forEach((id) => {
        const ts = parseTs(bucket[id]);
        if (ts > 0 && ts >= cutoff) {
          clean[id] = bucket[id];
        }
      });
      if (Object.keys(clean).length > 0) {
        out[col] = clean;
      }
    });
    return out;
  }

  function ensureCollectionIds(arr, prefix) {
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((item) => item && typeof item === 'object')
      .map((item) => {
        if (!item.id) {
          return Object.assign({ id: uid(prefix) }, item);
        }
        return item;
      });
  }

  /**
   * Deep-enough merge so older backups or partial saves stay safe.
   */
  function normalizeState(raw) {
    const base = createEmptyState();
    if (!raw || typeof raw !== 'object') return base;

    const settings = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
    base.settings.brandName = typeof settings.brandName === 'string' && settings.brandName.trim()
      ? settings.brandName : 'My Creator Brand';
    base.settings.handle = typeof settings.handle === 'string' ? settings.handle : '@mycreatorbrand';
    base.settings.colors = Object.assign({}, DEFAULT_COLORS, settings.colors || {});
    base.settings.platforms = Array.isArray(settings.platforms) && settings.platforms.length
      ? settings.platforms.filter(Boolean) : base.settings.platforms;
    base.settings.pillars = Array.isArray(settings.pillars) && settings.pillars.length
      ? settings.pillars.filter(Boolean) : base.settings.pillars;
    base.settings.postTypes = Array.isArray(settings.postTypes) && settings.postTypes.length
      ? settings.postTypes.filter((t) => t && t.label) : base.settings.postTypes;
    base.settings.statuses = Array.isArray(settings.statuses) && settings.statuses.length
      ? settings.statuses.filter(Boolean) : DEFAULT_STATUSES.slice();

    base.posts = ensureCollectionIds(raw.posts, 'post');
    base.todayTasks = ensureCollectionIds(raw.todayTasks, 'task');
    base.ideas = ensureCollectionIds(raw.ideas, 'idea');
    base.collabs = ensureCollectionIds(raw.collabs, 'collab');
    base.broll = ensureCollectionIds(raw.broll, 'broll');
    base.boards = ensureCollectionIds(raw.boards, 'board');
    base.weeklyRhythm = Object.assign({ postsPerDay: 1 }, raw.weeklyRhythm || {});

    const rawMeta = raw.meta && typeof raw.meta === 'object' ? raw.meta : {};
    base.meta = Object.assign({
      seededPhase1: false,
      seededPhase2: false,
      lastSavedAt: null,
      settingsUpdatedAt: null,
      weeklyRhythmUpdatedAt: null,
      sampleClearedAt: null,
      deletedItems: {}
    }, rawMeta);
    base.meta.deletedItems = normalizeDeletedItems(rawMeta.deletedItems);
    return base;
  }

  function hasRealData(state) {
    if (!state || typeof state !== 'object') return false;
    for (let i = 0; i < COLLECTION_KEYS.length; i += 1) {
      const list = Array.isArray(state[COLLECTION_KEYS[i]]) ? state[COLLECTION_KEYS[i]] : [];
      if (list.some((item) => item && !item.isSample)) {
        return true;
      }
    }
    const meta = state.meta || {};
    if (meta.settingsUpdatedAt || meta.weeklyRhythmUpdatedAt || meta.sampleClearedAt) {
      return true;
    }
    const del = meta.deletedItems || {};
    for (let i = 0; i < COLLECTION_KEYS.length; i += 1) {
      const bucket = del[COLLECTION_KEYS[i]];
      if (bucket && Object.keys(bucket).length > 0) return true;
    }
    return false;
  }

  function stampLocalChanges(state, prev, nowIso, opts) {
    state.meta = state.meta || {};
    state.meta.deletedItems = normalizeDeletedItems(state.meta.deletedItems);

    if (opts && opts.isSampleSeed) {
      return;
    }

    const prevState = prev || createEmptyState();
    const deletedItems = state.meta.deletedItems;

    COLLECTION_KEYS.forEach((col) => {
      const prevArr = Array.isArray(prevState[col]) ? prevState[col] : [];
      const curArr = Array.isArray(state[col]) ? state[col] : [];

      const prevMap = Object.create(null);
      prevArr.forEach((item) => {
        if (item && item.id) prevMap[item.id] = item;
      });

      const curIds = Object.create(null);
      curArr.forEach((item) => {
        if (!item || typeof item !== 'object') return;
        if (!item.id) item.id = uid(col);
        curIds[item.id] = true;

        const oldItem = prevMap[item.id];
        if (!oldItem) {
          if (!item.isSample && !item.updatedAt) {
            item.updatedAt = nowIso;
          } else if (!item.isSample) {
            item.updatedAt = nowIso;
          }
          if (deletedItems[col] && deletedItems[col][item.id]) {
            delete deletedItems[col][item.id];
          }
        } else if (itemSignature(oldItem) !== itemSignature(item)) {
          item.updatedAt = nowIso;
          if (deletedItems[col] && deletedItems[col][item.id]) {
            delete deletedItems[col][item.id];
          }
        }
      });

      prevArr.forEach((oldItem) => {
        if (!oldItem || !oldItem.id) return;
        if (!curIds[oldItem.id]) {
          if (!deletedItems[col]) deletedItems[col] = {};
          deletedItems[col][oldItem.id] = nowIso;
        }
      });

      if (deletedItems[col] && Object.keys(deletedItems[col]).length === 0) {
        delete deletedItems[col];
      }
    });

    if (canonicalize(prevState.settings) !== canonicalize(state.settings)) {
      state.meta.settingsUpdatedAt = nowIso;
    }
    if (canonicalize(prevState.weeklyRhythm) !== canonicalize(state.weeklyRhythm)) {
      state.meta.weeklyRhythmUpdatedAt = nowIso;
    }
  }

  function itemEffectiveTs(item, stateFallbackIso) {
    if (!item) return 0;
    const ownTs = parseTs(item.updatedAt);
    if (ownTs > 0) return ownTs;
    // Untouched sample items should never beat real cloud edits or deletes.
    if (item.isSample) return 0;
    return parseTs(item.createdAt) || parseTs(stateFallbackIso) || 1;
  }

  function stateContentSignature(state) {
    const clean = {
      settings: state.settings,
      weeklyRhythm: state.weeklyRhythm,
      sampleClearedAt: state.meta && state.meta.sampleClearedAt ? state.meta.sampleClearedAt : null,
      deletedItems: normalizeDeletedItems(state.meta && state.meta.deletedItems)
    };
    COLLECTION_KEYS.forEach((col) => {
      const list = Array.isArray(state[col]) ? state[col].slice() : [];
      list.sort((a, b) => String((a && a.id) || '').localeCompare(String((b && b.id) || '')));
      clean[col] = list;
    });
    return canonicalize(clean);
  }

  /**
   * Safe item-by-item merge of local and remote states.
   * - Different items edited on different devices BOTH survive.
   * - Same item edited on two devices keeps whichever edit has the newer updatedAt.
   * - Deletions win over older versions via tombstones, while newer edits win over older deletes.
   * - Untouched sample data on a fresh device never pollutes real cloud data.
   */
  function mergeStates(localRaw, remoteRaw) {
    const local = normalizeState(deepClone(localRaw));
    const remote = normalizeState(deepClone(remoteRaw));

    const localHasReal = hasRealData(local);
    const remoteHasReal = hasRealData(remote);
    const dropLocalUntouchedSamples = !localHasReal && remoteHasReal;
    const dropRemoteUntouchedSamples = !remoteHasReal && localHasReal;

    const effectiveSampleClearedAt = maxIso(
      local.meta && local.meta.sampleClearedAt,
      remote.meta && remote.meta.sampleClearedAt
    );
    const sampleClearedMs = parseTs(effectiveSampleClearedAt);

    const merged = createEmptyState();
    const mergedDeleted = {};
    let mergedAddedToLocal = 0;
    let mergedAddedToRemote = 0;

    COLLECTION_KEYS.forEach((col) => {
      const localArr = (local[col] || []).filter((item) => {
        if (!item) return false;
        if (dropLocalUntouchedSamples && item.isSample && !parseTs(item.updatedAt)) return false;
        return true;
      });
      const remoteArr = (remote[col] || []).filter((item) => {
        if (!item) return false;
        if (dropRemoteUntouchedSamples && item.isSample && !parseTs(item.updatedAt)) return false;
        return true;
      });

      const localMap = Object.create(null);
      const remoteMap = Object.create(null);
      const order = [];
      const seen = Object.create(null);

      // Preserve remote order first (familiar on new devices), then append local-only items.
      remoteArr.forEach((item) => {
        remoteMap[item.id] = item;
        if (!seen[item.id]) {
          seen[item.id] = true;
          order.push(item.id);
        }
      });
      localArr.forEach((item) => {
        localMap[item.id] = item;
        if (!seen[item.id]) {
          seen[item.id] = true;
          order.push(item.id);
        }
      });

      const localDel = (local.meta && local.meta.deletedItems && local.meta.deletedItems[col]) || {};
      const remoteDel = (remote.meta && remote.meta.deletedItems && remote.meta.deletedItems[col]) || {};
      const colDel = {};
      Object.keys(localDel).forEach((id) => {
        colDel[id] = maxIso(localDel[id], remoteDel[id]);
      });
      Object.keys(remoteDel).forEach((id) => {
        if (!colDel[id]) colDel[id] = remoteDel[id];
      });

      const localFallback = local.meta && local.meta.lastSavedAt;
      const remoteFallback = remote.meta && remote.meta.lastSavedAt;
      const outArr = [];

      order.forEach((id) => {
        const L = localMap[id];
        const R = remoteMap[id];
        const delIso = colDel[id] || null;
        const delMs = parseTs(delIso);

        let winner = null;
        let winMs = 0;
        if (L && R) {
          const lMs = itemEffectiveTs(L, localFallback);
          const rMs = itemEffectiveTs(R, remoteFallback);
          if (lMs > rMs) {
            winner = L;
            winMs = lMs;
          } else if (rMs > lMs) {
            winner = R;
            winMs = rMs;
          } else {
            // Equal timestamps: prefer non-sample over sample, else remote for consistency.
            winner = (!L.isSample && R.isSample) ? L : R;
            winMs = Math.max(lMs, rMs);
          }
        } else if (L) {
          winner = L;
          winMs = itemEffectiveTs(L, localFallback);
        } else if (R) {
          winner = R;
          winMs = itemEffectiveTs(R, remoteFallback);
        }

        if (!winner) return;

        // If sample data was cleared on either device, drop untouched sample items.
        if (winner.isSample && sampleClearedMs > 0 && winMs <= sampleClearedMs) {
          return;
        }

        // Compare winning item against any tombstone for this ID.
        if (delMs > 0 && delMs > winMs) {
          return;
        }
        if (delMs > 0 && winMs >= delMs) {
          delete colDel[id];
        }

        outArr.push(winner);
        if (!L) mergedAddedToLocal += 1;
        if (!R) mergedAddedToRemote += 1;
      });

      merged[col] = outArr;
      if (Object.keys(colDel).length > 0) {
        mergedDeleted[col] = colDel;
      }
    });

    // Settings merge: pick whichever was updated more recently (customized beats default).
    const defaultSettingsSig = canonicalize(getDefaultSettings());
    const localSettingsTs = parseTs(local.meta && local.meta.settingsUpdatedAt)
      || (canonicalize(local.settings) !== defaultSettingsSig ? (parseTs(local.meta && local.meta.lastSavedAt) || 1) : 0);
    const remoteSettingsTs = parseTs(remote.meta && remote.meta.settingsUpdatedAt)
      || (canonicalize(remote.settings) !== defaultSettingsSig ? (parseTs(remote.meta && remote.meta.lastSavedAt) || 1) : 0);

    if (localSettingsTs > remoteSettingsTs) {
      merged.settings = local.settings;
      merged.meta.settingsUpdatedAt = (local.meta && local.meta.settingsUpdatedAt) || (local.meta && local.meta.lastSavedAt) || null;
    } else {
      merged.settings = remote.settings;
      merged.meta.settingsUpdatedAt = (remote.meta && remote.meta.settingsUpdatedAt) || (remote.meta && remote.meta.lastSavedAt) || null;
    }

    // Weekly rhythm merge.
    const defaultRhythmSig = canonicalize({ postsPerDay: 1 });
    const localRhythmTs = parseTs(local.meta && local.meta.weeklyRhythmUpdatedAt)
      || (canonicalize(local.weeklyRhythm) !== defaultRhythmSig ? (parseTs(local.meta && local.meta.lastSavedAt) || 1) : 0);
    const remoteRhythmTs = parseTs(remote.meta && remote.meta.weeklyRhythmUpdatedAt)
      || (canonicalize(remote.weeklyRhythm) !== defaultRhythmSig ? (parseTs(remote.meta && remote.meta.lastSavedAt) || 1) : 0);

    if (localRhythmTs > remoteRhythmTs) {
      merged.weeklyRhythm = local.weeklyRhythm;
      merged.meta.weeklyRhythmUpdatedAt = (local.meta && local.meta.weeklyRhythmUpdatedAt) || (local.meta && local.meta.lastSavedAt) || null;
    } else {
      merged.weeklyRhythm = remote.weeklyRhythm;
      merged.meta.weeklyRhythmUpdatedAt = (remote.meta && remote.meta.weeklyRhythmUpdatedAt) || (remote.meta && remote.meta.lastSavedAt) || null;
    }

    merged.meta.seededPhase1 = Boolean((local.meta && local.meta.seededPhase1) || (remote.meta && remote.meta.seededPhase1));
    merged.meta.seededPhase2 = Boolean((local.meta && local.meta.seededPhase2) || (remote.meta && remote.meta.seededPhase2));
    merged.meta.sampleClearedAt = effectiveSampleClearedAt;
    merged.meta.deletedItems = normalizeDeletedItems(mergedDeleted);
    merged.meta.lastSavedAt = maxIso(
      local.meta && local.meta.lastSavedAt,
      remote.meta && remote.meta.lastSavedAt
    ) || new Date().toISOString();

    const mergedSig = stateContentSignature(merged);
    const localChanged = mergedSig !== stateContentSignature(local);
    const remoteChanged = mergedSig !== stateContentSignature(remote);

    return {
      state: merged,
      localChanged,
      remoteChanged,
      summary: {
        addedToLocal: mergedAddedToLocal,
        addedToRemote: mergedAddedToRemote
      }
    };
  }

  function loadState() {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (!saved) {
        const empty = createEmptyState();
        lastPersistedSnapshot = deepClone(empty);
        return empty;
      }
      const normalized = normalizeState(JSON.parse(saved));
      lastPersistedSnapshot = deepClone(normalized);
      return normalized;
    } catch (err) {
      console.warn('Could not load saved state:', err);
      const empty = createEmptyState();
      lastPersistedSnapshot = deepClone(empty);
      return empty;
    }
  }

  function saveState(state, opts) {
    try {
      state.meta = state.meta || {};
      const nowIso = new Date().toISOString();

      if (!opts || (!opts.preserveTimestamp && !opts.fromSync)) {
        stampLocalChanges(state, lastPersistedSnapshot, nowIso, opts);
        if (!opts || !opts.isSampleSeed) {
          state.meta.lastSavedAt = nowIso;
        }
      }

      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      lastPersistedSnapshot = deepClone(state);
      pulseSaveIndicator();
      if ((!opts || !opts.skipSync) && window.CloudSync && typeof window.CloudSync.schedulePush === 'function') {
        window.CloudSync.schedulePush(state);
      }
      return true;
    } catch (err) {
      console.warn('Could not save state:', err);
      return false;
    }
  }

  function savePreSyncBackup(state, reason) {
    try {
      const snapshot = {
        savedAt: new Date().toISOString(),
        reason: reason || 'Before cloud sync',
        data: deepClone(state)
      };
      window.localStorage.setItem(PRESYNC_BACKUP_KEY, JSON.stringify(snapshot));
      return snapshot;
    } catch (err) {
      console.warn('Could not save pre-sync safety snapshot:', err);
      return null;
    }
  }

  function getPreSyncBackup() {
    try {
      const raw = window.localStorage.getItem(PRESYNC_BACKUP_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.data || typeof parsed.data !== 'object') return null;
      return parsed;
    } catch (_err) {
      return null;
    }
  }

  function clearPreSyncBackup() {
    try {
      window.localStorage.removeItem(PRESYNC_BACKUP_KEY);
    } catch (_err) {}
  }

  function exportPreSyncBackup() {
    const snap = getPreSyncBackup();
    if (!snap || !snap.data) return false;
    exportBackup(snap.data);
    return true;
  }

  function pulseSaveIndicator() {
    const dot = document.querySelector('#localSaveNote .save-dot');
    if (!dot) return;
    dot.classList.add('pulse');
    window.setTimeout(() => dot.classList.remove('pulse'), 320);
  }

  function exportBackup(state) {
    const dateStamp = toISODate(new Date());
    const payload = JSON.stringify({
      app: 'My Creator Brand Command Center',
      exportedAt: new Date().toISOString(),
      data: state
    }, null, 2);

    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `creator-command-center-backup-${dateStamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function parseBackupFileText(text) {
    const parsed = JSON.parse(text);
    const candidate = parsed && parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
    if (!candidate || typeof candidate !== 'object' || !Array.isArray(candidate.posts)) {
      throw new Error('This file does not look like a Creator Command Center backup.');
    }
    return normalizeState(candidate);
  }

  function hasSampleData(state) {
    return (
      state.posts.some((p) => p.isSample) ||
      state.todayTasks.some((t) => t.isSample) ||
      state.ideas.some((i) => i.isSample) ||
      state.collabs.some((c) => c.isSample) ||
      state.broll.some((b) => b.isSample)
    );
  }

  function clearSampleData(state) {
    state.meta = state.meta || {};
    state.meta.sampleClearedAt = new Date().toISOString();
    state.posts = state.posts.filter((p) => !p.isSample);
    state.todayTasks = state.todayTasks.filter((t) => !t.isSample);
    state.ideas = state.ideas.filter((i) => !i.isSample);
    state.collabs = state.collabs.filter((c) => !c.isSample);
    state.broll = state.broll.filter((b) => !b.isSample);
    saveState(state);
  }

  /**
   * Reliable clipboard helper (handles both https/localhost and Windows file://).
   */
  async function copyText(text) {
    const value = String(text || '');
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(value);
        return true;
      } catch (_err) {
        // Fallback below
      }
    }
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (_e) {
      ok = false;
    }
    ta.remove();
    return ok;
  }

  window.Storage = {
    STORAGE_KEY,
    PRESYNC_BACKUP_KEY,
    COLLECTION_KEYS,
    DEFAULT_COLORS,
    DEFAULT_STATUSES,
    getDefaultSettings,
    createEmptyState,
    normalizeState,
    hasRealData,
    mergeStates,
    loadState,
    saveState,
    savePreSyncBackup,
    getPreSyncBackup,
    clearPreSyncBackup,
    exportPreSyncBackup,
    exportBackup,
    parseBackupFileText,
    hasSampleData,
    clearSampleData,
    uid,
    toISODate,
    parseISODate,
    addDays,
    formatReadableDate,
    formatMonthYear,
    escapeHTML,
    countHashtags,
    slugify,
    copyText
  };
})(window);
