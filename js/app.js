/* ==========================================================================
   My Creator Brand — Command Center (Phase 1 Core)
   Pure vanilla JS with zero build tools so it runs locally on Windows.
   ========================================================================== */

(function (window, document) {
  'use strict';

  const S = window.Storage;
  const B = window.Birdie;

  const appState = S.loadState();
  window.SampleData.seedPhase1IfNeeded(appState);
  window.SampleData.seedPhase2IfNeeded(appState);

  // Ephemeral UI state (not saved)
  const ui = {
    view: 'today',
    calView: 'month', // 'month' | 'week' | 'list'
    calAnchorDate: S.toISODate(new Date()),
    filters: {
      query: '',
      platform: '',
      postTypeId: '',
      pillar: '',
      status: ''
    },
    preSearchState: null,
    dragPostId: null,
    activePostId: null,
    todayBirdieMsg: B.Brain.getMessage('today_ready'),
    pendingSheetPlan: null,
    sheetBannerDeferred: false
  };

  // Expose a light hook for Phase 2/3 modules
  window.CreatorApp = {
    state: appState,
    ui,
    refresh: () => renderAll(),
    switchView: (v) => switchView(v),
    toast: (msg, opts) => showToast(msg, opts),
    openQuickCapture: () => openQuickCaptureModal(),
    openPostingPack: (postId, defaultDate, defaultPillar, opts) => openPostingPackModal(postId, defaultDate, defaultPillar, opts),
    openEditVideo: (opts) => window.EditVideo && window.EditVideo.openModal(opts),
    getPostType: (id) => getPostType(id),
    save: () => S.saveState(appState),
    searchHelpers: {
      textMatchesWordStarts: (hay, q) => textMatchesWordStarts(hay, q),
      postMatchesQuery: (post, q) => postMatchesQuery(post, q),
      sortPostsForSearch: (posts, todayISO) => sortPostsForSearch(posts, todayISO),
      extractPostLinks: (post, opts) => extractPostLinks(post, opts),
      classifyLink: (url) => classifyLink(url),
      buildPostNowChecklist: (post) => buildPostNowChecklist(post)
    },
    sheetChecker: {
      COOLDOWN_MS: 15 * 60 * 1000,
      checkSheetQuietly: (opts) => checkSheetQuietly(opts),
      renderSheetBannerSlot: () => renderSheetBannerSlot(),
      buildSheetNoticeSignature: (plan) => buildSheetNoticeSignature(plan),
      isUserTypingOrModalOpen: () => isUserTypingOrModalOpen(),
      getLastCheckAt: () => lastSheetCheckAt,
      setLastCheckAt: (ts) => { lastSheetCheckAt = Number(ts) || 0; }
    }
  };

  /* ---------- Color Helpers (for live editable theme) ---------- */
  function hexToRgb(hex) {
    const clean = String(hex || '').replace('#', '').trim();
    if (clean.length !== 6) return { r: 116, g: 191, b: 224 };
    const n = parseInt(clean, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function mixHex(hexA, hexB, weightA) {
    const a = hexToRgb(hexA);
    const b = hexToRgb(hexB);
    const w = Math.max(0, Math.min(1, weightA));
    const r = Math.round(a.r * w + b.r * (1 - w));
    const g = Math.round(a.g * w + b.g * (1 - w));
    const bl = Math.round(a.b * w + b.b * (1 - w));
    return `rgb(${r}, ${g}, ${bl})`;
  }

  function applyTheme() {
    const c = Object.assign({}, S.DEFAULT_COLORS, appState.settings.colors || {});
    const root = document.documentElement.style;
    root.setProperty('--color-blue', c.blue);
    root.setProperty('--color-blue-deep', mixHex(c.blue, '#1B3A4B', 0.45));
    root.setProperty('--color-blue-soft', mixHex(c.blue, '#FFFFFF', 0.38));
    root.setProperty('--color-blue-wash', mixHex(c.blue, '#FFFFFF', 0.16));

    root.setProperty('--color-cream', c.cream);
    root.setProperty('--color-cream-card', mixHex(c.cream, '#FFFFFF', 0.25));
    root.setProperty('--color-cream-deep', mixHex(c.cream, c.tan, 0.52));

    root.setProperty('--color-tan', c.tan);
    root.setProperty('--color-tan-deep', mixHex(c.tan, c.brown, 0.72));

    root.setProperty('--color-brown', c.brown);
    root.setProperty('--color-brown-mid', mixHex(c.brown, c.cream, 0.78));
    root.setProperty('--color-brown-soft', mixHex(c.brown, c.cream, 0.6));
    root.setProperty('--color-brown-dark', mixHex(c.brown, '#180E08', 0.62));

    root.setProperty('--color-red', c.red);
    root.setProperty('--color-red-deep', mixHex(c.red, '#2D0907', 0.72));
    root.setProperty('--color-red-soft', mixHex(c.red, '#FFFBF4', 0.14));

    const name = appState.settings.brandName || 'My Creator Brand';
    document.title = `${name} — Command Center`;
    const sbName = document.getElementById('sidebarBrandName');
    const sbHandle = document.getElementById('sidebarBrandHandle');
    const mName = document.getElementById('mobileBrandName');
    if (sbName) sbName.textContent = name;
    if (sbHandle) sbHandle.textContent = appState.settings.handle || '';
    if (mName) mName.textContent = name;
  }

  function renderBirds() {
    const sb = document.getElementById('sidebarBird');
    const mb = document.getElementById('mobileBird');
    if (sb) sb.innerHTML = B.getSVG('happy');
    if (mb) mb.innerHTML = B.getSVG('happy');
  }

  function updateChrome() {
    // Date display
    const dateEl = document.getElementById('topbarDate');
    if (dateEl) {
      dateEl.textContent = new Date().toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'long',
        day: 'numeric'
      });
    }

    // Active nav buttons
    document.querySelectorAll('[data-view]').forEach((btn) => {
      if (btn.disabled) return;
      btn.classList.toggle('active', btn.dataset.view === ui.view);
    });

    // Collab due-alert badge
    const alertBadge = document.getElementById('navCollabAlerts');
    if (alertBadge && window.BusinessTools) {
      const alertCount = window.BusinessTools.getActiveCollabAlerts(appState).length;
      alertBadge.textContent = String(alertCount);
      alertBadge.hidden = alertCount === 0;
    }

    // Ideas count badge
    const badge = document.getElementById('navIdeasCount');
    if (badge) {
      const count = appState.ideas.length;
      badge.textContent = String(count);
      badge.hidden = count === 0;
    }

    // Sample banner
    const banner = document.getElementById('sampleBanner');
    if (banner) {
      banner.hidden = !S.hasSampleData(appState);
    }
  }

  /* ---------- Toast Notifications (NO GREEN!) ---------- */
  function showToast(message, opts) {
    const stack = document.getElementById('toastStack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = 'toast' + (opts && opts.warn ? ' toast-warn' : '');
    el.innerHTML = `<span aria-hidden="true">${opts && opts.warn ? '!' : '&#10022;'}</span><span>${S.escapeHTML(message)}</span>`;
    stack.appendChild(el);
    window.setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.2s ease';
      window.setTimeout(() => el.remove(), 220);
    }, (opts && opts.duration) || 2600);
  }

  /* ---------- Domain Lookups ---------- */
  function getPostType(typeId) {
    return (
      appState.settings.postTypes.find((t) => t.id === typeId) ||
      appState.settings.postTypes[0] || { id: 'regular', label: 'Regular', color: '#347798' }
    );
  }

  function getNextDeadlinePost() {
    const todayISO = S.toISODate(new Date());
    const upcoming = appState.posts
      .filter((p) => p.status !== 'Posted' && p.date && p.date >= todayISO)
      .sort((a, b) => a.date.localeCompare(b.date));
    return upcoming[0] || null;
  }

  function ensureTop3Tasks() {
    return appState.todayTasks.slice(0, 3);
  }

  function escapeRegex(str) {
    return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function textMatchesWordStarts(haystack, rawQuery) {
    const q = String(rawQuery || '').trim().toLowerCase();
    if (!q) return true;
    const words = q.split(/\s+/).filter(Boolean);
    const hay = String(haystack || '').toLowerCase();
    return words.every((w) => {
      if (/^[a-z0-9]/i.test(w)) {
        return new RegExp(`(?:^|[^a-z0-9])${escapeRegex(w)}`, 'i').test(hay);
      }
      return hay.includes(w);
    });
  }

  function buildPostSearchText(post) {
    if (!post) return '';
    const eb = post.editBrief || {};
    const pt = getPostType(post.postTypeId);
    return [
      post.id,
      post.sheetId,
      post.title,
      post.hook,
      post.script,
      post.caption,
      post.notes,
      post.postingPackRaw,
      post.onScreenText,
      post.pinnedComment,
      post.seoKeywords,
      post.altText,
      post.facebookPost,
      post.pinterestTitle,
      post.pinterestDescription,
      post.youtubeTitle,
      post.youtubeDescription,
      post.productBrand,
      post.productName,
      post.platform,
      post.platformRaw,
      Array.isArray(post.platforms) ? post.platforms.join(' ') : '',
      post.status,
      post.series,
      post.pillar,
      post.format,
      post.postTypeLabel,
      pt && pt.label,
      post.date,
      post.postedLink,
      post.productLink,
      post.hashtags,
      eb.extraNotes,
      eb.customRequestText
    ]
      .filter(Boolean)
      .join(' \n ');
  }

  function postMatchesQuery(post, rawQuery) {
    const q = String(rawQuery || '').trim();
    if (!q) return true;
    return textMatchesWordStarts(buildPostSearchText(post), q);
  }

  function getPostTimeBucket(post, todayISO) {
    const d = String((post && post.date) || '').trim();
    if (!d) return 1; // undated
    return d >= todayISO ? 0 : 2; // 0 = upcoming (incl. today), 2 = past
  }

  function sortPostsForSearch(posts, todayOverride) {
    const todayISO = todayOverride || S.toISODate(new Date());
    return posts.slice().sort((a, b) => {
      const ba = getPostTimeBucket(a, todayISO);
      const bb = getPostTimeBucket(b, todayISO);
      if (ba !== bb) return ba - bb;
      const da = String((a && a.date) || '');
      const db = String((b && b.date) || '');
      if (ba === 0) {
        // Upcoming: soonest first
        const cmp = da.localeCompare(db);
        if (cmp !== 0) return cmp;
      } else if (ba === 2) {
        // Past: most recent first
        const cmp = db.localeCompare(da);
        if (cmp !== 0) return cmp;
      }
      return String((a && a.title) || '').localeCompare(String((b && b.title) || ''));
    });
  }

  function classifyLink(rawUrl) {
    const clean = String(rawUrl || '').trim();
    let host = '';
    let pathLabel = '';
    try {
      const parsed = new URL(clean);
      host = parsed.hostname.toLowerCase();
      const shortPath = (parsed.pathname || '').replace(/\/+$/, '');
      pathLabel = shortPath && shortPath !== '/' ? `${host.replace(/^www\./, '')}${shortPath.length > 26 ? `${shortPath.slice(0, 23)}...` : shortPath}` : host.replace(/^www\./, '');
    } catch (_err) {
      host = '';
      pathLabel = clean.length > 36 ? `${clean.slice(0, 33)}...` : clean;
    }

    if (host === 'walmrt.us' || host.endsWith('.walmrt.us')) {
      return {
        url: clean,
        display: pathLabel,
        badge: 'affiliate',
        badgeType: 'affiliate',
        priority: 0
      };
    }
    if (host === 'walmart.com' || host.endsWith('.walmart.com')) {
      return {
        url: clean,
        display: pathLabel,
        badge: 'not affiliate',
        badgeType: 'not-affiliate',
        priority: 1
      };
    }
    return {
      url: clean,
      display: pathLabel,
      badge: '',
      badgeType: 'other',
      priority: 2
    };
  }

  function extractPostLinks(post, opts) {
    if (!post) return [];
    const options = opts || {};
    const sources = [
      post.productLink,
      options.excludePostedLink ? '' : post.postedLink,
      post.notes,
      post.postingPackRaw,
      post.pinnedComment,
      post.caption,
      post.facebookPost,
      post.pinterestDescription,
      post.youtubeDescription,
      post.script
    ];
    const seen = new Set();
    const out = [];
    const urlRe = /https?:\/\/[^\s<>"'`]+/gi;

    sources.forEach((src) => {
      const text = String(src || '');
      if (!text) return;
      const matches = text.match(urlRe);
      if (!matches) return;
      matches.forEach((raw) => {
        const cleaned = raw.replace(/[.,;:!?)\]}]+$/g, '').trim();
        if (!cleaned || seen.has(cleaned)) return;
        seen.add(cleaned);
        out.push(classifyLink(cleaned));
      });
    });

    // Show affiliate links first, then plain Walmart links, then other links.
    out.sort((a, b) => a.priority - b.priority);
    return out;
  }

  function isNonPostingReferenceLink(rawUrl, post) {
    const clean = String(rawUrl || '').trim();
    if (!clean) return true;
    const explicitProductLink = String((post && post.productLink) || '').trim();
    if (explicitProductLink && clean === explicitProductLink) return false;

    const posted = String((post && post.postedLink) || '').trim().replace(/\/+$/, '');
    if (posted && clean.replace(/\/+$/, '') === posted) return true;

    let host = '';
    let pathname = '';
    try {
      const u = new URL(clean);
      host = u.hostname.toLowerCase().replace(/^www\./, '');
      pathname = (u.pathname || '').toLowerCase();
    } catch (_err) {
      return false;
    }

    // Keep Walmart affiliate & plain Walmart listing links (plain links trigger the guardrail)
    if (host === 'walmrt.us' || host.endsWith('.walmrt.us')) return false;
    if (host === 'walmart.com' || host.endsWith('.walmart.com')) return false;

    // Exclude picture/AI/editing/storage tool links (still readable in Notes)
    const toolHosts = [
      'elevenlabs.io',
      'claude.ai',
      'chatgpt.com',
      'chat.openai.com',
      'gemini.google.com',
      'canva.com',
      'capcut.com',
      'midjourney.com',
      'ideogram.ai',
      'leonardo.ai',
      'drive.google.com',
      'docs.google.com',
      'sheets.google.com',
      'photos.google.com',
      'icloud.com',
      'dropbox.com'
    ];
    if (toolHosts.some((th) => host === th || host.endsWith(`.${th}`))) return true;

    // Exclude already-live social post URLs (keep shop.tiktok.com!)
    if (host === 'pin.it' || host.endsWith('.pin.it')) return true;
    if ((host === 'pinterest.com' || host.endsWith('.pinterest.com')) && pathname.startsWith('/pin')) return true;
    if ((host === 'tiktok.com' || host.endsWith('.tiktok.com')) && host !== 'shop.tiktok.com') return true;
    if (host === 'facebook.com' || host.endsWith('.facebook.com') || host === 'fb.watch' || host === 'fb.com') return true;
    if (host === 'instagram.com' || host.endsWith('.instagram.com')) return true;
    if (
      host === 'youtu.be'
      || ((host === 'youtube.com' || host.endsWith('.youtube.com')) && (pathname.startsWith('/watch') || pathname.startsWith('/shorts')))
    ) {
      return true;
    }

    return false;
  }

  function buildPostNowChecklist(post) {
    const p = post || {};
    const notes = String(p.notes || '').trim();
    const links = extractPostLinks(p, { excludePostedLink: true }).filter(
      (lk) => !isNonPostingReferenceLink(lk.url, p)
    );
    const hasAffiliateLink = links.some((l) => l.badgeType === 'affiliate');
    const hasPlainWalmartLink = links.some((l) => l.badgeType === 'not-affiliate');
    const needsAffiliateWarning = hasPlainWalmartLink && !hasAffiliateLink;

    const pt = getPostType(p.postTypeId);
    const isWalmartPost =
      String(p.postTypeId || '').toLowerCase().includes('walmart')
      || String(p.postTypeLabel || (pt && pt.label) || '').toLowerCase().includes('walmart');

    // Check each non-empty public post copy field individually so #WalmartPartner
    // in one field never masks a missing disclosure in another (e.g. Pinterest description).
    const disclosureMissingFields = [];
    if (isWalmartPost) {
      const publicCopyChecks = [
        { label: 'Pinterest Description', text: p.pinterestDescription },
        { label: 'Caption', text: p.caption },
        { label: 'Facebook Post', text: p.facebookPost },
        { label: 'YouTube Description', text: p.youtubeDescription }
      ];
      let checkedAny = false;
      publicCopyChecks.forEach((entry) => {
        const val = String(entry.text || '').trim();
        if (!val) return;
        checkedAny = true;
        if (!val.toLowerCase().includes('#walmartpartner')) {
          disclosureMissingFields.push(entry.label);
        }
      });
      if (!checkedAny) {
        const rawPack = String(p.postingPackRaw || '').trim();
        const tags = String(p.hashtags || '').trim();
        const fallbackText = `${rawPack} ${tags}`.toLowerCase();
        if (!fallbackText.includes('#walmartpartner')) {
          disclosureMissingFields.push('Caption / Posting Pack');
        }
      }
    }
    const needsDisclosureReminder = isWalmartPost && disclosureMissingFields.length > 0;

    const isPinterestPost =
      Boolean(String(p.pinterestTitle || '').trim() || String(p.pinterestDescription || '').trim())
      || String(p.platform || '').toLowerCase().includes('pinterest')
      || String(p.platformRaw || '').toLowerCase().includes('pinterest')
      || (Array.isArray(p.platforms) && p.platforms.some((pl) => String(pl || '').toLowerCase().includes('pinterest')));

    const copySteps = [];
    const pushStep = (id, label, rawVal, hint) => {
      const val = String(rawVal || '').trim();
      if (!val) return;
      copySteps.push({ id, label, value: val, hint: hint || '' });
    };

    pushStep('pinterestTitle', 'Pinterest Title', p.pinterestTitle);
    pushStep('pinterestDescription', 'Pinterest Description', p.pinterestDescription);
    pushStep('caption', 'Caption', p.caption);

    const hashtags = String(p.hashtags || '').trim();
    const captionLower = String(p.caption || '').toLowerCase();
    if (hashtags && !captionLower.includes(hashtags.toLowerCase())) {
      pushStep('hashtags', 'Hashtags', hashtags);
    }

    pushStep('pinnedComment', 'First / Pinned Comment', p.pinnedComment);
    pushStep('altText', 'Alt Text', p.altText);
    pushStep('onScreenText', 'On-Screen Text', p.onScreenText);
    pushStep('facebookPost', 'Facebook Post', p.facebookPost);
    pushStep('youtubeTitle', 'YouTube Title', p.youtubeTitle);
    pushStep('youtubeDescription', 'YouTube Description', p.youtubeDescription);
    pushStep('seoKeywords', isPinterestPost ? 'Pinterest Tag Topics' : 'Tags / SEO Keywords', p.seoKeywords);

    const hook = String(p.hook || '').trim();
    if (hook && hook.toLowerCase() !== String(p.title || '').trim().toLowerCase()) {
      pushStep('hook', 'Opening Hook', hook);
    }

    return {
      notes,
      links,
      needsAffiliateWarning,
      needsDisclosureReminder,
      disclosureMissingFields,
      copySteps,
      alreadyPosted: String(p.status || '').trim() === 'Posted',
      postedLink: String(p.postedLink || '').trim()
    };
  }

  function getFilteredPosts() {
    const filtered = appState.posts.filter((p) => {
      if (ui.filters.platform) {
        const matchesPrimary = p.platform === ui.filters.platform;
        const matchesMulti = Array.isArray(p.platforms) && p.platforms.includes(ui.filters.platform);
        if (!matchesPrimary && !matchesMulti) return false;
      }
      if (ui.filters.postTypeId && p.postTypeId !== ui.filters.postTypeId) return false;
      if (ui.filters.pillar && p.pillar !== ui.filters.pillar) return false;
      if (ui.filters.status && p.status !== ui.filters.status) return false;
      if (ui.filters.query && !postMatchesQuery(p, ui.filters.query)) return false;
      return true;
    });
    if (String(ui.filters.query || '').trim()) {
      return sortPostsForSearch(filtered);
    }
    return filtered.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  }

  function daysUntil(iso) {
    const today = S.parseISODate(S.toISODate(new Date()));
    const target = S.parseISODate(iso);
    return Math.round((target - today) / (1000 * 60 * 60 * 24));
  }

  function friendlyDueText(iso) {
    const diff = daysUntil(iso);
    if (diff === 0) return 'Due today';
    if (diff === 1) return 'Due tomorrow';
    if (diff > 1) return `In ${diff} days`;
    return `${Math.abs(diff)} day${Math.abs(diff) === 1 ? '' : 's'} ago`;
  }

  /* ---------- Main Render Switch ---------- */
  function renderAll() {
    applyTheme();
    renderBirds();
    updateChrome();

    const mount = document.getElementById('mainContent');
    const scrubberHost = document.getElementById('scrubberHost');
    const brollHost = document.getElementById('brollHost');
    if (!mount) return;

    if (ui.view !== 'calendar') {
      mount.__refreshCalendarResults = null;
    }

    if (ui.view === 'scrubber') {
      mount.hidden = true;
      if (brollHost) brollHost.hidden = true;
      if (scrubberHost) {
        ensureScrubberIframe(scrubberHost);
        scrubberHost.hidden = false;
      }
      return;
    }

    if (ui.view === 'broll') {
      mount.hidden = true;
      if (scrubberHost) scrubberHost.hidden = true;
      if (brollHost) {
        ensureBrollIframe(brollHost);
        updateOldBrollClipsButton();
        brollHost.hidden = false;
        postCalendarPostsToBroll();
      }
      return;
    }

    mount.hidden = false;
    if (scrubberHost) scrubberHost.hidden = true;
    if (brollHost) {
      brollHost.hidden = true;
      postCalendarPostsToBroll();
    }

    if (ui.view === 'today') {
      renderTodayView(mount);
    } else if (ui.view === 'calendar') {
      renderCalendarView(mount);
    } else if (ui.view === 'collabs' && window.BusinessTools) {
      window.BusinessTools.renderCollabsView(mount);
    } else if ((ui.view === 'ideas' || ui.view === 'ideas-drawer') && window.BusinessTools) {
      window.BusinessTools.renderIdeasBankView(mount);
    } else if (ui.view === 'boards' && window.BusinessTools) {
      window.BusinessTools.renderBoardsView(mount);
    } else if (ui.view === 'results' && window.BusinessTools) {
      window.BusinessTools.renderResultsView(mount);
    } else if (ui.view === 'focus' && window.AdhdHelpers) {
      window.AdhdHelpers.renderFocusView(mount);
    } else if (ui.view === 'rhythm' && window.AdhdHelpers) {
      window.AdhdHelpers.renderRhythmView(mount);
    } else if (ui.view === 'settings') {
      renderSettingsView(mount);
    }
  }

  const COMMENT_SCRUBBER_URL = 'https://comment-scrubber.cloud.run';
  const BROLL_BANK_URL = 'https://comment-scrubber.cloud.run/broll';
  let scrubberIframeMounted = false;
  let brollIframeMounted = false;

  function getTargetOrigin(urlStr) {
    try {
      return new URL(urlStr, window.location.href).origin;
    } catch {
      return window.location.origin;
    }
  }

  function getOldNonSampleBrollClips() {
    return (appState.broll || []).filter((b) => b && !b.isSample && !b.deletedAt);
  }

  function updateOldBrollClipsButton() {
    const btn = document.getElementById('brollOldClipsBtn');
    if (!btn) return;
    const oldClips = getOldNonSampleBrollClips();
    if (oldClips.length > 0) {
      btn.textContent = `Old clips (${oldClips.length})`;
      btn.hidden = false;
    } else {
      btn.hidden = true;
    }
  }

  function openOldBrollClipsModal() {
    const oldClips = getOldNonSampleBrollClips();
    const modalRoot = document.getElementById('modalRoot');
    if (!modalRoot) return;

    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="oldBrollBackdrop" role="dialog" aria-modal="true" aria-labelledby="oldBrollTitle">
        <div class="modal-panel">
          <div class="modal-header">
            <div>
              <h2 class="modal-title" id="oldBrollTitle">Old B-roll Clips (${oldClips.length})</h2>
              <p class="modal-sub" style="margin:2px 0 0;font-size:0.84rem;color:var(--color-brown-mid);">
                Saved earlier in Command Center. Nothing here is deleted — copy any details into Birdie B-Roll Bank whenever you like.
              </p>
            </div>
            <button type="button" class="btn-icon" id="closeOldBrollBtn" aria-label="Close old clips">&times;</button>
          </div>
          <div class="modal-body">
            ${
              oldClips.length
                ? `<div class="old-broll-list">
                    ${oldClips
                      .map(
                        (clip, idx) => `
                      <article class="old-broll-item">
                        <div class="old-broll-item-main">
                          <div class="old-broll-item-title">${S.escapeHTML(clip.description || 'Untitled clip')}</div>
                          <div class="old-broll-item-meta">
                            Location: <strong>${S.escapeHTML(clip.fileLocation || 'Not specified')}</strong>
                            &middot; ${clip.used ? 'Used' : 'Unused'}
                          </div>
                          ${
                            Array.isArray(clip.tags) && clip.tags.length
                              ? `<div class="old-broll-item-tags">${clip.tags.map((t) => `<span class="pill-tag pill-platform">#${S.escapeHTML(t)}</span>`).join('')}</div>`
                              : ''
                          }
                        </div>
                        <button type="button" class="btn btn-soft btn-sm" data-copy-old-broll="${idx}">Copy info</button>
                      </article>
                    `
                      )
                      .join('')}
                  </div>`
                : '<p style="margin:0;color:var(--color-brown-mid);">No old B-roll clips saved.</p>'
            }
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-primary" id="doneOldBrollBtn">Done</button>
          </div>
        </div>
      </div>
    `;

    const close = () => { modalRoot.innerHTML = ''; };
    document.getElementById('closeOldBrollBtn').addEventListener('click', close);
    document.getElementById('doneOldBrollBtn').addEventListener('click', close);
    document.getElementById('oldBrollBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'oldBrollBackdrop') close();
    });

    modalRoot.querySelectorAll('[data-copy-old-broll]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const clip = oldClips[Number(btn.dataset.copyOldBroll)];
        if (!clip) return;
        const lines = [
          clip.description || '',
          clip.fileLocation ? `Location: ${clip.fileLocation}` : '',
          Array.isArray(clip.tags) && clip.tags.length ? `Tags: ${clip.tags.join(', ')}` : '',
          clip.used ? 'Status: Used' : 'Status: Unused'
        ].filter(Boolean).join('\n');
        try {
          await navigator.clipboard.writeText(lines);
          showToast('Copied old clip details!');
        } catch {
          showToast('Could not copy automatically — select text to copy.', { warn: true });
        }
      });
    });
  }

  function postCalendarPostsToBroll() {
    const frame = document.getElementById('brollEmbedFrame');
    if (!frame || !frame.contentWindow) return;
    const posts = (appState.posts || [])
      .filter((p) => p && !p.deletedAt && p.title)
      .map((p) => ({
        id: String(p.id || ''),
        title: String(p.title || '').trim(),
        date: String(p.date || ''),
        platform: String(p.platform || '')
      }))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    try {
      frame.contentWindow.postMessage(
        { type: 'birdie:calendar-posts', posts },
        getTargetOrigin(BROLL_BANK_URL)
      );
    } catch {
      // ignore if frame not ready yet
    }
  }

  window.addEventListener('message', (event) => {
    if (event.origin !== getTargetOrigin(BROLL_BANK_URL)) return;
    if (event.data && event.data.type === 'birdie:request-calendar-posts') {
      postCalendarPostsToBroll();
    }
  });

  function ensureScrubberIframe(host) {
    if (scrubberIframeMounted && host.querySelector('#scrubberEmbedFrame')) {
      return;
    }
    scrubberIframeMounted = true;

    const wrap = document.createElement('div');
    wrap.className = 'scrubber-view';

    const head = document.createElement('div');
    head.className = 'scrubber-view-head';

    const title = document.createElement('h1');
    title.className = 'scrubber-view-title';
    title.textContent = 'Comment Scrubber';

    const openBackup = document.createElement('a');
    openBackup.id = 'scrubberBackupTabLink';
    openBackup.className = 'btn btn-soft btn-sm scrubber-backup-link';
    openBackup.href = COMMENT_SCRUBBER_URL;
    openBackup.target = '_blank';
    openBackup.rel = 'noopener noreferrer';
    openBackup.textContent = 'Open in its own tab \u2197';

    head.appendChild(title);
    head.appendChild(openBackup);

    const card = document.createElement('div');
    card.className = 'scrubber-embed-card';

    const frame = document.createElement('iframe');
    frame.id = 'scrubberEmbedFrame';
    frame.className = 'scrubber-iframe';
    frame.src = COMMENT_SCRUBBER_URL;
    frame.title = 'Comment Scrubber';
    frame.setAttribute('allow', 'clipboard-read; clipboard-write; identity-credentials-get');
    frame.loading = 'eager';

    card.appendChild(frame);
    wrap.appendChild(head);
    wrap.appendChild(card);
    host.appendChild(wrap);
  }

  function ensureBrollIframe(host) {
    if (brollIframeMounted && host.querySelector('#brollEmbedFrame')) {
      return;
    }
    brollIframeMounted = true;

    const wrap = document.createElement('div');
    wrap.className = 'scrubber-view';

    const head = document.createElement('div');
    head.className = 'scrubber-view-head';

    const title = document.createElement('h1');
    title.className = 'scrubber-view-title';
    title.textContent = 'B-roll Library';

    const actions = document.createElement('div');
    actions.className = 'scrubber-head-actions';

    const oldClipsBtn = document.createElement('button');
    oldClipsBtn.type = 'button';
    oldClipsBtn.id = 'brollOldClipsBtn';
    oldClipsBtn.className = 'btn btn-soft btn-sm scrubber-backup-link';
    oldClipsBtn.hidden = true;
    oldClipsBtn.addEventListener('click', openOldBrollClipsModal);

    const openBackup = document.createElement('a');
    openBackup.id = 'brollBackupTabLink';
    openBackup.className = 'btn btn-soft btn-sm scrubber-backup-link';
    openBackup.href = BROLL_BANK_URL;
    openBackup.target = '_blank';
    openBackup.rel = 'noopener noreferrer';
    openBackup.textContent = 'Open in its own tab \u2197';

    actions.appendChild(oldClipsBtn);
    actions.appendChild(openBackup);
    head.appendChild(title);
    head.appendChild(actions);

    const card = document.createElement('div');
    card.className = 'scrubber-embed-card';

    const frame = document.createElement('iframe');
    frame.id = 'brollEmbedFrame';
    frame.className = 'scrubber-iframe';
    frame.src = BROLL_BANK_URL;
    frame.title = 'Birdie B-Roll Bank';
    frame.setAttribute('allow', 'clipboard-read; clipboard-write; identity-credentials-get');
    frame.loading = 'eager';
    frame.addEventListener('load', () => postCalendarPostsToBroll());

    card.appendChild(frame);
    wrap.appendChild(head);
    wrap.appendChild(card);
    host.appendChild(wrap);

    updateOldBrollClipsButton();
  }

  function buildCollabCalChipHTML(collab) {
    const alert = window.BusinessTools ? window.BusinessTools.getCollabAlertLevel(collab) : null;
    return `
      <button
        type="button"
        class="collab-cal-chip ${alert ? 'is-alert' : ''}"
        data-cal-collab-id="${S.escapeHTML(collab.id)}"
        title="Open brand collab due ${S.escapeHTML(collab.dueDate)}"
      >
        Collab Due: ${S.escapeHTML(collab.brand)}
        ${alert ? `<div style="font-size:0.65rem;margin-top:2px;">&#9873; ${S.escapeHTML(alert.label)}</div>` : ''}
      </button>
    `;
  }

  function openMobileMoreMenu() {
    const modalRoot = document.getElementById('modalRoot');
    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="moreBackdrop" role="dialog" aria-modal="true" aria-label="More tools">
        <div class="modal-panel modal-panel-sm">
          <div class="modal-header">
            <h2 class="modal-title">More Tools</h2>
            <button type="button" class="btn-icon" id="closeMoreBtn">&times;</button>
          </div>
          <div class="modal-body">
            <div class="more-menu-grid">
              <button type="button" class="more-menu-btn" data-jump="ideas">
                <span>Ideas &amp; Hooks</span>
              </button>
              <button type="button" class="more-menu-btn" data-jump="scrubber">
                <span>Comment Scrubber</span>
              </button>
              <button type="button" class="more-menu-btn" data-jump="rhythm">
                <span>Weekly Rhythm</span>
              </button>
              <button type="button" class="more-menu-btn" data-jump="broll">
                <span>B-roll Library</span>
              </button>
              <button type="button" class="more-menu-btn" data-jump="boards">
                <span>Inspo Boards</span>
              </button>
              <button type="button" class="more-menu-btn" data-jump="results">
                <span>Results</span>
              </button>
              <button type="button" class="more-menu-btn" data-jump="settings">
                <span>Settings</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
    const close = () => { modalRoot.innerHTML = ''; };
    document.getElementById('closeMoreBtn').addEventListener('click', close);
    document.getElementById('moreBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'moreBackdrop') close();
    });
    modalRoot.querySelectorAll('[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        close();
        switchView(btn.dataset.jump);
      });
    });
  }

  /* ========================================================================
     1. TODAY SCREEN (Calm: Top 3 tasks, next deadline, ONE big button)
     ======================================================================== */
  function renderTodayView(mount) {
    const tasks = ensureTop3Tasks();
    const unfinished = tasks.find((t) => !t.done);
    const allDone = tasks.length > 0 && !unfinished;
    const deadlinePost = getNextDeadlinePost();
    const hour = new Date().getHours();
    const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

    const top3HTML = tasks.length
      ? tasks
          .map((task) => {
            const linked = task.postId ? appState.posts.find((p) => p.id === task.postId) : null;
            return `
              <li class="top3-item ${task.done ? 'done' : ''}">
                <button type="button" class="top3-check" data-action="toggle-task" data-id="${S.escapeHTML(task.id)}" aria-label="Mark task ${task.done ? 'not done' : 'done'}">
                  ${task.done ? '&#10003;' : ''}
                </button>
                <div class="top3-body">
                  <div class="top3-title" data-action="open-task" data-id="${S.escapeHTML(task.id)}">
                    ${S.escapeHTML(task.text)}
                  </div>
                  <div class="top3-meta">
                    ${task.isSample ? '<span class="stamp-badge stamp-badge-inline">Sample</span>' : ''}
                    ${linked ? `<span>${S.escapeHTML(linked.platform)} &bull; ${S.escapeHTML(linked.status)}</span>` : '<span>Tap to focus or edit below</span>'}
                  </div>
                </div>
              </li>
            `;
          })
          .join('')
      : `<div class="empty-state" style="padding:20px;">
           <p style="margin:0;">Your top 3 slots are open. Pick one small win below!</p>
         </div>`;

    let deadlineHTML = '';
    if (deadlinePost) {
      const dt = S.parseISODate(deadlinePost.date);
      const monthShort = dt.toLocaleDateString(undefined, { month: 'short' });
      const dayNum = dt.getDate();
      const pt = getPostType(deadlinePost.postTypeId);
      deadlineHTML = `
        <div>
          <div class="deadline-date-stamp" aria-label="Next deadline date">
            <span class="deadline-month">${S.escapeHTML(monthShort)}</span>
            <span class="deadline-day">${dayNum}</span>
          </div>
          <div class="deadline-title">${S.escapeHTML(deadlinePost.title)}</div>
          <div class="deadline-meta">
            ${S.escapeHTML(friendlyDueText(deadlinePost.date))} &bull; ${S.escapeHTML(deadlinePost.platform)}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px;">
            <span class="pill-tag pill-type" style="background:${S.escapeHTML(pt.color)}">${S.escapeHTML(pt.label)}</span>
            <span class="pill-tag status-${S.escapeHTML(deadlinePost.status)}">${S.escapeHTML(deadlinePost.status)}</span>
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary btn-sm" id="postNowDeadlineBtn" data-post-id="${S.escapeHTML(deadlinePost.id)}">
            Post Now
          </button>
          <button type="button" class="btn btn-blue-soft btn-sm" id="openDeadlineBtn" data-post-id="${S.escapeHTML(deadlinePost.id)}">
            Open Posting Pack
          </button>
        </div>
      `;
    } else {
      deadlineHTML = `
        <div>
          <h3 style="margin-bottom:8px;">All clear ahead</h3>
          <p class="deadline-meta">No upcoming unposted deadlines on your calendar yet.</p>
        </div>
        <button type="button" class="btn btn-blue-soft btn-sm" id="todayGoCalendarBtn">
          Plan on Calendar
        </button>
      `;
    }

    const todayCtx = B.Brain.getContextualTodayMessage(appState);
    const birdieMood = allDone ? 'proud' : todayCtx.mood;
    const birdieLine = allDone
      ? B.Brain.getMessage('today_all_done')
      : (ui.todayCustomMsg || todayCtx.text);

    mount.innerHTML = `
      <div class="today-wrap">
        <div id="sheetBannerSlot"></div>
        <section class="today-hero" aria-label="Today's focus">
          <div class="today-hero-grid">
            <div>
              <div class="today-greeting-eyebrow">${S.escapeHTML(greet)} &bull; ${S.escapeHTML(appState.settings.brandName)}</div>
              <h1 class="today-title">${allDone ? 'Nest is spotless.' : 'Just one thing next.'}</h1>
              <div class="birdie-speech-inline">
                &ldquo;${S.escapeHTML(birdieLine)}&rdquo;
                <span class="birdie-speech-meta">${S.escapeHTML(B.Brain.getLabel())}</span>
              </div>
            </div>
            <div class="today-bird-stage" id="todayBirdStage" title="Click Birdie for a pep talk!">
              ${B.getSVG(birdieMood)}
            </div>
          </div>

          <div class="today-cta-row">
            <button type="button" class="btn btn-hero" id="doThisNextBtn">
              Do this next &rarr;
            </button>
            <button type="button" class="btn btn-primary" id="editVideoTodayBtn">
              Edit a Video
            </button>
            <button type="button" class="btn btn-blue-soft" id="askBirdieTodayBtn">
              &#10022; Ask Birdie
            </button>
            <span class="next-up-hint">
              ${
                unfinished
                  ? `Next: ${S.escapeHTML(unfinished.text)}`
                  : deadlinePost
                    ? `Next deadline: ${S.escapeHTML(deadlinePost.title)}`
                    : 'Pick a tiny win to begin'
              }
            </span>
          </div>
        </section>

        <section class="today-grid" aria-label="Top priorities and deadline">
          <div class="card">
            <div class="section-label-row">
              <h2 class="section-heading">Top 3 Today</h2>
              <span class="tiny-pill">${tasks.filter((t) => t.done).length} / ${tasks.length || 3} done</span>
            </div>
            <ul class="top3-list">${top3HTML}</ul>
          </div>

          <div class="card deadline-card">
            <div>
              <div class="section-label-row">
                <h2 class="section-heading">Next Deadline</h2>
              </div>
              ${deadlineHTML}
            </div>
          </div>
        </section>

        <!-- Everything else tucked neatly away -->
        <details class="tucked-away-box" id="tuckedTodayBox">
          <summary>
            <span>Tucked away: edit Top 3 or jump somewhere else</span>
            <span aria-hidden="true">&#9662;</span>
          </summary>
          <div class="tucked-away-body" style="flex-direction:column;">
            <form id="editTop3Form" style="display:flex;flex-direction:column;gap:8px;width:100%;">
              ${[0, 1, 2]
                .map((i) => {
                  const t = appState.todayTasks[i];
                  return `
                    <input
                      type="text"
                      class="input"
                      name="task_${i}"
                      placeholder="Top task #${i + 1}"
                      value="${t ? S.escapeHTML(t.text) : ''}"
                    />
                  `;
                })
                .join('')}
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px;">
                <button type="submit" class="btn btn-primary btn-sm">Save Top 3</button>
                <button type="button" class="btn btn-soft btn-sm" id="tuckedNewPostBtn">+ New Post</button>
                <button type="button" class="btn btn-soft btn-sm" id="tuckedCalendarBtn">Open Calendar</button>
                <button type="button" class="btn btn-soft btn-sm" id="tuckedSettingsBtn">Settings</button>
              </div>
            </form>
          </div>
        </details>
      </div>
    `;

    // Bind Today interactions
    document.getElementById('todayBirdStage').addEventListener('click', () => {
      ui.todayCustomMsg = B.Brain.getMessage(allDone ? 'today_all_done' : 'today_ready');
      renderTodayView(mount);
    });

    document.getElementById('askBirdieTodayBtn').addEventListener('click', () => {
      openBirdieChatModal();
    });

    const editVideoTodayBtn = document.getElementById('editVideoTodayBtn');
    if (editVideoTodayBtn) {
      editVideoTodayBtn.addEventListener('click', () => {
        if (window.EditVideo) {
          window.EditVideo.openModal();
        }
      });
    }

    document.getElementById('doThisNextBtn').addEventListener('click', () => {
      const next = appState.todayTasks.slice(0, 3).find((t) => !t.done);
      if (window.AdhdHelpers) {
        if (next) {
          window.AdhdHelpers.launchFocusForTask(next.text, next.postId || null);
          return;
        }
        if (deadlinePost) {
          window.AdhdHelpers.launchFocusForTask(deadlinePost.title, deadlinePost.id);
          return;
        }
      }
      if (next && next.postId && appState.posts.some((p) => p.id === next.postId)) {
        openPostingPackModal(next.postId);
      } else if (deadlinePost) {
        openPostingPackModal(deadlinePost.id);
      } else {
        openPostingPackModal(null);
      }
    });

    const openDl = document.getElementById('openDeadlineBtn');
    if (openDl) {
      openDl.addEventListener('click', () => openPostingPackModal(openDl.dataset.postId));
    }
    const postNowDl = document.getElementById('postNowDeadlineBtn');
    if (postNowDl) {
      postNowDl.addEventListener('click', () => openPostingPackModal(postNowDl.dataset.postId, null, null, { mode: 'post-now' }));
    }

    const goCal = document.getElementById('todayGoCalendarBtn');
    if (goCal) {
      goCal.addEventListener('click', () => switchView('calendar'));
    }

    mount.querySelectorAll('[data-action="toggle-task"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const task = appState.todayTasks.find((t) => t.id === btn.dataset.id);
        if (!task) return;
        task.done = !task.done;
        S.saveState(appState);
        if (task.done) showToast(B.Brain.getMessage('task_checked'));
        renderTodayView(mount);
      });
    });

    mount.querySelectorAll('[data-action="open-task"]').forEach((el) => {
      el.addEventListener('click', () => {
        const task = appState.todayTasks.find((t) => t.id === el.dataset.id);
        if (!task) return;
        if (task.postId && appState.posts.some((p) => p.id === task.postId)) {
          openPostingPackModal(task.postId);
        } else {
          const box = document.getElementById('tuckedTodayBox');
          if (box) box.open = true;
        }
      });
    });

    document.getElementById('editTop3Form').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const updated = [];
      for (let i = 0; i < 3; i++) {
        const val = String(fd.get(`task_${i}`) || '').trim();
        if (!val) continue;
        const prev = appState.todayTasks[i];
        updated.push({
          id: prev ? prev.id : S.uid('task'),
          isSample: prev && prev.text === val ? prev.isSample : false,
          text: val,
          postId: prev && prev.text === val ? prev.postId : null,
          done: prev && prev.text === val ? prev.done : false
        });
      }
      appState.todayTasks = updated;
      S.saveState(appState);
      showToast('Top 3 saved.');
      renderTodayView(mount);
    });

    document.getElementById('tuckedNewPostBtn').addEventListener('click', () => openPostingPackModal(null));
    document.getElementById('tuckedCalendarBtn').addEventListener('click', () => switchView('calendar'));
    document.getElementById('tuckedSettingsBtn').addEventListener('click', () => switchView('settings'));

    if (!isUserTypingOrModalOpen()) {
      renderSheetBannerSlot();
    } else if (ui.pendingSheetPlan) {
      ui.sheetBannerDeferred = true;
    }
  }

  /* ========================================================================
     2. CONTENT CALENDAR (Month, Week, List + Drag & Drop + Filters)
     ======================================================================== */
  function renderCalendarView(mount) {
    // Keep #calendarSearchInput focused & mounted if a background Cloud Sync refresh lands while typing
    const existingSearchInp = document.getElementById('calendarSearchInput');
    if (
      existingSearchInp &&
      mount.contains(existingSearchInp) &&
      document.activeElement === existingSearchInp &&
      typeof mount.__refreshCalendarResults === 'function'
    ) {
      mount.__refreshCalendarResults();
      return;
    }

    const anchor = S.parseISODate(ui.calAnchorDate);
    let periodLabel = S.formatMonthYear(anchor);
    if (ui.calView === 'week') {
      const start = getWeekStart(anchor);
      const end = S.parseISODate(S.addDays(start, 6));
      periodLabel = `${start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${end.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
    } else if (ui.calView === 'list') {
      periodLabel = 'All Scheduled & Draft Posts';
    }

    const activeFilterCount = Object.values(ui.filters).filter(Boolean).length;
    const filteredPosts = getFilteredPosts();

    const canImportSheet = Boolean(window.CloudSync && window.CloudSync.isSignedIn() && window.SheetImport);

    mount.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Content Calendar</h1>
          <p class="page-subtitle">Click any post to open its Posting Pack, or drag it onto a new date.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${canImportSheet ? `<button type="button" class="btn btn-blue-soft" id="calImportSheetBtn">Import from Sheet</button>` : ''}
          <button type="button" class="btn btn-primary" id="newPostBtn">+ New Post</button>
        </div>
      </div>

      <div id="sheetBannerSlot"></div>

      <section class="calendar-toolbar" aria-label="Calendar controls and filters">
        <div class="cal-top-row">
          <div class="segmented" role="tablist" aria-label="Calendar layout">
            <button type="button" class="${ui.calView === 'month' ? 'active' : ''}" data-calview="month">Month</button>
            <button type="button" class="${ui.calView === 'week' ? 'active' : ''}" data-calview="week">Week</button>
            <button type="button" class="${ui.calView === 'list' ? 'active' : ''}" data-calview="list">List</button>
          </div>

          ${
            ui.calView === 'list'
              ? `<div class="cal-period-label">${S.escapeHTML(periodLabel)}</div>`
              : `
                <div class="cal-nav-group">
                  <button type="button" class="btn-icon" id="calPrevBtn" aria-label="Previous period">&larr;</button>
                  <div class="cal-period-label">${S.escapeHTML(periodLabel)}</div>
                  <button type="button" class="btn-icon" id="calNextBtn" aria-label="Next period">&rarr;</button>
                  <button type="button" class="btn btn-soft btn-sm" id="calTodayBtn">Today</button>
                </div>
              `
          }
        </div>

        <div class="cc-search-row">
          <input
            type="search"
            class="input cc-search-input"
            id="calendarSearchInput"
            placeholder="Search title, product, hook, script, pack, notes..."
            value="${S.escapeHTML(ui.filters.query || '')}"
            aria-label="Search calendar posts"
            autocomplete="off"
          />
          <button
            type="button"
            class="btn btn-soft cal-search-clear-btn ${String(ui.filters.query || '').trim() ? '' : 'hidden'}"
            id="calSearchClearBtn"
          >Clear</button>
        </div>

        <div class="filter-row">
          <select class="filter-select" id="filterPlatform" aria-label="Filter by platform">
            <option value="">All Platforms</option>
            ${appState.settings.platforms
              .map((pl) => `<option value="${S.escapeHTML(pl)}" ${ui.filters.platform === pl ? 'selected' : ''}>${S.escapeHTML(pl)}</option>`)
              .join('')}
          </select>

          <select class="filter-select" id="filterType" aria-label="Filter by post type">
            <option value="">All Post Types</option>
            ${appState.settings.postTypes
              .map((t) => `<option value="${S.escapeHTML(t.id)}" ${ui.filters.postTypeId === t.id ? 'selected' : ''}>${S.escapeHTML(t.label)}</option>`)
              .join('')}
          </select>

          <select class="filter-select" id="filterPillar" aria-label="Filter by pillar">
            <option value="">All Pillars</option>
            ${Array.from(new Set(
              appState.settings.pillars
                .concat(['Creator Growth University'])
                .concat((appState.posts || []).map((p) => p && p.pillar).filter(Boolean))
            ))
              .map((pi) => `<option value="${S.escapeHTML(pi)}" ${ui.filters.pillar === pi ? 'selected' : ''}>${S.escapeHTML(pi)}</option>`)
              .join('')}
          </select>

          <select class="filter-select" id="filterStatus" aria-label="Filter by status">
            <option value="">All Statuses</option>
            ${Array.from(new Set(
              appState.settings.statuses
                .concat(['Draft', 'Ready'])
                .concat((appState.posts || []).map((p) => p && p.status).filter(Boolean))
            ))
              .map((st) => `<option value="${S.escapeHTML(st)}" ${ui.filters.status === st ? 'selected' : ''}>${S.escapeHTML(st)}</option>`)
              .join('')}
          </select>

          <button
            type="button"
            class="btn btn-danger-soft btn-sm ${activeFilterCount ? '' : 'hidden'}"
            id="clearFiltersBtn"
          >Clear (${activeFilterCount})</button>
          <span class="cal-hint" id="calPostCount">${filteredPosts.length} post${filteredPosts.length === 1 ? '' : 's'} shown</span>
        </div>
      </section>

      <div id="calSearchBanner"></div>
      <div id="calendarStage"></div>
    `;

    const buildSearchResultCardHTML = (p, todayISO) => {
      const pt = getPostType(p.postTypeId);
      const bucket = getPostTimeBucket(p, todayISO);
      const timeLabel = bucket === 0
        ? (p.date === todayISO ? 'Today' : 'Upcoming')
        : bucket === 1
          ? 'Undated'
          : 'Past';
      const productLabel = String(p.productBrand || p.productName || '').trim();
      const platformLabel = String(p.platformRaw || p.platform || '').trim();
      const rawSnippet = String(p.hook || p.notes || p.caption || '').replace(/\s+/g, ' ').trim();
      const snippet = rawSnippet.length > 120 ? `${rawSnippet.slice(0, 117)}...` : rawSnippet;
      const links = extractPostLinks(p);

      return `
        <article class="cal-search-card" data-search-post-id="${S.escapeHTML(p.id)}" style="--chip-color:${S.escapeHTML(pt.color)}">
          <div class="cal-search-card-head" role="button" tabindex="0" data-jump-post="${S.escapeHTML(p.id)}">
            <div class="cal-search-card-top">
              <div class="cal-search-card-title">
                <span>${S.escapeHTML(p.title)}</span>
                ${p.isSample ? '<span class="stamp-badge stamp-badge-inline">Sample</span>' : ''}
              </div>
              <span class="cal-search-date-pill cal-bucket-${bucket}">
                ${S.escapeHTML(p.date ? S.formatReadableDate(p.date) : 'No date')} &middot; ${timeLabel}
              </span>
            </div>
            <div class="list-post-tags">
              ${platformLabel ? `<span class="pill-tag pill-platform">${S.escapeHTML(platformLabel)}</span>` : ''}
              <span class="pill-tag status-${S.escapeHTML(p.status)}">${S.escapeHTML(p.status)}</span>
              ${productLabel ? `<span class="pill-tag pill-product">${S.escapeHTML(productLabel)}</span>` : ''}
            </div>
            ${snippet ? `<p class="cal-search-snippet">${S.escapeHTML(snippet)}</p>` : ''}
          </div>
          ${
            links.length
              ? `
                <div class="cal-search-links" aria-label="Links in ${S.escapeHTML(p.title)}">
                  ${links
                    .map(
                      (lk) => `
                    <div class="cal-link-row">
                      <div class="cal-link-info">
                        ${
                          lk.badge
                            ? `<span class="link-badge link-badge-${S.escapeHTML(lk.badgeType)}">${S.escapeHTML(lk.badge)}</span>`
                            : ''
                        }
                        <a
                          class="cal-link-url"
                          href="${S.escapeHTML(lk.url)}"
                          target="_blank"
                          rel="noopener noreferrer"
                          title="${S.escapeHTML(lk.url)}"
                        >${S.escapeHTML(lk.display)}</a>
                      </div>
                      <button
                        type="button"
                        class="btn btn-blue-soft cal-link-copy-btn"
                        data-copy-link="${S.escapeHTML(lk.url)}"
                        data-link-badge="${S.escapeHTML(lk.badgeType)}"
                      >Copy</button>
                    </div>
                  `
                    )
                    .join('')}
                </div>
              `
              : ''
          }
          <div class="cal-search-card-foot">
            <button type="button" class="btn btn-primary cal-search-open-btn" data-post-now="${S.escapeHTML(p.id)}">Post Now</button>
            <button type="button" class="btn btn-soft cal-search-open-btn" data-jump-post="${S.escapeHTML(p.id)}">Open Posting Pack</button>
          </div>
        </article>
      `;
    };

    const restorePreSearchState = () => {
      const prev = ui.preSearchState;
      ui.preSearchState = null;
      if (prev) {
        const viewChanged = prev.calView && prev.calView !== ui.calView;
        const anchorChanged = prev.calAnchorDate && prev.calAnchorDate !== ui.calAnchorDate;
        if (viewChanged) ui.calView = prev.calView;
        if (anchorChanged) ui.calAnchorDate = prev.calAnchorDate;
        if (viewChanged || anchorChanged) {
          mount.__refreshCalendarResults = null;
          renderCalendarView(mount);
        } else {
          refreshCalendarResults();
        }
        if (typeof prev.scrollY === 'number') {
          window.requestAnimationFrame(() => window.scrollTo(0, prev.scrollY));
        }
        return;
      }
      refreshCalendarResults();
    };

    const refreshCalendarResults = () => {
      const currentAnchor = S.parseISODate(ui.calAnchorDate);
      const nextPosts = getFilteredPosts();
      const nextActiveCount = Object.values(ui.filters).filter((v) => String(v || '').trim()).length;
      const countEl = document.getElementById('calPostCount');
      if (countEl) countEl.textContent = `${nextPosts.length} post${nextPosts.length === 1 ? '' : 's'} shown`;
      const clearAllBtn = document.getElementById('clearFiltersBtn');
      if (clearAllBtn) {
        clearAllBtn.textContent = `Clear (${nextActiveCount})`;
        clearAllBtn.classList.toggle('hidden', nextActiveCount === 0);
      }
      const q = String(ui.filters.query || '').trim();
      const clearSearchBtn = document.getElementById('calSearchClearBtn');
      if (clearSearchBtn) {
        clearSearchBtn.classList.toggle('hidden', !q);
      }

      const banner = document.getElementById('calSearchBanner');
      const stage = document.getElementById('calendarStage');

      if (q) {
        const todayISO = S.toISODate(new Date());
        if (stage) {
          stage.innerHTML = '';
          stage.hidden = true;
        }
        if (banner) {
          const groups = [
            { bucket: 0, label: 'Upcoming', items: nextPosts.filter((p) => getPostTimeBucket(p, todayISO) === 0) },
            { bucket: 1, label: 'Undated', items: nextPosts.filter((p) => getPostTimeBucket(p, todayISO) === 1) },
            { bucket: 2, label: 'Past', items: nextPosts.filter((p) => getPostTimeBucket(p, todayISO) === 2) }
          ].filter((g) => g.items.length > 0);

          banner.innerHTML = `
            <section class="cal-search-banner" aria-label="Calendar search results">
              <div class="cal-search-banner-head">
                <div>
                  <strong>${nextPosts.length} match${nextPosts.length === 1 ? '' : 'es'} for "${S.escapeHTML(q)}"</strong>
                  <div class="cal-search-order-note">Upcoming first, then undated, then past</div>
                </div>
                <button type="button" class="btn btn-soft cal-search-back-btn" id="calSearchBackBtn">Back to Calendar</button>
              </div>
              ${
                nextPosts.length
                  ? groups
                      .map(
                        (g) => `
                      <div class="cal-search-group" data-search-group="${g.label.toLowerCase()}">
                        <div class="cal-search-group-label">${g.label} (${g.items.length})</div>
                        <div class="cal-search-list">
                          ${g.items.map((p) => buildSearchResultCardHTML(p, todayISO)).join('')}
                        </div>
                      </div>
                    `
                      )
                      .join('')
                  : `<p class="cal-search-empty">No posts matched "${S.escapeHTML(q)}". Try another word or tap Clear to return to your calendar.</p>`
              }
            </section>
          `;

          const backBtn = document.getElementById('calSearchBackBtn');
          if (backBtn) {
            backBtn.addEventListener('click', () => {
              ui.filters.query = '';
              const inp = document.getElementById('calendarSearchInput');
              if (inp) inp.value = '';
              restorePreSearchState();
            });
          }

          banner.querySelectorAll('[data-post-now]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              openPostingPackModal(btn.dataset.postNow, null, null, { mode: 'post-now' });
            });
          });

          banner.querySelectorAll('[data-jump-post]').forEach((el) => {
            el.addEventListener('click', () => openPostingPackModal(el.dataset.jumpPost));
            el.addEventListener('keydown', (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openPostingPackModal(el.dataset.jumpPost);
              }
            });
          });

          banner.querySelectorAll('[data-copy-link]').forEach((btn) => {
            btn.addEventListener('click', async (e) => {
              e.stopPropagation();
              const url = btn.dataset.copyLink || '';
              const badgeType = btn.dataset.linkBadge || '';
              await S.copyText(url);
              const prevText = btn.textContent;
              btn.textContent = 'Copied!';
              window.setTimeout(() => {
                btn.textContent = prevText;
              }, 1400);
              if (badgeType === 'affiliate') {
                showToast('Copied affiliate link!');
              } else if (badgeType === 'not-affiliate') {
                showToast('Copied plain Walmart link (not affiliate).');
              } else {
                showToast('Link copied!');
              }
            });
          });
        }
        return;
      }

      if (banner) banner.innerHTML = '';
      if (!stage) return;
      stage.hidden = false;
      if (ui.calView === 'month') renderMonthGrid(stage, currentAnchor, nextPosts);
      else if (ui.calView === 'week') renderWeekGrid(stage, currentAnchor, nextPosts);
      else renderListView(stage, nextPosts);
    };

    mount.__refreshCalendarResults = refreshCalendarResults;

    // Bind toolbar controls
    document.getElementById('newPostBtn').addEventListener('click', () => openPostingPackModal(null));
    const calImportBtn = document.getElementById('calImportSheetBtn');
    if (calImportBtn) {
      calImportBtn.addEventListener('click', () => handlePreviewSheetImport(calImportBtn));
    }
    mount.querySelectorAll('[data-calview]').forEach((b) => {
      b.addEventListener('click', () => {
        ui.calView = b.dataset.calview;
        renderCalendarView(mount);
      });
    });

    const prevBtn = document.getElementById('calPrevBtn');
    const nextBtn = document.getElementById('calNextBtn');
    const todayBtn = document.getElementById('calTodayBtn');
    if (prevBtn) prevBtn.addEventListener('click', () => shiftCalendar(-1));
    if (nextBtn) nextBtn.addEventListener('click', () => shiftCalendar(1));
    if (todayBtn) {
      todayBtn.addEventListener('click', () => {
        ui.calAnchorDate = S.toISODate(new Date());
        renderCalendarView(mount);
      });
    }

    const calSearchInp = document.getElementById('calendarSearchInput');
    if (calSearchInp) {
      calSearchInp.addEventListener('input', () => {
        const prevTrimmed = String(ui.filters.query || '').trim();
        const nextVal = calSearchInp.value;
        const nextTrimmed = String(nextVal || '').trim();
        if (!prevTrimmed && nextTrimmed && !ui.preSearchState) {
          ui.preSearchState = {
            calView: ui.calView,
            calAnchorDate: ui.calAnchorDate,
            scrollY: window.scrollY || 0
          };
        }
        ui.filters.query = nextVal;
        if (prevTrimmed && !nextTrimmed) {
          restorePreSearchState();
        } else {
          refreshCalendarResults();
        }
      });
    }
    const calSearchClearBtn = document.getElementById('calSearchClearBtn');
    if (calSearchClearBtn) {
      calSearchClearBtn.addEventListener('click', () => {
        ui.filters.query = '';
        if (calSearchInp) {
          calSearchInp.value = '';
        }
        restorePreSearchState();
      });
    }

    document.getElementById('filterPlatform').addEventListener('change', (e) => {
      ui.filters.platform = e.target.value;
      refreshCalendarResults();
    });
    document.getElementById('filterType').addEventListener('change', (e) => {
      ui.filters.postTypeId = e.target.value;
      refreshCalendarResults();
    });
    document.getElementById('filterPillar').addEventListener('change', (e) => {
      ui.filters.pillar = e.target.value;
      refreshCalendarResults();
    });
    document.getElementById('filterStatus').addEventListener('change', (e) => {
      ui.filters.status = e.target.value;
      refreshCalendarResults();
    });
    const clearBtn = document.getElementById('clearFiltersBtn');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        const hadPre = ui.preSearchState;
        ui.filters = { query: '', platform: '', postTypeId: '', pillar: '', status: '' };
        ui.preSearchState = null;
        if (hadPre) {
          ui.calView = hadPre.calView || ui.calView;
          ui.calAnchorDate = hadPre.calAnchorDate || ui.calAnchorDate;
        }
        renderCalendarView(mount);
        if (hadPre && typeof hadPre.scrollY === 'number') {
          window.requestAnimationFrame(() => window.scrollTo(0, hadPre.scrollY));
        }
      });
    }

    refreshCalendarResults();
    if (!isUserTypingOrModalOpen()) {
      renderSheetBannerSlot();
    } else if (ui.pendingSheetPlan) {
      ui.sheetBannerDeferred = true;
    }
  }

  function shiftCalendar(dir) {
    const d = S.parseISODate(ui.calAnchorDate);
    if (ui.calView === 'month') {
      d.setDate(1);
      d.setMonth(d.getMonth() + dir);
    } else {
      d.setDate(d.getDate() + dir * 7);
    }
    ui.calAnchorDate = S.toISODate(d);
    renderAll();
  }

  function getWeekStart(dateObj) {
    const d = new Date(dateObj);
    d.setDate(d.getDate() - d.getDay()); // Sunday start
    return d;
  }

  function buildPostChipHTML(post) {
    const pt = getPostType(post.postTypeId);
    return `
      <div
        class="post-chip"
        draggable="true"
        role="button"
        tabindex="0"
        data-post-id="${S.escapeHTML(post.id)}"
        style="--chip-color:${S.escapeHTML(pt.color)}"
        title="Click to open Posting Pack or drag to reschedule"
      >
        <div class="post-chip-title">${S.escapeHTML(post.title)}</div>
        <div class="post-chip-meta">
          <span>${S.escapeHTML(post.platform)}</span>
          <span class="pill-tag status-${S.escapeHTML(post.status)}" style="padding:0 5px;font-size:0.62rem;">${S.escapeHTML(post.status)}</span>
          ${post.isSample ? '<span class="stamp-badge stamp-badge-inline">Sample</span>' : ''}
        </div>
      </div>
    `;
  }

  function wireDragAndOpen(container) {
    // Post chips: dragstart, dragend, click
    container.querySelectorAll('.post-chip').forEach((chip) => {
      const id = chip.dataset.postId;
      chip.addEventListener('dragstart', (e) => {
        ui.dragPostId = id;
        chip.classList.add('dragging');
        if (e.dataTransfer) {
          e.dataTransfer.setData('text/plain', id);
          e.dataTransfer.effectAllowed = 'move';
        }
      });
      chip.addEventListener('dragend', () => {
        ui.dragPostId = null;
        chip.classList.remove('dragging');
        container.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
      });
      chip.addEventListener('click', () => openPostingPackModal(id));
      chip.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openPostingPackModal(id);
        }
      });
    });

    // Drop zones (cells / week columns)
    container.querySelectorAll('[data-drop-date]').forEach((zone) => {
      zone.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        zone.classList.add('drag-over');
      });
      zone.addEventListener('dragleave', (e) => {
        if (!zone.contains(e.relatedTarget)) {
          zone.classList.remove('drag-over');
        }
      });
      zone.addEventListener('drop', (e) => {
        e.preventDefault();
        zone.classList.remove('drag-over');
        const id = (e.dataTransfer && e.dataTransfer.getData('text/plain')) || ui.dragPostId;
        const targetDate = zone.dataset.dropDate;
        if (!id || !targetDate) return;
        const post = appState.posts.find((p) => p.id === id);
        if (!post || post.date === targetDate) return;
        post.date = targetDate;
        S.saveState(appState);
        showToast(`${B.Brain.getMessage('post_rescheduled')} (${S.formatReadableDate(targetDate)})`);
        renderAll();
      });
    });

    // Quick add '+' buttons on date cells
    container.querySelectorAll('[data-add-date]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openPostingPackModal(null, btn.dataset.addDate);
      });
    });

    // Collab due-date chips
    container.querySelectorAll('[data-cal-collab-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (window.BusinessTools) {
          window.BusinessTools.openCollabModal(btn.dataset.calCollabId);
        }
      });
    });
  }

  function getOpenCollabsForDate(iso) {
    if (!window.BusinessTools) return [];
    return (appState.collabs || []).filter(
      (c) => c.dueDate === iso && !window.BusinessTools.CLOSED_STAGES.has(c.stage)
    );
  }

  function renderMonthGrid(stage, anchor, posts) {
    const todayISO = S.toISODate(new Date());
    const year = anchor.getFullYear();
    const month = anchor.getMonth();
    const firstOfMonth = new Date(year, month, 1);
    const startOffset = firstOfMonth.getDay();
    const gridStart = new Date(year, month, 1 - startOffset);

    const byDate = {};
    posts.forEach((p) => {
      if (!byDate[p.date]) byDate[p.date] = [];
      byDate[p.date].push(p);
    });

    const dows = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const cellDate = new Date(gridStart);
      cellDate.setDate(gridStart.getDate() + i);
      const iso = S.toISODate(cellDate);
      const isCurrentMonth = cellDate.getMonth() === month;
      const isToday = iso === todayISO;
      const dayPosts = byDate[iso] || [];
      const dayCollabs = getOpenCollabsForDate(iso);
      cells.push(`
        <div class="cal-cell ${isCurrentMonth ? '' : 'other-month'} ${isToday ? 'is-today' : ''}" data-drop-date="${iso}">
          <div class="cal-cell-head">
            <span class="cal-day-num">${cellDate.getDate()}</span>
            <button type="button" class="cal-cell-add" data-add-date="${iso}" title="Add post on ${iso}" aria-label="Add post on ${iso}">+</button>
          </div>
          ${dayCollabs.map(buildCollabCalChipHTML).join('')}
          ${dayPosts.map(buildPostChipHTML).join('')}
        </div>
      `);
    }

    stage.innerHTML = `
      <div class="month-wrapper">
        <div class="month-dow-row">${dows.map((d) => `<div class="month-dow">${d}</div>`).join('')}</div>
        <div class="month-grid">${cells.join('')}</div>
      </div>
    `;
    wireDragAndOpen(stage);
  }

  function renderWeekGrid(stage, anchor, posts) {
    const todayISO = S.toISODate(new Date());
    const start = getWeekStart(anchor);
    const cols = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const iso = S.toISODate(d);
      const isToday = iso === todayISO;
      const dayPosts = posts.filter((p) => p.date === iso);
      const dayCollabs = getOpenCollabsForDate(iso);
      cols.push(`
        <div class="week-col ${isToday ? 'is-today' : ''}" data-drop-date="${iso}">
          <div class="week-col-head">
            <div>
              <div class="week-col-day">${d.toLocaleDateString(undefined, { weekday: 'short' })}</div>
              <div class="week-col-date">${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</div>
            </div>
            <button type="button" class="btn-icon" data-add-date="${iso}" title="Add post" aria-label="Add post on ${iso}">+</button>
          </div>
          ${dayCollabs.map(buildCollabCalChipHTML).join('')}
          ${
            dayPosts.length
              ? dayPosts.map(buildPostChipHTML).join('')
              : dayCollabs.length
                ? ''
                : `<div style="font-size:0.78rem;color:var(--color-brown-soft);font-weight:700;padding:8px 2px;">Open spot</div>`
          }
        </div>
      `);
    }
    stage.innerHTML = `<div class="week-grid">${cols.join('')}</div>`;
    wireDragAndOpen(stage);
  }

  function renderListView(stage, posts) {
    if (!posts.length) {
      stage.innerHTML = `
        <div class="empty-state">
          <h3>No posts match these filters</h3>
          <p>Try clearing a filter or create a brand-new post.</p>
          <button type="button" class="btn btn-primary" id="emptyNewPostBtn">+ New Post</button>
        </div>
      `;
      document.getElementById('emptyNewPostBtn').addEventListener('click', () => openPostingPackModal(null));
      return;
    }

    stage.innerHTML = `
      <div class="list-view">
        ${posts
          .map((p) => {
            const pt = getPostType(p.postTypeId);
            return `
              <article class="list-post-card" style="--chip-color:${S.escapeHTML(pt.color)}">
                <div class="list-post-main" data-open-post="${S.escapeHTML(p.id)}">
                  <div class="list-post-title">
                    <span>${S.escapeHTML(p.title)}</span>
                    ${p.isSample ? '<span class="stamp-badge stamp-badge-inline">Sample</span>' : ''}
                    ${p.missingFromSheet ? '<span class="pill-tag" style="background:#FDECEC;color:var(--color-red);border:1px solid var(--color-red);">Missing from Sheet</span>' : ''}
                  </div>
                  <div class="list-post-tags">
                    <span class="pill-tag pill-platform">${S.escapeHTML(p.platform)}</span>
                    <span class="pill-tag pill-type" style="background:${S.escapeHTML(pt.color)}">${S.escapeHTML(pt.label)}</span>
                    <span class="pill-tag pill-pillar">${S.escapeHTML(p.pillar)}</span>
                    <span class="pill-tag status-${S.escapeHTML(p.status)}">${S.escapeHTML(p.status)}</span>
                  </div>
                </div>
                <div class="list-post-controls">
                  <input type="date" class="inline-date-input" data-reschedule-id="${S.escapeHTML(p.id)}" value="${S.escapeHTML(p.date || '')}" aria-label="Change date for ${S.escapeHTML(p.title)}" />
                  <button type="button" class="btn btn-primary btn-sm" data-post-now="${S.escapeHTML(p.id)}">Post Now</button>
                  <button type="button" class="btn btn-blue-soft btn-sm" data-open-post="${S.escapeHTML(p.id)}">Posting Pack</button>
                </div>
              </article>
            `;
          })
          .join('')}
      </div>
    `;

    stage.querySelectorAll('[data-post-now]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        openPostingPackModal(el.dataset.postNow, null, null, { mode: 'post-now' });
      });
    });
    stage.querySelectorAll('[data-open-post]').forEach((el) => {
      el.addEventListener('click', () => openPostingPackModal(el.dataset.openPost));
    });
    stage.querySelectorAll('[data-reschedule-id]').forEach((input) => {
      input.addEventListener('change', () => {
        const post = appState.posts.find((p) => p.id === input.dataset.rescheduleId);
        if (!post || !input.value) return;
        post.date = input.value;
        S.saveState(appState);
        showToast(`${B.Brain.getMessage('post_rescheduled')} (${S.formatReadableDate(input.value)})`);
        renderAll();
      });
    });
  }

  /* ========================================================================
     3. POSTING PACK MODAL (9 fields + Copy + Copy All + Warnings + Prompter)
     ======================================================================== */
  const PACK_FIELDS = [
    { key: 'hook', label: 'Hook', rows: 2, placeholder: 'The scroll-stopping first line...' },
    { key: 'script', label: 'Script', rows: 6, placeholder: 'Write what you will say out loud (ready for the teleprompter!).' },
    { key: 'onScreenText', label: 'On-Screen Text', rows: 2, placeholder: 'Short punchy captions displayed over the video...' },
    { key: 'caption', label: 'Caption', rows: 3, placeholder: 'Post caption for your audience...' },
    { key: 'hashtags', label: 'Hashtags', rows: 2, placeholder: '#nostalgia #creatorlife (aim for 5 or fewer)', isHashtags: true },
    { key: 'seoKeywords', label: 'SEO Keywords', rows: 2, placeholder: 'Searchable phrases people type in...' },
    { key: 'altText', label: 'Alt Text', rows: 2, placeholder: 'Describe the video/image clearly (300 chars or fewer)...', isAlt: true },
    { key: 'productLink', label: 'Product Link', rows: 1, placeholder: 'https://...' },
    { key: 'notes', label: 'Notes', rows: 2, placeholder: 'Lighting reminders, props, affiliate disclosure...' }
  ];

  function openPostingPackModal(postId, defaultDate, defaultPillar, opts) {
    const existing = postId ? appState.posts.find((p) => p.id === postId) : null;
    const isNew = !existing;
    const initialMode = opts && opts.mode === 'post-now' ? 'post-now' : 'edit';
    const draft = existing
      ? Object.assign({}, existing, {
          attachments: Array.isArray(existing.attachments) ? existing.attachments.slice() : []
        })
      : {
          id: S.uid('post'),
          isSample: false,
          title: '',
          date: defaultDate || S.toISODate(new Date()),
          platform: appState.settings.platforms[0] || 'TikTok',
          postTypeId: (appState.settings.postTypes[0] && appState.settings.postTypes[0].id) || 'regular',
          pillar: defaultPillar || appState.settings.pillars[0] || 'Nostalgia & Rediscovery',
          status: 'Idea',
          hook: '',
          script: '',
          onScreenText: '',
          caption: '',
          hashtags: '',
          seoKeywords: '',
          altText: '',
          productLink: '',
          notes: '',
          attachments: []
        };

    const modalRoot = document.getElementById('modalRoot');
    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="packBackdrop" role="dialog" aria-modal="true" aria-labelledby="packModalTitle">
        <div class="modal-panel">
          <div class="modal-header">
            <h2 class="modal-title" id="packModalTitle">
              <span>${isNew ? 'New Post & Posting Pack' : 'Posting Pack'}</span>
              ${draft.isSample ? '<span class="stamp-badge">Sample</span>' : ''}
            </h2>
            <button type="button" class="btn-icon" id="closePackBtn" aria-label="Close Posting Pack">&times;</button>
          </div>

          <div class="modal-body">
            <div class="pack-mode-bar" role="tablist" aria-label="Posting Pack view mode">
              <button
                type="button"
                class="pack-mode-btn ${initialMode === 'edit' ? 'active' : ''}"
                id="packModeEditBtn"
                role="tab"
                aria-selected="${initialMode === 'edit' ? 'true' : 'false'}"
              >Edit Full Pack</button>
              <button
                type="button"
                class="pack-mode-btn ${initialMode === 'post-now' ? 'active' : ''}"
                id="packModePostNowBtn"
                role="tab"
                aria-selected="${initialMode === 'post-now' ? 'true' : 'false'}"
              >Post It Now</button>
            </div>

            <section class="post-now-panel" id="postItNowPanel" aria-label="Post It Now phone checklist" ${initialMode === 'post-now' ? '' : 'hidden'}></section>

            <div class="pack-edit-body" id="packEditBody" ${initialMode === 'post-now' ? 'hidden' : ''}>
            <div class="pack-meta-grid">
              <div class="field pack-meta-span2">
                <label for="packTitle">Post Title</label>
                <input id="packTitle" class="input" type="text" placeholder="Give your post a memorable working title" value="${S.escapeHTML(draft.title)}" />
              </div>
              <div class="field">
                <label for="packDate">Publish Date</label>
                <input id="packDate" class="input" type="date" value="${S.escapeHTML(draft.date)}" />
              </div>
              <div class="field">
                <label for="packPlatform">Platform</label>
                <select id="packPlatform" class="select">
                  ${draft.platform && !appState.settings.platforms.includes(draft.platform)
                    ? `<option value="${S.escapeHTML(draft.platform)}" selected>${S.escapeHTML(draft.platform)}</option>`
                    : ''}
                  ${appState.settings.platforms
                    .map((pl) => `<option value="${S.escapeHTML(pl)}" ${draft.platform === pl ? 'selected' : ''}>${S.escapeHTML(pl)}</option>`)
                    .join('')}
                </select>
              </div>
              <div class="field">
                <label for="packType">Post Type</label>
                <select id="packType" class="select">
                  ${draft.postTypeId && !appState.settings.postTypes.some((t) => t.id === draft.postTypeId)
                    ? `<option value="${S.escapeHTML(draft.postTypeId)}" selected>${S.escapeHTML(draft.postTypeLabel || draft.postTypeId)}</option>`
                    : ''}
                  ${appState.settings.postTypes
                    .map((t) => `<option value="${S.escapeHTML(t.id)}" ${draft.postTypeId === t.id ? 'selected' : ''}>${S.escapeHTML(t.label)}</option>`)
                    .join('')}
                </select>
              </div>
              <div class="field">
                <label for="packStatus">Status</label>
                <select id="packStatus" class="select">
                  ${draft.status && !appState.settings.statuses.includes(draft.status)
                    ? `<option value="${S.escapeHTML(draft.status)}" selected>${S.escapeHTML(draft.status)}</option>`
                    : ''}
                  ${appState.settings.statuses
                    .map((st) => `<option value="${S.escapeHTML(st)}" ${draft.status === st ? 'selected' : ''}>${S.escapeHTML(st)}</option>`)
                    .join('')}
                </select>
              </div>
              <div class="field pack-meta-span3">
                <label for="packPillar">Content Pillar</label>
                <select id="packPillar" class="select">
                  ${draft.pillar && !appState.settings.pillars.includes(draft.pillar)
                    ? `<option value="${S.escapeHTML(draft.pillar)}" selected>${S.escapeHTML(draft.pillar)}</option>`
                    : ''}
                  ${appState.settings.pillars
                    .map((pi) => `<option value="${S.escapeHTML(pi)}" ${draft.pillar === pi ? 'selected' : ''}>${S.escapeHTML(pi)}</option>`)
                    .join('')}
                </select>
              </div>
            </div>

            <div class="pack-actions-bar">
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-primary btn-sm" id="editVideoPackBtn">Edit a Video</button>
                <button type="button" class="btn btn-blue-soft btn-sm" id="copyAllPackBtn">Copy All Fields</button>
                <button type="button" class="btn btn-soft btn-sm" id="openTeleprompterBtn">&#9654; Open Teleprompter</button>
              </div>
              <span style="font-size:0.78rem;font-weight:700;color:var(--color-brown-soft);">Tip: Changes save when you click ${isNew ? 'Add to Calendar' : 'Save Post'}</span>
            </div>

            <!-- Birdie AI Draft Bar -->
            <div class="birdie-draft-bar" id="birdieDraftBar">
              <div class="birdie-draft-head">
                <div>${B.getSVG('sassy')}</div>
                <div>
                  <div class="birdie-draft-title">Let Birdie draft your Posting Pack</div>
                  <div class="birdie-draft-sub">${S.escapeHTML(B.Brain.isAIReady() ? 'AI ready — fills hook, script, on-screen text, caption, 5 hashtags, SEO, alt text & notes.' : 'Turn on Birdie AI in Settings → Birdie AI Helper to auto-fill these fields.')}</div>
                </div>
              </div>
              <div class="birdie-draft-row">
                <input type="text" id="birdieDirectionInput" class="input" placeholder="Optional vibe/angle (e.g. funny storytime, cozy morning, quick tip...)" />
                <button type="button" class="btn btn-primary btn-sm" id="birdieDraftPackBtn">&#10022; Draft Pack</button>
              </div>
              <label style="display:flex;align-items:center;gap:7px;font-size:0.8rem;font-weight:700;color:var(--color-brown-mid);cursor:pointer;">
                <input type="checkbox" id="birdieOnlyEmpty" checked />
                Only fill empty fields (keeps anything you already wrote)
              </label>
            </div>

            ${PACK_FIELDS.map(
              (f) => `
              <div class="pack-field" id="wrap_${f.key}">
                <div class="pack-field-head">
                  <label class="pack-field-label" for="field_${f.key}">${S.escapeHTML(f.label)}</label>
                  <div class="pack-field-tools">
                    ${f.isHashtags ? `<span class="counter-pill" id="count_hashtags">0 / 5 hashtags</span>` : ''}
                    ${f.isAlt ? `<span class="counter-pill" id="count_altText">0 / 300 chars</span>` : ''}
                    ${f.key !== 'productLink' ? `<button type="button" class="btn btn-blue-soft btn-sm" data-birdie-field="${f.key}" data-birdie-label="${S.escapeHTML(f.label)}" title="Ask Birdie to draft or punch up ${S.escapeHTML(f.label)}">&#10022; Birdie</button>` : ''}
                    <button type="button" class="btn btn-soft btn-sm" data-copy-field="${f.key}">Copy</button>
                  </div>
                </div>
                ${
                  f.rows === 1
                    ? `<input id="field_${f.key}" class="input" type="text" placeholder="${S.escapeHTML(f.placeholder)}" value="${S.escapeHTML(draft[f.key] || '')}" />`
                    : `<textarea id="field_${f.key}" class="textarea" rows="${f.rows}" placeholder="${S.escapeHTML(f.placeholder)}">${S.escapeHTML(draft[f.key] || '')}</textarea>`
                }
                ${f.isHashtags ? `<div class="warning-line" id="warn_hashtags" hidden></div>` : ''}
                ${f.isAlt ? `<div class="warning-line" id="warn_altText" hidden></div>` : ''}
              </div>
            `
            ).join('')}

            ${
              draft.postingPackRaw
                ? `
                  <details class="tucked-away-box" open style="margin-top:4px;">
                    <summary>
                      <span>Full Posting Pack from Sheet (Read-Only)</span>
                      <span aria-hidden="true">&#9662;</span>
                    </summary>
                    <div class="tucked-away-body" style="flex-direction:column;gap:8px;">
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                        <span style="font-size:0.78rem;font-weight:700;color:var(--color-brown-mid);">Includes all platform captions, replies &amp; before-posting notes from your Sheet.</span>
                        <button type="button" class="btn btn-soft btn-sm" id="copyRawPostingPackBtn">Copy Full Pack</button>
                      </div>
                      <pre style="margin:0;white-space:pre-wrap;word-break:break-word;font-family:inherit;font-size:0.84rem;line-height:1.45;background:var(--color-cream);border:1px solid var(--color-tan);border-radius:10px;padding:10px;max-height:260px;overflow:auto;">${S.escapeHTML(draft.postingPackRaw)}</pre>
                    </div>
                  </details>
                `
                : ''
            }

            <!-- Attachments (Links + Direct Supabase Storage Audio/Video/Image Uploads) -->
            <section class="attachments-card" id="attachmentsMount" aria-label="Post attachments"></section>
            </div>
          </div>

          <div class="modal-footer">
            <div id="packFooterLeftActions" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;" ${initialMode === 'post-now' ? 'hidden' : ''}>
              ${
                !isNew
                  ? `<button type="button" class="btn btn-danger-soft btn-sm" id="deletePostBtn">Delete Post</button>
                     <button type="button" class="btn btn-blue-soft btn-sm" id="repurposePostBtn">Repurpose &rarr;</button>`
                  : `<span style="font-size:0.8rem;font-weight:700;color:var(--color-brown-soft);">Draft post</span>`
              }
            </div>
            <div style="display:flex;gap:10px;flex-wrap:wrap;">
              <button type="button" class="btn btn-soft" id="cancelPackBtn">Cancel</button>
              <button type="button" class="btn btn-primary" id="savePackBtn">${isNew ? 'Add to Calendar' : 'Save Post'}</button>
            </div>
          </div>
        </div>
      </div>
    `;

    const closeModal = () => {
      modalRoot.innerHTML = '';
    };

    const copyRawBtn = document.getElementById('copyRawPostingPackBtn');
    if (copyRawBtn) {
      copyRawBtn.addEventListener('click', async () => {
        await S.copyText(draft.postingPackRaw || '');
        showToast('Full Posting Pack copied!');
      });
    }

    const readForm = () => {
      const data = Object.assign({}, draft, {
        id: draft.id,
        isSample: draft.isSample,
        title: document.getElementById('packTitle').value.trim() || 'Untitled Post',
        date: document.getElementById('packDate').value || '',
        platform: document.getElementById('packPlatform').value,
        postTypeId: document.getElementById('packType').value,
        pillar: document.getElementById('packPillar').value,
        status: document.getElementById('packStatus').value,
        attachments: draft.attachments.slice()
      });
      PACK_FIELDS.forEach((f) => {
        data[f.key] = document.getElementById(`field_${f.key}`).value;
      });
      return data;
    };

    const checkedPostNowSteps = new Set();
    let postNowLiveLinkDraft = String(draft.postedLink || '').trim();
    let postNowLiveLinkDirty = false;
    let activePackMode = initialMode;

    const applyLiveLinkFieldForSave = (updated) => {
      const liveLinkEl = document.getElementById('postNowLiveLink');
      if (liveLinkEl && postNowLiveLinkDirty) {
        postNowLiveLinkDraft = liveLinkEl.value;
      }
      if (postNowLiveLinkDirty) {
        const cleaned = postNowLiveLinkDraft.trim();
        updated.postedLink = cleaned;
        draft.postedLink = cleaned;
      } else if (!isNew) {
        // Never overwrite a postedLink synced in the background while the modal was open
        delete updated.postedLink;
      } else {
        updated.postedLink = '';
      }
    };

    const renderPostItNowPanel = () => {
      const panel = document.getElementById('postItNowPanel');
      if (!panel) return;
      const existingLiveInput = document.getElementById('postNowLiveLink');
      if (existingLiveInput && postNowLiveLinkDirty) {
        postNowLiveLinkDraft = existingLiveInput.value;
      } else if (!postNowLiveLinkDirty && !isNew) {
        const latestLive = appState.posts.find((p) => p.id === draft.id);
        if (latestLive && typeof latestLive.postedLink === 'string') {
          postNowLiveLinkDraft = latestLive.postedLink.trim();
        }
      }
      const live = readForm();
      const checklist = buildPostNowChecklist(live);
      const totalCopySteps = checklist.links.length + checklist.copySteps.length;
      const doneCount = Array.from(checkedPostNowSteps).filter((id) => {
        if (id.startsWith('link_')) {
          const idx = Number(id.slice(5));
          return idx >= 0 && idx < checklist.links.length;
        }
        return checklist.copySteps.some((st) => st.id === id);
      }).length;
      const platformLabel = String(live.platformRaw || live.platform || '').trim();
      const productLabel = String(live.productBrand || live.productName || '').trim();

      let stepNum = 0;
      const linksHTML = checklist.links
        .map((lk, idx) => {
          stepNum += 1;
          const stepKey = `link_${idx}`;
          const isDone = checkedPostNowSteps.has(stepKey);
          return `
            <div class="post-now-step ${isDone ? 'is-done' : ''}" data-postnow-step="${stepKey}">
              <div class="post-now-step-head">
                <button
                  type="button"
                  class="post-now-check ${isDone ? 'checked' : ''}"
                  data-toggle-step="${stepKey}"
                  aria-label="Mark link step ${stepNum} ${isDone ? 'not done' : 'done'}"
                >${isDone ? '&#10003;' : stepNum}</button>
                <div class="post-now-step-meta">
                  <div class="post-now-step-label">
                    <span>Link${checklist.links.length > 1 ? ` ${idx + 1}` : ''}</span>
                    ${
                      lk.badge
                        ? `<span class="link-badge link-badge-${S.escapeHTML(lk.badgeType)}">${S.escapeHTML(lk.badge)}</span>`
                        : ''
                    }
                  </div>
                  <a
                    class="cal-link-url post-now-link-url"
                    href="${S.escapeHTML(lk.url)}"
                    target="_blank"
                    rel="noopener noreferrer"
                    title="${S.escapeHTML(lk.url)}"
                  >${S.escapeHTML(lk.display)}</a>
                </div>
                <button
                  type="button"
                  class="btn btn-primary post-now-copy-btn"
                  data-postnow-copy-url="${S.escapeHTML(lk.url)}"
                  data-postnow-copy-key="${stepKey}"
                  data-postnow-link-badge="${S.escapeHTML(lk.badgeType)}"
                >${isDone ? 'Copied ✓' : 'Copy Link'}</button>
              </div>
            </div>
          `;
        })
        .join('');

      const textStepsHTML = checklist.copySteps
        .map((st) => {
          stepNum += 1;
          const isDone = checkedPostNowSteps.has(st.id);
          return `
            <div class="post-now-step ${isDone ? 'is-done' : ''}" data-postnow-step="${S.escapeHTML(st.id)}">
              <div class="post-now-step-head">
                <button
                  type="button"
                  class="post-now-check ${isDone ? 'checked' : ''}"
                  data-toggle-step="${S.escapeHTML(st.id)}"
                  aria-label="Mark ${S.escapeHTML(st.label)} ${isDone ? 'not done' : 'done'}"
                >${isDone ? '&#10003;' : stepNum}</button>
                <div class="post-now-step-meta">
                  <div class="post-now-step-label">${S.escapeHTML(st.label)}</div>
                </div>
                <button
                  type="button"
                  class="btn btn-blue-soft post-now-copy-btn"
                  data-postnow-copy-step="${S.escapeHTML(st.id)}"
                >${isDone ? 'Copied ✓' : 'Copy'}</button>
              </div>
              <pre class="post-now-preview">${S.escapeHTML(st.value)}</pre>
            </div>
          `;
        })
        .join('');

      const missingDiscList = (checklist.disclosureMissingFields || []).join(', ');

      panel.innerHTML = `
        <div class="post-now-summary">
          <div class="post-now-title">${S.escapeHTML(live.title || 'Untitled Post')}</div>
          <div class="post-now-pills">
            ${live.date ? `<span class="pill-tag pill-pillar">${S.escapeHTML(S.formatReadableDate(live.date))}</span>` : ''}
            ${platformLabel ? `<span class="pill-tag pill-platform">${S.escapeHTML(platformLabel)}</span>` : ''}
            <span class="pill-tag status-${S.escapeHTML(live.status)}">${S.escapeHTML(live.status)}</span>
            ${productLabel ? `<span class="pill-tag pill-product">${S.escapeHTML(productLabel)}</span>` : ''}
            ${totalCopySteps > 0 ? `<span class="counter-pill" id="postNowProgress">${doneCount} / ${totalCopySteps} copied</span>` : ''}
          </div>
        </div>

        ${
          checklist.notes
            ? `
              <div class="post-now-callout post-now-notes">
                <div class="post-now-callout-title">Before Posting Notes</div>
                <div class="post-now-callout-body">${S.escapeHTML(checklist.notes)}</div>
              </div>
            `
            : ''
        }

        ${
          checklist.needsAffiliateWarning
            ? `
              <div class="post-now-callout post-now-warn" id="postNowAffiliateWarn">
                <div class="post-now-callout-title">No affiliate link saved yet</div>
                <div class="post-now-callout-body">This post only has a plain walmart.com link (not affiliate). Open Walmart Creator and copy your <strong>walmrt.us</strong> link before posting.</div>
              </div>
            `
            : ''
        }

        ${
          checklist.needsDisclosureReminder
            ? `
              <div class="post-now-callout post-now-warn" id="postNowDisclosureWarn">
                <div class="post-now-callout-title">Check Walmart disclosure</div>
                <div class="post-now-callout-body">Missing <strong>#WalmartPartner</strong> in: <strong>${S.escapeHTML(missingDiscList)}</strong>. Make sure <strong>#WalmartPartner #WalmartCreator</strong> is included before you hit Post.</div>
              </div>
            `
            : ''
        }

        ${
          totalCopySteps > 0
            ? `<div class="post-now-steps">${linksHTML}${textStepsHTML}</div>`
            : `
              <div class="post-now-empty">
                <p>No links or caption text filled in yet.</p>
                <button type="button" class="btn btn-soft" id="postNowSwitchEditBtn">Switch to Edit Full Pack</button>
              </div>
            `
        }

        <div class="post-now-finish">
          <div class="post-now-step-label">Finish: Mark as Posted</div>
          <input
            type="url"
            class="input post-now-live-input"
            id="postNowLiveLink"
            placeholder="Paste live post link (optional)"
            value="${S.escapeHTML(postNowLiveLinkDraft)}"
            aria-label="Live post link"
          />
          <button type="button" class="btn btn-primary post-now-mark-btn" id="postNowMarkPostedBtn">
            ${checklist.alreadyPosted ? 'Already Posted — Save Live Link' : 'Mark as Posted'}
          </button>
        </div>
      `;

      const liveLinkField = document.getElementById('postNowLiveLink');
      if (liveLinkField) {
        liveLinkField.addEventListener('input', () => {
          postNowLiveLinkDraft = liveLinkField.value;
          postNowLiveLinkDirty = true;
        });
      }

      const switchEditBtn = document.getElementById('postNowSwitchEditBtn');
      if (switchEditBtn) {
        switchEditBtn.addEventListener('click', () => setPackMode('edit'));
      }

      panel.querySelectorAll('[data-toggle-step]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const key = btn.dataset.toggleStep;
          if (checkedPostNowSteps.has(key)) checkedPostNowSteps.delete(key);
          else checkedPostNowSteps.add(key);
          renderPostItNowPanel();
        });
      });

      panel.querySelectorAll('[data-postnow-copy-url]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const url = btn.dataset.postnowCopyUrl || '';
          const key = btn.dataset.postnowCopyKey || '';
          const badgeType = btn.dataset.postnowLinkBadge || '';
          const copiedOk = await S.copyText(url);
          if (!copiedOk) {
            showToast("Couldn't copy. Press and hold the link to copy it.", { warn: true, duration: 4000 });
            return;
          }
          if (key) checkedPostNowSteps.add(key);
          if (badgeType === 'affiliate') {
            showToast('Copied affiliate link!');
          } else if (badgeType === 'not-affiliate') {
            showToast('Copied plain Walmart link (not affiliate).', { warn: true, duration: 3600 });
          } else {
            showToast('Link copied!');
          }
          renderPostItNowPanel();
        });
      });

      panel.querySelectorAll('[data-postnow-copy-step]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const stepId = btn.dataset.postnowCopyStep;
          const step = checklist.copySteps.find((st) => st.id === stepId);
          if (!step) return;
          const copiedOk = await S.copyText(step.value);
          if (!copiedOk) {
            showToast("Couldn't copy. Press and hold the text.", { warn: true, duration: 4000 });
            return;
          }
          checkedPostNowSteps.add(stepId);
          showToast(`Copied ${step.label}!`);
          renderPostItNowPanel();
        });
      });

      const markBtn = document.getElementById('postNowMarkPostedBtn');
      if (markBtn) {
        markBtn.addEventListener('click', () => {
          const updated = readForm();
          updated.status = 'Posted';
          applyLiveLinkFieldForSave(updated);

          if (isNew) {
            delete updated.editBrief;
            appState.posts.push(updated);
          } else {
            const idx = appState.posts.findIndex((p) => p.id === draft.id);
            if (idx !== -1) {
              appState.posts[idx] = S.mergePostSave(appState.posts[idx], updated);
            }
          }
          S.saveState(appState);
          closeModal();
          showToast(checklist.alreadyPosted ? 'Live link updated!' : 'Marked as Posted! Nice work!');
          renderAll();
        });
      }
    };

    const setPackMode = (nextMode) => {
      activePackMode = nextMode === 'post-now' ? 'post-now' : 'edit';
      const panel = document.getElementById('postItNowPanel');
      const editBody = document.getElementById('packEditBody');
      const editBtn = document.getElementById('packModeEditBtn');
      const postNowBtn = document.getElementById('packModePostNowBtn');
      const footerLeft = document.getElementById('packFooterLeftActions');
      if (panel) panel.hidden = activePackMode !== 'post-now';
      if (editBody) editBody.hidden = activePackMode === 'post-now';
      if (footerLeft) footerLeft.hidden = activePackMode === 'post-now';
      if (editBtn) {
        editBtn.classList.toggle('active', activePackMode === 'edit');
        editBtn.setAttribute('aria-selected', activePackMode === 'edit' ? 'true' : 'false');
      }
      if (postNowBtn) {
        postNowBtn.classList.toggle('active', activePackMode === 'post-now');
        postNowBtn.setAttribute('aria-selected', activePackMode === 'post-now' ? 'true' : 'false');
      }
      if (activePackMode === 'post-now') {
        renderPostItNowPanel();
      }
    };

    const modeEditBtn = document.getElementById('packModeEditBtn');
    const modePostNowBtn = document.getElementById('packModePostNowBtn');
    if (modeEditBtn) modeEditBtn.addEventListener('click', () => setPackMode('edit'));
    if (modePostNowBtn) modePostNowBtn.addEventListener('click', () => setPackMode('post-now'));
    if (initialMode === 'post-now') {
      renderPostItNowPanel();
    }

    const updateWarnings = () => {
      const tagVal = document.getElementById('field_hashtags').value;
      const tagCount = S.countHashtags(tagVal);
      const tagBadge = document.getElementById('count_hashtags');
      const tagWrap = document.getElementById('wrap_hashtags');
      const tagWarn = document.getElementById('warn_hashtags');
      tagBadge.textContent = `${tagCount} / 5 hashtags`;
      const tooManyTags = tagCount > 5;
      tagBadge.classList.toggle('warn', tooManyTags);
      tagWrap.classList.toggle('has-warning', tooManyTags);
      tagWarn.hidden = !tooManyTags;
      if (tooManyTags) {
        tagWarn.textContent = `Heads up: you have ${tagCount} hashtags (over the 5-hashtag sweet spot). Trim ${tagCount - 5} if you'd like it tidier.`;
      }

      const altVal = document.getElementById('field_altText').value;
      const altLen = altVal.length;
      const altBadge = document.getElementById('count_altText');
      const altWrap = document.getElementById('wrap_altText');
      const altWarn = document.getElementById('warn_altText');
      altBadge.textContent = `${altLen} / 300 chars`;
      const altTooLong = altLen > 300;
      altBadge.classList.toggle('warn', altTooLong);
      altWrap.classList.toggle('has-warning', altTooLong);
      altWarn.hidden = !altTooLong;
      if (altTooLong) {
        altWarn.textContent = `Alt text is ${altLen - 300} character${altLen - 300 === 1 ? '' : 's'} over 300. Consider a quick trim.`;
      }
    };

    updateWarnings();
    document.getElementById('field_hashtags').addEventListener('input', updateWarnings);
    document.getElementById('field_altText').addEventListener('input', updateWarnings);

    // Birdie AI: Draft entire Posting Pack
    document.getElementById('birdieDraftPackBtn').addEventListener('click', async () => {
      if (!B.Brain.isAIEnabled()) {
        showToast('Turn on Birdie AI in Settings → Birdie AI Helper first!', { warn: true, duration: 4000 });
        return;
      }
      const btn = document.getElementById('birdieDraftPackBtn');
      const cur = readForm();
      const direction = document.getElementById('birdieDirectionInput').value.trim();
      const onlyEmpty = document.getElementById('birdieOnlyEmpty').checked;
      btn.disabled = true;
      btn.textContent = 'Drafting...';
      try {
        const res = await B.Brain.draftPack(
          {
            title: cur.title,
            platform: cur.platform,
            postType: getPostType(cur.postTypeId).label,
            pillar: cur.pillar,
            hook: cur.hook,
            script: cur.script,
            notes: cur.notes
          },
          appState.settings.brandName,
          direction
        );
        const flds = (res && res.fields) || {};
        let filled = 0;
        ['hook', 'script', 'onScreenText', 'caption', 'hashtags', 'seoKeywords', 'altText', 'notes'].forEach((k) => {
          const el = document.getElementById(`field_${k}`);
          if (!el || !flds[k]) return;
          if (onlyEmpty && el.value.trim()) return;
          el.value = flds[k];
          filled += 1;
        });
        updateWarnings();
        showToast((res && res.birdieNote) || `Birdie filled ${filled} field${filled === 1 ? '' : 's'}!`, { duration: 4000 });
      } catch (err) {
        showToast(err.message || 'Birdie hit a snag—try again in a moment!', { warn: true, duration: 4500 });
      } finally {
        btn.disabled = false;
        btn.innerHTML = '&#10022; Draft Pack';
      }
    });

    // Birdie AI: Draft or punch up a single field
    modalRoot.querySelectorAll('[data-birdie-field]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!B.Brain.isAIEnabled()) {
          showToast('Turn on Birdie AI in Settings → Birdie AI Helper first!', { warn: true, duration: 4000 });
          return;
        }
        const key = btn.dataset.birdieField;
        const label = btn.dataset.birdieLabel;
        const el = document.getElementById(`field_${key}`);
        if (!el) return;
        const cur = readForm();
        const direction = document.getElementById('birdieDirectionInput').value.trim();
        btn.disabled = true;
        btn.textContent = '...';
        try {
          const res = await B.Brain.draftField(
            key,
            label,
            el.value,
            {
              title: cur.title,
              platform: cur.platform,
              postType: getPostType(cur.postTypeId).label,
              pillar: cur.pillar,
              hook: cur.hook,
              script: cur.script
            },
            appState.settings.brandName,
            direction
          );
          if (res && typeof res.value === 'string' && res.value.trim()) {
            el.value = res.value;
            updateWarnings();
            showToast(res.birdieNote || `Birdie updated ${label}!`);
          }
        } catch (err) {
          showToast(err.message || 'Could not draft that field right now.', { warn: true, duration: 4500 });
        } finally {
          btn.disabled = false;
          btn.innerHTML = '&#10022; Birdie';
        }
      });
    });

    // Individual copy buttons
    modalRoot.querySelectorAll('[data-copy-field]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const key = btn.dataset.copyField;
        const val = document.getElementById(`field_${key}`).value;
        if (!val.trim()) {
          showToast('Nothing to copy in that field yet.', { warn: true });
          return;
        }
        await S.copyText(val);
        btn.textContent = 'Copied!';
        showToast(B.Brain.getMessage('copied_field'));
        window.setTimeout(() => {
          if (btn.isConnected) btn.textContent = 'Copy';
        }, 1200);
      });
    });

    // Copy All button
    document.getElementById('copyAllPackBtn').addEventListener('click', async () => {
      const data = readForm();
      const lines = [
        `POST: ${data.title}`,
        `DATE: ${data.date} | ${data.platform} | ${getPostType(data.postTypeId).label} | ${data.pillar} | ${data.status}`,
        ''
      ];
      PACK_FIELDS.forEach((f) => {
        const v = (data[f.key] || '').trim();
        if (v) {
          lines.push(`${f.label.toUpperCase()}:`);
          lines.push(v);
          lines.push('');
        }
      });
      await S.copyText(lines.join('\n').trim());
      showToast(B.Brain.getMessage('copied_all'));
    });

    // Teleprompter button
    document.getElementById('openTeleprompterBtn').addEventListener('click', () => {
      const scriptText = document.getElementById('field_script').value.trim();
      if (!scriptText) {
        showToast('Add a script first so Birdie has lines to scroll!', { warn: true });
        return;
      }
      openTeleprompter(scriptText, document.getElementById('packTitle').value.trim() || 'Script');
    });

    // Edit a Video button (pre-fills from live on-screen edits; asks to save brand-new posts first)
    const editVideoPackBtn = document.getElementById('editVideoPackBtn');
    if (editVideoPackBtn) {
      editVideoPackBtn.addEventListener('click', () => {
        if (isNew) {
          showToast('Save this post first (tap Add to Calendar below), then open Edit a Video!', { duration: 4500 });
          const saveBtn = document.getElementById('savePackBtn');
          if (saveBtn) saveBtn.focus();
          return;
        }
        if (window.EditVideo) {
          window.EditVideo.openModal({
            postId: draft.id,
            postOverride: readForm(),
            lockedToPost: true
          });
        }
      });
    }

    function formatFileSize(bytes) {
      const n = Number(bytes || 0);
      if (!n) return '';
      if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
      return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    }

    function normalizeLinkUrl(raw) {
      const u = String(raw || '').trim();
      if (!u) return '';
      if (/^https?:\/\//i.test(u)) return u;
      return `https://${u}`;
    }

    function renderAttachmentsSection() {
      const mount = document.getElementById('attachmentsMount');
      if (!mount) return;
      const list = draft.attachments || [];
      const cloudReady = window.CloudSync && window.CloudSync.isSignedIn();

      const itemsHTML = list.length
        ? `<div class="att-list">
            ${list
              .map((att) => {
                const isCloud = att.source === 'supabase';
                const kindLabel = (att.kind || 'other').toUpperCase();
                const displayName = att.label || att.name || 'Attachment';
                const sizeTxt = att.size ? formatFileSize(att.size) : '';
                return `
                  <div class="att-item" data-att-card="${S.escapeHTML(att.id)}">
                    <div class="att-item-top">
                      <div class="att-info">
                        <div class="att-title">${S.escapeHTML(displayName)}</div>
                        <div class="att-meta">
                          <span class="pill-tag pill-pillar">${S.escapeHTML(kindLabel)}</span>
                          <span class="pill-tag pill-platform">${isCloud ? 'Uploaded File' : 'External Link'}</span>
                          ${sizeTxt ? `<span>${S.escapeHTML(sizeTxt)}</span>` : ''}
                        </div>
                      </div>
                      <div class="att-actions">
                        ${
                          isCloud
                            ? `<button type="button" class="btn btn-blue-soft btn-sm" data-att-preview="${S.escapeHTML(att.id)}">${att.kind === 'audio' ? 'Play Audio' : att.kind === 'video' ? 'Play Video' : 'Preview'}</button>
                               <button type="button" class="btn btn-soft btn-sm" data-att-download="${S.escapeHTML(att.id)}">Download</button>`
                            : `<a href="${S.escapeHTML(normalizeLinkUrl(att.url))}" target="_blank" rel="noopener noreferrer" class="btn btn-blue-soft btn-sm">Open &nearr;</a>
                               <button type="button" class="btn btn-soft btn-sm" data-att-copylink="${S.escapeHTML(att.id)}">Copy Link</button>`
                        }
                        <button type="button" class="btn btn-danger-soft btn-sm" data-att-del="${S.escapeHTML(att.id)}" aria-label="Remove attachment">&times;</button>
                      </div>
                    </div>
                    <div class="att-preview-box" id="attPreview_${S.escapeHTML(att.id)}" hidden></div>
                  </div>
                `;
              })
              .join('')}
          </div>`
        : `<p style="margin:0;font-size:0.84rem;font-weight:700;color:var(--color-brown-soft);">No audio, video, or links attached yet. Add a Google Drive/iCloud link or upload a file directly below.</p>`;

      mount.innerHTML = `
        <div class="pack-field-head">
          <span class="pack-field-label">Attachments (Audio, Video &amp; Links)</span>
          <span class="counter-pill">${list.length} attached</span>
        </div>
        ${itemsHTML}
        <div class="att-add-grid">
          <div class="att-subbox">
            <div class="att-subbox-title">Add a Link (Unlimited Space)</div>
            <input type="text" id="attLinkLabel" class="input" placeholder="Label (e.g. Raw Video, Voiceover)" />
            <input type="text" id="attLinkUrl" class="input" placeholder="Paste Google Drive, iCloud, Dropbox, or CapCut link" />
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
              <select id="attLinkKind" class="select" style="flex:1;min-width:110px;">
                <option value="video">Video</option>
                <option value="audio">Audio</option>
                <option value="image">Image / Thumbnail</option>
                <option value="other">Other</option>
              </select>
              <button type="button" class="btn btn-blue-soft btn-sm" id="attAddLinkBtn">+ Add Link</button>
            </div>
          </div>

          <div class="att-subbox">
            <div class="att-subbox-title">Upload File (Supabase — 1 GB Free)</div>
            <input type="file" id="attFileInput" class="input" accept="audio/*,video/*,image/*" />
            <div style="display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;">
              <span style="font-size:0.74rem;font-weight:700;color:var(--color-brown-soft);">
                ${cloudReady ? 'Max 50 MB per file. Private to your login.' : 'Sign in to Cloud Sync in Settings to upload.'}
              </span>
              <button type="button" class="btn btn-primary btn-sm" id="attUploadFileBtn">Upload File</button>
            </div>
            <div id="attUploadStatus" style="font-size:0.76rem;font-weight:800;color:var(--color-blue-deep);" hidden></div>
          </div>
        </div>
      `;

      // Add external link
      document.getElementById('attAddLinkBtn').addEventListener('click', () => {
        const rawUrl = document.getElementById('attLinkUrl').value.trim();
        if (!rawUrl) {
          showToast('Paste a link URL first.', { warn: true });
          return;
        }
        const kind = document.getElementById('attLinkKind').value;
        const label = document.getElementById('attLinkLabel').value.trim() || `${kind.charAt(0).toUpperCase() + kind.slice(1)} link`;
        draft.attachments.push({
          id: S.uid('att'),
          source: 'link',
          kind,
          label,
          url: normalizeLinkUrl(rawUrl),
          createdAt: new Date().toISOString()
        });
        if (!isNew) {
          const idx = appState.posts.findIndex((p) => p.id === draft.id);
          if (idx !== -1) appState.posts[idx].attachments = draft.attachments.slice();
          S.saveState(appState);
        }
        showToast('Link attached!');
        renderAttachmentsSection();
      });

      // Upload real file to private Supabase Storage
      document.getElementById('attUploadFileBtn').addEventListener('click', async () => {
        const fileInp = document.getElementById('attFileInput');
        const file = fileInp && fileInp.files && fileInp.files[0];
        if (!file) {
          showToast('Choose an audio, video, or image file first.', { warn: true });
          return;
        }
        if (!window.CloudSync || !window.CloudSync.isSignedIn()) {
          showToast('Sign in to Cloud Sync in Settings first to upload files.', { warn: true, duration: 4000 });
          return;
        }
        const btn = document.getElementById('attUploadFileBtn');
        const st = document.getElementById('attUploadStatus');
        btn.disabled = true;
        btn.textContent = 'Uploading...';
        st.hidden = false;
        st.style.color = 'var(--color-blue-deep)';
        st.textContent = `Uploading ${file.name} (${formatFileSize(file.size)})...`;

        try {
          const meta = await window.CloudSync.uploadMediaFile(draft.id, file);
          draft.attachments.push(Object.assign({
            id: S.uid('att'),
            label: file.name,
            createdAt: new Date().toISOString()
          }, meta));
          // Save immediately on existing posts so uploaded cloud files are never orphaned
          if (!isNew) {
            const idx = appState.posts.findIndex((p) => p.id === draft.id);
            if (idx !== -1) appState.posts[idx].attachments = draft.attachments.slice();
            S.saveState(appState);
          }
          showToast('File uploaded & attached to this post!');
          renderAttachmentsSection();
        } catch (err) {
          btn.disabled = false;
          btn.textContent = 'Upload File';
          st.style.color = 'var(--color-red-deep)';
          st.textContent = err.message || 'Upload failed.';
          showToast(err.message || 'Could not upload that file.', { warn: true, duration: 5000 });
        }
      });

      // Copy link URL
      mount.querySelectorAll('[data-att-copylink]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const att = draft.attachments.find((a) => a.id === btn.dataset.attCopylink);
          if (!att || !att.url) return;
          await S.copyText(att.url);
          showToast('Attachment link copied!');
        });
      });

      // Inline play / preview signed private file
      mount.querySelectorAll('[data-att-preview]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const att = draft.attachments.find((a) => a.id === btn.dataset.attPreview);
          if (!att || !att.storagePath) return;
          const box = document.getElementById(`attPreview_${att.id}`);
          if (!box) return;
          if (!box.hidden && box.innerHTML) {
            box.hidden = true;
            box.innerHTML = '';
            return;
          }
          btn.disabled = true;
          const oldText = btn.textContent;
          btn.textContent = 'Loading...';
          try {
            const signedUrl = await window.CloudSync.getSignedMediaUrl(att.storagePath);
            box.hidden = false;
            if (att.kind === 'audio') {
              box.innerHTML = `<audio controls preload="metadata" src="${S.escapeHTML(signedUrl)}"></audio>`;
            } else if (att.kind === 'video') {
              box.innerHTML = `<video controls playsinline preload="metadata" src="${S.escapeHTML(signedUrl)}"></video>`;
            } else if (att.kind === 'image') {
              box.innerHTML = `<img src="${S.escapeHTML(signedUrl)}" alt="${S.escapeHTML(att.label || att.name)}" />`;
            } else {
              box.innerHTML = `<a href="${S.escapeHTML(signedUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-blue-soft btn-sm">Open File &nearr;</a>`;
            }
            btn.textContent = 'Hide';
          } catch (err) {
            showToast(err.message || 'Could not load cloud preview.', { warn: true, duration: 4000 });
            btn.textContent = oldText;
          } finally {
            btn.disabled = false;
          }
        });
      });

      // Download signed private file
      mount.querySelectorAll('[data-att-download]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const att = draft.attachments.find((a) => a.id === btn.dataset.attDownload);
          if (!att || !att.storagePath) return;
          try {
            const signedUrl = await window.CloudSync.getSignedMediaUrl(att.storagePath);
            window.open(signedUrl, '_blank', 'noopener,noreferrer');
          } catch (err) {
            showToast(err.message || 'Could not open download link.', { warn: true, duration: 4000 });
          }
        });
      });

      // Delete attachment (with confirmation popup!)
      mount.querySelectorAll('[data-att-del]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const att = draft.attachments.find((a) => a.id === btn.dataset.attDel);
          if (!att) return;
          const label = att.label || att.name || 'this attachment';
          const cloudNote = att.source === 'supabase' ? '\n\nThis will also delete the uploaded file from your Supabase Storage to free up space.' : '';
          if (!window.confirm(`Remove "${label}"?${cloudNote}`)) return;

          if (att.source === 'supabase' && att.storagePath && window.CloudSync) {
            try {
              await window.CloudSync.deleteMediaFile(att.storagePath);
            } catch (err) {
              showToast(`Removed from post (cloud cleanup note: ${err.message})`, { warn: true, duration: 4500 });
            }
          }
          draft.attachments = draft.attachments.filter((a) => a.id !== att.id);
          if (!isNew) {
            const idx = appState.posts.findIndex((p) => p.id === draft.id);
            if (idx !== -1) appState.posts[idx].attachments = draft.attachments.slice();
            S.saveState(appState);
          }
          showToast('Attachment removed.');
          renderAttachmentsSection();
        });
      });
    }

    renderAttachmentsSection();

    // Save
    document.getElementById('savePackBtn').addEventListener('click', () => {
      const updated = readForm();
      applyLiveLinkFieldForSave(updated);
      if (isNew) {
        delete updated.editBrief;
        appState.posts.push(updated);
        showToast(B.Brain.getMessage('post_created'));
      } else {
        const idx = appState.posts.findIndex((p) => p.id === draft.id);
        if (idx !== -1) {
          appState.posts[idx] = S.mergePostSave(appState.posts[idx], updated);
        }
        showToast('Posting Pack saved.');
      }
      S.saveState(appState);
      closeModal();
      renderAll();
    });

    // Delete
    const delBtn = document.getElementById('deletePostBtn');
    if (delBtn) {
      delBtn.addEventListener('click', async () => {
        const cloudFiles = (draft.attachments || []).filter((a) => a.source === 'supabase' && a.storagePath);
        const extra = cloudFiles.length ? `\n\nThis will also attempt to delete ${cloudFiles.length} uploaded file${cloudFiles.length === 1 ? '' : 's'} from your Supabase Storage.` : '';
        if (!window.confirm(`Delete "${draft.title}"? This cannot be undone.${extra}`)) return;
        if (cloudFiles.length && window.CloudSync && window.CloudSync.isSignedIn()) {
          for (const cf of cloudFiles) {
            try { await window.CloudSync.deleteMediaFile(cf.storagePath); } catch (_e) {}
          }
        }
        appState.posts = appState.posts.filter((p) => p.id !== draft.id);
        appState.todayTasks.forEach((t) => {
          if (t.postId === draft.id) t.postId = null;
        });
        S.saveState(appState);
        closeModal();
        showToast('Post deleted.');
        renderAll();
      });
    }

    // Repurpose / Duplicate onto another platform (keeps link attachments safely; starts with no editBrief)
    const repBtn = document.getElementById('repurposePostBtn');
    if (repBtn) {
      repBtn.addEventListener('click', () => {
        const cur = readForm();
        const platforms = appState.settings.platforms || ['TikTok', 'YouTube', 'Facebook', 'Pinterest'];
        const curIdx = platforms.indexOf(cur.platform);
        const nextPlatform = platforms[(curIdx + 1) % platforms.length] || cur.platform;
        const linkAtts = (cur.attachments || []).filter((a) => a.source === 'link').map((a) => Object.assign({}, a, { id: S.uid('att') }));
        const clone = S.clonePostForRepurpose(cur, {
          id: S.uid('post'),
          isSample: false,
          title: `${cur.title} (${nextPlatform})`,
          platform: nextPlatform,
          date: S.addDays(S.toISODate(new Date()), 2),
          status: 'Idea',
          notes: `Repurposed from ${cur.platform} post.${cur.notes ? ' ' + cur.notes : ''}`,
          metrics: {},
          attachments: linkAtts
        });
        appState.posts.push(clone);
        S.saveState(appState);
        showToast(`Repurposed for ${nextPlatform}! Ready to tweak.`);
        renderAll();
        openPostingPackModal(clone.id);
      });
    }

    document.getElementById('closePackBtn').addEventListener('click', closeModal);
    document.getElementById('cancelPackBtn').addEventListener('click', closeModal);
    document.getElementById('packBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'packBackdrop') closeModal();
    });
  }

  /* ========================================================================
     TELEPROMPTER (Fullscreen, speed slider, text size slider, mirror toggle)
     ======================================================================== */
  function openTeleprompter(scriptText, title) {
    const root = document.getElementById('teleprompterRoot');
    let playing = false;
    let speed = 34; // pixels per second
    let fontSize = 38; // px
    let mirrored = false;
    let rafId = null;
    let lastTs = null;

    root.innerHTML = `
      <div class="teleprompter-overlay" id="tpOverlay" role="dialog" aria-modal="true" aria-label="Teleprompter">
        <div class="tp-controls">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" id="tpPlayBtn">&#9654; Play</button>
            <button type="button" class="btn btn-soft btn-sm" id="tpResetBtn">Reset</button>
            <button type="button" class="btn btn-soft btn-sm" id="tpMirrorBtn">Mirror</button>
            <span style="font-size:0.86rem;font-weight:800;color:var(--color-tan);margin-left:6px;">${S.escapeHTML(title)}</span>
          </div>

          <div class="tp-sliders">
            <label class="tp-control-group">
              <span>Speed</span>
              <input type="range" id="tpSpeedRange" min="10" max="120" value="${speed}" />
              <span id="tpSpeedVal">${speed}</span>
            </label>
            <label class="tp-control-group">
              <span>Text Size</span>
              <input type="range" id="tpSizeRange" min="22" max="72" value="${fontSize}" />
              <span id="tpSizeVal">${fontSize}px</span>
            </label>
          </div>

          <button type="button" class="btn btn-danger-soft btn-sm" id="tpCloseBtn">Close</button>
        </div>

        <div class="tp-stage" id="tpStage">
          <div class="tp-guide-line" aria-hidden="true"></div>
          <div class="tp-text" id="tpText" style="font-size:${fontSize}px;">${S.escapeHTML(scriptText)}</div>
        </div>
      </div>
    `;

    const stage = document.getElementById('tpStage');
    const tpText = document.getElementById('tpText');
    const playBtn = document.getElementById('tpPlayBtn');

    function step(ts) {
      if (!playing) return;
      if (lastTs != null) {
        const dt = (ts - lastTs) / 1000;
        stage.scrollTop += speed * dt;
      }
      lastTs = ts;
      if (stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 2) {
        playing = false;
        lastTs = null;
        playBtn.innerHTML = '&#9654; Play';
        return;
      }
      rafId = window.requestAnimationFrame(step);
    }

    function togglePlay() {
      playing = !playing;
      lastTs = null;
      playBtn.innerHTML = playing ? '&#10074;&#10074; Pause' : '&#9654; Play';
      if (playing) rafId = window.requestAnimationFrame(step);
      else if (rafId) window.cancelAnimationFrame(rafId);
    }

    const onKey = (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'Escape') {
        closeTP();
      }
    };

    function closeTP() {
      playing = false;
      if (rafId) window.cancelAnimationFrame(rafId);
      document.removeEventListener('keydown', onKey);
      root.innerHTML = '';
    }

    document.addEventListener('keydown', onKey);
    playBtn.addEventListener('click', togglePlay);
    document.getElementById('tpResetBtn').addEventListener('click', () => {
      stage.scrollTop = 0;
    });
    document.getElementById('tpMirrorBtn').addEventListener('click', (e) => {
      mirrored = !mirrored;
      tpText.classList.toggle('mirrored', mirrored);
      e.target.textContent = mirrored ? 'Unmirror' : 'Mirror';
    });
    document.getElementById('tpSpeedRange').addEventListener('input', (e) => {
      speed = Number(e.target.value);
      document.getElementById('tpSpeedVal').textContent = String(speed);
    });
    document.getElementById('tpSizeRange').addEventListener('input', (e) => {
      fontSize = Number(e.target.value);
      tpText.style.fontSize = `${fontSize}px`;
      document.getElementById('tpSizeVal').textContent = `${fontSize}px`;
    });
    document.getElementById('tpCloseBtn').addEventListener('click', closeTP);
  }

  /* ========================================================================
     4. QUICK CAPTURE ("Idea!" button on every screen)
     ======================================================================== */
  function openQuickCaptureModal() {
    const modalRoot = document.getElementById('modalRoot');
    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="ideaBackdrop" role="dialog" aria-modal="true" aria-labelledby="ideaModalTitle">
        <div class="modal-panel modal-panel-sm">
          <div class="modal-header">
            <h2 class="modal-title" id="ideaModalTitle">&#10022; Catch that idea!</h2>
            <button type="button" class="btn-icon" id="closeIdeaBtn" aria-label="Close quick capture">&times;</button>
          </div>
          <form id="quickIdeaForm">
            <div class="modal-body">
              <p style="margin:0;font-weight:700;color:var(--color-brown-mid);">
                Type one quick line, save it, and jump right back to what you were doing.
              </p>
              <input
                type="text"
                id="quickIdeaInput"
                class="input quick-idea-input"
                placeholder="e.g. Retro cereal boxes ranking video..."
                autocomplete="off"
                required
              />
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-soft" id="cancelIdeaBtn">Cancel</button>
              <button type="submit" class="btn btn-hero" style="padding:10px 22px;font-size:0.96rem;">Save Idea</button>
            </div>
          </form>
        </div>
      </div>
    `;

    const input = document.getElementById('quickIdeaInput');
    window.setTimeout(() => input.focus(), 40);

    const close = () => {
      modalRoot.innerHTML = '';
    };

    document.getElementById('quickIdeaForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      appState.ideas.unshift({
        id: S.uid('idea'),
        isSample: false,
        title: text,
        text,
        hook: text,
        pillar: appState.settings.pillars[0] || '',
        tags: ['quick-capture'],
        createdAt: new Date().toISOString()
      });
      S.saveState(appState);
      close();
      updateChrome();
      showToast(B.Brain.getMessage('idea_saved'));
      if (ui.view === 'ideas' || ui.view === 'ideas-drawer') renderAll();
    });

    document.getElementById('closeIdeaBtn').addEventListener('click', close);
    document.getElementById('cancelIdeaBtn').addEventListener('click', close);
    document.getElementById('ideaBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'ideaBackdrop') close();
    });
  }

  /* ========================================================================
     Quick Notes View (receives Quick Capture lines in Phase 1; expands to full
     searchable Idea & Hook Bank in Phase 2)
     ======================================================================== */
  function renderQuickNotesView(mount) {
    mount.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Quick Notes</h1>
          <p class="page-subtitle">Everything you parked with the &ldquo;Idea!&rdquo; button lands safely right here. (Full Idea &amp; Hook Bank arrives in Phase 2!)</p>
        </div>
        <button type="button" class="btn btn-primary" id="notesAddIdeaBtn">+ Catch an Idea</button>
      </div>
      ${
        appState.ideas.length
          ? `<div class="notes-grid">
              ${appState.ideas
                .map(
                  (idea) => `
                <article class="note-card">
                  <div class="note-text">${S.escapeHTML(idea.text)}</div>
                  <div class="note-footer">
                    <span>${new Date(idea.createdAt || Date.now()).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                    <div style="display:flex;gap:6px;">
                      <button type="button" class="btn btn-blue-soft btn-sm" data-turn-post="${S.escapeHTML(idea.id)}">Make Post</button>
                      <button type="button" class="btn btn-danger-soft btn-sm" data-del-idea="${S.escapeHTML(idea.id)}">&times;</button>
                    </div>
                  </div>
                </article>
              `
                )
                .join('')}
            </div>`
          : `<div class="empty-state">
              <h3>No parked ideas yet</h3>
              <p>Tap the cherry-red <strong>Idea!</strong> button on any screen whenever inspiration hits.</p>
              <button type="button" class="btn btn-hero" style="padding:11px 22px;font-size:0.95rem;" id="emptyAddIdeaBtn">&#10022; Idea!</button>
            </div>`
      }
    `;

    const addBtn = document.getElementById('notesAddIdeaBtn');
    if (addBtn) addBtn.addEventListener('click', openQuickCaptureModal);
    const emptyBtn = document.getElementById('emptyAddIdeaBtn');
    if (emptyBtn) emptyBtn.addEventListener('click', openQuickCaptureModal);

    mount.querySelectorAll('[data-turn-post]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idea = appState.ideas.find((i) => i.id === btn.dataset.turnPost);
        if (!idea) return;
        const post = {
          id: S.uid('post'),
          isSample: false,
          title: idea.text.slice(0, 60),
          date: S.toISODate(new Date()),
          platform: appState.settings.platforms[0] || 'TikTok',
          postTypeId: (appState.settings.postTypes[0] && appState.settings.postTypes[0].id) || 'regular',
          pillar: appState.settings.pillars[0] || 'Nostalgia & Rediscovery',
          status: 'Idea',
          hook: idea.text,
          script: '',
          onScreenText: '',
          caption: '',
          hashtags: '',
          seoKeywords: '',
          altText: '',
          productLink: '',
          notes: 'Created from Quick Capture.'
        };
        appState.posts.push(post);
        S.saveState(appState);
        showToast('Turned into a calendar post!');
        openPostingPackModal(post.id);
      });
    });

    mount.querySelectorAll('[data-del-idea]').forEach((btn) => {
      btn.addEventListener('click', () => {
        appState.ideas = appState.ideas.filter((i) => i.id !== btn.dataset.delIdea);
        S.saveState(appState);
        updateChrome();
        renderQuickNotesView(mount);
      });
    });
  }

  /* ========================================================================
     5. SETTINGS (Editable brand, colors, pillars, platforms, post types, backup)
     ======================================================================== */
  function renderSettingsView(mount) {
    const s = appState.settings;
    const hasSamples = S.hasSampleData(appState);

    mount.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Settings</h1>
          <p class="page-subtitle">Make this command center yours—every label, color, pillar, and platform is editable.</p>
        </div>
      </div>

      <div class="settings-grid">
        <!-- Brand Identity -->
        <section class="card settings-card">
          <h2>Brand Name &amp; Handle</h2>
          <p class="settings-help">Appears in the sidebar, header, and browser tab.</p>
          <div class="form-grid">
            <div class="field">
              <label for="setBrandName">Brand Name</label>
              <input id="setBrandName" class="input" type="text" value="${S.escapeHTML(s.brandName)}" />
            </div>
            <div class="field">
              <label for="setBrandHandle">Handle</label>
              <input id="setBrandHandle" class="input" type="text" value="${S.escapeHTML(s.handle)}" />
            </div>
          </div>
          <div style="margin-top:14px;">
            <button type="button" class="btn btn-primary btn-sm" id="saveBrandBtn">Save Brand Info</button>
          </div>
        </section>

        <!-- Theme Colors -->
        <section class="card settings-card">
          <h2>Colors</h2>
          <p class="settings-help">Defaults keep the warm robin's-egg blue, cream, tan, brown &amp; red palette (zero green).</p>
          <div class="color-row">
            <div class="color-swatch-field">
              <label for="colBlue">Robin's-egg</label>
              <input type="color" id="colBlue" value="${S.escapeHTML(s.colors.blue)}" />
            </div>
            <div class="color-swatch-field">
              <label for="colCream">Cream</label>
              <input type="color" id="colCream" value="${S.escapeHTML(s.colors.cream)}" />
            </div>
            <div class="color-swatch-field">
              <label for="colTan">Tan</label>
              <input type="color" id="colTan" value="${S.escapeHTML(s.colors.tan)}" />
            </div>
            <div class="color-swatch-field">
              <label for="colBrown">Brown</label>
              <input type="color" id="colBrown" value="${S.escapeHTML(s.colors.brown)}" />
            </div>
            <div class="color-swatch-field">
              <label for="colRed">Red Accent</label>
              <input type="color" id="colRed" value="${S.escapeHTML(s.colors.red)}" />
            </div>
          </div>
          <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" id="saveColorsBtn">Apply Colors</button>
            <button type="button" class="btn btn-soft btn-sm" id="resetColorsBtn">Reset Defaults</button>
          </div>
        </section>

        <!-- Platforms -->
        <section class="card settings-card">
          <h2>Platforms</h2>
          <p class="settings-help">Add, rename, or remove the social platforms you post to.</p>
          <div class="editable-list" id="platformsList">
            ${s.platforms
              .map(
                (pl, i) => `
              <div class="editable-row">
                <input type="text" class="input" data-platform-idx="${i}" value="${S.escapeHTML(pl)}" />
                <button type="button" class="btn btn-danger-soft btn-sm" data-del-platform="${i}" aria-label="Remove platform">&times;</button>
              </div>
            `
              )
              .join('')}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <input type="text" class="input" id="newPlatformInput" placeholder="New platform..." style="flex:1;min-width:140px;" />
            <button type="button" class="btn btn-blue-soft btn-sm" id="addPlatformBtn">+ Add</button>
            <button type="button" class="btn btn-primary btn-sm" id="savePlatformsBtn">Save</button>
          </div>
        </section>

        <!-- Content Pillars -->
        <section class="card settings-card">
          <h2>Content Pillars</h2>
          <p class="settings-help">Keep your content mix balanced across themes you love.</p>
          <div class="editable-list" id="pillarsList">
            ${s.pillars
              .map(
                (pi, i) => `
              <div class="editable-row">
                <input type="text" class="input" data-pillar-idx="${i}" value="${S.escapeHTML(pi)}" />
                <button type="button" class="btn btn-danger-soft btn-sm" data-del-pillar="${i}" aria-label="Remove pillar">&times;</button>
              </div>
            `
              )
              .join('')}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <input type="text" class="input" id="newPillarInput" placeholder="New pillar..." style="flex:1;min-width:140px;" />
            <button type="button" class="btn btn-blue-soft btn-sm" id="addPillarBtn">+ Add</button>
            <button type="button" class="btn btn-primary btn-sm" id="savePillarsBtn">Save</button>
          </div>
        </section>

        <!-- Post Types -->
        <section class="card settings-card settings-card-full">
          <h2>Post Types &amp; Colors</h2>
          <p class="settings-help">Each post type gets its own color stripe on your calendar.</p>
          <div class="editable-list" id="postTypesList">
            ${s.postTypes
              .map(
                (t, i) => `
              <div class="editable-row">
                <input type="color" data-type-color="${i}" value="${S.escapeHTML(t.color)}" aria-label="Color for ${S.escapeHTML(t.label)}" />
                <input type="text" class="input" data-type-label="${i}" value="${S.escapeHTML(t.label)}" />
                <button type="button" class="btn btn-danger-soft btn-sm" data-del-type="${i}" aria-label="Remove post type">&times;</button>
              </div>
            `
              )
              .join('')}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <input type="color" id="newTypeColor" value="#8D6A54" style="width:42px;height:38px;border:1.5px solid var(--color-tan-deep);border-radius:10px;padding:2px;background:var(--color-cream);" />
            <input type="text" class="input" id="newTypeInput" placeholder="New post type..." style="flex:1;min-width:160px;" />
            <button type="button" class="btn btn-blue-soft btn-sm" id="addTypeBtn">+ Add</button>
            <button type="button" class="btn btn-primary btn-sm" id="saveTypesBtn">Save Types</button>
          </div>
        </section>

        <!-- Cloud Sync (Option 2: Free Supabase) -->
        ${buildCloudSyncCardHTML()}

        <!-- Private Google Sheet Import (Step 2 — One-Way Read-Only Bridge) -->
        ${buildSheetImportCardHTML()}

        <!-- Birdie AI Helper (Optional Free Gemini via Supabase Edge Function) -->
        ${buildBirdieAICardHTML()}

        <!-- Backup & Sample Data -->
        <section class="card settings-card settings-card-full">
          <h2>Backup &amp; Sample Data</h2>
          <p class="settings-help">Your data automatically saves inside this browser. Export a backup file anytime to keep a safe copy on your laptop.</p>
          <div class="backup-actions">
            <button type="button" class="btn btn-primary" id="exportBackupBtn">Export Backup (.json)</button>
            <button type="button" class="btn btn-blue-soft" id="importBackupBtn">Import Backup</button>
            ${
              hasSamples
                ? `<button type="button" class="btn btn-danger-soft" id="settingsClearSampleBtn">Clear sample data</button>`
                : `<button type="button" class="btn btn-soft" id="settingsRestoreSampleBtn">Restore sample posts</button>`
            }
          </div>
          <p style="margin:12px 0 0;font-size:0.8rem;font-weight:700;color:var(--color-brown-soft);">
            Last saved: ${appState.meta && appState.meta.lastSavedAt ? new Date(appState.meta.lastSavedAt).toLocaleString() : 'Just now'}
          </p>
        </section>
      </div>
    `;

    // Brand save
    document.getElementById('saveBrandBtn').addEventListener('click', () => {
      s.brandName = document.getElementById('setBrandName').value.trim() || 'My Creator Brand';
      s.handle = document.getElementById('setBrandHandle').value.trim();
      S.saveState(appState);
      applyTheme();
      showToast('Brand info updated!');
    });

    // Colors
    document.getElementById('saveColorsBtn').addEventListener('click', () => {
      s.colors = {
        blue: document.getElementById('colBlue').value,
        cream: document.getElementById('colCream').value,
        tan: document.getElementById('colTan').value,
        brown: document.getElementById('colBrown').value,
        red: document.getElementById('colRed').value
      };
      S.saveState(appState);
      applyTheme();
      showToast('Colors updated!');
    });
    document.getElementById('resetColorsBtn').addEventListener('click', () => {
      s.colors = Object.assign({}, S.DEFAULT_COLORS);
      S.saveState(appState);
      renderAll();
      showToast('Default warm palette restored.');
    });

    // Platforms
    document.getElementById('addPlatformBtn').addEventListener('click', () => {
      const val = document.getElementById('newPlatformInput').value.trim();
      if (!val) return;
      s.platforms.push(val);
      S.saveState(appState);
      renderSettingsView(mount);
    });
    document.getElementById('savePlatformsBtn').addEventListener('click', () => {
      const next = [];
      mount.querySelectorAll('[data-platform-idx]').forEach((inp) => {
        const v = inp.value.trim();
        if (v) next.push(v);
      });
      if (!next.length) return showToast('Keep at least one platform.', { warn: true });
      s.platforms = next;
      S.saveState(appState);
      showToast('Platforms saved!');
    });
    mount.querySelectorAll('[data-del-platform]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (s.platforms.length <= 1) return showToast('Keep at least one platform.', { warn: true });
        s.platforms.splice(Number(btn.dataset.delPlatform), 1);
        S.saveState(appState);
        renderSettingsView(mount);
      });
    });

    // Pillars
    document.getElementById('addPillarBtn').addEventListener('click', () => {
      const val = document.getElementById('newPillarInput').value.trim();
      if (!val) return;
      s.pillars.push(val);
      S.saveState(appState);
      renderSettingsView(mount);
    });
    document.getElementById('savePillarsBtn').addEventListener('click', () => {
      const next = [];
      mount.querySelectorAll('[data-pillar-idx]').forEach((inp) => {
        const v = inp.value.trim();
        if (v) next.push(v);
      });
      if (!next.length) return showToast('Keep at least one pillar.', { warn: true });
      s.pillars = next;
      S.saveState(appState);
      showToast('Pillars saved!');
    });
    mount.querySelectorAll('[data-del-pillar]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (s.pillars.length <= 1) return showToast('Keep at least one pillar.', { warn: true });
        s.pillars.splice(Number(btn.dataset.delPillar), 1);
        S.saveState(appState);
        renderSettingsView(mount);
      });
    });

    // Post Types
    document.getElementById('addTypeBtn').addEventListener('click', () => {
      const label = document.getElementById('newTypeInput').value.trim();
      if (!label) return;
      const color = document.getElementById('newTypeColor').value;
      s.postTypes.push({ id: S.slugify(label) + '_' + Math.random().toString(36).slice(2, 5), label, color });
      S.saveState(appState);
      renderSettingsView(mount);
    });
    document.getElementById('saveTypesBtn').addEventListener('click', () => {
      const next = [];
      mount.querySelectorAll('[data-type-label]').forEach((inp) => {
        const idx = Number(inp.dataset.typeLabel);
        const label = inp.value.trim();
        const colorEl = mount.querySelector(`[data-type-color="${idx}"]`);
        if (label && s.postTypes[idx]) {
          next.push({
            id: s.postTypes[idx].id,
            label,
            color: colorEl ? colorEl.value : s.postTypes[idx].color
          });
        }
      });
      if (!next.length) return showToast('Keep at least one post type.', { warn: true });
      s.postTypes = next;
      S.saveState(appState);
      showToast('Post types saved!');
    });
    mount.querySelectorAll('[data-del-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (s.postTypes.length <= 1) return showToast('Keep at least one post type.', { warn: true });
        s.postTypes.splice(Number(btn.dataset.delType), 1);
        S.saveState(appState);
        renderSettingsView(mount);
      });
    });

    // Backup Export / Import
    document.getElementById('exportBackupBtn').addEventListener('click', () => {
      S.exportBackup(appState);
      showToast('Backup downloaded! Keep it somewhere cozy.');
    });
    document.getElementById('importBackupBtn').addEventListener('click', () => {
      document.getElementById('importBackupInput').click();
    });

    // Sample data controls
    const clearBtn = document.getElementById('settingsClearSampleBtn');
    if (clearBtn) clearBtn.addEventListener('click', handleClearSamples);
    const restoreBtn = document.getElementById('settingsRestoreSampleBtn');
    if (restoreBtn) {
      restoreBtn.addEventListener('click', () => {
        window.SampleData.restorePhase1Samples(appState);
        showToast('Sample posts restored!');
        renderAll();
      });
    }

    bindCloudSyncControls(mount);
    bindSheetImportControls(mount);
    bindBirdieAIControls(mount);
  }

  function openBirdieChatModal() {
    const modalRoot = document.getElementById('modalRoot');
    const history = [
      {
        role: 'birdie',
        text: B.Brain.isAIReady()
          ? `Hey gorgeous! What are we brainstorming today? Ask me for 3 hooks, a punchier caption, or a quick pep talk. ${B.Brain.catchphrase}`
          : B.Brain.getMessage('today_ready') + '\n\n(Tip: Turn on Birdie AI in Settings → Birdie AI Helper so I can write real custom ideas, hooks, and full Posting Packs for you!)'
      }
    ];

    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="birdieChatBackdrop" role="dialog" aria-modal="true" aria-labelledby="birdieChatTitle">
        <div class="modal-panel modal-panel-sm">
          <div class="modal-header">
            <h2 class="modal-title" id="birdieChatTitle">&#10022; Chat with Birdie</h2>
            <button type="button" class="btn-icon" id="closeBirdieChatBtn" aria-label="Close Birdie chat">&times;</button>
          </div>
          <div class="modal-body">
            <div style="display:flex;align-items:center;gap:10px;">
              <div style="width:52px;height:52px;flex-shrink:0;">${B.getSVG('sassy')}</div>
              <div style="font-size:0.78rem;font-weight:800;color:var(--color-blue-deep);">${S.escapeHTML(B.Brain.getLabel())}</div>
            </div>
            <div class="birdie-chat-log" id="birdieChatLog"></div>
            <form id="birdieChatForm" style="display:flex;gap:8px;flex-wrap:wrap;">
              <input type="text" id="birdieChatInput" class="input" placeholder="Ask for 3 hooks, video ideas, or a pep talk..." style="flex:1;min-width:180px;" required />
              <button type="submit" class="btn btn-primary btn-sm" id="birdieChatSendBtn">Send</button>
            </form>
          </div>
        </div>
      </div>
    `;

    const logEl = document.getElementById('birdieChatLog');
    const renderLog = () => {
      logEl.innerHTML = history
        .map((m) => `<div class="birdie-msg ${m.role === 'user' ? 'is-user' : 'is-birdie'}">${S.escapeHTML(m.text)}</div>`)
        .join('');
      logEl.scrollTop = logEl.scrollHeight;
    };
    renderLog();

    const close = () => { modalRoot.innerHTML = ''; };
    document.getElementById('closeBirdieChatBtn').addEventListener('click', close);
    document.getElementById('birdieChatBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'birdieChatBackdrop') close();
    });

    document.getElementById('birdieChatForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const inp = document.getElementById('birdieChatInput');
      const sendBtn = document.getElementById('birdieChatSendBtn');
      const msg = inp.value.trim();
      if (!msg) return;
      inp.value = '';
      history.push({ role: 'user', text: msg });
      renderLog();

      if (!B.Brain.isAIEnabled()) {
        history.push({
          role: 'birdie',
          text: `${B.Brain.getMessage('today_ready')}\n\n(I'm still in prewritten mode right now! Head to Settings → Birdie AI Helper whenever you want to wake up my real AI brain.)`
        });
        renderLog();
        return;
      }

      sendBtn.disabled = true;
      sendBtn.textContent = '...';
      try {
        const res = await B.Brain.chat(msg, appState.settings.brandName, appState.settings.pillars);
        history.push({ role: 'birdie', text: (res && res.reply) || B.Brain.getMessage('today_ready') });
      } catch (err) {
        history.push({ role: 'birdie', text: `Oops, hit a little snag: ${err.message}` });
      } finally {
        sendBtn.disabled = false;
        sendBtn.textContent = 'Send';
        renderLog();
      }
    });
  }

  function buildBirdieAICardHTML() {
    const enabled = B.Brain.isAIEnabled();
    const ready = B.Brain.isAIReady();
    const statusLabel = ready ? 'Birdie AI Enabled' : enabled ? 'Enabled — sign in to Cloud Sync' : 'Prewritten Mode';
    const statusCls = enabled && !ready ? 'is-error' : '';

    return `
      <section class="card settings-card settings-card-full" id="birdieAICard">
        <div class="section-label-row" style="flex-wrap:wrap;margin-bottom:6px;">
          <h2>Birdie AI Helper (Optional — Free Gemini Tier)</h2>
          <span class="sync-status-pill ${statusCls}">${S.escapeHTML(statusLabel)}</span>
        </div>
        <p class="settings-help">
          Let Birdie draft hooks, full teleprompter scripts, on-screen text, captions, 5 hashtags, SEO keywords, alt text, and filming notes—powered by a free <strong>Google Gemini API key</strong> kept strictly private inside your own Supabase account (never in the website code!).
        </p>

        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px;">
          <label style="display:flex;align-items:center;gap:8px;font-weight:800;cursor:pointer;">
            <input type="checkbox" id="birdieAIToggle" ${enabled ? 'checked' : ''} />
            Enable Birdie AI features (Draft Pack, field buttons &amp; Chat)
          </label>
          <button type="button" class="btn btn-blue-soft btn-sm" id="testBirdieAIBtn">Test Birdie AI</button>
        </div>

        <details class="tucked-away-box">
          <summary>
            <span>2-minute setup guide (no installs, runs in your browser)</span>
            <span aria-hidden="true">&#9662;</span>
          </summary>
          <div class="tucked-away-body" style="flex-direction:column;">
            <ol class="sync-guide-steps">
              <li>Go to <strong>aistudio.google.com</strong>, sign in with Google, and click <strong>Get API key → Create API key</strong> (free tier needs no credit card).</li>
              <li>In your <strong>Supabase</strong> dashboard, click <strong>Edge Functions</strong> (left sidebar) → <strong>Deploy a new function</strong> → <strong>Via Editor</strong>. Name it exactly <strong><code>birdie-ai</code></strong>.</li>
              <li>Copy the code from <a href="https://github.com/alilbirdietoldme/creator-app-test/blob/main/supabase/functions/birdie-ai/index.ts" target="_blank" rel="noopener noreferrer"><code>supabase/functions/birdie-ai/index.ts</code></a>, paste it into the Supabase editor, and click <strong>Deploy function</strong>.</li>
              <li>In Supabase, go to <strong>Edge Functions → Secrets</strong> and add a secret named <strong><code>GEMINI_API_KEY</code></strong> with the key you copied from Google AI Studio.</li>
              <li>Flip the <strong>Enable Birdie AI</strong> checkbox above and click <strong>Test Birdie AI</strong>!</li>
            </ol>
            <p style="margin:10px 0 0;font-size:0.8rem;font-weight:700;color:var(--color-brown-soft);">
              Privacy note: On Google's free API tier (outside EU/UK/Switzerland), prompts may be used to improve Google models—so avoid pasting confidential brand contracts or private personal info into Birdie prompts.
            </p>
          </div>
        </details>
      </section>
    `;
  }

  function bindBirdieAIControls(mount) {
    const toggle = document.getElementById('birdieAIToggle');
    if (toggle) {
      toggle.addEventListener('change', () => {
        B.Brain.setAIEnabled(toggle.checked);
        showToast(toggle.checked ? 'Birdie AI turned ON! Wings out. Let\'s fly.' : 'Birdie switched back to prewritten mode.');
        renderSettingsView(mount);
      });
    }

    const testBtn = document.getElementById('testBirdieAIBtn');
    if (testBtn) {
      testBtn.addEventListener('click', async () => {
        testBtn.disabled = true;
        testBtn.textContent = 'Testing...';
        try {
          const res = await B.Brain.chat(
            'Say a tiny enthusiastic 1-sentence hello to confirm Birdie AI is connected!',
            appState.settings.brandName,
            appState.settings.pillars
          );
          showToast((res && res.reply) || 'Birdie AI responded!', { duration: 5000 });
        } catch (err) {
          showToast(err.message || 'Birdie AI is not connected yet.', { warn: true, duration: 5000 });
        } finally {
          testBtn.disabled = false;
          testBtn.textContent = 'Test Birdie AI';
        }
      });
    }
  }

  function buildCloudSyncCardHTML() {
    if (!window.CloudSync) return '';
    const CS = window.CloudSync;
    const cfg = CS.loadConfig();
    const configured = CS.isConfigured(cfg);
    const signedIn = CS.isSignedIn(cfg);
    const st = CS.getStatus();
    const email = signedIn && cfg.session && cfg.session.user ? cfg.session.user.email : '';
    const statusCls = st.state === 'error' || st.state === 'offline' ? 'is-error' : '';

    return `
      <section class="card settings-card settings-card-full" id="cloudSyncCard">
        <div class="section-label-row" style="flex-wrap:wrap;margin-bottom:6px;">
          <h2>Automatic Cloud Sync (Phone &harr; Computer)</h2>
          <span class="sync-status-pill ${statusCls}">${S.escapeHTML(st.label)}</span>
        </div>
        <p class="settings-help">
          Connect a free personal <strong>Supabase</strong> project so your phone and laptop stay synced anywhere—even on cellular when your laptop is closed. Your data still saves locally first so nothing gets lost offline.
        </p>

        <details class="tucked-away-box" style="margin-bottom:14px;" ${configured ? '' : 'open'}>
          <summary>
            <span>First-time setup guide (takes ~3 minutes, free forever)</span>
            <span aria-hidden="true">&#9662;</span>
          </summary>
          <div class="tucked-away-body" style="flex-direction:column;">
            <ol class="sync-guide-steps">
              <li>Create a free account at <strong>supabase.com</strong> and click <strong>New Project</strong> (pick any name and a strong database password).</li>
              <li>Once it's ready, open <strong>SQL Editor &rarr; New Query</strong>, paste the box below, and click <strong>Run</strong>. This creates one private table locked to your own login.</li>
              <li>Open <strong>Settings &rarr; API Keys</strong> (in the left sidebar) and copy two values into the boxes below: your <strong>Project URL</strong> and your <strong>publishable key</strong> (starts with <code>sb_publishable_</code>; or on legacy keys, the <strong>anon public</strong> key). Never use a secret / service_role key!</li>
              <li>Create your login email &amp; password below, then sign in with the same email/password on your phone!</li>
            </ol>
            <div style="margin-top:8px;width:100%;">
              <pre class="sync-sql-box" id="supabaseSqlBox">${S.escapeHTML(CS.SUPABASE_SETUP_SQL)}</pre>
              <button type="button" class="btn btn-blue-soft btn-sm" id="copySyncSqlBtn">Copy SQL Setup</button>
            </div>
          </div>
        </details>

        <details class="tucked-away-box" style="margin-bottom:14px;">
          <summary>
            <span>File Uploads Setup (optional — 1 GB free for audio &amp; video uploads)</span>
            <span aria-hidden="true">&#9662;</span>
          </summary>
          <div class="tucked-away-body" style="flex-direction:column;">
            <p style="margin:0;font-size:0.86rem;font-weight:600;color:var(--color-brown-mid);">
              Link attachments (Google Drive, iCloud, Dropbox, CapCut) work right away with zero setup. To also <strong>upload real audio, video, or image files</strong> straight onto posts, paste this snippet once in Supabase <strong>SQL Editor &rarr; New Query</strong> and click <strong>Run</strong>:
            </p>
            <div style="margin-top:8px;width:100%;">
              <pre class="sync-sql-box" id="supabaseStorageSqlBox">${S.escapeHTML(CS.SUPABASE_STORAGE_SQL)}</pre>
              <button type="button" class="btn btn-blue-soft btn-sm" id="copyStorageSqlBtn">Copy Storage SQL</button>
            </div>
          </div>
        </details>

        <div class="form-grid" style="margin-bottom:12px;">
          <div class="field">
            <label for="syncUrlInput">Supabase Project URL</label>
            <input id="syncUrlInput" class="input" type="url" placeholder="https://yourproject.supabase.co" value="${S.escapeHTML(cfg.url)}" />
          </div>
          <div class="field">
            <label for="syncAnonKeyInput">Publishable / Anon Public Key</label>
            <input id="syncAnonKeyInput" class="input" type="text" placeholder="sb_publishable_... or eyJ..." value="${S.escapeHTML(cfg.anonKey)}" />
          </div>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
          <button type="button" class="btn btn-primary btn-sm" id="saveSyncConfigBtn">Save Connection</button>
          ${
            configured
              ? `<button type="button" class="btn btn-blue-soft btn-sm" id="copyPhoneSetupBtn">Copy Phone Setup Link</button>`
              : `<button type="button" class="btn btn-soft btn-sm" id="pasteSetupCodeBtn">Paste Phone Setup Code</button>`
          }
          ${
            configured
              ? `<button type="button" class="btn btn-danger-soft btn-sm" id="disconnectSyncBtn">Disconnect</button>`
              : ''
          }
        </div>

        ${
          signedIn
            ? `
              <div class="pack-field" style="background:var(--color-blue-wash);border-color:var(--color-blue);">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                  <div>
                    <div style="font-weight:800;color:var(--color-brown-dark);">Signed in as ${S.escapeHTML(email)}</div>
                    <div style="font-size:0.78rem;font-weight:700;color:var(--color-blue-deep);">
                      Last cloud sync: ${cfg.lastSyncedAt ? new Date(cfg.lastSyncedAt).toLocaleString() : 'Not synced yet'}
                    </div>
                  </div>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" class="btn btn-primary btn-sm" id="syncNowBtn">Sync Now (Safe Merge)</button>
                    <button type="button" class="btn btn-soft btn-sm" id="syncSignOutBtn">Sign Out</button>
                  </div>
                </div>
              </div>
            `
            : `
              <div class="pack-field">
                <div style="font-size:0.84rem;font-weight:800;color:var(--color-brown-dark);">
                  ${configured ? 'Sign in (or create your account) to turn on automatic sync:' : 'Save your Project URL & anon key above first, then sign in here:'}
                </div>
                <div class="form-grid">
                  <div class="field">
                    <label for="syncEmailInput">Email</label>
                    <input id="syncEmailInput" class="input" type="email" placeholder="you@example.com" autocomplete="email" />
                  </div>
                  <div class="field">
                    <label for="syncPasswordInput">Password</label>
                    <input id="syncPasswordInput" class="input" type="password" placeholder="At least 6 characters" autocomplete="current-password" />
                  </div>
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px;">
                  <button type="button" class="btn btn-primary btn-sm" id="syncSignInBtn" ${configured ? '' : 'disabled'}>Sign In</button>
                  <button type="button" class="btn btn-blue-soft btn-sm" id="syncSignUpBtn" ${configured ? '' : 'disabled'}>Create Account</button>
                </div>
              </div>
            `
        }
        ${(() => {
          const storageErr = typeof S.getLastStorageError === 'function' ? S.getLastStorageError() : null;
          const firstSnap = typeof S.getFirstSignInBackup === 'function' ? S.getFirstSignInBackup() : null;
          const mergeSnap = typeof S.getPreSyncBackup === 'function' ? S.getPreSyncBackup() : null;
          let html = '';
          if (storageErr && storageErr.message) {
            html += `
              <div class="pack-field" style="margin-top:10px;background:#FDECEC;border-color:var(--color-red);">
                <div style="font-weight:800;font-size:0.85rem;color:var(--color-red);">Storage Warning</div>
                <div style="font-size:0.8rem;font-weight:700;color:var(--color-brown-dark);">${S.escapeHTML(storageErr.message)}</div>
              </div>
            `;
          }
          if (firstSnap) {
            const firstWhen = firstSnap.savedAt ? new Date(firstSnap.savedAt).toLocaleString() : 'recently';
            html += `
              <div class="pack-field" style="margin-top:10px;background:var(--color-cream);border-color:var(--color-tan);">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                  <div>
                    <div style="font-weight:800;font-size:0.85rem;color:var(--color-brown-dark);">First Sign-In Safety Snapshot</div>
                    <div style="font-size:0.78rem;font-weight:600;color:var(--color-brown-mid);">
                      ${S.escapeHTML(firstSnap.reason || 'Before first sign-in')} (${S.escapeHTML(firstWhen)})
                    </div>
                  </div>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" class="btn btn-blue-soft btn-sm" id="downloadFirstSignInBackupBtn">Download Snapshot</button>
                    <button type="button" class="btn btn-soft btn-sm" id="restoreFirstSignInBackupBtn">Restore Snapshot</button>
                  </div>
                </div>
              </div>
            `;
          }
          if (mergeSnap) {
            const mergeWhen = mergeSnap.savedAt ? new Date(mergeSnap.savedAt).toLocaleString() : 'recently';
            html += `
              <div class="pack-field" style="margin-top:10px;background:var(--color-cream);border-color:var(--color-tan);">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                  <div>
                    <div style="font-weight:800;font-size:0.85rem;color:var(--color-brown-dark);">Latest Pre-Merge Safety Snapshot</div>
                    <div style="font-size:0.78rem;font-weight:600;color:var(--color-brown-mid);">
                      ${S.escapeHTML(mergeSnap.reason || 'Before cloud merge')} (${S.escapeHTML(mergeWhen)})
                    </div>
                  </div>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" class="btn btn-blue-soft btn-sm" id="downloadPreSyncBackupBtn">Download Snapshot</button>
                    <button type="button" class="btn btn-soft btn-sm" id="restorePreSyncBackupBtn">Restore Snapshot</button>
                  </div>
                </div>
              </div>
            `;
          }
          return html;
        })()}
      </section>
    `;
  }

  function bindCloudSyncControls(mount) {
    if (!window.CloudSync) return;
    const CS = window.CloudSync;

    const copySqlBtn = document.getElementById('copySyncSqlBtn');
    if (copySqlBtn) {
      copySqlBtn.addEventListener('click', async () => {
        await S.copyText(CS.SUPABASE_SETUP_SQL);
        showToast('SQL copied! Paste it into Supabase SQL Editor and click Run.');
      });
    }

    const copyStorageSqlBtn = document.getElementById('copyStorageSqlBtn');
    if (copyStorageSqlBtn) {
      copyStorageSqlBtn.addEventListener('click', async () => {
        await S.copyText(CS.SUPABASE_STORAGE_SQL);
        showToast('Storage SQL copied! Paste it into Supabase SQL Editor and click Run.');
      });
    }

    const saveCfgBtn = document.getElementById('saveSyncConfigBtn');
    if (saveCfgBtn) {
      saveCfgBtn.addEventListener('click', () => {
        const url = document.getElementById('syncUrlInput').value.trim().replace(/\/+$/, '');
        const anonKey = document.getElementById('syncAnonKeyInput').value.trim();
        if (!url || !anonKey) {
          showToast('Enter both your Project URL and anon key.', { warn: true });
          return;
        }
        if (!/^https?:\/\//i.test(url)) {
          showToast('Project URL should start with https://', { warn: true });
          return;
        }
        const cfg = CS.loadConfig();
        cfg.url = url;
        cfg.anonKey = anonKey;
        CS.saveConfig(cfg);
        CS.updateStatus('ready', 'Cloud set up — sign in');
        showToast('Connection saved! Now sign in or create your account.');
        renderSettingsView(mount);
      });
    }

    const copyPhoneBtn = document.getElementById('copyPhoneSetupBtn');
    if (copyPhoneBtn) {
      copyPhoneBtn.addEventListener('click', async () => {
        const code = CS.buildSetupCode();
        const isHosted = /^https?:\/\//i.test(window.location.href);
        const text = isHosted
          ? `${window.location.origin}${window.location.pathname}#sync=${encodeURIComponent(code)}`
          : code;
        await S.copyText(text);
        showToast(isHosted ? 'Phone Setup Link copied! Open it on your phone.' : 'Setup Code copied! Paste it in Settings on your phone.');
      });
    }

    const pasteBtn = document.getElementById('pasteSetupCodeBtn');
    if (pasteBtn) {
      pasteBtn.addEventListener('click', () => {
        const code = window.prompt('Paste the Setup Code copied from your laptop:');
        if (!code) return;
        try {
          CS.applySetupCode(code);
          showToast('Setup code loaded! Now sign in below.');
          renderSettingsView(mount);
        } catch (err) {
          showToast(err.message || 'Could not read that setup code.', { warn: true });
        }
      });
    }

    const disconnectBtn = document.getElementById('disconnectSyncBtn');
    if (disconnectBtn) {
      disconnectBtn.addEventListener('click', () => {
        if (!window.confirm('Disconnect Cloud Sync on this device? All your local data stays safely here.')) return;
        CS.disconnect();
        showToast('Cloud Sync disconnected. Data stays saved locally.');
        renderSettingsView(mount);
      });
    }

    const signInBtn = document.getElementById('syncSignInBtn');
    if (signInBtn) {
      signInBtn.addEventListener('click', async () => {
        const email = document.getElementById('syncEmailInput').value.trim();
        const pw = document.getElementById('syncPasswordInput').value;
        if (!email || !pw) return showToast('Enter your email and password.', { warn: true });
        try {
          await CS.signIn(email, pw);
          const syncRes = await CS.syncNow(appState, applyRemoteState, { isFirstSignIn: true });
          if (syncRes.ok && syncRes.emptyRemote) {
            showToast('Signed in & uploaded your current data to cloud!');
          } else if (syncRes.ok && syncRes.backupSaved) {
            showToast('Signed in & safely merged with cloud! A local safety backup was saved first.');
          } else if (syncRes.ok) {
            showToast('Signed in & synced latest data from cloud!');
          } else if (syncRes.snapshotFailed || syncRes.storageFailed) {
            showToast(syncRes.error || 'Signed in, but sync paused because browser storage is full. Your local data was not changed.', { warn: true, duration: 7000 });
          } else {
            showToast(syncRes.error || 'Signed in! Local data is safe.', { warn: Boolean(syncRes.error) });
          }
          renderAll();
        } catch (err) {
          showToast(err.message || 'Could not sign in.', { warn: true, duration: 4000 });
        }
      });
    }

    const signUpBtn = document.getElementById('syncSignUpBtn');
    if (signUpBtn) {
      signUpBtn.addEventListener('click', async () => {
        const email = document.getElementById('syncEmailInput').value.trim();
        const pw = document.getElementById('syncPasswordInput').value;
        if (!email || pw.length < 6) {
          return showToast('Use a valid email and a password of at least 6 characters.', { warn: true });
        }
        try {
          const res = await CS.signUp(email, pw);
          if (res.needsEmailConfirm) {
            showToast('Check your email inbox to confirm your account, then sign in here!', { duration: 5000 });
          } else {
            await CS.syncNow(appState, applyRemoteState, { isFirstSignIn: true });
            showToast('Account created & your data is now backed up to cloud!');
          }
          renderAll();
        } catch (err) {
          showToast(err.message || 'Could not create account.', { warn: true, duration: 4000 });
        }
      });
    }

    const syncNowBtn = document.getElementById('syncNowBtn');
    if (syncNowBtn) {
      syncNowBtn.addEventListener('click', async () => {
        const res = await CS.syncNow(appState, applyRemoteState, { reason: 'manual' });
        if (res.ok) {
          if (res.localChanged && res.remoteChanged) {
            showToast('Merged changes from both this device and the cloud!');
          } else if (res.localChanged) {
            showToast('Pulled & merged latest changes from cloud!');
          } else if (res.remoteChanged) {
            showToast('Synced your latest edits to cloud!');
          } else {
            showToast('Already up to date with cloud!');
          }
          renderAll();
        } else {
          showToast(res.error || 'Could not sync right now — your data stays saved locally.', { warn: true, duration: 6000 });
          renderSettingsView(mount);
        }
      });
    }

    const downloadFirstBtn = document.getElementById('downloadFirstSignInBackupBtn');
    if (downloadFirstBtn) {
      downloadFirstBtn.addEventListener('click', () => {
        if (S.exportFirstSignInBackup()) {
          showToast('First sign-in safety snapshot downloaded!');
        } else {
          showToast('No first sign-in snapshot available right now.', { warn: true });
        }
      });
    }

    const restoreFirstBtn = document.getElementById('restoreFirstSignInBackupBtn');
    if (restoreFirstBtn) {
      restoreFirstBtn.addEventListener('click', () => {
        const snap = S.getFirstSignInBackup();
        if (!snap || !snap.data) {
          showToast('No first sign-in snapshot available right now.', { warn: true });
          return;
        }
        openImportConfirmModal('First Sign-In Safety Snapshot', S.normalizeState(snap.data));
      });
    }

    const downloadSnapBtn = document.getElementById('downloadPreSyncBackupBtn');
    if (downloadSnapBtn) {
      downloadSnapBtn.addEventListener('click', () => {
        if (S.exportPreSyncBackup()) {
          showToast('Pre-merge safety snapshot downloaded!');
        } else {
          showToast('No pre-merge snapshot available right now.', { warn: true });
        }
      });
    }

    const restoreSnapBtn = document.getElementById('restorePreSyncBackupBtn');
    if (restoreSnapBtn) {
      restoreSnapBtn.addEventListener('click', () => {
        const snap = S.getPreSyncBackup();
        if (!snap || !snap.data) {
          showToast('No pre-merge snapshot available right now.', { warn: true });
          return;
        }
        openImportConfirmModal('Latest Pre-Merge Safety Snapshot', S.normalizeState(snap.data));
      });
    }

    const outBtn = document.getElementById('syncSignOutBtn');
    if (outBtn) {
      outBtn.addEventListener('click', () => {
        CS.signOut();
        showToast('Signed out. Local data remains safe in this browser.');
        renderSettingsView(mount);
      });
    }
  }

  function applyRemoteState(remoteData) {
    const prevSnapshot = JSON.parse(JSON.stringify(appState));
    const normalized = S.normalizeState(remoteData);
    Object.keys(appState).forEach((k) => delete appState[k]);
    Object.assign(appState, normalized);
    const savedOk = S.saveState(appState, { skipSync: true, preserveTimestamp: true, fromSync: true });
    if (!savedOk) {
      Object.keys(appState).forEach((k) => delete appState[k]);
      Object.assign(appState, prevSnapshot);
      return false;
    }
    return true;
  }

  /* ---------- Private Google Sheet Import (Step 2 — Option B) ---------- */
  function buildSheetImportCardHTML() {
    if (!window.CloudSync || !window.SheetImport) return '';
    const CS = window.CloudSync;
    const cfg = CS.loadConfig();
    const signedIn = CS.isSignedIn(cfg);
    const userId = signedIn && cfg.session && cfg.session.user ? String(cfg.session.user.id || '') : '';
    const linkedCount = (appState.posts || []).filter((p) => p && p.sheetId).length;
    const missingCount = (appState.posts || []).filter((p) => p && p.missingFromSheet).length;

    return `
      <section class="card settings-card settings-card-full" id="sheetImportCard">
        <div class="section-label-row" style="flex-wrap:wrap;margin-bottom:6px;">
          <h2>Private Google Sheet Import (One-Way)</h2>
          <span class="sync-status-pill">${signedIn ? 'Ready when function deployed' : 'Sign in to Cloud Sync first'}</span>
        </div>
        <p class="settings-help">
          Pulls posts one-way from your private Content Calendar Sheet through a locked Supabase Edge Function.
          Always shows a <strong>preview</strong> first, never touches your Results or Attachments, and flags rows missing from the Sheet instead of deleting them.
        </p>

        ${
          signedIn && userId
            ? `
              <div class="pack-field" style="margin-bottom:12px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                  <div>
                    <div style="font-size:0.78rem;font-weight:800;color:var(--color-brown-mid);">Your Supabase Owner User ID (for <code>ALLOWED_USER_ID</code> secret)</div>
                    <code style="font-size:0.82rem;word-break:break-all;">${S.escapeHTML(userId)}</code>
                  </div>
                  <button type="button" class="btn btn-soft btn-sm" id="copyOwnerUserIdBtn">Copy User ID</button>
                </div>
              </div>
            `
            : ''
        }

        <details class="tucked-away-box" style="margin-bottom:14px;">
          <summary>
            <span>One-time private setup checklist (keeps your Sheet 100% private)</span>
            <span aria-hidden="true">&#9662;</span>
          </summary>
          <div class="tucked-away-body" style="flex-direction:column;">
            <ol class="sync-guide-steps">
              <li><strong>Lock sign-ups in Supabase:</strong> Open <em>Authentication &rarr; Sign In / Providers</em>, leave <strong>Email</strong> turned <strong>ON</strong>, and under <em>User Signups</em> at the top turn <strong>OFF</strong> &ldquo;Allow new users to sign up&rdquo; so only your account can log in.</li>
              <li><strong>Create a read-only Google Service Account:</strong> In Google Cloud, create a service account with a JSON key, enable the Google Sheets API, and share <strong>ONLY</strong> your Content Calendar Sheet with that service account email as <strong>Viewer</strong>.</li>
              <li><strong>Add 3 Supabase Edge Function Secrets</strong> (<em>Edge Functions &rarr; Secrets</em>, never in GitHub):
                <code>ALLOWED_USER_ID</code> (copy yours above),
                <code>GOOGLE_SHEET_ID</code> (the ID from your Sheet URL), and
                <code>GOOGLE_SERVICE_ACCOUNT_JSON</code> (the downloaded JSON key contents).
              </li>
              <li><strong>Deploy <code>sheet-import</code></strong> (from <code>supabase/functions/sheet-import/index.ts</code>) and re-deploy <code>birdie-ai</code> if you use it so both enforce <code>ALLOWED_USER_ID</code>.</li>
            </ol>
          </div>
        </details>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
          <div style="font-size:0.82rem;font-weight:700;color:var(--color-brown-mid);">
            ${linkedCount} post${linkedCount === 1 ? '' : 's'} linked to Sheet${missingCount ? ` &bull; <span style="color:var(--color-red);">${missingCount} flagged missing</span>` : ''}
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="settingsImportSheetBtn" ${signedIn ? '' : 'disabled'}>
            Preview Import from Google Sheet
          </button>
        </div>
      </section>
    `;
  }

  function bindSheetImportControls() {
    const copyUidBtn = document.getElementById('copyOwnerUserIdBtn');
    if (copyUidBtn && window.CloudSync) {
      copyUidBtn.addEventListener('click', async () => {
        const cfg = window.CloudSync.loadConfig();
        const uid = cfg && cfg.session && cfg.session.user ? String(cfg.session.user.id || '') : '';
        if (!uid) return;
        await S.copyText(uid);
        showToast('Owner User ID copied! Paste it into Supabase Secret ALLOWED_USER_ID.');
      });
    }

    const importBtn = document.getElementById('settingsImportSheetBtn');
    if (importBtn) {
      importBtn.addEventListener('click', () => handlePreviewSheetImport(importBtn));
    }
  }

  const SHEET_BANNER_DISMISSED_KEY = 'creator_sheet_banner_dismissed_v1';
  const SHEET_CHECK_COOLDOWN_MS = 15 * 60 * 1000;
  let lastSheetCheckAt = 0;
  let sheetCheckInFlight = false;
  let sheetAddNewInFlight = false;
  let sheetDeferredObserverBound = false;

  function isUserTypingOrModalOpen() {
    const modalRoot = document.getElementById('modalRoot');
    const editModalRoot = document.getElementById('editVideoModalRoot');
    const teleRoot = document.getElementById('teleprompterRoot');
    if (modalRoot && modalRoot.children.length > 0) return true;
    if (editModalRoot && editModalRoot.children.length > 0) return true;
    if (teleRoot && teleRoot.children.length > 0) return true;
    const active = document.activeElement;
    if (active && active !== document.body && active !== document.documentElement) {
      const tag = (active.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active.isContentEditable) {
        return true;
      }
    }
    return false;
  }

  function stableSheetPostFingerprint(post) {
    if (!post) return {};
    return {
      title: post.title || '',
      date: post.date || '',
      platform: post.platform || '',
      status: post.status || '',
      pillar: post.pillar || '',
      productBrand: post.productBrand || '',
      hook: post.hook || '',
      script: post.script || '',
      caption: post.caption || '',
      notes: post.notes || '',
      postingPackRaw: post.postingPackRaw || '',
      postedLink: post.postedLink || ''
    };
  }

  function buildSheetNoticeSignature(plan) {
    if (!plan || !plan.ok) return '';
    const newPart = (plan.newItems || [])
      .map((item) => ({ id: item.id, post: stableSheetPostFingerprint(item.post) }))
      .sort((a, b) => String(a.id).localeCompare(String(b.id)));
    const changedPart = (plan.changedItems || [])
      .map((item) => ({
        id: item.id,
        changedFields: (item.changedFields || []).slice().sort(),
        post: stableSheetPostFingerprint(item.post)
      }))
      .sort((a, b) => String(a.id).localeCompare(String(b.id)));
    return JSON.stringify({ n: newPart, c: changedPart });
  }

  function getDismissedSheetSig() {
    try {
      return localStorage.getItem(SHEET_BANNER_DISMISSED_KEY) || '';
    } catch (_e) {
      return '';
    }
  }

  function setDismissedSheetSig(sig) {
    try {
      if (sig) {
        localStorage.setItem(SHEET_BANNER_DISMISSED_KEY, sig);
      } else {
        localStorage.removeItem(SHEET_BANNER_DISMISSED_KEY);
      }
    } catch (_e) {
      // ignore storage failure
    }
  }

  function getLiveSheetPlan() {
    if (!ui.pendingSheetPlan || !ui.pendingSheetPlan.payload || !window.SheetImport) return null;
    const live = window.SheetImport.planImport(appState, ui.pendingSheetPlan.payload);
    if (!live || !live.ok) return null;
    return live;
  }

  function renderSheetBannerSlot() {
    const slot = document.getElementById('sheetBannerSlot');
    if (!slot) return;
    if (!window.CloudSync || !window.CloudSync.isSignedIn()) {
      slot.innerHTML = '';
      return;
    }

    const livePlan = getLiveSheetPlan();
    if (!livePlan) {
      slot.innerHTML = '';
      return;
    }

    const newCount = livePlan.newItems.length;
    const changedCount = livePlan.changedItems.length;
    if (newCount === 0 && changedCount === 0) {
      slot.innerHTML = '';
      return;
    }

    const sig = buildSheetNoticeSignature(livePlan);
    if (sig && sig === getDismissedSheetSig()) {
      slot.innerHTML = '';
      return;
    }

    const newBtnLabel = newCount === 1 ? 'Add it' : 'Add them';
    const newRowHTML = newCount > 0
      ? `
        <div class="sheet-update-row sheet-update-row-new">
          <div class="sheet-update-text">
            <strong>${newCount} new ${newCount === 1 ? 'post' : 'posts'}</strong> from your calendar. Add ${newCount === 1 ? 'it' : 'them'}?
          </div>
          <div class="sheet-update-actions">
            <button type="button" class="btn btn-primary btn-sm" id="sheetBannerAddNewBtn" data-action="sheet-add-new">${newBtnLabel}</button>
            <button type="button" class="btn btn-soft btn-sm" id="sheetBannerDismissBtn" data-action="sheet-dismiss">Not now</button>
          </div>
        </div>
      `
      : '';

    const changedRowHTML = changedCount > 0
      ? `
        <div class="sheet-update-row sheet-update-row-changed">
          <div class="sheet-update-text">
            <strong>${changedCount} ${changedCount === 1 ? 'post' : 'posts'}</strong> changed in the Sheet.
          </div>
          <div class="sheet-update-actions">
            <button type="button" class="btn btn-blue-soft btn-sm" id="sheetBannerReviewBtn" data-action="sheet-review-changed">Review</button>
            ${newCount === 0 ? `<button type="button" class="btn btn-soft btn-sm" id="sheetBannerDismissBtn" data-action="sheet-dismiss">Not now</button>` : ''}
          </div>
        </div>
      `
      : '';

    slot.innerHTML = `
      <aside class="sheet-update-banner" id="sheetUpdateBanner" role="status" aria-live="polite">
        ${newRowHTML}
        ${changedRowHTML}
      </aside>
    `;

    const addBtn = document.getElementById('sheetBannerAddNewBtn');
    if (addBtn) {
      addBtn.addEventListener('click', () => {
        if (sheetAddNewInFlight) return;
        sheetAddNewInFlight = true;
        addBtn.disabled = true;
        addBtn.textContent = 'Adding...';
        try {
          const latestPlan = getLiveSheetPlan();
          if (!latestPlan || !latestPlan.newItems.length) {
            renderSheetBannerSlot();
            return;
          }
          const res = window.SheetImport.applyImportPlan(appState, latestPlan, { newOnly: true });
          if (!res.ok) {
            showToast(res.error || 'Could not add new posts right now.', { warn: true, duration: 6500 });
            addBtn.disabled = false;
            addBtn.textContent = newBtnLabel;
            return;
          }
          if (res.added > 0) {
            showToast(`Added ${res.added} new ${res.added === 1 ? 'post' : 'posts'} from your calendar!`);
          }
          renderAll();
          if (window.CloudSync && window.CloudSync.isSignedIn()) {
            window.CloudSync.syncNow(appState, applyRemoteState, { reason: 'sheet-import-new' });
          }
        } finally {
          sheetAddNewInFlight = false;
        }
      });
    }

    const reviewBtn = document.getElementById('sheetBannerReviewBtn');
    if (reviewBtn) {
      reviewBtn.addEventListener('click', () => {
        const latestPlan = getLiveSheetPlan();
        if (!latestPlan) {
          renderSheetBannerSlot();
          return;
        }
        openSheetImportPreviewModal(latestPlan);
      });
    }

    const dismissBtn = document.getElementById('sheetBannerDismissBtn');
    if (dismissBtn) {
      dismissBtn.addEventListener('click', () => {
        const latestPlan = getLiveSheetPlan();
        if (latestPlan) {
          setDismissedSheetSig(buildSheetNoticeSignature(latestPlan));
        }
        const curSlot = document.getElementById('sheetBannerSlot');
        if (curSlot) curSlot.innerHTML = '';
      });
    }
  }

  function flushDeferredSheetBanner() {
    if (!ui.sheetBannerDeferred) return;
    if (isUserTypingOrModalOpen()) return;
    ui.sheetBannerDeferred = false;
    if (ui.view === 'today' || ui.view === 'calendar') {
      renderSheetBannerSlot();
    }
  }

  function bindDeferredSheetBannerListeners() {
    if (sheetDeferredObserverBound) return;
    sheetDeferredObserverBound = true;

    const scheduleFlush = () => {
      if (!ui.sheetBannerDeferred) return;
      window.setTimeout(flushDeferredSheetBanner, 0);
    };
    document.addEventListener('focusout', scheduleFlush);
    document.addEventListener('blur', scheduleFlush, true);

    if (typeof window.MutationObserver === 'function') {
      const onModalChange = () => {
        if (!ui.sheetBannerDeferred) return;
        flushDeferredSheetBanner();
      };
      ['modalRoot', 'editVideoModalRoot', 'teleprompterRoot'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) {
          const obs = new window.MutationObserver(onModalChange);
          obs.observe(el, { childList: true });
        }
      });
    }
  }

  async function checkSheetQuietly(opts) {
    const options = opts || {};
    if (!window.CloudSync || !window.CloudSync.isSignedIn() || !window.SheetImport) {
      return { skipped: true, reason: 'not-signed-in' };
    }
    if (sheetCheckInFlight) {
      return { skipped: true, reason: 'in-flight' };
    }
    const now = Date.now();
    if (!options.force && lastSheetCheckAt && (now - lastSheetCheckAt) < SHEET_CHECK_COOLDOWN_MS) {
      return { skipped: true, reason: 'cooldown' };
    }

    sheetCheckInFlight = true;
    lastSheetCheckAt = now;
    try {
      const payload = await window.CloudSync.invokeSheetImport({ silent: true });
      if (!payload) {
        return { ok: false, silent: true, reason: 'unavailable' };
      }
      const plan = window.SheetImport.planImport(appState, payload);
      if (!plan || !plan.ok) {
        return { ok: false, silent: true, reason: 'invalid-layout' };
      }
      ui.pendingSheetPlan = plan;
      if (isUserTypingOrModalOpen()) {
        ui.sheetBannerDeferred = true;
        return {
          ok: true,
          deferred: true,
          newCount: plan.newItems.length,
          changedCount: plan.changedItems.length
        };
      }
      ui.sheetBannerDeferred = false;
      if (ui.view === 'today' || ui.view === 'calendar') {
        renderSheetBannerSlot();
      }
      return {
        ok: true,
        deferred: false,
        newCount: plan.newItems.length,
        changedCount: plan.changedItems.length
      };
    } catch (_err) {
      return { ok: false, silent: true, reason: 'error' };
    } finally {
      sheetCheckInFlight = false;
    }
  }

  async function handlePreviewSheetImport(triggerBtn) {
    if (!window.CloudSync || !window.SheetImport) return;
    if (!window.CloudSync.isSignedIn()) {
      showToast('Sign in to Cloud Sync in Settings first.', { warn: true });
      return;
    }

    const prevText = triggerBtn ? triggerBtn.textContent : '';
    if (triggerBtn) {
      triggerBtn.disabled = true;
      triggerBtn.textContent = 'Reading Sheet...';
    }

    try {
      const payload = await window.CloudSync.invokeSheetImport();
      const plan = window.SheetImport.planImport(appState, payload);
      if (!plan.ok) {
        showToast(plan.error || 'Import stopped because the Sheet layout looked unexpected.', { warn: true, duration: 7500 });
        return;
      }
      ui.pendingSheetPlan = plan;
      lastSheetCheckAt = Date.now();
      openSheetImportPreviewModal(plan);
    } catch (err) {
      showToast(err.message || 'Could not read your Google Sheet.', { warn: true, duration: 6500 });
    } finally {
      if (triggerBtn) {
        triggerBtn.disabled = false;
        triggerBtn.textContent = prevText || 'Preview Import from Google Sheet';
      }
    }
  }

  function openSheetImportPreviewModal(plan, bannerNote) {
    const modalRoot = document.getElementById('modalRoot');
    const newCount = plan.newItems.length;
    const changedCount = plan.changedItems.length;
    const unchangedCount = plan.unchangedItems.length;
    const skippedCount = plan.skippedItems.length;
    const deletedCount = (plan.deletedInAppItems || []).length;
    const missingCount = plan.missingFromSheet.length;
    const newlyFlaggedCount = plan.missingFromSheet.filter((m) => !m.alreadyFlagged).length;
    const baseWork = newCount + changedCount + newlyFlaggedCount;

    const clipVal = (val) => {
      const clean = String(val || '').replace(/\s+/g, ' ').trim();
      if (!clean) return '(blank)';
      return clean.length > 80 ? `${clean.slice(0, 77)}...` : clean;
    };

    const renderList = (items, emptyText, formatter) => {
      if (!items.length) return `<div style="font-size:0.82rem;color:var(--color-brown-soft);">${S.escapeHTML(emptyText)}</div>`;
      return `<ul style="margin:6px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:6px;font-size:0.83rem;">${items.map(formatter).join('')}</ul>`;
    };

    const renderChangedItem = (item) => {
      const diffs = Array.isArray(item.fieldDiffs) ? item.fieldDiffs : [];
      const diffLines = diffs
        .map((d) => `<div style="margin-top:2px;font-size:0.79rem;color:var(--color-brown-dark);"><strong>${S.escapeHTML(d.label)}:</strong> <code>${S.escapeHTML(clipVal(d.before))}</code> &rarr; <code>${S.escapeHTML(clipVal(d.after))}</code></div>`)
        .join('');
      return `<li><strong>${S.escapeHTML(item.id)}</strong> — ${S.escapeHTML(item.title)}<br/><span style="color:var(--color-brown-mid);">Updated fields: ${S.escapeHTML(item.changedFields.join(', '))}</span>${diffLines}</li>`;
    };

    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="sheetImportBackdrop" role="dialog" aria-modal="true" aria-labelledby="sheetImportTitle">
        <div class="modal-panel">
          <div class="modal-header">
            <h2 class="modal-title" id="sheetImportTitle">Preview: Google Sheet Import</h2>
            <button type="button" class="btn-icon" id="closeSheetImportBtn" aria-label="Cancel import">&times;</button>
          </div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:12px;">
            ${
              bannerNote
                ? `<div class="pack-field" style="background:#FFF4E5;border-color:#B57935;font-size:0.83rem;font-weight:800;color:var(--color-brown-dark);">${S.escapeHTML(bannerNote)}</div>`
                : ''
            }
            <p style="margin:0;font-size:0.88rem;font-weight:700;color:var(--color-brown-dark);">
              Nothing has changed yet. One-way <strong>Sheet &rarr; App</strong> updates planning fields only.
              Your app-only fields (<strong>Results</strong>, <strong>Attachments</strong>, and local <strong>Product Links</strong>) stay untouched.
            </p>

            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;">
              <div class="pack-field" style="text-align:center;">
                <div style="font-size:1.3rem;font-weight:900;color:var(--color-blue-deep);">${newCount}</div>
                <div style="font-size:0.78rem;font-weight:800;">New</div>
              </div>
              <div class="pack-field" style="text-align:center;">
                <div style="font-size:1.3rem;font-weight:900;color:var(--color-brown-dark);">${changedCount}</div>
                <div style="font-size:0.78rem;font-weight:800;">Changed</div>
              </div>
              <div class="pack-field" style="text-align:center;">
                <div style="font-size:1.3rem;font-weight:900;color:var(--color-brown-soft);">${unchangedCount} / ${skippedCount}</div>
                <div style="font-size:0.78rem;font-weight:800;">Same / Skipped</div>
              </div>
              ${
                deletedCount
                  ? `
                    <div class="pack-field" style="text-align:center;">
                      <div style="font-size:1.3rem;font-weight:900;color:var(--color-brown-mid);">${deletedCount}</div>
                      <div style="font-size:0.78rem;font-weight:800;">Deleted in app</div>
                    </div>
                  `
                  : ''
              }
              <div class="pack-field" style="text-align:center;${missingCount ? 'border-color:var(--color-red);background:#FDECEC;' : ''}">
                <div style="font-size:1.3rem;font-weight:900;color:${missingCount ? 'var(--color-red)' : 'var(--color-brown-soft)'};">${missingCount}</div>
                <div style="font-size:0.78rem;font-weight:800;">Missing (Kept)</div>
              </div>
            </div>

            ${
              newCount
                ? `
                  <details class="tucked-away-box" open>
                    <summary><span>New posts to add (${newCount})</span><span aria-hidden="true">&#9662;</span></summary>
                    <div class="tucked-away-body" style="flex-direction:column;">
                      ${renderList(plan.newItems, 'None', (item) => `<li><strong>${S.escapeHTML(item.id)}</strong> — ${S.escapeHTML(item.title)} ${item.date ? `(${S.escapeHTML(item.date)})` : ''} <em>[${S.escapeHTML(item.status)}]</em></li>`)}
                    </div>
                  </details>
                `
                : ''
            }

            ${
              changedCount
                ? `
                  <details class="tucked-away-box" open>
                    <summary><span>Existing posts to update (${changedCount})</span><span aria-hidden="true">&#9662;</span></summary>
                    <div class="tucked-away-body" style="flex-direction:column;">
                      ${renderList(plan.changedItems, 'None', renderChangedItem)}
                    </div>
                  </details>
                `
                : ''
            }

            ${
              deletedCount
                ? `
                  <details class="tucked-away-box" open>
                    <summary><span>Deleted in app — still in Sheet (${deletedCount}, unchecked by default)</span><span aria-hidden="true">&#9662;</span></summary>
                    <div class="tucked-away-body" style="flex-direction:column;gap:6px;">
                      <div style="font-size:0.8rem;font-weight:600;color:var(--color-brown-mid);">You deleted these in the app earlier. Leave unchecked to keep them deleted, or check any you want to bring back:</div>
                      ${plan.deletedInAppItems
                        .map((item) => `
                          <label style="display:flex;align-items:flex-start;gap:8px;font-size:0.83rem;cursor:pointer;">
                            <input type="checkbox" data-restore-deleted-id="${S.escapeHTML(item.id)}" />
                            <span><strong>${S.escapeHTML(item.id)}</strong> — ${S.escapeHTML(item.title)} ${item.date ? `(${S.escapeHTML(item.date)})` : ''} <em>[Deleted in app]</em></span>
                          </label>
                        `)
                        .join('')}
                    </div>
                  </details>
                `
                : ''
            }

            ${
              missingCount
                ? `
                  <details class="tucked-away-box" open>
                    <summary><span style="color:var(--color-red);">Flagged: Missing from Sheet — kept safe, NOT deleted (${missingCount})</span><span aria-hidden="true">&#9662;</span></summary>
                    <div class="tucked-away-body" style="flex-direction:column;">
                      ${renderList(plan.missingFromSheet, 'None', (item) => `<li><strong>${S.escapeHTML(item.sheetId)}</strong> — ${S.escapeHTML(item.title)} ${item.date ? `(${S.escapeHTML(item.date)})` : ''}</li>`)}
                    </div>
                  </details>
                `
                : ''
            }

            ${
              skippedCount
                ? `
                  <details class="tucked-away-box">
                    <summary><span>Skipped rows (${skippedCount})</span><span aria-hidden="true">&#9662;</span></summary>
                    <div class="tucked-away-body" style="flex-direction:column;">
                      ${renderList(plan.skippedItems, 'None', (item) => `<li>Row ${item.rowNumber}: ${S.escapeHTML(item.reason)} ${item.title ? `(${S.escapeHTML(item.title)})` : ''}</li>`)}
                    </div>
                  </details>
                `
                : ''
            }
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-soft" id="cancelSheetImportBtn">Cancel</button>
            <button type="button" class="btn btn-primary" id="applySheetImportBtn" ${baseWork > 0 ? '' : 'disabled'}>
              ${baseWork > 0 ? `Apply Import (${newCount} new, ${changedCount} updated)` : 'Already Up to Date'}
            </button>
          </div>
        </div>
      </div>
    `;

    const applyBtn = document.getElementById('applySheetImportBtn');
    const getSelectedRestoreIds = () => Array.from(modalRoot.querySelectorAll('[data-restore-deleted-id]:checked')).map((el) => el.dataset.restoreDeletedId);

    const refreshApplyBtn = () => {
      const restoreCount = getSelectedRestoreIds().length;
      const totalWork = baseWork + restoreCount;
      applyBtn.disabled = totalWork === 0;
      if (totalWork === 0) {
        applyBtn.textContent = 'Already Up to Date';
      } else {
        const bits = [];
        if (newCount) bits.push(`${newCount} new`);
        if (changedCount) bits.push(`${changedCount} updated`);
        if (restoreCount) bits.push(`${restoreCount} restored`);
        if (!bits.length && newlyFlaggedCount) bits.push(`${newlyFlaggedCount} flagged`);
        applyBtn.textContent = `Apply Import (${bits.join(', ')})`;
      }
    };

    modalRoot.querySelectorAll('[data-restore-deleted-id]').forEach((cb) => {
      cb.addEventListener('change', refreshApplyBtn);
    });

    const close = () => { modalRoot.innerHTML = ''; };
    document.getElementById('closeSheetImportBtn').addEventListener('click', close);
    document.getElementById('cancelSheetImportBtn').addEventListener('click', close);
    document.getElementById('sheetImportBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'sheetImportBackdrop') close();
    });
    applyBtn.addEventListener('click', () => {
      const restoreDeletedIds = getSelectedRestoreIds();
      const res = window.SheetImport.applyImportPlan(appState, plan, { restoreDeletedIds });
      if (!res.ok) {
        if (res.stale && res.freshPlan) {
          showToast(res.error || 'Your posts changed while this preview was open — showing the refreshed preview.', { warn: true, duration: 6000 });
          openSheetImportPreviewModal(res.freshPlan, 'Your posts updated while this preview was open. Review the refreshed changes below before applying.');
          return;
        }
        showToast(res.error || 'Import was cancelled so your local data stays safe.', { warn: true, duration: 7000 });
        return;
      }
      close();
      const parts = [];
      if (res.added) parts.push(`${res.added} added`);
      if (res.updated) parts.push(`${res.updated} updated`);
      if (res.restored) parts.push(`${res.restored} restored`);
      if (res.flaggedMissing) parts.push(`${res.flaggedMissing} flagged missing`);
      showToast(`Sheet import applied (${parts.join(', ') || 'up to date'})!`);
      renderAll();
      if (window.CloudSync && window.CloudSync.isSignedIn()) {
        window.CloudSync.syncNow(appState, applyRemoteState, { reason: 'sheet-import' });
      }
    });
  }

  function handleClearSamples() {
    if (!window.confirm('Clear all clearly labeled sample items? Your own posts and notes will stay untouched.')) {
      return;
    }
    S.clearSampleData(appState);
    showToast(B.Brain.getMessage('sample_cleared'));
    renderAll();
  }

  /* ---------- Navigation & Global Bindings ---------- */
  function switchView(nextView) {
    if (nextView === 'more-menu') {
      openMobileMoreMenu();
      return;
    }
    ui.view = nextView;
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function bindGlobalEvents() {
    document.querySelectorAll('[data-view]').forEach((btn) => {
      if (btn.disabled) return;
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    document.getElementById('quickCaptureTopBtn').addEventListener('click', openQuickCaptureModal);
    document.getElementById('bannerClearSampleBtn').addEventListener('click', handleClearSamples);

    document.getElementById('importBackupInput').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const imported = S.parseBackupFileText(String(reader.result));
          openImportConfirmModal(file.name, imported);
        } catch (err) {
          showToast(err.message || 'Could not import that backup file.', { warn: true, duration: 4000 });
        } finally {
          e.target.value = '';
        }
      };
      reader.readAsText(file);
    });

    bindDeferredSheetBannerListeners();
  }

  function openImportConfirmModal(filename, importedState) {
    const modalRoot = document.getElementById('modalRoot');
    const curSummary = `${appState.posts.length} posts, ${appState.collabs.length} collabs, ${appState.ideas.length} ideas, ${appState.broll.length} B-roll clips`;
    const newSummary = `${importedState.posts.length} posts, ${importedState.collabs.length} collabs, ${importedState.ideas.length} ideas, ${importedState.broll.length} B-roll clips`;

    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="importConfirmBackdrop" role="dialog" aria-modal="true" aria-labelledby="importConfirmTitle">
        <div class="modal-panel modal-panel-sm">
          <div class="modal-header">
            <h2 class="modal-title" id="importConfirmTitle">Replace Current Data?</h2>
            <button type="button" class="btn-icon" id="closeImportConfirmBtn" aria-label="Cancel import">&times;</button>
          </div>
          <div class="modal-body">
            <p style="margin:0;font-weight:700;color:var(--color-brown-dark);">
              You selected <strong>${S.escapeHTML(filename)}</strong>. Importing will replace what is currently saved in this browser.
            </p>
            <div class="pack-field" style="gap:4px;">
              <div style="font-size:0.84rem;font-weight:700;color:var(--color-brown-mid);">Currently saved: <strong>${S.escapeHTML(curSummary)}</strong></div>
              <div style="font-size:0.84rem;font-weight:700;color:var(--color-blue-deep);">Inside backup file: <strong>${S.escapeHTML(newSummary)}</strong></div>
            </div>
            <label style="display:flex;align-items:center;gap:8px;font-weight:800;font-size:0.9rem;cursor:pointer;">
              <input type="checkbox" id="autoBackupBeforeImport" checked />
              Download an automatic backup of my current data first
            </label>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-soft" id="cancelImportConfirmBtn">Cancel</button>
            <button type="button" class="btn btn-primary" id="confirmImportBtn">Import Backup</button>
          </div>
        </div>
      </div>
    `;

    const close = () => { modalRoot.innerHTML = ''; };
    document.getElementById('closeImportConfirmBtn').addEventListener('click', close);
    document.getElementById('cancelImportConfirmBtn').addEventListener('click', close);
    document.getElementById('importConfirmBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'importConfirmBackdrop') close();
    });
    document.getElementById('confirmImportBtn').addEventListener('click', () => {
      const shouldBackup = document.getElementById('autoBackupBeforeImport').checked;
      if (shouldBackup) {
        S.exportBackup(appState);
      }
      Object.keys(appState).forEach((k) => delete appState[k]);
      Object.assign(appState, importedState);
      S.saveState(appState);
      close();
      showToast(shouldBackup ? 'Current data backed up & new backup imported!' : 'Backup imported! Welcome back.');
      renderAll();
    });
  }

  // Boot!
  bindGlobalEvents();
  renderAll();

  if (window.CloudSync) {
    window.CloudSync.initAutoSync(appState, (remoteData) => {
      if (!applyRemoteState(remoteData)) return false;
      showToast('Synced latest changes from cloud!');
      renderAll();
      return true;
    }).then((info) => {
      if (info && info.autoConfigured) {
        showToast('Cloud connection loaded! Sign in inside Settings to sync.');
      }
      if (ui.view === 'settings') renderAll();
      if (window.CloudSync.isSignedIn()) {
        checkSheetQuietly({ force: true });
      }
    });

    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState !== 'visible') return;
      if (!window.CloudSync.isSignedIn()) return;
      await window.CloudSync.syncNow(appState, (mergedData) => {
        if (!applyRemoteState(mergedData)) return false;
        showToast('Merged your latest cloud edits!');
        renderAll();
        return true;
      }, { reason: 'focus' });
      checkSheetQuietly({ force: false });
    });
  }
})(window, document);
