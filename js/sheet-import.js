/* ==========================================================================
   Private Google Sheet -> App One-Way Importer (Step 2)
   - Matches rows by Sheet Post ID (p1, p2, ...).
   - Builds a pure preview first (new, changed, unchanged, skipped, missing).
   - Sheet wins for planning fields; NEVER touches app-only fields (metrics,
     attachments, local productLink, hashtags, createdAt).
   - Rows previously imported from the Sheet that disappear from the Sheet are
     flagged (`missingFromSheet: true`) and NEVER auto-deleted.
   ========================================================================== */

(function (window) {
  'use strict';

  const EXPECTED_HEADERS = [
    'ID',
    'Date',
    'Title',
    'Platform',
    'Format',
    'Series',
    'Hook',
    'Caption notes',
    'Status',
    'Script by',
    'Edit by',
    'Posted link',
    'Script',
    'Pillar',
    'Post type',
    'Product / brand',
    'Due date',
    'Checklist done',
    'Posting pack'
  ];

  const PLANNING_COMPARE_FIELDS = [
    'date',
    'title',
    'platform',
    'platformRaw',
    'format',
    'series',
    'hook',
    'notes',
    'status',
    'scriptBy',
    'editBy',
    'postedLink',
    'script',
    'pillar',
    'postTypeId',
    'postTypeLabel',
    'productBrand',
    'dueDate',
    'checklistDone',
    'postingPackRaw'
  ];

  const FIELD_LABELS = {
    date: 'Date',
    title: 'Title',
    platform: 'Platform',
    platformRaw: 'Platforms',
    format: 'Format',
    series: 'Series',
    hook: 'Hook',
    notes: 'Caption notes',
    status: 'Status',
    scriptBy: 'Script by',
    editBy: 'Edit by',
    postedLink: 'Posted link',
    script: 'Script',
    pillar: 'Pillar',
    postTypeId: 'Post type',
    postTypeLabel: 'Post type',
    productBrand: 'Product / brand',
    dueDate: 'Due date',
    checklistDone: 'Checklist done',
    postingPackRaw: 'Posting pack',
    caption: 'Caption',
    onScreenText: 'On-screen text',
    pinnedComment: 'Pinned / first comment',
    seoKeywords: 'SEO keywords',
    altText: 'Alt text',
    facebookPost: 'Facebook post',
    pinterestTitle: 'Pinterest title',
    pinterestDescription: 'Pinterest description',
    youtubeTitle: 'YouTube title',
    youtubeDescription: 'YouTube description'
  };

  const PREVIEW_VALUE_DIFF_FIELDS = [
    { key: 'date', label: 'Date' },
    { key: 'status', label: 'Status' },
    { key: 'notes', label: 'Caption notes' },
    { key: 'caption', label: 'Caption' }
  ];

  function normHeader(h) {
    return String(h || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
  }

  function buildColumnIndex(headers) {
    const map = Object.create(null);
    if (Array.isArray(headers)) {
      headers.forEach((h, idx) => {
        const key = normHeader(h);
        if (key && map[key] === undefined) map[key] = idx;
      });
    }
    return map;
  }

  function findMissingHeaders(colIndex) {
    return EXPECTED_HEADERS.filter((header) => colIndex[normHeader(header)] === undefined);
  }

  /**
   * Strict header-based cell lookup — NO positional fallback so renamed or
   * moved columns can never silently overwrite fields with wrong or blank data.
   */
  function readCell(cells, colIndex, headerName) {
    const idx = colIndex[normHeader(headerName)];
    if (idx === undefined) return '';
    return String(cells[idx] == null ? '' : cells[idx]).trim();
  }

  function parsePlatforms(raw) {
    const clean = String(raw || '').trim();
    if (!clean) return [];
    return clean
      .split(/[,/|]+/)
      .map((p) => p.trim())
      .filter(Boolean);
  }

  function resolvePostTypeId(label, settings) {
    const clean = String(label || '').trim();
    const types = (settings && Array.isArray(settings.postTypes)) ? settings.postTypes : [];
    if (!clean) {
      return (types[0] && types[0].id) || 'regular';
    }
    const lower = clean.toLowerCase();
    const match = types.find(
      (t) => t && (String(t.label || '').trim().toLowerCase() === lower || String(t.id || '').trim().toLowerCase() === lower)
    );
    if (match) return match.id;
    if (window.Storage && typeof window.Storage.slugify === 'function') {
      return window.Storage.slugify(clean);
    }
    return lower.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'regular';
  }

  /**
   * Parses markdown `## Section` blocks inside the Sheet's Posting pack column
   * without stripping disclosures or inventing text.
   */
  // Which app field a Posting pack heading fills ('' = no matching field).
  function packHeadingField(heading) {
    const h = String(heading || '').trim().toLowerCase();
    if (h === 'caption' || h === 'tiktok caption' || /^caption\s*\(/.test(h)) return 'caption';
    if (h === 'on-screen hook' || h === 'on-screen text' || h === 'cover text') return 'onScreenText';
    if (h === 'first comment' || h === 'pinned comment') return 'pinnedComment';
    if (/^seo keywords\b/.test(h) || h === 'pinterest tag topics') return 'seoKeywords';
    if (h === 'alt text' || h === 'pinterest alt text') return 'altText';
    if (h === 'facebook post') return 'facebookPost';
    if (h === 'pinterest title') return 'pinterestTitle';
    if (h === 'pinterest description') return 'pinterestDescription';
    if (h === 'youtube title') return 'youtubeTitle';
    if (h === 'youtube description') return 'youtubeDescription';
    return '';
  }

  // Splits a Posting pack into its parts, in order, so each one can be copied
  // on its own. The heading is never part of the body.
  function listPostingPackSections(rawPack) {
    const text = String(rawPack || '').replace(/\r\n/g, '\n').trim();
    if (!text) return [];
    const out = [];
    let cur = { heading: 'Notes', lines: [] };
    const flush = () => {
      const body = cur.lines.join('\n').trim();
      if (body) out.push({ heading: cur.heading, body, field: packHeadingField(cur.heading) });
    };
    text.split('\n').forEach((line) => {
      const m = line.match(/^##\s+(.+?)\s*$/);
      if (m) {
        flush();
        cur = { heading: m[1].trim(), lines: [] };
      } else {
        cur.lines.push(line);
      }
    });
    flush();
    return out;
  }

  function parsePostingPackSections(rawPack) {
    const text = String(rawPack || '').replace(/\r\n/g, '\n').trim();
    if (!text) return {};
    const sections = Object.create(null);
    let currentKey = null;
    let buf = [];

    const flush = () => {
      if (currentKey) {
        const body = buf.join('\n').trim();
        if (body && !sections[currentKey]) {
          sections[currentKey] = body;
        }
      }
    };

    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const m = lines[i].match(/^##\s+(.+?)\s*$/);
      if (m) {
        flush();
        currentKey = m[1].trim().toLowerCase();
        buf = [];
      } else if (currentKey) {
        buf.push(lines[i]);
      }
    }
    flush();

    const extracted = {};
    const pick = (keys) => {
      for (let i = 0; i < keys.length; i += 1) {
        if (sections[keys[i]]) return sections[keys[i]];
      }
      return '';
    };
    const pickMatching = (re) => {
      const found = Object.keys(sections).find((k) => re.test(k) && sections[k]);
      return found ? sections[found] : '';
    };

    const caption = pick(['caption', 'tiktok caption']) || pickMatching(/^caption\s*\(/);
    const onScreenText = pick(['on-screen hook', 'on-screen text', 'cover text']);
    const pinnedComment = pick(['first comment', 'pinned comment']);
    const seoKeywords = pick(['seo keywords']) || pickMatching(/^seo keywords\b/) || pick(['pinterest tag topics']);
    const altText = pick(['alt text', 'pinterest alt text']);
    const facebookPost = pick(['facebook post']);
    const pinterestTitle = pick(['pinterest title']);
    const pinterestDescription = pick(['pinterest description']);
    const youtubeTitle = pick(['youtube title']);
    const youtubeDescription = pick(['youtube description']);

    if (caption) extracted.caption = caption;
    if (onScreenText) extracted.onScreenText = onScreenText;
    if (pinnedComment) extracted.pinnedComment = pinnedComment;
    if (seoKeywords) extracted.seoKeywords = seoKeywords;
    if (altText) extracted.altText = altText;
    if (facebookPost) extracted.facebookPost = facebookPost;
    if (pinterestTitle) extracted.pinterestTitle = pinterestTitle;
    if (pinterestDescription) extracted.pinterestDescription = pinterestDescription;
    if (youtubeTitle) extracted.youtubeTitle = youtubeTitle;
    if (youtubeDescription) extracted.youtubeDescription = youtubeDescription;

    return extracted;
  }

  function mapRowToPlanningFields(cells, colIndex, settings) {
    const id = readCell(cells, colIndex, 'ID');
    const date = readCell(cells, colIndex, 'Date');
    const title = readCell(cells, colIndex, 'Title');
    const platformRaw = readCell(cells, colIndex, 'Platform');
    const platforms = parsePlatforms(platformRaw);
    const format = readCell(cells, colIndex, 'Format');
    const series = readCell(cells, colIndex, 'Series');
    const hook = readCell(cells, colIndex, 'Hook');
    const notes = readCell(cells, colIndex, 'Caption notes');
    const status = readCell(cells, colIndex, 'Status') || 'Idea';
    const scriptBy = readCell(cells, colIndex, 'Script by');
    const editBy = readCell(cells, colIndex, 'Edit by');
    const postedLink = readCell(cells, colIndex, 'Posted link');
    const script = readCell(cells, colIndex, 'Script');
    const pillar = readCell(cells, colIndex, 'Pillar');
    const postTypeLabel = readCell(cells, colIndex, 'Post type');
    const postTypeId = resolvePostTypeId(postTypeLabel, settings);
    const productBrand = readCell(cells, colIndex, 'Product / brand');
    const dueDate = readCell(cells, colIndex, 'Due date');
    const checklistDone = readCell(cells, colIndex, 'Checklist done');
    const postingPackRaw = readCell(cells, colIndex, 'Posting pack');

    const parsedPack = parsePostingPackSections(postingPackRaw);

    const planning = {
      id,
      sheetId: id,
      date,
      title: title || id,
      platform: platforms[0] || platformRaw || 'TikTok',
      platforms,
      platformRaw,
      format,
      series,
      hook,
      notes,
      status,
      scriptBy,
      editBy,
      postedLink,
      script,
      pillar,
      postTypeId,
      postTypeLabel,
      productBrand,
      dueDate,
      checklistDone,
      postingPackRaw
    };

    return { planning, parsedPack };
  }

  function normVal(v) {
    return String(v == null ? '' : v).trim();
  }

  function buildMergedPost(existing, planning, parsedPack, fetchedAt) {
    // Start from existing post so ALL app-only fields (metrics, attachments,
    // productLink, hashtags, createdAt, etc.) stay completely untouched.
    const base = existing
      ? JSON.parse(JSON.stringify(existing))
      : {
          id: planning.id,
          isSample: false,
          onScreenText: '',
          caption: '',
          hashtags: '',
          seoKeywords: '',
          altText: '',
          productLink: '',
          attachments: []
        };

    // Sheet wins for planning fields.
    base.id = existing ? existing.id : planning.id;
    base.sheetId = planning.sheetId;
    base.isSample = false;
    base.date = planning.date;
    base.title = planning.title;
    base.platform = planning.platform;
    base.platforms = planning.platforms.slice();
    base.platformRaw = planning.platformRaw;
    base.format = planning.format;
    base.series = planning.series;
    base.hook = planning.hook;
    base.notes = planning.notes;
    base.status = planning.status;
    base.scriptBy = planning.scriptBy;
    base.editBy = planning.editBy;
    base.postedLink = planning.postedLink;
    base.script = planning.script;
    base.pillar = planning.pillar;
    base.postTypeId = planning.postTypeId;
    base.postTypeLabel = planning.postTypeLabel;
    base.productBrand = planning.productBrand;
    base.dueDate = planning.dueDate;
    base.checklistDone = planning.checklistDone;
    base.postingPackRaw = planning.postingPackRaw;

    // Posted wins: once Ana marks a post Posted in the app, a Sheet import
    // must never flip it back (e.g. to Ready) or erase her live link with a
    // blank Sheet cell. A non-blank Sheet link is still allowed through.
    if (existing && normVal(existing.status) === 'Posted') {
      base.status = 'Posted';
      if (!normVal(planning.postedLink) && normVal(existing.postedLink)) {
        base.postedLink = existing.postedLink;
      }
    }

    // Only populate extracted Posting Pack fields when present in the Sheet's Posting pack,
    // so blank Sheet cells never erase drafts written inside the app.
    const packKeys = [
      'caption',
      'onScreenText',
      'pinnedComment',
      'seoKeywords',
      'altText',
      'facebookPost',
      'pinterestTitle',
      'pinterestDescription',
      'youtubeTitle',
      'youtubeDescription'
    ];
    packKeys.forEach((k) => {
      if (parsedPack[k]) {
        base[k] = parsedPack[k];
      }
    });

    // Clear any previous missing-from-Sheet flag now that the row is back.
    if (base.missingFromSheet) {
      base.missingFromSheet = false;
      delete base.missingFromSheetAt;
    }
    base.sheetImportedAt = fetchedAt;

    // Preserve app-only fields explicitly.
    if (existing) {
      if (existing.metrics !== undefined) base.metrics = JSON.parse(JSON.stringify(existing.metrics));
      if (existing.attachments !== undefined) base.attachments = JSON.parse(JSON.stringify(existing.attachments));
      if (existing.productLink !== undefined) base.productLink = existing.productLink;
      if (existing.hashtags !== undefined) base.hashtags = existing.hashtags;
      if (existing.createdAt !== undefined) base.createdAt = existing.createdAt;
      if (existing.editBrief !== undefined) base.editBrief = JSON.parse(JSON.stringify(existing.editBrief));
    }

    return base;
  }

  function diffPlanningFields(existing, nextPost) {
    const changed = [];
    const fieldDiffs = [];
    const checkKeys = PLANNING_COMPARE_FIELDS.concat([
      'caption',
      'onScreenText',
      'pinnedComment',
      'seoKeywords',
      'altText',
      'facebookPost',
      'pinterestTitle',
      'pinterestDescription',
      'youtubeTitle',
      'youtubeDescription'
    ]);
    const seenLabels = Object.create(null);
    checkKeys.forEach((key) => {
      if (normVal(existing[key]) !== normVal(nextPost[key])) {
        const label = FIELD_LABELS[key] || key;
        if (!seenLabels[label]) {
          seenLabels[label] = true;
          changed.push(label);
        }
      }
    });

    PREVIEW_VALUE_DIFF_FIELDS.forEach((spec) => {
      const before = normVal(existing[spec.key]);
      const after = normVal(nextPost[spec.key]);
      if (before !== after) {
        fieldDiffs.push({
          field: spec.key,
          label: spec.label,
          before,
          after
        });
      }
    });

    if (existing.missingFromSheet && !nextPost.missingFromSheet) {
      changed.push('Restored in Sheet');
    }
    return { changedFields: changed, fieldDiffs };
  }

  function computePlanFingerprint(plan) {
    return JSON.stringify({
      newIds: (plan.newItems || []).map((i) => [i.id, i.title, i.date, i.status]),
      changed: (plan.changedItems || []).map((i) => [i.id, i.existingId, i.changedFields, i.fieldDiffs]),
      deletedInApp: (plan.deletedInAppItems || []).map((i) => [i.id, i.title, i.deletedAt]),
      missing: (plan.missingFromSheet || []).map((i) => [i.id, i.sheetId, i.alreadyFlagged]),
      unchangedIds: (plan.unchangedItems || []).map((i) => i.id),
      skipped: (plan.skippedItems || []).map((i) => [i.rowNumber, i.id, i.reason])
    });
  }

  /**
   * Computes a non-mutating import preview comparing the private Sheet rows
   * against the current app state.
   * Stops with `{ ok: false, error }` if any expected column header is missing
   * or if the Sheet returned 0 usable rows.
   */
  function planImport(currentState, payload) {
    const state = currentState || { posts: [], settings: {}, meta: {} };
    const payloadClone = payload ? JSON.parse(JSON.stringify(payload)) : { headers: [], rows: [] };
    const headers = Array.isArray(payloadClone.headers) ? payloadClone.headers : [];
    const rawRows = Array.isArray(payloadClone.rows) ? payloadClone.rows : [];
    const fetchedAt = payloadClone.fetchedAt || new Date().toISOString();

    if (headers.length === 0) {
      return {
        ok: false,
        error: 'The Sheet returned no header row. Import stopped so your existing posts stay safe.'
      };
    }

    const colIndex = buildColumnIndex(headers);
    const missingHeaders = findMissingHeaders(colIndex);
    if (missingHeaders.length > 0) {
      return {
        ok: false,
        missingHeaders,
        error: `Sheet columns changed — missing required header(s): ${missingHeaders.join(', ')}. Import stopped so no fields get overwritten.`
      };
    }

    if (rawRows.length === 0) {
      return {
        ok: false,
        error: 'The Sheet returned 0 rows. Import stopped so your existing posts are not flagged as missing.'
      };
    }

    const existingPosts = Array.isArray(state.posts) ? state.posts : [];
    const existingBySheetId = Object.create(null);
    existingPosts.forEach((p) => {
      if (!p) return;
      if (p.sheetId) existingBySheetId[String(p.sheetId).trim()] = p;
      if (p.id && !existingBySheetId[String(p.id).trim()]) {
        existingBySheetId[String(p.id).trim()] = p;
      }
    });

    const deletedPostsMap = (state.meta && state.meta.deletedItems && state.meta.deletedItems.posts) || {};

    const newItems = [];
    const changedItems = [];
    const unchangedItems = [];
    const skippedItems = [];
    const deletedInAppItems = [];
    const seenSheetIds = Object.create(null);

    rawRows.forEach((entry, i) => {
      const rowNumber = entry && entry.rowNumber ? entry.rowNumber : i + 2;
      const cells = Array.isArray(entry) ? entry : (entry && Array.isArray(entry.cells) ? entry.cells : []);
      const hasAnyValue = cells.some((c) => String(c || '').trim() !== '');
      if (!hasAnyValue) {
        skippedItems.push({ rowNumber, id: '', title: '', reason: 'Blank row' });
        return;
      }

      const { planning, parsedPack } = mapRowToPlanningFields(cells, colIndex, state.settings);
      if (!planning.id) {
        skippedItems.push({ rowNumber, id: '', title: planning.title || '(untitled)', reason: 'Missing Post ID (column A)' });
        return;
      }
      if (seenSheetIds[planning.id]) {
        skippedItems.push({ rowNumber, id: planning.id, title: planning.title, reason: `Duplicate ID "${planning.id}" in Sheet` });
        return;
      }
      seenSheetIds[planning.id] = true;

      const existing = existingBySheetId[planning.id] || null;
      const nextPost = buildMergedPost(existing, planning, parsedPack, fetchedAt);

      if (!existing) {
        if (deletedPostsMap[planning.id]) {
          deletedInAppItems.push({
            rowNumber,
            id: planning.id,
            title: nextPost.title,
            date: nextPost.date,
            status: nextPost.status,
            deletedAt: deletedPostsMap[planning.id],
            post: nextPost
          });
        } else {
          newItems.push({
            rowNumber,
            id: planning.id,
            title: nextPost.title,
            date: nextPost.date,
            status: nextPost.status,
            post: nextPost
          });
        }
      } else {
        const diff = diffPlanningFields(existing, nextPost);
        if (diff.changedFields.length > 0) {
          changedItems.push({
            rowNumber,
            id: planning.id,
            existingId: existing.id,
            title: nextPost.title,
            date: nextPost.date,
            status: nextPost.status,
            changedFields: diff.changedFields,
            fieldDiffs: diff.fieldDiffs,
            post: nextPost
          });
        } else {
          unchangedItems.push({ rowNumber, id: planning.id, title: existing.title });
        }
      }
    });

    if (Object.keys(seenSheetIds).length === 0) {
      return {
        ok: false,
        error: 'The Sheet returned 0 rows with a Post ID. Import stopped so your existing posts are not flagged as missing.'
      };
    }

    // Flag posts previously linked to the Sheet that are no longer in the Sheet (NEVER auto-delete).
    const missingFromSheet = [];
    existingPosts.forEach((p) => {
      if (!p || !p.sheetId) return;
      const sid = String(p.sheetId).trim();
      if (!seenSheetIds[sid]) {
        missingFromSheet.push({
          id: p.id,
          sheetId: sid,
          title: p.title || sid,
          date: p.date || '',
          alreadyFlagged: Boolean(p.missingFromSheet)
        });
      }
    });

    const plan = {
      ok: true,
      payload: payloadClone,
      fetchedAt,
      range: payloadClone.range || 'Posts!A1:T',
      totalRowsRead: rawRows.length,
      newItems,
      changedItems,
      unchangedItems,
      skippedItems,
      deletedInAppItems,
      missingFromSheet
    };
    plan.fingerprint = computePlanFingerprint(plan);
    return plan;
  }

  /**
   * Applies an approved import plan to appState in-place:
   * - Re-runs `planImport(appState, plan.payload)` against LIVE `appState` so
   *   any newly synced app-only fields (metrics/attachments) are preserved.
   * - When `opts.newOnly` is true: appends ONLY `freshPlan.newItems` without
   *   touching existing posts, changed posts, missing flags, or deleted tombstones,
   *   and is idempotent against rapid duplicate taps.
   * - Otherwise, if the live diff changed since the preview opened, returns
   *   `{ ok: false, stale: true, freshPlan }` so the UI shows the updated preview.
   * - Items in `deletedInAppItems` are NOT restored unless explicitly included
   *   in `opts.restoreDeletedIds`.
   */
  function applyImportPlan(appState, plan, opts) {
    const options = opts || {};
    const newOnly = Boolean(options.newOnly);
    const S = window.Storage;
    if (!appState || !plan || !plan.ok || !plan.payload) {
      return { ok: false, error: (plan && plan.error) || 'Missing valid import plan.' };
    }

    // Re-plan against LIVE appState to prevent stale preview overwrites or duplicate imports.
    const freshPlan = planImport(appState, plan.payload);
    if (!freshPlan.ok) {
      return { ok: false, error: freshPlan.error };
    }

    if (!newOnly && plan.fingerprint && freshPlan.fingerprint !== plan.fingerprint) {
      return {
        ok: false,
        stale: true,
        freshPlan,
        error: 'Your data changed while this preview was open. Please review the updated preview before applying.'
      };
    }

    const restoreSet = newOnly
      ? new Set()
      : new Set(Array.isArray(options.restoreDeletedIds) ? options.restoreDeletedIds : []);
    const toRestore = newOnly
      ? []
      : freshPlan.deletedInAppItems.filter((item) => restoreSet.has(item.id));
    const changedToApply = newOnly ? [] : freshPlan.changedItems;
    const missingToApply = newOnly ? [] : freshPlan.missingFromSheet;

    const totalChanges = freshPlan.newItems.length
      + changedToApply.length
      + toRestore.length
      + missingToApply.filter((m) => !m.alreadyFlagged).length;

    if (totalChanges === 0) {
      return {
        ok: true,
        added: 0,
        updated: 0,
        restored: 0,
        flaggedMissing: newOnly ? 0 : freshPlan.missingFromSheet.length,
        skipped: freshPlan.skippedItems.length,
        unchanged: freshPlan.unchangedItems.length
      };
    }

    // Save a safety snapshot before mutating real local data.
    if (S && typeof S.savePreSyncBackup === 'function' && S.hasRealData(appState)) {
      const snapRes = S.savePreSyncBackup(appState, 'Automatic safety backup before Google Sheet import');
      if (!snapRes || !snapRes.ok) {
        return {
          ok: false,
          snapshotFailed: true,
          quotaExceeded: Boolean(snapRes && snapRes.quotaExceeded),
          error: (snapRes && snapRes.error) || 'Could not save a safety backup before importing. Browser storage may be full.'
        };
      }
    }

    const prevPostsSnapshot = JSON.parse(JSON.stringify(appState.posts || []));
    const prevDeletedSnapshot = JSON.parse(JSON.stringify((appState.meta && appState.meta.deletedItems) || {}));
    const nowIso = new Date().toISOString();

    if (!newOnly) {
      // Update changed posts in place (built from freshPlan so live metrics/attachments stay intact).
      const changedById = Object.create(null);
      changedToApply.forEach((item) => {
        changedById[item.existingId] = Object.assign({}, item.post, { updatedAt: nowIso });
      });

      const missingById = Object.create(null);
      missingToApply.forEach((item) => {
        missingById[item.id] = true;
      });

      appState.posts = (appState.posts || []).map((p) => {
        if (!p) return p;
        if (changedById[p.id]) {
          return changedById[p.id];
        }
        if (missingById[p.id]) {
          return Object.assign({}, p, {
            missingFromSheet: true,
            missingFromSheetAt: p.missingFromSheetAt || nowIso,
            updatedAt: p.missingFromSheet ? p.updatedAt : nowIso
          });
        }
        return p;
      });
    } else if (!Array.isArray(appState.posts)) {
      appState.posts = [];
    }

    // Append new posts from Sheet.
    freshPlan.newItems.forEach((item) => {
      appState.posts.push(Object.assign({}, item.post, { updatedAt: nowIso }));
    });

    // Restore only explicitly checked Deleted-in-app posts (and clear their tombstone).
    toRestore.forEach((item) => {
      appState.posts.push(Object.assign({}, item.post, { updatedAt: nowIso }));
      if (appState.meta && appState.meta.deletedItems && appState.meta.deletedItems.posts) {
        delete appState.meta.deletedItems.posts[item.id];
      }
    });

    if (S && typeof S.saveState === 'function') {
      const savedOk = S.saveState(appState, { skipSync: Boolean(options.skipSync) });
      if (!savedOk) {
        appState.posts = prevPostsSnapshot;
        if (appState.meta) appState.meta.deletedItems = prevDeletedSnapshot;
        const lastErr = typeof S.getLastStorageError === 'function' ? S.getLastStorageError() : null;
        return {
          ok: false,
          storageFailed: true,
          quotaExceeded: Boolean(lastErr && lastErr.quotaExceeded),
          error: (lastErr && lastErr.message) || 'Browser storage is full — import was cancelled so your data stays safe.'
        };
      }
    }

    return {
      ok: true,
      added: freshPlan.newItems.length,
      updated: changedToApply.length,
      restored: toRestore.length,
      flaggedMissing: newOnly ? 0 : missingToApply.length,
      skipped: freshPlan.skippedItems.length,
      unchanged: freshPlan.unchangedItems.length
    };
  }

  window.SheetImport = {
    EXPECTED_HEADERS,
    parsePostingPackSections,
    listPostingPackSections,
    planImport,
    applyImportPlan
  };
})(window);
