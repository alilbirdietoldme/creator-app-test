/* ==========================================================================
   Phase 2: Business Tools
   - Brand Collab Tracker (8-stage board + 7/3/1-day alerts + calendar sync)
   - Idea & Hook Bank (searchable, taggable, one-click Turn into Post)
   - B-roll Library (description, tags, file location, used/unused toggle)
   - Inspiration Boards (Pinterest-style masonry with URL or uploaded image)
   - Results Tracker (manual entry only — NEVER invents or estimates numbers)
   ========================================================================== */

(function (window, document) {
  'use strict';

  const S = window.Storage;

  const COLLAB_STAGES = [
    'Offer',
    'Vetting',
    'Accepted',
    'Sample Received',
    'Filming',
    'Submitted',
    'Done',
    'Passed'
  ];

  const CLOSED_STAGES = new Set(['Done', 'Passed']);

  // Ephemeral filter state for Phase 2 views
  const bUI = {
    dragCollabId: null,
    collabSearch: '',
    ideaSearch: '',
    ideaPillar: '',
    ideaTag: '',
    brollSearch: '',
    brollUsedFilter: 'all', // 'all' | 'unused' | 'used'
    brollTag: '',
    activeBoard: 'all',
    boardSearch: '',
    resultsFilter: 'all', // 'all' | 'entered' | 'missing'
    resultsSearch: ''
  };

  function escapeRegex(str) {
    return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function textMatchesWords(fields, rawQuery) {
    const q = String(rawQuery || '').trim().toLowerCase();
    if (!q) return true;
    const words = q.split(/\s+/).filter(Boolean);
    const hay = fields.filter(Boolean).join(' ').toLowerCase();
    return words.every((w) => {
      if (/^[a-z0-9]/i.test(w)) {
        return new RegExp(`(?:^|[^a-z0-9])${escapeRegex(w)}`, 'i').test(hay);
      }
      return hay.includes(w);
    });
  }

  function getApp() {
    return window.CreatorApp;
  }

  function daysUntil(iso) {
    if (!iso) return null;
    const today = S.parseISODate(S.toISODate(new Date()));
    const target = S.parseISODate(iso);
    return Math.round((target - today) / (1000 * 60 * 60 * 24));
  }

  function getCollabAlertLevel(collab) {
    if (!collab || !collab.dueDate || CLOSED_STAGES.has(collab.stage)) return null;
    const diff = daysUntil(collab.dueDate);
    if (diff === null) return null;
    if (diff < 0) return { level: 'overdue', days: diff, label: `${Math.abs(diff)}d overdue` };
    if (diff === 0) return { level: '1d', days: 0, label: 'Due today!' };
    if (diff <= 1) return { level: '1d', days: diff, label: '1-day alert' };
    if (diff <= 3) return { level: '3d', days: diff, label: `${diff} days left (3-day alert)` };
    if (diff <= 7) return { level: '7d', days: diff, label: `${diff} days left (7-day alert)` };
    return null;
  }

  function getActiveCollabAlerts(state) {
    return (state.collabs || [])
      .map((c) => ({ collab: c, alert: getCollabAlertLevel(c) }))
      .filter((x) => x.alert !== null)
      .sort((a, b) => a.alert.days - b.alert.days);
  }

  function formatMoney(val) {
    if (val === '' || val === null || val === undefined || Number.isNaN(Number(val))) return null;
    return `$${Number(val).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  }

  function parseTagString(raw) {
    return String(raw || '')
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
  }

  function sanitizeHttpUrl(url) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    if (/^https?:\/\//i.test(raw) || raw.startsWith('data:image/')) return raw;
    return `https://${raw}`;
  }

  /* ========================================================================
     5. BRAND COLLAB TRACKER (8 stages + drag/drop + 7/3/1-day alerts)
     ======================================================================== */
  function renderCollabsView(mount) {
    const app = getApp();
    const state = app.state;
    const alerts = getActiveCollabAlerts(state);

    const alertsHTML = alerts.length
      ? `
        <section class="collab-alert-strip" aria-label="Upcoming collab due date alerts">
          <div class="collab-alert-head">
            <span class="stamp-badge">Due Alerts</span>
            <strong>${alerts.length} upcoming collab deadline${alerts.length === 1 ? '' : 's'}</strong>
          </div>
          <div class="collab-alert-list">
            ${alerts
              .map(
                ({ collab, alert }) => `
              <button type="button" class="collab-alert-pill alert-${S.escapeHTML(alert.level)}" data-open-collab="${S.escapeHTML(collab.id)}">
                <strong>${S.escapeHTML(collab.brand)}</strong>
                <span>&bull; ${S.escapeHTML(alert.label)}</span>
              </button>
            `
              )
              .join('')}
          </div>
        </section>
      `
      : '';

    mount.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Brand Collab Tracker</h1>
          <p class="page-subtitle">Drag cards between stages (or change stage inside any card). Due dates appear automatically on your Calendar with 7-, 3-, and 1-day alerts.</p>
        </div>
        <button type="button" class="btn btn-primary" id="newCollabBtn">+ New Collab</button>
      </div>

      ${alertsHTML}

      <section class="calendar-toolbar">
        <div class="cc-search-row">
          <input
            type="search"
            class="input cc-search-input"
            id="collabSearchInput"
            placeholder="Search brand, product, stage, contact, or notes..."
            value="${S.escapeHTML(bUI.collabSearch)}"
            aria-label="Search brand collabs"
          />
          <button type="button" class="btn btn-soft cal-search-clear-btn ${bUI.collabSearch.trim() ? '' : 'hidden'}" id="collabSearchClearBtn">Clear</button>
          <span class="cal-hint" id="collabSearchCount"></span>
        </div>
      </section>

      <div id="collabBoardStage"></div>
    `;

    const renderCollabsBoard = () => {
      const stageEl = document.getElementById('collabBoardStage');
      if (!stageEl) return;
      const matchingCollabs = (state.collabs || []).filter((c) =>
        textMatchesWords([c.brand, c.product, c.stage, c.contact, c.deliverables, c.notes, c.commission, c.dueDate], bUI.collabSearch)
      );

      const countEl = document.getElementById('collabSearchCount');
      if (countEl) countEl.textContent = `${matchingCollabs.length} collab${matchingCollabs.length === 1 ? '' : 's'}`;
      const clearBtn = document.getElementById('collabSearchClearBtn');
      if (clearBtn) clearBtn.classList.toggle('hidden', !bUI.collabSearch.trim());

      stageEl.innerHTML = `
        <div class="collab-board-scroll">
          <div class="collab-board">
            ${COLLAB_STAGES.map((stage) => {
              const cards = matchingCollabs.filter((c) => c.stage === stage);
              return `
                <section class="collab-col" data-collab-stage="${S.escapeHTML(stage)}" aria-label="${S.escapeHTML(stage)} stage">
                  <header class="collab-col-head">
                    <span class="collab-col-title">${S.escapeHTML(stage)}</span>
                    <span class="tiny-pill">${cards.length}</span>
                  </header>
                  <div class="collab-col-body">
                    ${
                      cards.length
                        ? cards
                            .map((c) => {
                              const alert = getCollabAlertLevel(c);
                              const feeStr = formatMoney(c.flatFee);
                              return `
                                <article
                                  class="collab-card"
                                  draggable="true"
                                  data-collab-id="${S.escapeHTML(c.id)}"
                                >
                                  <div class="collab-card-top" data-open-collab="${S.escapeHTML(c.id)}">
                                    <div class="collab-brand">${S.escapeHTML(c.brand)}</div>
                                    ${c.isSample ? '<span class="stamp-badge stamp-badge-inline">Sample</span>' : ''}
                                  </div>
                                  <div class="collab-product" data-open-collab="${S.escapeHTML(c.id)}">${S.escapeHTML(c.product || 'No product listed')}</div>
                                  <div class="collab-card-meta">
                                    ${feeStr ? `<span class="pill-tag pill-platform">${S.escapeHTML(feeStr)} fee</span>` : ''}
                                    ${c.commission ? `<span class="pill-tag pill-pillar">${S.escapeHTML(c.commission)} comm.</span>` : ''}
                                  </div>
                                  ${
                                    c.dueDate
                                      ? `<div class="collab-due ${alert ? 'due-hot' : ''}">
                                          Due ${S.escapeHTML(S.formatReadableDate(c.dueDate))}
                                          ${alert ? ` &bull; ${S.escapeHTML(alert.label)}` : ''}
                                        </div>`
                                      : ''
                                  }
                                  <select class="collab-stage-select" data-quick-stage="${S.escapeHTML(c.id)}" aria-label="Change stage for ${S.escapeHTML(c.brand)}">
                                    ${COLLAB_STAGES.map((st) => `<option value="${S.escapeHTML(st)}" ${c.stage === st ? 'selected' : ''}>${S.escapeHTML(st)}</option>`).join('')}
                                  </select>
                                </article>
                              `;
                            })
                            .join('')
                        : `<div class="collab-empty-col">${bUI.collabSearch.trim() ? 'No matches' : 'Drop card here'}</div>`
                    }
                  </div>
                </section>
              `;
            }).join('')}
          </div>
        </div>
      `;

      stageEl.querySelectorAll('[data-open-collab]').forEach((el) => {
        el.addEventListener('click', () => openCollabModal(el.dataset.openCollab));
      });

      // Quick stage select (great on phones and keyboards!)
      stageEl.querySelectorAll('[data-quick-stage]').forEach((sel) => {
        sel.addEventListener('change', (e) => {
          e.stopPropagation();
          const collab = state.collabs.find((c) => c.id === sel.dataset.quickStage);
          if (!collab) return;
          collab.stage = sel.value;
          app.save();
          if (sel.value === 'Done' && window.Birdie) {
            app.toast(window.Birdie.Brain.getMessage('collab_moved_done'));
          } else if (sel.value === 'Vetting' && window.Birdie) {
            app.toast(window.Birdie.Brain.getMessage('collab_vetting'));
          } else {
            app.toast(`Moved ${collab.brand} to ${collab.stage}.`);
          }
          app.refresh();
        });
      });

      // Drag and drop between columns
      stageEl.querySelectorAll('.collab-card').forEach((card) => {
        card.addEventListener('dragstart', (e) => {
          bUI.dragCollabId = card.dataset.collabId;
          card.classList.add('dragging');
          if (e.dataTransfer) {
            e.dataTransfer.setData('text/plain', card.dataset.collabId);
            e.dataTransfer.effectAllowed = 'move';
          }
        });
        card.addEventListener('dragend', () => {
          bUI.dragCollabId = null;
          card.classList.remove('dragging');
          stageEl.querySelectorAll('.drag-over').forEach((z) => z.classList.remove('drag-over'));
        });
      });

      stageEl.querySelectorAll('.collab-col').forEach((col) => {
        col.addEventListener('dragover', (e) => {
          e.preventDefault();
          col.classList.add('drag-over');
        });
        col.addEventListener('dragleave', (e) => {
          if (!col.contains(e.relatedTarget)) col.classList.remove('drag-over');
        });
        col.addEventListener('drop', (e) => {
          e.preventDefault();
          col.classList.remove('drag-over');
          const id = (e.dataTransfer && e.dataTransfer.getData('text/plain')) || bUI.dragCollabId;
          const nextStage = col.dataset.collabStage;
          const collab = state.collabs.find((c) => c.id === id);
          if (!collab || !nextStage || collab.stage === nextStage) return;
          collab.stage = nextStage;
          app.save();
          if (nextStage === 'Done' && window.Birdie) {
            app.toast(window.Birdie.Brain.getMessage('collab_moved_done'));
          } else if (nextStage === 'Vetting' && window.Birdie) {
            app.toast(window.Birdie.Brain.getMessage('collab_vetting'));
          } else {
            app.toast(`Moved ${collab.brand} to ${nextStage}.`);
          }
          app.refresh();
        });
      });
    };

    document.getElementById('newCollabBtn').addEventListener('click', () => openCollabModal(null));
    mount.querySelectorAll('.collab-alert-strip [data-open-collab]').forEach((el) => {
      el.addEventListener('click', () => openCollabModal(el.dataset.openCollab));
    });

    const collabSearchInp = document.getElementById('collabSearchInput');
    if (collabSearchInp) {
      collabSearchInp.addEventListener('input', () => {
        bUI.collabSearch = collabSearchInp.value;
        renderCollabsBoard();
      });
    }
    const collabClearBtn = document.getElementById('collabSearchClearBtn');
    if (collabClearBtn) {
      collabClearBtn.addEventListener('click', () => {
        bUI.collabSearch = '';
        if (collabSearchInp) collabSearchInp.value = '';
        renderCollabsBoard();
      });
    }

    renderCollabsBoard();
  }

  function openCollabModal(collabId) {
    const app = getApp();
    const state = app.state;
    const existing = collabId ? state.collabs.find((c) => c.id === collabId) : null;
    const isNew = !existing;
    const draft = existing
      ? Object.assign({}, existing)
      : {
          id: S.uid('collab'),
          isSample: false,
          brand: '',
          product: '',
          stage: 'Offer',
          commission: '',
          flatFee: '',
          dueDate: S.addDays(S.toISODate(new Date()), 7),
          deliverables: '',
          adAuthDays: '',
          usageRights: '',
          notes: ''
        };

    const modalRoot = document.getElementById('modalRoot');
    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="collabBackdrop" role="dialog" aria-modal="true" aria-labelledby="collabModalTitle">
        <div class="modal-panel">
          <div class="modal-header">
            <h2 class="modal-title" id="collabModalTitle">
              <span>${isNew ? 'New Brand Collab' : 'Edit Brand Collab'}</span>
              ${draft.isSample ? '<span class="stamp-badge">Sample</span>' : ''}
            </h2>
            <button type="button" class="btn-icon" id="closeCollabBtn" aria-label="Close collab">&times;</button>
          </div>

          <form id="collabForm">
            <div class="modal-body">
              <div class="form-grid">
                <div class="field">
                  <label for="cBrand">Brand</label>
                  <input id="cBrand" class="input" type="text" required placeholder="e.g. Sunbeam Tea Co." value="${S.escapeHTML(draft.brand)}" />
                </div>
                <div class="field">
                  <label for="cProduct">Product</label>
                  <input id="cProduct" class="input" type="text" placeholder="e.g. Vintage Blue Tin Set" value="${S.escapeHTML(draft.product)}" />
                </div>
                <div class="field">
                  <label for="cStage">Stage</label>
                  <select id="cStage" class="select">
                    ${COLLAB_STAGES.map((st) => `<option value="${S.escapeHTML(st)}" ${draft.stage === st ? 'selected' : ''}>${S.escapeHTML(st)}</option>`).join('')}
                  </select>
                </div>
                <div class="field">
                  <label for="cDueDate">Due Date (syncs to Calendar)</label>
                  <input id="cDueDate" class="input" type="date" value="${S.escapeHTML(draft.dueDate || '')}" />
                </div>
                <div class="field">
                  <label for="cCommission">Commission</label>
                  <input id="cCommission" class="input" type="text" placeholder="e.g. 15%" value="${S.escapeHTML(draft.commission)}" />
                </div>
                <div class="field">
                  <label for="cFlatFee">Flat Fee ($)</label>
                  <input id="cFlatFee" class="input" type="number" step="0.01" min="0" placeholder="e.g. 250" value="${draft.flatFee !== '' && draft.flatFee !== null && draft.flatFee !== undefined ? S.escapeHTML(draft.flatFee) : ''}" />
                </div>
                <div class="field">
                  <label for="cAdAuth">Ad Authorization Days</label>
                  <input id="cAdAuth" class="input" type="number" min="0" placeholder="e.g. 30" value="${draft.adAuthDays !== '' && draft.adAuthDays !== null && draft.adAuthDays !== undefined ? S.escapeHTML(draft.adAuthDays) : ''}" />
                </div>
                <div class="field">
                  <label for="cUsage">Usage Rights</label>
                  <input id="cUsage" class="input" type="text" placeholder="e.g. Organic repost + 30d Spark Ad" value="${S.escapeHTML(draft.usageRights)}" />
                </div>
              </div>

              <div class="field">
                <label for="cDeliverables">Deliverables</label>
                <textarea id="cDeliverables" class="textarea" rows="2" placeholder="e.g. 1 TikTok reel + 2 lifestyle photos">${S.escapeHTML(draft.deliverables)}</textarea>
              </div>
              <div class="field">
                <label for="cNotes">Notes</label>
                <textarea id="cNotes" class="textarea" rows="3" placeholder="Contacts, shipping tracking, talking points...">${S.escapeHTML(draft.notes)}</textarea>
              </div>
            </div>

            <div class="modal-footer">
              <div>
                ${!isNew ? `<button type="button" class="btn btn-danger-soft btn-sm" id="deleteCollabBtn">Delete Collab</button>` : ''}
              </div>
              <div style="display:flex;gap:10px;">
                <button type="button" class="btn btn-soft" id="cancelCollabBtn">Cancel</button>
                <button type="submit" class="btn btn-primary">${isNew ? 'Add Collab' : 'Save Collab'}</button>
              </div>
            </div>
          </form>
        </div>
      </div>
    `;

    const close = () => {
      modalRoot.innerHTML = '';
    };

    document.getElementById('collabForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const feeRaw = document.getElementById('cFlatFee').value;
      const adRaw = document.getElementById('cAdAuth').value;
      const updated = {
        id: draft.id,
        isSample: draft.isSample,
        brand: document.getElementById('cBrand').value.trim(),
        product: document.getElementById('cProduct').value.trim(),
        stage: document.getElementById('cStage').value,
        commission: document.getElementById('cCommission').value.trim(),
        flatFee: feeRaw === '' ? '' : Number(feeRaw),
        dueDate: document.getElementById('cDueDate').value,
        deliverables: document.getElementById('cDeliverables').value.trim(),
        adAuthDays: adRaw === '' ? '' : Number(adRaw),
        usageRights: document.getElementById('cUsage').value.trim(),
        notes: document.getElementById('cNotes').value.trim()
      };
      if (isNew) {
        state.collabs.push(updated);
        app.toast(`Added collab with ${updated.brand}!`);
      } else {
        const idx = state.collabs.findIndex((c) => c.id === draft.id);
        if (idx !== -1) state.collabs[idx] = updated;
        app.toast('Collab updated.');
      }
      app.save();
      close();
      app.refresh();
    });

    const delBtn = document.getElementById('deleteCollabBtn');
    if (delBtn) {
      delBtn.addEventListener('click', () => {
        if (!window.confirm(`Delete collab "${draft.brand}"?`)) return;
        state.collabs = state.collabs.filter((c) => c.id !== draft.id);
        app.save();
        close();
        app.toast('Collab deleted.');
        app.refresh();
      });
    }

    document.getElementById('closeCollabBtn').addEventListener('click', close);
    document.getElementById('cancelCollabBtn').addEventListener('click', close);
    document.getElementById('collabBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'collabBackdrop') close();
    });
  }

  /* ========================================================================
     6. IDEA & HOOK BANK (Searchable, taggable, one-click Turn into Post)
     ======================================================================== */
  function renderIdeasBankView(mount) {
    const app = getApp();
    const state = app.state;
    const allTags = Array.from(
      new Set(state.ideas.flatMap((i) => (Array.isArray(i.tags) ? i.tags : [])))
    ).sort();

    mount.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Idea &amp; Hook Bank</h1>
          <p class="page-subtitle">Quick Capture notes land right here too. Search, tag, and turn any spark into a calendar post in one click.</p>
        </div>
        <button type="button" class="btn btn-primary" id="newIdeaBankBtn">+ New Idea / Hook</button>
      </div>

      <section class="calendar-toolbar">
        <div class="filter-row" style="border-top:none;padding-top:0;">
          <input type="search" class="input" id="ideaSearchInput" placeholder="Search ideas, hooks, or tags..." value="${S.escapeHTML(bUI.ideaSearch)}" style="flex:1;min-width:200px;" />
          <select class="filter-select" id="ideaPillarFilter" aria-label="Filter ideas by pillar">
            <option value="">All Pillars</option>
            ${state.settings.pillars.map((pi) => `<option value="${S.escapeHTML(pi)}" ${bUI.ideaPillar === pi ? 'selected' : ''}>${S.escapeHTML(pi)}</option>`).join('')}
          </select>
          <select class="filter-select" id="ideaTagFilter" aria-label="Filter ideas by tag">
            <option value="">All Tags</option>
            ${allTags.map((tg) => `<option value="${S.escapeHTML(tg)}" ${bUI.ideaTag === tg ? 'selected' : ''}>#${S.escapeHTML(tg)}</option>`).join('')}
          </select>
          <button type="button" class="btn btn-danger-soft btn-sm ${bUI.ideaSearch || bUI.ideaPillar || bUI.ideaTag ? '' : 'hidden'}" id="clearIdeaFiltersBtn">Clear</button>
          <span class="cal-hint" id="ideasSearchCount"></span>
        </div>
      </section>

      <div id="ideasResultsStage"></div>
    `;

    const renderIdeasStage = () => {
      const stageEl = document.getElementById('ideasResultsStage');
      if (!stageEl) return;
      const q = bUI.ideaSearch.trim();
      const filtered = state.ideas.filter((idea) => {
        const tags = Array.isArray(idea.tags) ? idea.tags : [];
        if (q && !textMatchesWords([idea.title || idea.text, idea.hook, idea.pillar, tags.join(' ')], q)) {
          return false;
        }
        if (bUI.ideaPillar && idea.pillar !== bUI.ideaPillar) return false;
        if (bUI.ideaTag && !tags.includes(bUI.ideaTag)) return false;
        return true;
      });

      const countEl = document.getElementById('ideasSearchCount');
      if (countEl) countEl.textContent = `${filtered.length} idea${filtered.length === 1 ? '' : 's'}`;
      const clrBtn = document.getElementById('clearIdeaFiltersBtn');
      if (clrBtn) clrBtn.classList.toggle('hidden', !(bUI.ideaSearch || bUI.ideaPillar || bUI.ideaTag));

      stageEl.innerHTML = filtered.length
        ? `<div class="notes-grid">
            ${filtered
              .map((idea) => {
                const title = idea.title || idea.text || 'Untitled Idea';
                const tags = Array.isArray(idea.tags) ? idea.tags : [];
                return `
                  <article class="note-card">
                    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;">
                      <div class="note-text" data-edit-idea="${S.escapeHTML(idea.id)}" style="cursor:pointer;">${S.escapeHTML(title)}</div>
                      ${idea.isSample ? '<span class="stamp-badge stamp-badge-inline">Sample</span>' : ''}
                    </div>
                    ${
                      idea.hook && idea.hook !== title
                        ? `<div class="idea-hook-quote">&ldquo;${S.escapeHTML(idea.hook)}&rdquo;</div>`
                        : ''
                    }
                    <div style="display:flex;gap:5px;flex-wrap:wrap;">
                      ${idea.pillar ? `<span class="pill-tag pill-pillar">${S.escapeHTML(idea.pillar)}</span>` : ''}
                      ${tags.map((tg) => `<span class="pill-tag pill-platform">#${S.escapeHTML(tg)}</span>`).join('')}
                    </div>
                    <div class="note-footer" style="margin-top:auto;padding-top:8px;border-top:1px dashed var(--color-tan);">
                      <button type="button" class="btn btn-blue-soft btn-sm" data-turn-post="${S.escapeHTML(idea.id)}">Turn into Post &rarr;</button>
                      <div style="display:flex;gap:6px;">
                        <button type="button" class="btn btn-soft btn-sm" data-edit-idea="${S.escapeHTML(idea.id)}">Edit</button>
                        <button type="button" class="btn btn-danger-soft btn-sm" data-del-idea="${S.escapeHTML(idea.id)}" aria-label="Delete idea">&times;</button>
                      </div>
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>`
        : `<div class="empty-state">
            <h3>No ideas match right now</h3>
            <p>Add a fresh hook above or tap the red <strong>Idea!</strong> button from anywhere.</p>
            <button type="button" class="btn btn-primary" id="emptyIdeaBtn">+ New Idea / Hook</button>
          </div>`;

      const emptyBtn = document.getElementById('emptyIdeaBtn');
      if (emptyBtn) emptyBtn.addEventListener('click', () => openIdeaModal(null));

      stageEl.querySelectorAll('[data-edit-idea]').forEach((el) => {
        el.addEventListener('click', () => openIdeaModal(el.dataset.editIdea));
      });

      stageEl.querySelectorAll('[data-turn-post]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idea = state.ideas.find((i) => i.id === btn.dataset.turnPost);
          if (!idea) return;
          const title = idea.title || idea.text || 'New Idea Post';
          const post = {
            id: S.uid('post'),
            isSample: false,
            title: title.slice(0, 70),
            date: S.toISODate(new Date()),
            platform: state.settings.platforms[0] || 'TikTok',
            postTypeId: (state.settings.postTypes[0] && state.settings.postTypes[0].id) || 'regular',
            pillar: idea.pillar || state.settings.pillars[0] || 'Nostalgia & Rediscovery',
            status: 'Idea',
            hook: idea.hook || idea.text || title,
            script: '',
            onScreenText: '',
            caption: '',
            hashtags: '',
            seoKeywords: '',
            altText: '',
            productLink: '',
            notes: 'Created from Idea & Hook Bank.'
          };
          state.posts.push(post);
          app.save();
          app.toast('Turned into a calendar post!');
          app.openPostingPack(post.id);
          app.refresh();
        });
      });

      stageEl.querySelectorAll('[data-del-idea]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idea = state.ideas.find((i) => i.id === btn.dataset.delIdea);
          if (!idea) return;
          const label = idea.title || idea.text || 'this idea';
          if (!window.confirm(`Delete "${label}"? This cannot be undone.`)) return;
          state.ideas = state.ideas.filter((i) => i.id !== btn.dataset.delIdea);
          app.save();
          app.toast('Idea deleted.');
          app.refresh();
        });
      });
    };

    document.getElementById('newIdeaBankBtn').addEventListener('click', () => openIdeaModal(null));

    const searchInp = document.getElementById('ideaSearchInput');
    if (searchInp) {
      searchInp.addEventListener('input', () => {
        bUI.ideaSearch = searchInp.value;
        renderIdeasStage();
      });
    }

    const pillarSel = document.getElementById('ideaPillarFilter');
    if (pillarSel) {
      pillarSel.addEventListener('change', (e) => {
        bUI.ideaPillar = e.target.value;
        renderIdeasStage();
      });
    }
    const tagSel = document.getElementById('ideaTagFilter');
    if (tagSel) {
      tagSel.addEventListener('change', (e) => {
        bUI.ideaTag = e.target.value;
        renderIdeasStage();
      });
    }
    const clr = document.getElementById('clearIdeaFiltersBtn');
    if (clr) {
      clr.addEventListener('click', () => {
        bUI.ideaSearch = '';
        bUI.ideaPillar = '';
        bUI.ideaTag = '';
        if (searchInp) searchInp.value = '';
        if (pillarSel) pillarSel.value = '';
        if (tagSel) tagSel.value = '';
        renderIdeasStage();
      });
    }

    renderIdeasStage();
  }

  function openIdeaModal(ideaId) {
    const app = getApp();
    const state = app.state;
    const existing = ideaId ? state.ideas.find((i) => i.id === ideaId) : null;
    const isNew = !existing;
    const draft = existing
      ? {
          id: existing.id,
          isSample: !!existing.isSample,
          title: existing.title || existing.text || '',
          hook: existing.hook || '',
          pillar: existing.pillar || state.settings.pillars[0] || '',
          tags: Array.isArray(existing.tags) ? existing.tags.join(', ') : '',
          createdAt: existing.createdAt || new Date().toISOString()
        }
      : {
          id: S.uid('idea'),
          isSample: false,
          title: '',
          hook: '',
          pillar: state.settings.pillars[0] || '',
          tags: '',
          createdAt: new Date().toISOString()
        };

    const modalRoot = document.getElementById('modalRoot');
    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="ideaEditBackdrop" role="dialog" aria-modal="true">
        <div class="modal-panel modal-panel-sm">
          <div class="modal-header">
            <h2 class="modal-title">${isNew ? 'New Idea / Hook' : 'Edit Idea / Hook'}</h2>
            <button type="button" class="btn-icon" id="closeIdeaEditBtn">&times;</button>
          </div>
          <form id="ideaEditForm">
            <div class="modal-body">
              <div class="field">
                <label for="iTitle">Idea Title</label>
                <input id="iTitle" class="input" type="text" required placeholder="e.g. Retro cereal boxes ranking" value="${S.escapeHTML(draft.title)}" />
              </div>
              <div class="field">
                <label for="iHook">Opening Hook (optional)</label>
                <textarea id="iHook" class="textarea" rows="2" placeholder="The exact first sentence you'll say...">${S.escapeHTML(draft.hook)}</textarea>
              </div>
              <div class="field">
                <label for="iPillar">Content Pillar</label>
                <select id="iPillar" class="select">
                  <option value="">No pillar yet</option>
                  ${state.settings.pillars.map((pi) => `<option value="${S.escapeHTML(pi)}" ${draft.pillar === pi ? 'selected' : ''}>${S.escapeHTML(pi)}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label for="iTags">Tags (comma-separated)</label>
                <input id="iTags" class="input" type="text" placeholder="e.g. nostalgia, hooks, quick-tip" value="${S.escapeHTML(draft.tags)}" />
              </div>
            </div>
            <div class="modal-footer">
              <div></div>
              <div style="display:flex;gap:8px;">
                <button type="button" class="btn btn-soft" id="cancelIdeaEditBtn">Cancel</button>
                <button type="submit" class="btn btn-primary">${isNew ? 'Save Idea' : 'Update'}</button>
              </div>
            </div>
          </form>
        </div>
      </div>
    `;

    const close = () => { modalRoot.innerHTML = ''; };
    document.getElementById('ideaEditForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const title = document.getElementById('iTitle').value.trim();
      const updated = {
        id: draft.id,
        isSample: draft.isSample,
        title,
        text: title,
        hook: document.getElementById('iHook').value.trim(),
        pillar: document.getElementById('iPillar').value,
        tags: parseTagString(document.getElementById('iTags').value),
        createdAt: draft.createdAt
      };
      if (isNew) state.ideas.unshift(updated);
      else {
        const idx = state.ideas.findIndex((x) => x.id === draft.id);
        if (idx !== -1) state.ideas[idx] = updated;
      }
      app.save();
      close();
      app.toast(isNew ? 'Idea tucked into the bank!' : 'Idea updated.');
      app.refresh();
    });
    document.getElementById('closeIdeaEditBtn').addEventListener('click', close);
    document.getElementById('cancelIdeaEditBtn').addEventListener('click', close);
    document.getElementById('ideaEditBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'ideaEditBackdrop') close();
    });
  }

  /* ========================================================================
     7. B-ROLL LIBRARY (Description, tags, file location, used toggle)
     ======================================================================== */
  function renderBrollView(mount) {
    const app = getApp();
    const state = app.state;
    const allTags = Array.from(
      new Set(state.broll.flatMap((b) => (Array.isArray(b.tags) ? b.tags : [])))
    ).sort();

    const q = bUI.brollSearch.trim().toLowerCase();
    const filtered = state.broll.filter((clip) => {
      const tags = Array.isArray(clip.tags) ? clip.tags : [];
      if (bUI.brollUsedFilter === 'used' && !clip.used) return false;
      if (bUI.brollUsedFilter === 'unused' && clip.used) return false;
      if (bUI.brollTag && !tags.includes(bUI.brollTag)) return false;
      if (q) {
        const hay = `${clip.description} ${clip.fileLocation} ${tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    mount.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">B-roll Library</h1>
          <p class="page-subtitle">Keep track of where your favorite clips live on your phone, laptop, or drive—and mark them used when you publish.</p>
        </div>
        <button type="button" class="btn btn-primary" id="newBrollBtn">+ Log Clip</button>
      </div>

      <section class="calendar-toolbar">
        <div class="filter-row" style="border-top:none;padding-top:0;">
          <input type="search" class="input" id="brollSearchInput" placeholder="Search description, folder, or tags..." value="${S.escapeHTML(bUI.brollSearch)}" style="flex:1;min-width:200px;" />
          <select class="filter-select" id="brollUsedSelect" aria-label="Filter by used status">
            <option value="all" ${bUI.brollUsedFilter === 'all' ? 'selected' : ''}>All Clips</option>
            <option value="unused" ${bUI.brollUsedFilter === 'unused' ? 'selected' : ''}>Unused Only</option>
            <option value="used" ${bUI.brollUsedFilter === 'used' ? 'selected' : ''}>Used Only</option>
          </select>
          <select class="filter-select" id="brollTagSelect" aria-label="Filter by tag">
            <option value="">All Tags</option>
            ${allTags.map((t) => `<option value="${S.escapeHTML(t)}" ${bUI.brollTag === t ? 'selected' : ''}>#${S.escapeHTML(t)}</option>`).join('')}
          </select>
          <span class="cal-hint">${filtered.length} clip${filtered.length === 1 ? '' : 's'}</span>
        </div>
      </section>

      ${
        filtered.length
          ? `<div class="list-view">
              ${filtered
                .map(
                  (clip) => `
                <article class="list-post-card" style="--chip-color:${clip.used ? 'var(--color-brown)' : 'var(--color-blue-deep)'}">
                  <div class="list-post-main">
                    <div class="list-post-title">
                      <span>${S.escapeHTML(clip.description)}</span>
                      ${clip.isSample ? '<span class="stamp-badge stamp-badge-inline">Sample</span>' : ''}
                    </div>
                    <div style="font-size:0.82rem;font-weight:700;color:var(--color-brown-mid);margin-bottom:6px;">
                      File location: <strong>${S.escapeHTML(clip.fileLocation || 'Not specified')}</strong>
                    </div>
                    <div class="list-post-tags">
                      <span class="pill-tag ${clip.used ? 'status-Posted' : 'status-Scheduled'}">${clip.used ? 'Used' : 'Unused'}</span>
                      ${(clip.tags || []).map((t) => `<span class="pill-tag pill-platform">#${S.escapeHTML(t)}</span>`).join('')}
                    </div>
                  </div>
                  <div class="list-post-controls">
                    <button type="button" class="btn btn-blue-soft btn-sm" data-toggle-broll="${S.escapeHTML(clip.id)}">
                      ${clip.used ? 'Mark Unused' : 'Mark Used'}
                    </button>
                    <button type="button" class="btn btn-soft btn-sm" data-edit-broll="${S.escapeHTML(clip.id)}">Edit</button>
                    <button type="button" class="btn btn-danger-soft btn-sm" data-del-broll="${S.escapeHTML(clip.id)}" aria-label="Delete clip">&times;</button>
                  </div>
                </article>
              `
                )
                .join('')}
            </div>`
          : `<div class="empty-state">
              <h3>No clips logged here yet</h3>
              <p>Log B-roll clips so you never have to hunt through 4,000 camera roll videos again.</p>
              <button type="button" class="btn btn-primary" id="emptyBrollBtn">+ Log Clip</button>
            </div>`
      }
    `;

    document.getElementById('newBrollBtn').addEventListener('click', () => openBrollModal(null));
    const emp = document.getElementById('emptyBrollBtn');
    if (emp) emp.addEventListener('click', () => openBrollModal(null));

    const searchInp = document.getElementById('brollSearchInput');
    searchInp.addEventListener('input', () => {
      bUI.brollSearch = searchInp.value;
      renderBrollView(mount);
      const nextInp = document.getElementById('brollSearchInput');
      if (nextInp) {
        nextInp.focus();
        nextInp.setSelectionRange(nextInp.value.length, nextInp.value.length);
      }
    });
    document.getElementById('brollUsedSelect').addEventListener('change', (e) => {
      bUI.brollUsedFilter = e.target.value;
      renderBrollView(mount);
    });
    document.getElementById('brollTagSelect').addEventListener('change', (e) => {
      bUI.brollTag = e.target.value;
      renderBrollView(mount);
    });

    mount.querySelectorAll('[data-toggle-broll]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const clip = state.broll.find((b) => b.id === btn.dataset.toggleBroll);
        if (!clip) return;
        clip.used = !clip.used;
        app.save();
        app.toast(clip.used ? 'Marked clip as used.' : 'Marked clip as unused.');
        renderBrollView(mount);
      });
    });
    mount.querySelectorAll('[data-edit-broll]').forEach((btn) => {
      btn.addEventListener('click', () => openBrollModal(btn.dataset.editBroll));
    });
    mount.querySelectorAll('[data-del-broll]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const clip = state.broll.find((b) => b.id === btn.dataset.delBroll);
        if (!clip) return;
        const label = clip.description || 'this B-roll clip';
        if (!window.confirm(`Delete "${label}"? This cannot be undone.`)) return;
        state.broll = state.broll.filter((b) => b.id !== btn.dataset.delBroll);
        app.save();
        app.toast('B-roll clip deleted.');
        renderBrollView(mount);
      });
    });
  }

  function openBrollModal(clipId) {
    const app = getApp();
    const state = app.state;
    const existing = clipId ? state.broll.find((b) => b.id === clipId) : null;
    const isNew = !existing;
    const draft = existing
      ? Object.assign({}, existing, { tagsStr: (existing.tags || []).join(', ') })
      : { id: S.uid('broll'), isSample: false, description: '', fileLocation: '', tagsStr: '', used: false };

    const modalRoot = document.getElementById('modalRoot');
    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="brollBackdrop" role="dialog" aria-modal="true">
        <div class="modal-panel modal-panel-sm">
          <div class="modal-header">
            <h2 class="modal-title">${isNew ? 'Log B-roll Clip' : 'Edit B-roll Clip'}</h2>
            <button type="button" class="btn-icon" id="closeBrollBtn">&times;</button>
          </div>
          <form id="brollForm">
            <div class="modal-body">
              <div class="field">
                <label for="bDesc">Clip Description</label>
                <textarea id="bDesc" class="textarea" rows="2" required placeholder="e.g. Pouring coffee into cream mug with steam">${S.escapeHTML(draft.description)}</textarea>
              </div>
              <div class="field">
                <label for="bLoc">File Location</label>
                <input id="bLoc" class="input" type="text" placeholder="e.g. Phone > Favorites > Cozy Desk / IMG_4821.MOV" value="${S.escapeHTML(draft.fileLocation)}" />
              </div>
              <div class="field">
                <label for="bTags">Tags (comma-separated)</label>
                <input id="bTags" class="input" type="text" placeholder="e.g. coffee, morning, desk" value="${S.escapeHTML(draft.tagsStr)}" />
              </div>
              <label style="display:flex;align-items:center;gap:8px;font-weight:700;cursor:pointer;">
                <input type="checkbox" id="bUsed" ${draft.used ? 'checked' : ''} />
                Already used in a published post
              </label>
            </div>
            <div class="modal-footer">
              <div></div>
              <div style="display:flex;gap:8px;">
                <button type="button" class="btn btn-soft" id="cancelBrollBtn">Cancel</button>
                <button type="submit" class="btn btn-primary">${isNew ? 'Save Clip' : 'Update Clip'}</button>
              </div>
            </div>
          </form>
        </div>
      </div>
    `;

    const close = () => { modalRoot.innerHTML = ''; };
    document.getElementById('brollForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const updated = {
        id: draft.id,
        isSample: draft.isSample,
        description: document.getElementById('bDesc').value.trim(),
        fileLocation: document.getElementById('bLoc').value.trim(),
        tags: parseTagString(document.getElementById('bTags').value),
        used: document.getElementById('bUsed').checked
      };
      if (isNew) state.broll.unshift(updated);
      else {
        const idx = state.broll.findIndex((b) => b.id === draft.id);
        if (idx !== -1) state.broll[idx] = updated;
      }
      app.save();
      close();
      app.toast('B-roll clip saved!');
      renderBrollView(document.getElementById('mainContent'));
    });
    document.getElementById('closeBrollBtn').addEventListener('click', close);
    document.getElementById('cancelBrollBtn').addEventListener('click', close);
    document.getElementById('brollBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'brollBackdrop') close();
    });
  }

  /* ========================================================================
     8. INSPIRATION BOARDS (Pinterest-style masonry)
     ======================================================================== */
  function renderBoardsView(mount) {
    const app = getApp();
    const state = app.state;
    // Pieces pinned on My Board live in the same list but have their own page.
    const inspoPins = state.boards.filter((p) => !(p && p.kind === 'cork'));
    const boardNames = Array.from(
      new Set(['Hooks I Love', 'Vintage Aesthetics', ...inspoPins.map((p) => p.board || 'General')])
    );

    mount.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Inspiration Boards</h1>
          <p class="page-subtitle">Pin video links, titles, notes, and optional cover images—organized like a cozy vintage scrapbook.</p>
        </div>
        <button type="button" class="btn btn-primary" id="newPinBtn">+ Save Inspiration Pin</button>
      </div>

      <section class="calendar-toolbar cc-tab-search-bar" aria-label="Search inspiration pins">
        <div class="cc-search-row">
          <input
            type="search"
            class="input cc-search-input"
            id="boardSearchInput"
            placeholder="Search pins by title, board, notes, or link..."
            value="${S.escapeHTML(bUI.boardSearch || '')}"
            aria-label="Search inspiration pins"
          />
          <button type="button" class="btn btn-soft btn-sm ${bUI.boardSearch ? '' : 'hidden'}" id="boardSearchClearBtn">Clear</button>
          <span class="cal-hint" id="boardSearchCount"></span>
        </div>
      </section>

      <div class="board-chip-row">
        <button type="button" class="board-chip ${bUI.activeBoard === 'all' ? 'active' : ''}" data-board="all">All Boards (${inspoPins.length})</button>
        ${boardNames
          .map((bn) => {
            const cnt = inspoPins.filter((p) => (p.board || 'General') === bn).length;
            return `<button type="button" class="board-chip ${bUI.activeBoard === bn ? 'active' : ''}" data-board="${S.escapeHTML(bn)}">${S.escapeHTML(bn)} (${cnt})</button>`;
          })
          .join('')}
      </div>

      <div id="boardsPinsStage"></div>
    `;

    const renderPinsStage = () => {
      const stage = document.getElementById('boardsPinsStage');
      if (!stage) return;
      const inBoard =
        bUI.activeBoard === 'all'
          ? inspoPins
          : inspoPins.filter((p) => (p.board || 'General') === bUI.activeBoard);
      const visiblePins = inBoard.filter((p) =>
        textMatchesWords([p.title, p.note, p.board, p.link], bUI.boardSearch)
      );
      const countEl = document.getElementById('boardSearchCount');
      if (countEl) countEl.textContent = `${visiblePins.length} pin${visiblePins.length === 1 ? '' : 's'}`;
      const clearBtn = document.getElementById('boardSearchClearBtn');
      if (clearBtn) clearBtn.classList.toggle('hidden', !String(bUI.boardSearch || '').trim());

      stage.innerHTML = visiblePins.length
        ? `<div class="pin-masonry">
            ${visiblePins
              .map(
                (pin) => `
              <article class="pin-card">
                ${
                  pin.image
                    ? `<img src="${S.escapeHTML(pin.image)}" alt="${S.escapeHTML(pin.title)}" class="pin-image" loading="lazy" />`
                    : `<div class="pin-placeholder"><span>&#10022; ${S.escapeHTML(pin.board || 'Inspiration')}</span></div>`
                }
                <div class="pin-body">
                  <div class="pin-board-label">${S.escapeHTML(pin.board || 'General')}</div>
                  <h3 class="pin-title">${S.escapeHTML(pin.title)}</h3>
                  ${pin.note ? `<p class="pin-note">${S.escapeHTML(pin.note)}</p>` : ''}
                  <div class="pin-actions">
                    ${
                      pin.link
                        ? `<a href="${S.escapeHTML(sanitizeHttpUrl(pin.link))}" target="_blank" rel="noopener noreferrer" class="btn btn-blue-soft btn-sm">Open Video Link &nearr;</a>`
                        : ''
                    }
                    <button type="button" class="btn btn-danger-soft btn-sm" data-del-pin="${S.escapeHTML(pin.id)}" aria-label="Delete pin">&times;</button>
                  </div>
                </div>
              </article>
            `
              )
              .join('')}
          </div>`
        : `<div class="empty-state">
            <h3>${bUI.boardSearch ? 'No matching pins' : 'Your board is ready for treasures'}</h3>
            <p>${bUI.boardSearch ? 'Try a different keyword or tap Clear to see all pins.' : 'Save any video link with a title, why you love it, and an optional image URL or screenshot from your laptop.'}</p>
            ${bUI.boardSearch ? '' : '<button type="button" class="btn btn-primary" id="emptyPinBtn">+ Save First Pin</button>'}
          </div>`;

      const emp = document.getElementById('emptyPinBtn');
      if (emp) emp.addEventListener('click', () => openPinModal(boardNames));

      stage.querySelectorAll('[data-del-pin]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const pin = state.boards.find((p) => p.id === btn.dataset.delPin);
          if (!pin) return;
          const label = pin.title || 'this pin';
          if (!window.confirm(`Delete "${label}"? This cannot be undone.`)) return;
          state.boards = state.boards.filter((p) => p.id !== btn.dataset.delPin);
          app.save();
          app.toast('Pin deleted.');
          renderBoardsView(mount);
        });
      });
    };

    document.getElementById('newPinBtn').addEventListener('click', () => openPinModal(boardNames));

    const boardSearchInp = document.getElementById('boardSearchInput');
    if (boardSearchInp) {
      boardSearchInp.addEventListener('input', () => {
        bUI.boardSearch = boardSearchInp.value;
        renderPinsStage();
      });
    }
    const boardSearchClearBtn = document.getElementById('boardSearchClearBtn');
    if (boardSearchClearBtn) {
      boardSearchClearBtn.addEventListener('click', () => {
        bUI.boardSearch = '';
        if (boardSearchInp) {
          boardSearchInp.value = '';
          boardSearchInp.focus();
        }
        renderPinsStage();
      });
    }

    mount.querySelectorAll('[data-board]').forEach((btn) => {
      btn.addEventListener('click', () => {
        bUI.activeBoard = btn.dataset.board;
        renderBoardsView(mount);
      });
    });

    renderPinsStage();
  }

  function resizeImageToDataUrl(file, callback) {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 640;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        callback(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function openPinModal(boardNames) {
    const app = getApp();
    const state = app.state;
    let uploadedImageData = '';

    const modalRoot = document.getElementById('modalRoot');
    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="pinBackdrop" role="dialog" aria-modal="true">
        <div class="modal-panel modal-panel-sm">
          <div class="modal-header">
            <h2 class="modal-title">Save Inspiration Pin</h2>
            <button type="button" class="btn-icon" id="closePinBtn">&times;</button>
          </div>
          <form id="pinForm">
            <div class="modal-body">
              <div class="field">
                <label for="pTitle">Title</label>
                <input id="pTitle" class="input" type="text" required placeholder="e.g. Clever thrift-store jump cut opener" />
              </div>
              <div class="field">
                <label for="pBoard">Board Name</label>
                <input id="pBoard" class="input" list="boardSuggestions" value="${bUI.activeBoard !== 'all' ? S.escapeHTML(bUI.activeBoard) : 'Hooks I Love'}" placeholder="Pick or type a board name" />
                <datalist id="boardSuggestions">
                  ${boardNames.map((b) => `<option value="${S.escapeHTML(b)}"></option>`).join('')}
                </datalist>
              </div>
              <div class="field">
                <label for="pLink">Video Link (optional)</label>
                <input id="pLink" class="input" type="text" placeholder="https://..." />
              </div>
              <div class="field">
                <label for="pNote">Note (why it caught your eye)</label>
                <textarea id="pNote" class="textarea" rows="2" placeholder="Love the pacing, lighting, or hook angle..."></textarea>
              </div>
              <div class="field">
                <label for="pImgUrl">Image URL (optional)</label>
                <input id="pImgUrl" class="input" type="text" placeholder="https://... or upload below" />
              </div>
              <div class="field">
                <label for="pImgFile">Or upload an image from your device</label>
                <input id="pImgFile" class="input" type="file" accept="image/*" />
                <span id="pImgPreviewMsg" style="font-size:0.78rem;font-weight:700;color:var(--color-blue-deep);"></span>
              </div>
            </div>
            <div class="modal-footer">
              <div></div>
              <div style="display:flex;gap:8px;">
                <button type="button" class="btn btn-soft" id="cancelPinBtn">Cancel</button>
                <button type="submit" class="btn btn-primary">Pin to Board</button>
              </div>
            </div>
          </form>
        </div>
      </div>
    `;

    const close = () => { modalRoot.innerHTML = ''; };

    document.getElementById('pImgFile').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      resizeImageToDataUrl(file, (dataUrl) => {
        uploadedImageData = dataUrl;
        document.getElementById('pImgPreviewMsg').textContent = `Ready: ${file.name} (resized to save nicely in browser)`;
      });
    });

    document.getElementById('pinForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const imageVal = uploadedImageData || document.getElementById('pImgUrl').value.trim();
      state.boards.unshift({
        id: S.uid('pin'),
        title: document.getElementById('pTitle').value.trim(),
        board: document.getElementById('pBoard').value.trim() || 'General',
        link: document.getElementById('pLink').value.trim(),
        note: document.getElementById('pNote').value.trim(),
        image: imageVal,
        createdAt: new Date().toISOString()
      });
      app.save();
      close();
      app.toast('Pinned to your inspiration board!');
      renderBoardsView(document.getElementById('mainContent'));
    });

    document.getElementById('closePinBtn').addEventListener('click', close);
    document.getElementById('cancelPinBtn').addEventListener('click', close);
    document.getElementById('pinBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'pinBackdrop') close();
    });
  }

  /* ========================================================================
     9. RESULTS TRACKER (Manual entry only — NEVER invents or estimates!)
     ======================================================================== */
  function hasEnteredMetric(val) {
    return val !== '' && val !== null && val !== undefined && !Number.isNaN(Number(val));
  }

  function postHasAnyMetrics(post) {
    const m = post.metrics;
    if (!m) return false;
    return ['views', 'likes', 'comments', 'shares', 'saves', 'earnings'].some((k) => hasEnteredMetric(m[k]));
  }

  function summarizeGroup(posts, labelFn) {
    const groups = {};
    posts.forEach((p) => {
      const label = labelFn(p) || 'Unspecified';
      if (!groups[label]) {
        groups[label] = { label, postCount: 0, viewsSum: 0, viewsCount: 0, earnSum: 0, earnCount: 0, savesSum: 0, savesCount: 0 };
      }
      const g = groups[label];
      g.postCount += 1;
      if (p.metrics) {
        if (hasEnteredMetric(p.metrics.views)) { g.viewsSum += Number(p.metrics.views); g.viewsCount += 1; }
        if (hasEnteredMetric(p.metrics.earnings)) { g.earnSum += Number(p.metrics.earnings); g.earnCount += 1; }
        if (hasEnteredMetric(p.metrics.saves)) { g.savesSum += Number(p.metrics.saves); g.savesCount += 1; }
      }
    });
    return Object.values(groups);
  }

  function renderResultsView(mount) {
    const app = getApp();
    const state = app.state;
    const allPosts = state.posts.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const postsWithData = allPosts.filter(postHasAnyMetrics);
    const missingPosts = allPosts.filter((p) => !postHasAnyMetrics(p));

    const sumMetric = (key) => {
      const nums = allPosts
        .map((p) => (p.metrics ? p.metrics[key] : null))
        .filter(hasEnteredMetric)
        .map(Number);
      return { total: nums.reduce((a, b) => a + b, 0), count: nums.length };
    };

    const viewsStat = sumMetric('views');
    const savesStat = sumMetric('saves');
    const earnStat = sumMetric('earnings');

    const byPillar = summarizeGroup(allPosts, (p) => p.pillar);
    const byType = summarizeGroup(allPosts, (p) => app.getPostType(p.postTypeId).label);
    const hooksWithData = postsWithData
      .filter((p) => (p.hook || '').trim())
      .map((p) => ({
        title: p.title,
        hook: p.hook,
        views: p.metrics && hasEnteredMetric(p.metrics.views) ? Number(p.metrics.views) : null,
        saves: p.metrics && hasEnteredMetric(p.metrics.saves) ? Number(p.metrics.saves) : null,
        earnings: p.metrics && hasEnteredMetric(p.metrics.earnings) ? Number(p.metrics.earnings) : null
      }))
      .sort((a, b) => (b.views ?? -1) - (a.views ?? -1));

    const baseVisiblePosts = () =>
      bUI.resultsFilter === 'entered'
        ? postsWithData
        : bUI.resultsFilter === 'missing'
          ? missingPosts
          : allPosts;

    const renderBreakdownRows = (rows) => {
      const maxViews = Math.max(1, ...rows.map((r) => r.viewsSum));
      return rows
        .map((r) => {
          const pct = r.viewsCount ? Math.round((r.viewsSum / maxViews) * 100) : 0;
          return `
            <div class="breakdown-row">
              <div class="breakdown-label-line">
                <strong>${S.escapeHTML(r.label)}</strong>
                <span class="breakdown-values">
                  ${
                    r.viewsCount
                      ? `${r.viewsSum.toLocaleString()} views (${r.viewsCount}/${r.postCount} entered)`
                      : 'Missing views data'
                  }
                  &bull;
                  ${
                    r.earnCount
                      ? `$${r.earnSum.toLocaleString(undefined, { maximumFractionDigits: 2 })} earned`
                      : 'Missing earnings'
                  }
                </span>
              </div>
              <div class="bar-track">
                ${r.viewsCount ? `<div class="bar-fill" style="width:${pct}%"></div>` : `<div class="bar-missing">No numbers entered yet</div>`}
              </div>
            </div>
          `;
        })
        .join('');
    };

    mount.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Results Tracker</h1>
          <p class="page-subtitle">Enter your real numbers below. This app <strong>never invents or estimates</strong> metrics—blank fields are always shown as missing data.</p>
        </div>
        <button type="button" class="btn btn-blue-soft" id="openMediaKitBtn">Printable Media Kit</button>
      </div>

      <section class="results-summary-grid">
        <div class="card stat-card">
          <div class="stat-label">Posts With Data</div>
          <div class="stat-value">${postsWithData.length} / ${allPosts.length}</div>
          <div class="stat-note">${missingPosts.length} post${missingPosts.length === 1 ? '' : 's'} missing numbers</div>
        </div>
        <div class="card stat-card">
          <div class="stat-label">Entered Views</div>
          <div class="stat-value">${viewsStat.count ? viewsStat.total.toLocaleString() : 'Missing'}</div>
          <div class="stat-note">${viewsStat.count ? `From ${viewsStat.count} post${viewsStat.count === 1 ? '' : 's'} entered` : 'No views entered yet'}</div>
        </div>
        <div class="card stat-card">
          <div class="stat-label">Entered Saves</div>
          <div class="stat-value">${savesStat.count ? savesStat.total.toLocaleString() : 'Missing'}</div>
          <div class="stat-note">${savesStat.count ? `From ${savesStat.count} post${savesStat.count === 1 ? '' : 's'} entered` : 'No saves entered yet'}</div>
        </div>
        <div class="card stat-card">
          <div class="stat-label">Entered Earnings</div>
          <div class="stat-value">${earnStat.count ? '$' + earnStat.total.toLocaleString(undefined, { maximumFractionDigits: 2 }) : 'Missing'}</div>
          <div class="stat-note">${earnStat.count ? `From ${earnStat.count} post${earnStat.count === 1 ? '' : 's'} entered` : 'No earnings entered yet'}</div>
        </div>
      </section>

      <section class="settings-grid" style="margin-bottom:18px;">
        <div class="card">
          <h2 class="section-heading" style="margin-bottom:12px;">By Content Pillar</h2>
          ${byPillar.length ? renderBreakdownRows(byPillar) : '<p class="settings-help">No posts yet.</p>'}
        </div>
        <div class="card">
          <h2 class="section-heading" style="margin-bottom:12px;">By Post Type</h2>
          ${byType.length ? renderBreakdownRows(byType) : '<p class="settings-help">No posts yet.</p>'}
        </div>
        <div class="card settings-card-full">
          <h2 class="section-heading" style="margin-bottom:8px;">By Hook</h2>
          ${
            hooksWithData.length
              ? `<div class="hook-results-list">
                  ${hooksWithData
                    .map(
                      (h) => `
                    <div class="hook-result-item">
                      <div>
                        <div class="hook-result-quote">&ldquo;${S.escapeHTML(h.hook)}&rdquo;</div>
                        <div style="font-size:0.78rem;font-weight:700;color:var(--color-brown-soft);">${S.escapeHTML(h.title)}</div>
                      </div>
                      <div class="hook-result-nums">
                        <span class="pill-tag pill-platform">${h.views !== null ? `${h.views.toLocaleString()} views` : 'Views missing'}</span>
                        <span class="pill-tag pill-pillar">${h.saves !== null ? `${h.saves.toLocaleString()} saves` : 'Saves missing'}</span>
                        <span class="pill-tag status-Posted">${h.earnings !== null ? `$${h.earnings.toLocaleString()}` : '$ missing'}</span>
                      </div>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
              : `<p style="margin:0;font-weight:700;color:var(--color-brown-soft);">No hook performance data entered yet. Fill in numbers for any post below to see which hooks are working!</p>`
          }
        </div>
      </section>

      <section class="card">
        <div class="section-label-row" style="flex-wrap:wrap;">
          <h2 class="section-heading">Enter Post Metrics Manually</h2>
          <div class="segmented">
            <button type="button" class="${bUI.resultsFilter === 'all' ? 'active' : ''}" data-rfilter="all">All (${allPosts.length})</button>
            <button type="button" class="${bUI.resultsFilter === 'entered' ? 'active' : ''}" data-rfilter="entered">Has Data (${postsWithData.length})</button>
            <button type="button" class="${bUI.resultsFilter === 'missing' ? 'active' : ''}" data-rfilter="missing">Missing (${missingPosts.length})</button>
          </div>
        </div>

        <div class="cc-search-row" style="margin:10px 0 12px;">
          <input
            type="search"
            class="input cc-search-input"
            id="resultsSearchInput"
            placeholder="Search posts by title, product, platform, pillar, or hook..."
            value="${S.escapeHTML(bUI.resultsSearch)}"
            aria-label="Search posts in results tracker"
          />
          <button type="button" class="btn btn-soft cal-search-clear-btn ${bUI.resultsSearch.trim() ? '' : 'hidden'}" id="resultsSearchClearBtn">Clear</button>
          <span class="cal-hint" id="resultsSearchCount"></span>
        </div>

        <div id="resultsTableStage"></div>
      </section>
    `;

    const saveMetrics = () => {
      const stageEl = document.getElementById('resultsTableStage');
      if (!stageEl) return;
      stageEl.querySelectorAll('[data-metric-post]').forEach((inp) => {
        const post = state.posts.find((p) => p.id === inp.dataset.metricPost);
        if (!post) return;
        if (!post.metrics) post.metrics = {};
        const key = inp.dataset.metricKey;
        post.metrics[key] = inp.value === '' ? null : Number(inp.value);
      });
      app.save();
    };

    const renderResultsTable = () => {
      const stageEl = document.getElementById('resultsTableStage');
      if (!stageEl) return;
      const visiblePosts = baseVisiblePosts().filter((p) =>
        textMatchesWords([p.title, p.productBrand, p.productName, p.platform, p.platformRaw, p.pillar, p.status, p.hook, p.notes, p.date], bUI.resultsSearch)
      );

      const countEl = document.getElementById('resultsSearchCount');
      if (countEl) countEl.textContent = `${visiblePosts.length} post${visiblePosts.length === 1 ? '' : 's'}`;
      const clearBtn = document.getElementById('resultsSearchClearBtn');
      if (clearBtn) clearBtn.classList.toggle('hidden', !bUI.resultsSearch.trim());

      stageEl.innerHTML = visiblePosts.length
        ? `<div class="results-table-wrap">
            <table class="results-table">
              <thead>
                <tr>
                  <th>Post</th>
                  <th>Views</th>
                  <th>Likes</th>
                  <th>Comments</th>
                  <th>Shares</th>
                  <th>Saves</th>
                  <th>Earnings ($)</th>
                </tr>
              </thead>
              <tbody>
                ${visiblePosts
                  .map((p) => {
                    const m = p.metrics || {};
                    const cell = (key) => `
                      <td>
                        <input
                          type="number"
                          min="0"
                          step="${key === 'earnings' ? '0.01' : '1'}"
                          class="metric-input"
                          placeholder="—"
                          data-metric-post="${S.escapeHTML(p.id)}"
                          data-metric-key="${key}"
                          value="${hasEnteredMetric(m[key]) ? S.escapeHTML(m[key]) : ''}"
                          aria-label="${key} for ${S.escapeHTML(p.title)}"
                        />
                      </td>
                    `;
                    return `
                      <tr>
                        <td>
                          <div class="metric-post-name">${S.escapeHTML(p.title)}</div>
                          <div class="metric-post-sub">
                            ${S.escapeHTML(p.platform)} &bull; ${S.escapeHTML(p.pillar)}
                            ${p.isSample ? ' &bull; Sample' : ''}
                          </div>
                        </td>
                        ${cell('views')}
                        ${cell('likes')}
                        ${cell('comments')}
                        ${cell('shares')}
                        ${cell('saves')}
                        ${cell('earnings')}
                      </tr>
                    `;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
          <div style="margin-top:12px;display:flex;justify-content:flex-end;">
            <button type="button" class="btn btn-primary btn-sm" id="saveAllMetricsBtn">Save Numbers &amp; Refresh Totals</button>
          </div>`
        : `<p style="margin:0;color:var(--color-brown-soft);font-weight:700;">No posts in this filter.</p>`;

      stageEl.querySelectorAll('[data-metric-post]').forEach((inp) => {
        inp.addEventListener('change', saveMetrics);
      });

      const saveBtn = document.getElementById('saveAllMetricsBtn');
      if (saveBtn) {
        saveBtn.addEventListener('click', () => {
          saveMetrics();
          app.toast('Results saved! Totals updated from your real numbers.');
          renderResultsView(mount);
        });
      }
    };

    mount.querySelectorAll('[data-rfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        bUI.resultsFilter = btn.dataset.rfilter;
        mount.querySelectorAll('[data-rfilter]').forEach((b) => {
          b.classList.toggle('active', b.dataset.rfilter === bUI.resultsFilter);
        });
        renderResultsTable();
      });
    });

    const resultsSearchInp = document.getElementById('resultsSearchInput');
    if (resultsSearchInp) {
      resultsSearchInp.addEventListener('input', () => {
        bUI.resultsSearch = resultsSearchInp.value;
        renderResultsTable();
      });
    }
    const resultsClearBtn = document.getElementById('resultsSearchClearBtn');
    if (resultsClearBtn) {
      resultsClearBtn.addEventListener('click', () => {
        bUI.resultsSearch = '';
        if (resultsSearchInp) resultsSearchInp.value = '';
        renderResultsTable();
      });
    }

    renderResultsTable();

    const mkBtn = document.getElementById('openMediaKitBtn');
    if (mkBtn) {
      mkBtn.addEventListener('click', () => openMediaKitModal());
    }
  }

  function openMediaKitModal() {
    const app = getApp();
    const state = app.state;
    const s = state.settings;
    const allPosts = state.posts || [];
    const withData = allPosts.filter(postHasAnyMetrics);

    const sumMetric = (key) => {
      const nums = allPosts
        .map((p) => (p.metrics ? p.metrics[key] : null))
        .filter(hasEnteredMetric)
        .map(Number);
      return { total: nums.reduce((a, b) => a + b, 0), count: nums.length };
    };

    const views = sumMetric('views');
    const likes = sumMetric('likes');
    const saves = sumMetric('saves');
    const topPosts = withData
      .filter((p) => p.metrics && hasEnteredMetric(p.metrics.views))
      .sort((a, b) => Number(b.metrics.views) - Number(a.metrics.views))
      .slice(0, 3);

    const modalRoot = document.getElementById('modalRoot');
    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="mediaKitBackdrop" role="dialog" aria-modal="true" aria-label="Printable Media Kit">
        <div class="modal-panel">
          <div class="modal-header">
            <h2 class="modal-title">Printable Media Kit / Collab Sheet</h2>
            <button type="button" class="btn-icon" id="closeMediaKitBtn" aria-label="Close Media Kit">&times;</button>
          </div>
          <div class="modal-body">
            <div class="media-kit-sheet" id="mediaKitSheet">
              <div class="mk-header">
                <div>
                  <div style="font-size:0.75rem;font-weight:800;text-transform:uppercase;letter-spacing:0.1em;color:var(--color-blue-deep);">Creator Collaboration Sheet</div>
                  <h2 style="font-size:1.8rem;margin:2px 0;">${S.escapeHTML(s.brandName)}</h2>
                  <div style="font-weight:800;color:var(--color-brown-mid);">${S.escapeHTML(s.handle || '')}</div>
                </div>
                <div class="mk-bird">${window.Birdie ? window.Birdie.getSVG('proud') : ''}</div>
              </div>

              <div>
                <h3 style="font-size:1rem;margin-bottom:6px;">Content Pillars &amp; Platforms</h3>
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
                  ${s.platforms.map((pl) => `<span class="pill-tag pill-platform">${S.escapeHTML(pl)}</span>`).join('')}
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  ${s.pillars.map((pi) => `<span class="pill-tag pill-pillar">${S.escapeHTML(pi)}</span>`).join('')}
                </div>
              </div>

              <div>
                <h3 style="font-size:1rem;margin-bottom:8px;">Entered Performance Snapshot</h3>
                <p style="margin:0 0 10px;font-size:0.78rem;font-weight:700;color:var(--color-brown-soft);">
                  Calculated strictly from numbers manually entered in Results Tracker (${withData.length} of ${allPosts.length} posts entered). No estimates.
                </p>
                <div class="mk-stats-grid">
                  <div class="mk-stat-box">
                    <div class="mk-stat-num">${views.count ? views.total.toLocaleString() : 'Not entered'}</div>
                    <div class="mk-stat-cap">Views (${views.count} post${views.count === 1 ? '' : 's'})</div>
                  </div>
                  <div class="mk-stat-box">
                    <div class="mk-stat-num">${likes.count ? likes.total.toLocaleString() : 'Not entered'}</div>
                    <div class="mk-stat-cap">Likes (${likes.count} post${likes.count === 1 ? '' : 's'})</div>
                  </div>
                  <div class="mk-stat-box">
                    <div class="mk-stat-num">${saves.count ? saves.total.toLocaleString() : 'Not entered'}</div>
                    <div class="mk-stat-cap">Saves (${saves.count} post${saves.count === 1 ? '' : 's'})</div>
                  </div>
                </div>
              </div>

              <div>
                <h3 style="font-size:1rem;margin-bottom:6px;">Top Highlighted Posts</h3>
                ${
                  topPosts.length
                    ? `<ul style="margin:0;padding-left:18px;font-weight:700;font-size:0.9rem;color:var(--color-brown-dark);">
                        ${topPosts
                          .map(
                            (p) => `<li>${S.escapeHTML(p.title)} (${S.escapeHTML(p.platform)}) — ${Number(p.metrics.views).toLocaleString()} views</li>`
                          )
                          .join('')}
                      </ul>`
                    : `<p style="margin:0;font-size:0.86rem;font-weight:700;color:var(--color-brown-soft);">No post views entered yet — fill in Results Tracker to populate highlights.</p>`
                }
              </div>

              <div style="padding-top:10px;border-top:1.5px dashed var(--color-tan);font-size:0.78rem;font-weight:700;color:var(--color-brown-soft);">
                Generated ${new Date().toLocaleDateString()} &bull; Formats available: ${(s.postTypes || []).map((t) => t.label).join(', ')}
              </div>
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-soft" id="cancelMediaKitBtn">Close</button>
            <button type="button" class="btn btn-primary" id="printMediaKitBtn">Print / Save as PDF</button>
          </div>
        </div>
      </div>
    `;

    const close = () => { modalRoot.innerHTML = ''; };
    document.getElementById('closeMediaKitBtn').addEventListener('click', close);
    document.getElementById('cancelMediaKitBtn').addEventListener('click', close);
    document.getElementById('mediaKitBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'mediaKitBackdrop') close();
    });
    document.getElementById('printMediaKitBtn').addEventListener('click', () => {
      window.print();
    });
  }

  window.BusinessTools = {
    COLLAB_STAGES,
    CLOSED_STAGES,
    getCollabAlertLevel,
    getActiveCollabAlerts,
    renderCollabsView,
    openCollabModal,
    renderIdeasBankView,
    openIdeaModal,
    renderBrollView,
    renderBoardsView,
    renderResultsView,
    openMediaKitModal
  };
})(window, document);
