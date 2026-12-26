/* ==========================================================================
   Edit a Video — 3-Step Edit Request Builder for Robin
   - Pure vanilla JS, zero build tools, zero AI calls, zero video uploads.
   - Builds a clean, ready-to-paste EDIT REQUEST FOR ROBIN note.
   - Stores answers as an optional `editBrief` object on the linked post
     (with its own updatedAt for two-device sync), or on-device localStorage
     for Quick edits.
   ========================================================================== */

(function (window, document) {
  'use strict';

  const QUICK_EDIT_STORAGE_KEY = 'creator_edit_video_quick_draft_v1';

  /* ------------------------------------------------------------------------
     Single small style list — Robin owns the style wording here.
     ------------------------------------------------------------------------ */
  const VIDEO_STYLES = [
    {
      id: 'staff-meeting',
      name: 'Staff Meeting',
      badge: '',
      description: 'Girly, punchy, fast cuts, zooms, pop-ins'
    },
    {
      id: 'birdie-finds',
      name: 'Birdie Finds',
      badge: 'Test style',
      description: 'Product front and center, clear demo'
    },
    {
      id: 'porch-talk',
      name: 'Porch Talk',
      badge: 'Test style',
      description: 'Slower, softer, story first'
    }
  ];

  const LENGTH_OPTIONS = [
    'Under 30 sec',
    '30-60 sec',
    '60-90 sec',
    'Let Robin decide'
  ];

  const DEFAULT_STYLE_ID = VIDEO_STYLES[0].id;
  const DEFAULT_RAW_CLIP_MODE = 'chat';
  const RAW_CLIP_CHAT_TEXT = "I'll attach it in chat";
  const CLOSING_LINE = 'Please show Ana a short edit plan before editing. Nothing gets posted without her OK.';

  function getStyleById(styleId) {
    return VIDEO_STYLES.find((s) => s.id === styleId) || VIDEO_STYLES[0];
  }

  function createBlankBrief(defaultPlatform) {
    return {
      about: '',
      platform: defaultPlatform || '',
      length: '',
      rawClipMode: DEFAULT_RAW_CLIP_MODE,
      rawClipLink: '',
      styleId: DEFAULT_STYLE_ID,
      hook: '',
      mustKeep: '',
      avoid: '',
      productLink: '',
      blooper: false,
      captions: false,
      softMusic: false,
      anythingElse: '',
      customRequestText: '',
      customRequestBaseText: ''
    };
  }

  function hasActiveBrief(post) {
    if (!post || !post.editBrief || typeof post.editBrief !== 'object') return false;
    if (post.editBrief.cleared === true) return false;
    return true;
  }

  function trimStr(val) {
    return String(val == null ? '' : val).trim();
  }

  /**
   * Builds the working brief when opening Edit a Video for a post (optionally with
   * unsaved edits currently typed into an open Posting Pack modal).
   */
  function buildInitialBrief(savedPost, livePostOverride, defaultPlatform) {
    const source = livePostOverride || savedPost || null;
    const base = createBlankBrief(defaultPlatform);

    if (!source) {
      return base;
    }

    const activeSaved = hasActiveBrief(savedPost) ? savedPost.editBrief : null;
    if (!activeSaved) {
      base.about = trimStr(source.title);
      base.platform = trimStr(source.platform) || defaultPlatform || '';
      base.hook = trimStr(source.hook);
      base.productLink = trimStr(source.productLink);
      return base;
    }

    const brief = Object.assign({}, base, activeSaved);
    delete brief.cleared;
    brief.styleId = getStyleById(brief.styleId).id;
    brief.rawClipMode = brief.rawClipMode === 'link' ? 'link' : DEFAULT_RAW_CLIP_MODE;
    brief.blooper = Boolean(brief.blooper);
    brief.captions = Boolean(brief.captions);
    brief.softMusic = Boolean(brief.softMusic);
    brief.customRequestText = String(brief.customRequestText || '');
    brief.customRequestBaseText = String(brief.customRequestBaseText || '');

    // Fill blanks from the post, and honor unsaved on-screen Posting Pack edits
    // when the brief hadn't diverged from the previously saved post value.
    const syncPreFill = (briefKey, postKey) => {
      const curBriefVal = trimStr(brief[briefKey]);
      const savedVal = savedPost ? trimStr(savedPost[postKey]) : '';
      const liveVal = trimStr(source[postKey]);
      if (!curBriefVal && liveVal) {
        brief[briefKey] = liveVal;
      } else if (livePostOverride && liveVal && liveVal !== savedVal && curBriefVal === savedVal) {
        brief[briefKey] = liveVal;
      }
    };

    syncPreFill('about', 'title');
    syncPreFill('platform', 'platform');
    syncPreFill('hook', 'hook');
    syncPreFill('productLink', 'productLink');

    return brief;
  }

  function loadQuickDraft(defaultPlatform) {
    try {
      const raw = window.localStorage.getItem(QUICK_EDIT_STORAGE_KEY);
      if (!raw) return createBlankBrief(defaultPlatform);
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return createBlankBrief(defaultPlatform);
      const merged = Object.assign(createBlankBrief(defaultPlatform), parsed);
      merged.styleId = getStyleById(merged.styleId).id;
      merged.rawClipMode = merged.rawClipMode === 'link' ? 'link' : DEFAULT_RAW_CLIP_MODE;
      merged.blooper = Boolean(merged.blooper);
      merged.captions = Boolean(merged.captions);
      merged.softMusic = Boolean(merged.softMusic);
      merged.customRequestText = String(merged.customRequestText || '');
      merged.customRequestBaseText = String(merged.customRequestBaseText || '');
      return merged;
    } catch (_err) {
      return createBlankBrief(defaultPlatform);
    }
  }

  function saveQuickDraft(brief) {
    try {
      const copy = Object.assign({}, brief, { updatedAt: new Date().toISOString() });
      window.localStorage.setItem(QUICK_EDIT_STORAGE_KEY, JSON.stringify(copy));
      return true;
    } catch (_err) {
      return false;
    }
  }

  function clearQuickDraft() {
    try {
      window.localStorage.removeItem(QUICK_EDIT_STORAGE_KEY);
      return true;
    } catch (_err) {
      return false;
    }
  }

  /**
   * Formats the finished EDIT REQUEST FOR ROBIN message.
   * Leaves out every empty line and never invents details to fill a blank.
   */
  function formatEditRequest(brief, linkedPost) {
    const b = brief || {};
    const lines = ['EDIT REQUEST FOR ROBIN'];

    const postId = linkedPost ? trimStr(linkedPost.sheetId || linkedPost.id) : '';
    const title = linkedPost ? trimStr(linkedPost.title) : '';
    const script = linkedPost ? trimStr(linkedPost.script) : '';
    const about = trimStr(b.about);
    const platform = trimStr(b.platform);
    const length = trimStr(b.length);
    const style = b.styleId ? getStyleById(b.styleId) : null;
    const hook = trimStr(b.hook);
    const mustKeep = trimStr(b.mustKeep);
    const avoid = trimStr(b.avoid);
    const productLink = trimStr(b.productLink);

    const extrasList = [];
    if (b.blooper) extrasList.push('Save a blooper for the end');
    if (b.captions) extrasList.push('Captions');
    if (b.softMusic) extrasList.push('Soft background music');
    const anythingElse = trimStr(b.anythingElse);
    if (anythingElse) extrasList.push(anythingElse);

    let rawClip = '';
    if (b.rawClipMode === 'link') {
      rawClip = trimStr(b.rawClipLink);
    } else {
      rawClip = RAW_CLIP_CHAT_TEXT;
    }

    if (postId) lines.push(`Post ID: ${postId}`);
    if (title) lines.push(`Title: ${title}`);
    if (about) lines.push(`About: ${about}`);
    if (platform) lines.push(`Platform: ${platform}`);
    if (length) lines.push(`Length: ${length}`);
    if (style) {
      const styleLabel = style.badge
        ? `${style.name} (${style.badge}) — ${style.description}`
        : `${style.name} — ${style.description}`;
      lines.push(`Style: ${styleLabel}`);
    }
    if (hook) lines.push(`Hook: ${hook}`);
    if (script) lines.push(`Script: ${script}`);
    if (mustKeep) lines.push(`Must keep: ${mustKeep}`);
    if (avoid) lines.push(`Avoid: ${avoid}`);
    if (productLink) lines.push(`Product link: ${productLink}`);
    if (extrasList.length > 0) lines.push(`Extras: ${extrasList.join('; ')}`);
    if (rawClip) lines.push(`Raw clip: ${rawClip}`);

    lines.push(CLOSING_LINE);
    return lines.join('\n');
  }

  function getPlatformsList(appState, currentPlatform) {
    const base = (appState && appState.settings && Array.isArray(appState.settings.platforms) && appState.settings.platforms.length)
      ? appState.settings.platforms.filter(Boolean)
      : ['TikTok', 'YouTube', 'Facebook', 'Pinterest'];
    const list = base.slice();
    const cur = trimStr(currentPlatform);
    if (cur && !list.includes(cur)) {
      list.unshift(cur);
    }
    return list;
  }

  function getSortedPosts(appState) {
    const posts = (appState && Array.isArray(appState.posts)) ? appState.posts.slice() : [];
    return posts.sort((a, b) => {
      const da = trimStr(a && a.date);
      const db = trimStr(b && b.date);
      if (da && db && da !== db) return db.localeCompare(da);
      if (da && !db) return -1;
      if (!da && db) return 1;
      return trimStr(a && a.title).localeCompare(trimStr(b && b.title));
    });
  }

  function buildPersistableBrief(brief) {
    return {
      about: String(brief.about || ''),
      platform: String(brief.platform || ''),
      length: String(brief.length || ''),
      rawClipMode: brief.rawClipMode === 'link' ? 'link' : DEFAULT_RAW_CLIP_MODE,
      rawClipLink: String(brief.rawClipLink || ''),
      styleId: getStyleById(brief.styleId).id,
      hook: String(brief.hook || ''),
      mustKeep: String(brief.mustKeep || ''),
      avoid: String(brief.avoid || ''),
      productLink: String(brief.productLink || ''),
      blooper: Boolean(brief.blooper),
      captions: Boolean(brief.captions),
      softMusic: Boolean(brief.softMusic),
      anythingElse: String(brief.anythingElse || ''),
      customRequestText: String(brief.customRequestText || ''),
      customRequestBaseText: String(brief.customRequestBaseText || '')
    };
  }

  /**
   * Computes Finish screen text state so custom user notes are never silently
   * overwritten, and detects whenever answers or post fields (title/script)
   * have changed since the user tweaked the final box.
   */
  function getFinishTextState(brief, linkedPost) {
    const b = brief || {};
    const generated = formatEditRequest(b, linkedPost);
    const hasCustomText = Boolean(trimStr(b.customRequestText));
    const displayText = hasCustomText ? String(b.customRequestText) : generated;
    const differsFromGenerated = hasCustomText && String(b.customRequestText) !== generated;
    const baseText = String(b.customRequestBaseText || '');
    const sourceChangedSinceEdit = Boolean(
      differsFromGenerated && (!baseText || baseText !== generated)
    );
    return {
      generated,
      displayText,
      hasCustomText,
      differsFromGenerated,
      sourceChangedSinceEdit,
      showUpdateButton: differsFromGenerated
    };
  }

  const FOCUS_DATA_ATTRS = [
    'data-ev-platform',
    'data-ev-length',
    'data-ev-clip-mode',
    'data-ev-style',
    'data-ev-toggle',
    'data-ev-goto'
  ];

  function captureFocusDescriptor(container) {
    const active = document.activeElement;
    if (!active || !container || typeof container.contains !== 'function' || !container.contains(active)) {
      return null;
    }
    for (let i = 0; i < FOCUS_DATA_ATTRS.length; i += 1) {
      const attr = FOCUS_DATA_ATTRS[i];
      const val = typeof active.getAttribute === 'function' ? active.getAttribute(attr) : null;
      if (val !== null && val !== undefined) {
        return { type: 'attr', attr, val };
      }
    }
    if (active.id) {
      return { type: 'id', id: active.id };
    }
    return null;
  }

  function restoreFocus(container, desc) {
    if (!desc || !container) return;
    let target = null;
    if (desc.type === 'id') {
      target = document.getElementById(desc.id);
    } else if (desc.type === 'attr' && typeof container.querySelectorAll === 'function') {
      const candidates = container.querySelectorAll(`[${desc.attr}]`);
      for (let i = 0; i < candidates.length; i += 1) {
        if (candidates[i].getAttribute(desc.attr) === desc.val) {
          target = candidates[i];
          break;
        }
      }
    }
    if (!target || typeof target.focus !== 'function') return;
    try {
      target.focus({ preventScroll: true });
    } catch (_err) {
      target.focus();
    }
  }

  /**
   * Opens the 3-step Edit a Video modal inside #editVideoModalRoot (so an open
   * Posting Pack modal underneath stays completely untouched with its unsaved edits).
   *
   * opts:
   *   - postId: string | null (pre-selected post ID)
   *   - postOverride: object | null (live unsaved Posting Pack form values)
   *   - lockedToPost: boolean (true when launched from inside a post)
   */
  function openEditVideoModal(opts) {
    const options = opts || {};
    const S = window.Storage;
    const B = window.Birdie;
    const app = window.CreatorApp;
    if (!S || !app || !app.state) return;

    const appState = app.state;
    const root = document.getElementById('editVideoModalRoot') || document.getElementById('modalRoot');
    if (!root) return;

    const defaultPlatform = (appState.settings && appState.settings.platforms && appState.settings.platforms[0]) || 'TikTok';
    const lockedToPost = Boolean(options.lockedToPost && options.postId);

    const session = {
      step: 1, // 1 | 2 | 3 | 4 (4 = Finish)
      lastRenderedStep: null,
      selectedPostId: options.postId || '',
      postOverride: options.postOverride || null,
      lockedToPost,
      brief: null,
      saveNote: '',
      saveError: false,
      hasRendered: false
    };

    function getSavedPost(postId) {
      if (!postId) return null;
      return (appState.posts || []).find((p) => p && p.id === postId) || null;
    }

    function getEffectivePost() {
      if (!session.selectedPostId) return null;
      const saved = getSavedPost(session.selectedPostId);
      if (session.postOverride && (!saved || session.postOverride.id === saved.id)) {
        return Object.assign({}, saved || {}, session.postOverride);
      }
      return saved;
    }

    function loadForSelection(postId) {
      session.selectedPostId = postId || '';
      session.saveError = false;
      session.saveNote = '';
      if (session.selectedPostId) {
        const saved = getSavedPost(session.selectedPostId);
        const override = (session.postOverride && saved && session.postOverride.id === saved.id)
          ? session.postOverride
          : null;
        session.brief = buildInitialBrief(saved, override, defaultPlatform);
      } else {
        session.brief = loadQuickDraft(defaultPlatform);
      }
    }

    function cloneBriefSnapshot(briefObj) {
      if (briefObj === undefined) return undefined;
      try {
        return JSON.parse(JSON.stringify(briefObj));
      } catch (_err) {
        return briefObj;
      }
    }

    function persistCurrentBrief() {
      if (!session.brief) return false;
      const payload = buildPersistableBrief(session.brief);
      const wasError = session.saveError;

      if (session.selectedPostId) {
        const idx = (appState.posts || []).findIndex((p) => p && p.id === session.selectedPostId);
        if (idx === -1) {
          session.saveError = true;
          session.saveNote = 'Not saved — post was not found (answers kept on screen)';
          updateSaveStatusPill();
          return false;
        }
        const post = appState.posts[idx];
        const hadPrev = Object.prototype.hasOwnProperty.call(post, 'editBrief');
        const prevBrief = hadPrev ? cloneBriefSnapshot(post.editBrief) : undefined;
        payload.updatedAt = new Date().toISOString();
        post.editBrief = payload;
        const ok = Boolean(S.saveState(appState));
        if (!ok) {
          if (hadPrev) {
            post.editBrief = prevBrief;
          } else {
            delete post.editBrief;
          }
          session.saveError = true;
          session.saveNote = 'Not saved — browser storage may be full (answers kept on screen)';
          updateSaveStatusPill();
          return false;
        }
        session.saveError = false;
        session.saveNote = 'Saved to this post (syncs across your devices)';
        updateSaveStatusPill();
        return true;
      }

      const ok = Boolean(saveQuickDraft(payload));
      if (!ok) {
        session.saveError = true;
        session.saveNote = 'Not saved — browser storage may be full (answers kept on screen)';
        updateSaveStatusPill();
        if (!wasError && app.toast) {
          app.toast('Not saved: browser storage may be full. Your answers are still on screen.', { warn: true, duration: 5000 });
        }
        return false;
      }
      session.saveError = false;
      session.saveNote = 'Saved on this device only (v1)';
      updateSaveStatusPill();
      return true;
    }

    function updateSaveStatusPill() {
      const el = document.getElementById('evSaveNote');
      if (!el) return;
      el.classList.toggle('is-error', Boolean(session.saveError));
      if (session.saveError) {
        el.textContent = session.saveNote || 'Not saved — browser storage may be full (answers kept on screen)';
      } else if (session.selectedPostId) {
        el.textContent = session.saveNote || 'Auto-saves to this post';
      } else {
        el.textContent = session.saveNote || 'Quick edit — saves on this device only for v1';
      }
    }

    function clearCurrentBrief() {
      const label = session.selectedPostId ? 'this post’s edit request answers' : 'your Quick edit answers';
      if (!window.confirm(`Clear ${label} and start fresh?`)) return false;

      if (session.selectedPostId) {
        const idx = (appState.posts || []).findIndex((p) => p && p.id === session.selectedPostId);
        if (idx !== -1) {
          const post = appState.posts[idx];
          const hadPrev = Object.prototype.hasOwnProperty.call(post, 'editBrief');
          const prevBrief = hadPrev ? cloneBriefSnapshot(post.editBrief) : undefined;
          S.clearEditBrief(post);
          const ok = Boolean(S.saveState(appState));
          if (!ok) {
            if (hadPrev) {
              post.editBrief = prevBrief;
            } else {
              delete post.editBrief;
            }
            session.saveError = true;
            session.saveNote = 'Not saved — could not clear right now (answers kept on screen)';
            updateSaveStatusPill();
            if (app.toast) {
              app.toast('Not saved: browser storage may be full. Your answers were kept on screen.', { warn: true, duration: 5000 });
            }
            return false;
          }
        }
        const saved = getSavedPost(session.selectedPostId);
        const override = (session.postOverride && saved && session.postOverride.id === saved.id)
          ? session.postOverride
          : null;
        session.brief = buildInitialBrief(saved, override, defaultPlatform);
        session.saveError = false;
        session.saveNote = 'Cleared — ready for a fresh brief';
      } else {
        const ok = Boolean(clearQuickDraft());
        if (!ok) {
          session.saveError = true;
          session.saveNote = 'Not saved — could not clear right now (answers kept on screen)';
          updateSaveStatusPill();
          if (app.toast) {
            app.toast('Not saved: could not clear browser storage. Your answers were kept on screen.', { warn: true, duration: 5000 });
          }
          return false;
        }
        session.brief = createBlankBrief(defaultPlatform);
        session.saveError = false;
        session.saveNote = 'Cleared — ready for a fresh Quick edit';
      }

      session.step = 1;
      if (app.toast) app.toast('Edit request cleared.');
      render({ scrollToTop: true });
      return true;
    }

    function closeModal() {
      document.removeEventListener('keydown', onKeyDown);
      root.innerHTML = '';
      // Do NOT re-render the main view if a Posting Pack modal is open underneath,
      // and avoid touching #modalRoot so unsaved Posting Pack edits remain intact.
      const postingPackOpen = Boolean(document.getElementById('packBackdrop'));
      if (!postingPackOpen && app.refresh) {
        app.refresh();
      }
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeModal();
      }
    }

    loadForSelection(session.selectedPostId);
    document.addEventListener('keydown', onKeyDown);

    function renderStepBar() {
      const steps = [
        { num: 1, label: 'Your video' },
        { num: 2, label: 'Your style' },
        { num: 3, label: 'Your extras' }
      ];
      return `
        <div class="ev-stepper" role="navigation" aria-label="Edit a Video steps">
          ${steps
            .map((st) => {
              const isCurrent = session.step === st.num;
              const isDone = session.step > st.num;
              const cls = isCurrent ? 'is-active' : (isDone ? 'is-done' : '');
              return `
                <button type="button" class="ev-step-pill ${cls}" data-ev-goto="${st.num}" aria-current="${isCurrent ? 'step' : 'false'}">
                  <span class="ev-step-num">${isDone ? '&#10003;' : st.num}</span>
                  <span class="ev-step-label">${S.escapeHTML(st.label)}</span>
                </button>
              `;
            })
            .join('')}
        </div>
      `;
    }

    function renderStep1() {
      const b = session.brief;
      const effectivePost = getEffectivePost();
      const posts = getSortedPosts(appState);
      const platforms = getPlatformsList(appState, b.platform);

      let postSelectorHTML = '';
      if (session.lockedToPost && effectivePost) {
        const displayId = trimStr(effectivePost.sheetId || effectivePost.id);
        postSelectorHTML = `
          <div class="ev-linked-banner">
            <div class="ev-linked-banner-left">
              <span class="ev-mini-badge">Linked post</span>
              <strong>${S.escapeHTML(effectivePost.title || 'Untitled Post')}</strong>
              ${displayId ? `<span class="ev-linked-id">${S.escapeHTML(displayId)}</span>` : ''}
            </div>
            <span class="ev-linked-hint">Pre-filled from your post &bull; post status stays untouched</span>
          </div>
        `;
      } else {
        postSelectorHTML = `
          <div class="ev-field-block">
            <label class="ev-label" for="evPostSelect">Which video is this for?</label>
            <select id="evPostSelect" class="select ev-select-lg">
              <option value="" ${!session.selectedPostId ? 'selected' : ''}>Quick edit (no post — this device only)</option>
              ${posts
                .map((p) => {
                  const datePart = p.date ? ` (${p.date})` : '';
                  const briefTag = hasActiveBrief(p) ? ' • saved brief' : '';
                  const label = `${p.title || p.id}${datePart}${briefTag}`;
                  return `<option value="${S.escapeHTML(p.id)}" ${session.selectedPostId === p.id ? 'selected' : ''}>${S.escapeHTML(label)}</option>`;
                })
                .join('')}
            </select>
            ${
              !session.selectedPostId
                ? `<div class="ev-device-note">Quick edits save on this device only for v1. Pick a post above if you want it to sync between your phone and laptop.</div>`
                : `<div class="ev-device-note is-synced">Saved right on this post so it syncs between your phone and laptop.</div>`
            }
          </div>
        `;
      }

      return `
        <div class="ev-step-intro">
          <div class="ev-eyebrow">Step 1 of 3</div>
          <h3 class="ev-heading">Tell Robin about your video</h3>
          <p class="ev-subtext">Just the quick basics—take your time, everything saves automatically.</p>
        </div>

        ${postSelectorHTML}

        <div class="ev-field-block">
          <label class="ev-label" for="evAboutInput">What is it about?</label>
          <input
            type="text"
            id="evAboutInput"
            class="input ev-input-lg"
            placeholder="One quick line, e.g. Cozy Amazon slippers try-on"
            value="${S.escapeHTML(b.about)}"
          />
        </div>

        <div class="ev-field-block">
          <div class="ev-label">Platform</div>
          <div class="ev-chip-group" role="radiogroup" aria-label="Platform">
            ${platforms
              .map((pl) => {
                const active = b.platform === pl;
                return `
                  <button
                    type="button"
                    class="ev-choice-pill ${active ? 'is-selected' : ''}"
                    data-ev-platform="${S.escapeHTML(pl)}"
                    aria-pressed="${active ? 'true' : 'false'}"
                  >
                    ${active ? '<span class="ev-pill-check" aria-hidden="true">&#10003;</span>' : ''}
                    <span>${S.escapeHTML(pl)}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>

        <div class="ev-field-block">
          <div class="ev-label">Target length</div>
          <div class="ev-chip-group" role="radiogroup" aria-label="Target length">
            ${LENGTH_OPTIONS.map((opt) => {
              const active = b.length === opt;
              return `
                <button
                  type="button"
                  class="ev-choice-pill ${active ? 'is-selected' : ''}"
                  data-ev-length="${S.escapeHTML(opt)}"
                  aria-pressed="${active ? 'true' : 'false'}"
                >
                  ${active ? '<span class="ev-pill-check" aria-hidden="true">&#10003;</span>' : ''}
                  <span>${S.escapeHTML(opt)}</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <div class="ev-field-block">
          <div class="ev-label">Where is the raw clip?</div>
          <div class="ev-segment-row" role="radiogroup" aria-label="Raw clip source">
            <button
              type="button"
              class="ev-segment-btn ${b.rawClipMode !== 'link' ? 'is-selected' : ''}"
              data-ev-clip-mode="chat"
              aria-pressed="${b.rawClipMode !== 'link' ? 'true' : 'false'}"
            >
              I&rsquo;ll attach it in chat
            </button>
            <button
              type="button"
              class="ev-segment-btn ${b.rawClipMode === 'link' ? 'is-selected' : ''}"
              data-ev-clip-mode="link"
              aria-pressed="${b.rawClipMode === 'link' ? 'true' : 'false'}"
            >
              Paste a link
            </button>
          </div>
          ${
            b.rawClipMode === 'link'
              ? `
                <div style="margin-top:10px;">
                  <input
                    type="url"
                    id="evRawClipLink"
                    class="input ev-input-lg"
                    placeholder="Paste Google Drive, iCloud, or Dropbox link..."
                    value="${S.escapeHTML(b.rawClipLink)}"
                  />
                </div>
              `
              : `<div class="ev-helper-line">No video upload needed here—just drop the clip into chat with Robin when you paste this request.</div>`
          }
        </div>
      `;
    }

    function renderStep2() {
      const b = session.brief;
      const selectedId = getStyleById(b.styleId).id;

      return `
        <div class="ev-step-intro">
          <div class="ev-eyebrow">Step 2 of 3</div>
          <h3 class="ev-heading">Pick your editing vibe</h3>
          <p class="ev-subtext">Your Birdie colors and fonts are already set—just pick how you want this video paced.</p>
        </div>

        <div class="ev-style-grid" role="radiogroup" aria-label="Video editing style">
          ${VIDEO_STYLES.map((st) => {
            const active = st.id === selectedId;
            return `
              <button
                type="button"
                class="ev-style-card ${active ? 'is-selected' : ''}"
                data-ev-style="${S.escapeHTML(st.id)}"
                aria-pressed="${active ? 'true' : 'false'}"
              >
                <div class="ev-style-card-top">
                  <div class="ev-style-badges">
                    ${st.badge ? `<span class="ev-test-badge">${S.escapeHTML(st.badge)}</span>` : '<span class="ev-default-badge">Signature</span>'}
                  </div>
                  <span class="ev-style-check ${active ? 'is-selected' : ''}" aria-hidden="true">${active ? '&#10003;' : ''}</span>
                </div>
                <div class="ev-style-name">${S.escapeHTML(st.name)}</div>
                <div class="ev-style-desc">${S.escapeHTML(st.description)}</div>
              </button>
            `;
          }).join('')}
        </div>
      `;
    }

    function renderStep3() {
      const b = session.brief;
      const toggles = [
        { key: 'blooper', label: 'Save a blooper for the end', sub: 'Tuck a funny outtake onto the final seconds' },
        { key: 'captions', label: 'Captions', sub: 'On-screen captions in your Birdie look' },
        { key: 'softMusic', label: 'Soft background music', sub: 'Gentle music tucked under your voice' }
      ];

      return `
        <div class="ev-step-intro">
          <div class="ev-eyebrow">Step 3 of 3 &bull; All optional</div>
          <h3 class="ev-heading">Any extras for Robin?</h3>
          <p class="ev-subtext">Skip anything you don&rsquo;t need—blank items are left right out of the request.</p>
        </div>

        <div class="ev-field-block">
          <label class="ev-label" for="evHookInput">Hook</label>
          <textarea
            id="evHookInput"
            class="textarea"
            rows="2"
            placeholder="Opening line you want front and center..."
          >${S.escapeHTML(b.hook)}</textarea>
        </div>

        <div class="ev-two-col">
          <div class="ev-field-block">
            <label class="ev-label" for="evMustKeepInput">Must keep</label>
            <textarea
              id="evMustKeepInput"
              class="textarea"
              rows="2"
              placeholder="Specific moment, joke, or product detail to keep..."
            >${S.escapeHTML(b.mustKeep)}</textarea>
          </div>
          <div class="ev-field-block">
            <label class="ev-label" for="evAvoidInput">Please avoid</label>
            <textarea
              id="evAvoidInput"
              class="textarea"
              rows="2"
              placeholder="Anything to cut out or skip..."
            >${S.escapeHTML(b.avoid)}</textarea>
          </div>
        </div>

        <div class="ev-field-block">
          <label class="ev-label" for="evProductLinkInput">Product link</label>
          <input
            type="text"
            id="evProductLinkInput"
            class="input"
            placeholder="https://..."
            value="${S.escapeHTML(b.productLink)}"
          />
        </div>

        <div class="ev-field-block">
          <div class="ev-label">Quick add-ons</div>
          <div class="ev-toggle-list">
            ${toggles
              .map((tg) => {
                const on = Boolean(b[tg.key]);
                return `
                  <button
                    type="button"
                    class="ev-toggle-card ${on ? 'is-on' : ''}"
                    data-ev-toggle="${S.escapeHTML(tg.key)}"
                    aria-pressed="${on ? 'true' : 'false'}"
                  >
                    <div class="ev-toggle-text">
                      <div class="ev-toggle-title">${S.escapeHTML(tg.label)}</div>
                      <div class="ev-toggle-sub">${S.escapeHTML(tg.sub)}</div>
                    </div>
                    <span class="ev-switch ${on ? 'is-on' : ''}" aria-hidden="true">
                      <span class="ev-switch-knob"></span>
                    </span>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>

        <div class="ev-field-block">
          <label class="ev-label" for="evAnythingElseInput">Anything else?</label>
          <textarea
            id="evAnythingElseInput"
            class="textarea"
            rows="2"
            placeholder="Any little note for Robin (timing, pronunciation, callout)..."
          >${S.escapeHTML(b.anythingElse)}</textarea>
        </div>
      `;
    }

    function renderFinish() {
      const b = session.brief;
      const effectivePost = getEffectivePost();
      const finishState = getFinishTextState(b, effectivePost);

      return `
        <div class="ev-step-intro ev-finish-intro">
          <div class="ev-eyebrow">&#10022; All set</div>
          <h3 class="ev-heading">Your edit request for Robin is ready</h3>
          <p class="ev-subtext">Tweak anything right in the box if you want, then tap Copy and paste it to Robin with your raw clip.</p>
        </div>

        ${
          finishState.sourceChangedSinceEdit
            ? `
              <div class="ev-stale-banner" id="evStaleBanner" role="status">
                <div class="ev-stale-banner-text">
                  Your answers or post details changed since you edited this box. Your notes are kept safe below.
                </div>
                <button type="button" class="btn btn-blue-soft btn-sm" id="evUpdateFromAnswersBtn">Update from my answers</button>
              </div>
            `
            : ''
        }

        <div class="ev-finish-box">
          <div class="ev-finish-box-head">
            <label class="ev-label" for="evFinalRequestBox" style="margin:0;">Ready to paste</label>
            <div id="evFinishHeadAction">
              ${
                finishState.showUpdateButton && !finishState.sourceChangedSinceEdit
                  ? `<button type="button" class="btn btn-soft btn-sm" id="evUpdateFromAnswersBtn">Update from my answers</button>`
                  : `<span class="ev-helper-pill">Editable</span>`
              }
            </div>
          </div>
          <textarea
            id="evFinalRequestBox"
            class="textarea ev-final-textarea"
            rows="8"
            aria-label="Edit request for Robin"
          >${S.escapeHTML(finishState.displayText)}</textarea>
        </div>

        <div class="ev-copy-stage">
          <button type="button" class="btn btn-hero ev-copy-big-btn" id="evCopyForRobinBtn">
            Copy for Robin
          </button>
          <div class="ev-copy-hint" id="evCopyHint">
            Paste this into your chat with Robin along with your raw clip.
          </div>
        </div>
      `;
    }

    function render(renderOpts) {
      const optsObj = renderOpts || {};
      const prevBody = document.getElementById('evBody');
      const prevScrollTop = prevBody ? prevBody.scrollTop : 0;
      const stepChanged = session.lastRenderedStep !== session.step;
      const shouldScrollTop = Boolean(optsObj.scrollToTop || stepChanged);
      const focusDesc = !shouldScrollTop ? (optsObj.focusDesc || captureFocusDescriptor(root)) : null;

      const stepBody = session.step === 1
        ? renderStep1()
        : session.step === 2
          ? renderStep2()
          : session.step === 3
            ? renderStep3()
            : renderFinish();

      const nextLabel = session.step === 1
        ? 'Next: Your Style &rarr;'
        : session.step === 2
          ? 'Next: Your Extras &rarr;'
          : 'Finish Request &rarr;';

      const birdSvg = B && typeof B.getSVG === 'function' ? B.getSVG('happy') : '';
      const panelAnimCls = session.hasRendered ? ' ev-no-anim' : '';

      root.innerHTML = `
        <div class="modal-backdrop ev-backdrop" id="evBackdrop" role="dialog" aria-modal="true" aria-labelledby="evModalTitle">
          <div class="modal-panel ev-panel${panelAnimCls}">
            <div class="modal-header ev-header">
              <div class="ev-header-top">
                <div class="ev-brand-title">
                  ${birdSvg ? `<div class="ev-bird-badge" aria-hidden="true">${birdSvg}</div>` : ''}
                  <div>
                    <h2 class="modal-title ev-title" id="evModalTitle">Edit a Video</h2>
                    <div class="ev-save-note" id="evSaveNote"></div>
                  </div>
                </div>
                <button type="button" class="btn-icon" id="evCloseBtn" aria-label="Close Edit a Video">&times;</button>
              </div>
              ${renderStepBar()}
            </div>

            <div class="modal-body ev-body" id="evBody">
              ${stepBody}
            </div>

            <div class="modal-footer ev-footer">
              <div class="ev-footer-left">
                ${
                  session.step > 1
                    ? `<button type="button" class="btn btn-soft" id="evBackBtn">&larr; Back</button>`
                    : `<button type="button" class="btn btn-soft btn-sm" id="evClearBtn">Clear answers</button>`
                }
              </div>
              <div class="ev-footer-right">
                ${
                  session.step < 4
                    ? `<button type="button" class="btn btn-primary ev-next-btn" id="evNextBtn">${nextLabel}</button>`
                    : `<button type="button" class="btn btn-soft btn-sm" id="evClearBtn">Start fresh</button>
                       <button type="button" class="btn btn-soft" id="evDoneBtn">Done</button>`
                }
              </div>
            </div>
          </div>
        </div>
      `;

      session.hasRendered = true;
      session.lastRenderedStep = session.step;
      updateSaveStatusPill();
      bindEvents();

      const bodyEl = document.getElementById('evBody');
      if (shouldScrollTop) {
        if (bodyEl) bodyEl.scrollTop = 0;
      } else {
        if (bodyEl) bodyEl.scrollTop = prevScrollTop;
        if (focusDesc) {
          restoreFocus(root, focusDesc);
          if (bodyEl) bodyEl.scrollTop = prevScrollTop;
        }
      }
    }

    function markAnswersChanged() {
      // Never wipe Ana's custom edits in the final box; Finish will detect the
      // difference and offer "Update from my answers" so she chooses when to replace.
      persistCurrentBrief();
    }

    function applyUpdateFromAnswers() {
      session.brief.customRequestText = '';
      session.brief.customRequestBaseText = '';
      persistCurrentBrief();
      render();
    }

    function syncFinishUpdateControl() {
      const headSlot = document.getElementById('evFinishHeadAction');
      const staleBanner = document.getElementById('evStaleBanner');
      if (!headSlot) return;
      const finishState = getFinishTextState(session.brief, getEffectivePost());
      if (finishState.showUpdateButton && !staleBanner) {
        if (!document.getElementById('evUpdateFromAnswersBtn')) {
          headSlot.innerHTML = '<button type="button" class="btn btn-soft btn-sm" id="evUpdateFromAnswersBtn">Update from my answers</button>';
          const btn = document.getElementById('evUpdateFromAnswersBtn');
          if (btn) btn.addEventListener('click', applyUpdateFromAnswers);
        }
      } else if (!finishState.showUpdateButton) {
        if (staleBanner) staleBanner.remove();
        headSlot.innerHTML = '<span class="ev-helper-pill">Editable</span>';
      }
    }

    function bindEvents() {
      const closeBtn = document.getElementById('evCloseBtn');
      const doneBtn = document.getElementById('evDoneBtn');
      const backdrop = document.getElementById('evBackdrop');
      const backBtn = document.getElementById('evBackBtn');
      const nextBtn = document.getElementById('evNextBtn');
      const clearBtn = document.getElementById('evClearBtn');

      if (closeBtn) closeBtn.addEventListener('click', closeModal);
      if (doneBtn) doneBtn.addEventListener('click', closeModal);
      if (backdrop) {
        backdrop.addEventListener('click', (e) => {
          if (e.target.id === 'evBackdrop') closeModal();
        });
      }
      if (backBtn) {
        backBtn.addEventListener('click', () => {
          session.step = Math.max(1, session.step - 1);
          render({ scrollToTop: true });
        });
      }
      if (nextBtn) {
        nextBtn.addEventListener('click', () => {
          session.step = Math.min(4, session.step + 1);
          render({ scrollToTop: true });
        });
      }
      if (clearBtn) {
        clearBtn.addEventListener('click', clearCurrentBrief);
      }

      root.querySelectorAll('[data-ev-goto]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const target = Number(btn.dataset.evGoto);
          if (target >= 1 && target <= 3) {
            const changed = target !== session.step;
            session.step = target;
            render({ scrollToTop: changed });
          }
        });
      });

      // Step 1 bindings
      const postSelect = document.getElementById('evPostSelect');
      if (postSelect) {
        postSelect.addEventListener('change', () => {
          loadForSelection(postSelect.value);
          render();
        });
      }

      const aboutInput = document.getElementById('evAboutInput');
      if (aboutInput) {
        aboutInput.addEventListener('input', () => {
          session.brief.about = aboutInput.value;
          markAnswersChanged();
        });
      }

      root.querySelectorAll('[data-ev-platform]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = btn.dataset.evPlatform;
          session.brief.platform = val;
          markAnswersChanged();
          render({ focusDesc: { type: 'attr', attr: 'data-ev-platform', val } });
        });
      });

      root.querySelectorAll('[data-ev-length]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = btn.dataset.evLength;
          session.brief.length = session.brief.length === val ? '' : val;
          markAnswersChanged();
          render({ focusDesc: { type: 'attr', attr: 'data-ev-length', val } });
        });
      });

      root.querySelectorAll('[data-ev-clip-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const mode = btn.dataset.evClipMode === 'link' ? 'link' : 'chat';
          session.brief.rawClipMode = mode;
          markAnswersChanged();
          render({ focusDesc: { type: 'attr', attr: 'data-ev-clip-mode', val: mode } });
        });
      });

      const clipLinkInput = document.getElementById('evRawClipLink');
      if (clipLinkInput) {
        clipLinkInput.addEventListener('input', () => {
          session.brief.rawClipLink = clipLinkInput.value;
          markAnswersChanged();
        });
      }

      // Step 2 bindings
      root.querySelectorAll('[data-ev-style]').forEach((card) => {
        card.addEventListener('click', () => {
          const val = card.dataset.evStyle;
          session.brief.styleId = val;
          markAnswersChanged();
          render({ focusDesc: { type: 'attr', attr: 'data-ev-style', val } });
        });
      });

      // Step 3 bindings
      const bindTextField = (id, key) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('input', () => {
          session.brief[key] = el.value;
          markAnswersChanged();
        });
      };
      bindTextField('evHookInput', 'hook');
      bindTextField('evMustKeepInput', 'mustKeep');
      bindTextField('evAvoidInput', 'avoid');
      bindTextField('evProductLinkInput', 'productLink');
      bindTextField('evAnythingElseInput', 'anythingElse');

      root.querySelectorAll('[data-ev-toggle]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const key = btn.dataset.evToggle;
          session.brief[key] = !session.brief[key];
          markAnswersChanged();
          render({ focusDesc: { type: 'attr', attr: 'data-ev-toggle', val: key } });
        });
      });

      // Step 4 (Finish) bindings
      const finalBox = document.getElementById('evFinalRequestBox');
      if (finalBox) {
        finalBox.addEventListener('input', () => {
          const generated = formatEditRequest(session.brief, getEffectivePost());
          if (finalBox.value === generated) {
            session.brief.customRequestText = '';
            session.brief.customRequestBaseText = '';
          } else {
            if (!session.brief.customRequestBaseText) {
              session.brief.customRequestBaseText = generated;
            }
            session.brief.customRequestText = finalBox.value;
          }
          persistCurrentBrief();
          syncFinishUpdateControl();
        });
      }

      const updateFromAnswersBtn = document.getElementById('evUpdateFromAnswersBtn');
      if (updateFromAnswersBtn) {
        updateFromAnswersBtn.addEventListener('click', applyUpdateFromAnswers);
      }

      const copyBtn = document.getElementById('evCopyForRobinBtn');
      if (copyBtn) {
        copyBtn.addEventListener('click', async () => {
          const box = document.getElementById('evFinalRequestBox');
          const textToCopy = box ? box.value : formatEditRequest(session.brief, getEffectivePost());
          const ok = await S.copyText(textToCopy);
          const hint = document.getElementById('evCopyHint');
          if (ok) {
            copyBtn.textContent = 'Copied for Robin!';
            if (hint) hint.textContent = 'Copied! Now paste it to Robin along with your raw clip.';
            if (app.toast) app.toast('Copied! Ready to paste to Robin.');
            window.setTimeout(() => {
              if (copyBtn.isConnected) copyBtn.textContent = 'Copy for Robin';
            }, 2200);
          } else {
            if (app.toast) app.toast('Select the text in the box and copy it.', { warn: true });
          }
        });
      }
    }

    render({ scrollToTop: true });
  }

  window.EditVideo = {
    QUICK_EDIT_STORAGE_KEY,
    VIDEO_STYLES,
    LENGTH_OPTIONS,
    CLOSING_LINE,
    getStyleById,
    createBlankBrief,
    hasActiveBrief,
    buildInitialBrief,
    loadQuickDraft,
    saveQuickDraft,
    clearQuickDraft,
    formatEditRequest,
    getFinishTextState,
    openModal: openEditVideoModal
  };
})(window, document);
