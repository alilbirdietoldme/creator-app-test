/* ==========================================================================
   Storage, Settings, Backup Export/Import & Safe Utilities
   Persists everything in browser localStorage so it survives refreshes
   and works completely offline (including double-clicking index.html).
   ========================================================================== */

(function (window) {
  'use strict';

  const STORAGE_KEY = 'creator_command_center_v1';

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
        lastSavedAt: null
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

    base.posts = Array.isArray(raw.posts) ? raw.posts : [];
    base.todayTasks = Array.isArray(raw.todayTasks) ? raw.todayTasks : [];
    base.ideas = Array.isArray(raw.ideas) ? raw.ideas : [];
    base.collabs = Array.isArray(raw.collabs) ? raw.collabs : [];
    base.broll = Array.isArray(raw.broll) ? raw.broll : [];
    base.boards = Array.isArray(raw.boards) ? raw.boards : [];
    base.weeklyRhythm = Object.assign({ postsPerDay: 1 }, raw.weeklyRhythm || {});
    base.meta = Object.assign({ seededPhase1: false, lastSavedAt: null }, raw.meta || {});
    return base;
  }

  function loadState() {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (!saved) return createEmptyState();
      return normalizeState(JSON.parse(saved));
    } catch (err) {
      console.warn('Could not load saved state:', err);
      return createEmptyState();
    }
  }

  function saveState(state, opts) {
    try {
      state.meta = state.meta || {};
      if (!opts || !opts.preserveTimestamp) {
        state.meta.lastSavedAt = new Date().toISOString();
      }
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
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
    DEFAULT_COLORS,
    DEFAULT_STATUSES,
    getDefaultSettings,
    createEmptyState,
    normalizeState,
    loadState,
    saveState,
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
