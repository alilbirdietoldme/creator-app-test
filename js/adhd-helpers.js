/* ==========================================================================
   Phase 3: ADHD Helpers
   - Focus Mode (one task, one calm timer, tiny check-off steps, park ideas)
   - Weekly Rhythm (1–3 posts/day goal, pillar rotation, gap detection,
     gentle no-guilt reshuffle)
   ========================================================================== */

(function (window, document) {
  'use strict';

  const S = window.Storage;
  const B = window.Birdie;

  function getApp() {
    return window.CreatorApp;
  }

  // Persistent timer/session object (keeps running smoothly when parking an idea!)
  const focus = {
    taskText: '',
    postId: null,
    durationSec: 15 * 60,
    remainingSec: 15 * 60,
    running: false,
    intervalId: null,
    birdieMood: 'focus',
    birdieMsg: B.Brain.getMessage('focus_ready'),
    completedOnce: false,
    chimeEnabled: true
  };

  function playGentleChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const notes = [523.25, 659.25]; // Warm gentle C5 -> E5 two-note chime
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const start = ctx.currentTime + i * 0.22;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.14, start + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.85);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.9);
      });
    } catch (_err) {
      // Browser audio blocked or unsupported — fail silently
    }
  }

  function ensureFocusData(state) {
    if (!state.focusSteps || !Array.isArray(state.focusSteps)) {
      state.focusSteps = [
        { id: S.uid('step'), text: 'Open the post notes and skim the hook', done: false },
        { id: S.uid('step'), text: 'Set your lighting and put phone on Do Not Disturb', done: false },
        { id: S.uid('step'), text: 'Do one cozy rough pass—done beats perfect!', done: false }
      ];
    }
    if (!focus.taskText) {
      const next = (state.todayTasks || []).slice(0, 3).find((t) => !t.done);
      if (next) {
        focus.taskText = next.text;
        focus.postId = next.postId || null;
      } else {
        const upcoming = (state.posts || [])
          .filter((p) => p.status !== 'Posted')
          .sort((a, b) => (a.date || '').localeCompare(b.date || ''))[0];
        if (upcoming) {
          focus.taskText = upcoming.title;
          focus.postId = upcoming.id;
        } else {
          focus.taskText = 'Pick one tiny creator task';
          focus.postId = null;
        }
      }
    }
  }

  function formatMMSS(totalSec) {
    const safe = Math.max(0, Math.floor(totalSec));
    const m = String(Math.floor(safe / 60)).padStart(2, '0');
    const s = String(safe % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function stopTimer() {
    if (focus.intervalId) {
      window.clearInterval(focus.intervalId);
      focus.intervalId = null;
    }
    focus.running = false;
  }

  function startTimerLoop() {
    stopTimer();
    focus.running = true;
    focus.completedOnce = false;
    focus.birdieMood = 'focus';
    focus.birdieMsg = B.Brain.getMessage('focus_start');

    focus.intervalId = window.setInterval(() => {
      focus.remainingSec -= 1;
      if (focus.remainingSec <= 0) {
        focus.remainingSec = 0;
        stopTimer();
        focus.completedOnce = true;
        focus.birdieMood = 'proud';
        focus.birdieMsg = B.Brain.getMessage('focus_done');
        if (focus.chimeEnabled) playGentleChime();
        getApp().toast(focus.birdieMsg, { duration: 4200 });
        if (getApp().ui.view === 'focus') {
          renderFocusView(document.getElementById('mainContent'));
        }
        return;
      }
      updateTimerDOM();
    }, 1000);
  }

  function updateTimerDOM() {
    const timeEl = document.getElementById('focusClockText');
    const ringEl = document.getElementById('focusRing');
    if (timeEl) timeEl.textContent = formatMMSS(focus.remainingSec);
    if (ringEl) {
      const pct = focus.durationSec > 0
        ? Math.round(((focus.durationSec - focus.remainingSec) / focus.durationSec) * 100)
        : 0;
      ringEl.style.setProperty('--ring-pct', `${pct}%`);
    }
  }

  function launchFocusForTask(taskText, postId) {
    focus.taskText = taskText || 'One small creative win';
    focus.postId = postId || null;
    focus.birdieMood = 'focus';
    focus.birdieMsg = B.Brain.getMessage('focus_ready');
    getApp().switchView('focus');
  }

  /* ========================================================================
     10. FOCUS MODE
     ======================================================================== */
  function renderFocusView(mount) {
    const app = getApp();
    const state = app.state;
    ensureFocusData(state);

    const pct = focus.durationSec > 0
      ? Math.round(((focus.durationSec - focus.remainingSec) / focus.durationSec) * 100)
      : 0;

    const doneCount = state.focusSteps.filter((st) => st.done).length;
    const taskOptions = [];
    (state.todayTasks || []).slice(0, 3).forEach((t) => {
      taskOptions.push({ label: `Today: ${t.text}`, text: t.text, postId: t.postId || null });
    });
    (state.posts || [])
      .filter((p) => p.status !== 'Posted')
      .slice(0, 8)
      .forEach((p) => {
        if (!taskOptions.some((o) => o.postId === p.id)) {
          taskOptions.push({ label: `Post: ${p.title}`, text: p.title, postId: p.id });
        }
      });

    mount.innerHTML = `
      <div class="focus-wrap">
        <div class="page-header" style="margin-bottom:14px;">
          <div>
            <h1 class="page-title">Focus Mode</h1>
            <p class="page-subtitle">Just one task, one calm timer, and tiny check-off steps. Everything else waits outside.</p>
          </div>
          <button type="button" class="btn btn-soft btn-sm" id="focusBackTodayBtn">&larr; Back to Today</button>
        </div>

        <section class="card focus-stage">
          <div class="focus-task-bar">
            <div style="min-width:0;flex:1;">
              <div class="focus-eyebrow">Right now, only this:</div>
              <h2 class="focus-active-task">${S.escapeHTML(focus.taskText)}</h2>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <select class="filter-select" id="focusTaskSwitcher" aria-label="Switch focused task" style="max-width:230px;">
                <option value="">Switch task...</option>
                ${taskOptions.map((o, idx) => `<option value="${idx}">${S.escapeHTML(o.label)}</option>`).join('')}
              </select>
              ${
                focus.postId && state.posts.some((p) => p.id === focus.postId)
                  ? `<button type="button" class="btn btn-blue-soft btn-sm" id="focusOpenPackBtn">Open Posting Pack</button>`
                  : ''
              }
            </div>
          </div>

          <div class="focus-center-grid">
            <!-- Timer -->
            <div class="focus-timer-col">
              <div class="focus-ring" id="focusRing" style="--ring-pct:${pct}%">
                <div class="focus-ring-inner">
                  <div class="focus-clock" id="focusClockText">${formatMMSS(focus.remainingSec)}</div>
                  <div class="focus-clock-sub">${focus.running ? 'Focusing...' : focus.completedOnce ? 'All done!' : 'Ready when you are'}</div>
                </div>
              </div>

              <div class="focus-presets">
                ${[5, 10, 15, 25]
                  .map(
                    (mins) => `
                  <button type="button" class="board-chip ${focus.durationSec === mins * 60 ? 'active' : ''}" data-preset-min="${mins}">
                    ${mins}m
                  </button>
                `
                  )
                  .join('')}
              </div>

              <div class="focus-custom-row">
                <label class="focus-custom-label" for="focusCustomMin">Custom</label>
                <input type="number" id="focusCustomMin" class="input focus-custom-input" min="1" max="180" value="${Math.round(focus.durationSec / 60)}" aria-label="Custom focus minutes" />
                <button type="button" class="btn btn-soft btn-sm" id="focusSetCustomBtn">Set</button>
                <button type="button" class="btn ${focus.chimeEnabled ? 'btn-blue-soft' : 'btn-soft'} btn-sm" id="focusChimeToggleBtn" title="Toggle soft chime when timer finishes">
                  Chime: ${focus.chimeEnabled ? 'ON' : 'OFF'}
                </button>
              </div>

              <div class="focus-timer-actions">
                <button type="button" class="btn btn-hero" id="focusToggleBtn" style="padding:12px 26px;font-size:1rem;">
                  ${focus.running ? '&#10074;&#10074; Pause' : focus.remainingSec === 0 ? 'Restart Timer' : '&#9654; Start Timer'}
                </button>
                <button type="button" class="btn btn-soft" id="focusResetBtn">Reset</button>
              </div>
            </div>

            <!-- Birdie + Distraction Parking -->
            <div class="focus-side-col">
              <div class="birdie-focus-card">
                <div class="birdie-focus-avatar">${B.getSVG(focus.birdieMood)}</div>
                <div>
                  <div style="font-weight:800;font-size:0.94rem;color:var(--color-brown-dark);">
                    &ldquo;${S.escapeHTML(focus.birdieMsg)}&rdquo;
                  </div>
                  <div class="birdie-speech-meta">${S.escapeHTML(B.Brain.getLabel())}</div>
                </div>
              </div>

              <div class="distraction-park-box">
                <h3 style="font-size:1.05rem;margin-bottom:4px;">Brain just yelled a shiny new idea?</h3>
                <p style="margin:0 0 10px;font-size:0.86rem;font-weight:600;color:var(--color-brown-mid);">
                  Don't open a new tab! Park it in Quick Capture and your timer keeps rolling right here.
                </p>
                <button type="button" class="btn btn-danger-soft" id="focusParkIdeaBtn">
                  &#10022; Park a Distracting Idea
                </button>
              </div>
            </div>
          </div>

          <!-- Small check-off steps -->
          <div class="focus-steps-section">
            <div class="section-label-row">
              <h3 class="section-heading">Small Steps</h3>
              <span class="tiny-pill">${doneCount} / ${state.focusSteps.length} checked</span>
            </div>

            <ul class="top3-list" style="margin-bottom:12px;">
              ${state.focusSteps
                .map(
                  (step) => `
                <li class="top3-item ${step.done ? 'done' : ''}">
                  <button type="button" class="top3-check" data-toggle-step="${S.escapeHTML(step.id)}" aria-label="Toggle step">
                    ${step.done ? '&#10003;' : ''}
                  </button>
                  <div class="top3-body">
                    <div class="top3-title" style="cursor:default;">${S.escapeHTML(step.text)}</div>
                  </div>
                  <button type="button" class="btn-icon" data-del-step="${S.escapeHTML(step.id)}" aria-label="Delete step" style="padding:3px 8px;">&times;</button>
                </li>
              `
                )
                .join('')}
            </ul>

            <form id="addFocusStepForm" style="display:flex;gap:8px;flex-wrap:wrap;">
              <input type="text" class="input" id="newStepInput" placeholder="Add a tiny step (e.g. Find tripod)..." style="flex:1;min-width:180px;" />
              <button type="submit" class="btn btn-blue-soft btn-sm">+ Add Step</button>
              <button type="button" class="btn btn-soft btn-sm" id="resetStepsBtn">Clear Checked</button>
            </form>
          </div>
        </section>
      </div>
    `;

    document.getElementById('focusBackTodayBtn').addEventListener('click', () => app.switchView('today'));

    const openPack = document.getElementById('focusOpenPackBtn');
    if (openPack) {
      openPack.addEventListener('click', () => app.openPostingPack(focus.postId));
    }

    document.getElementById('focusTaskSwitcher').addEventListener('change', (e) => {
      const idx = Number(e.target.value);
      const picked = taskOptions[idx];
      if (!picked) return;
      focus.taskText = picked.text;
      focus.postId = picked.postId;
      focus.birdieMood = 'focus';
      focus.birdieMsg = B.Brain.getMessage('focus_ready');
      renderFocusView(mount);
    });

    mount.querySelectorAll('[data-preset-min]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopTimer();
        const mins = Number(btn.dataset.presetMin);
        focus.durationSec = mins * 60;
        focus.remainingSec = mins * 60;
        focus.completedOnce = false;
        focus.birdieMood = 'focus';
        focus.birdieMsg = `${mins} cozy minutes queued up. Hit Start when you're ready!`;
        renderFocusView(mount);
      });
    });

    document.getElementById('focusSetCustomBtn').addEventListener('click', () => {
      const raw = Number(document.getElementById('focusCustomMin').value);
      const mins = Math.max(1, Math.min(180, Math.round(raw || 15)));
      stopTimer();
      focus.durationSec = mins * 60;
      focus.remainingSec = mins * 60;
      focus.completedOnce = false;
      focus.birdieMood = 'focus';
      focus.birdieMsg = `Custom timer set to ${mins} minute${mins === 1 ? '' : 's'}. Wings out. Let's fly!`;
      renderFocusView(mount);
    });

    document.getElementById('focusChimeToggleBtn').addEventListener('click', () => {
      focus.chimeEnabled = !focus.chimeEnabled;
      if (focus.chimeEnabled) {
        playGentleChime();
        app.toast('Soft finish chime turned ON.');
      } else {
        app.toast('Finish chime muted.');
      }
      renderFocusView(mount);
    });

    document.getElementById('focusToggleBtn').addEventListener('click', () => {
      if (focus.running) {
        stopTimer();
        focus.birdieMood = 'gentle';
        focus.birdieMsg = B.Brain.getMessage('focus_pause');
      } else {
        if (focus.remainingSec <= 0) focus.remainingSec = focus.durationSec;
        startTimerLoop();
      }
      renderFocusView(mount);
    });

    document.getElementById('focusResetBtn').addEventListener('click', () => {
      stopTimer();
      focus.remainingSec = focus.durationSec;
      focus.completedOnce = false;
      focus.birdieMood = 'focus';
      focus.birdieMsg = B.Brain.getMessage('focus_ready');
      renderFocusView(mount);
    });

    document.getElementById('focusParkIdeaBtn').addEventListener('click', () => {
      app.openQuickCapture();
    });

    mount.querySelectorAll('[data-toggle-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const step = state.focusSteps.find((s) => s.id === btn.dataset.toggleStep);
        if (!step) return;
        step.done = !step.done;
        app.save();
        if (step.done) {
          focus.birdieMood = 'proud';
          focus.birdieMsg = B.Brain.getMessage('focus_step_done');
          app.toast(focus.birdieMsg);
        }
        renderFocusView(mount);
      });
    });

    mount.querySelectorAll('[data-del-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.focusSteps = state.focusSteps.filter((s) => s.id !== btn.dataset.delStep);
        app.save();
        renderFocusView(mount);
      });
    });

    document.getElementById('addFocusStepForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const val = document.getElementById('newStepInput').value.trim();
      if (!val) return;
      state.focusSteps.push({ id: S.uid('step'), text: val, done: false });
      app.save();
      renderFocusView(mount);
    });

    document.getElementById('resetStepsBtn').addEventListener('click', () => {
      state.focusSteps = state.focusSteps.filter((s) => !s.done);
      app.save();
      renderFocusView(mount);
    });
  }

  /* ========================================================================
     11. WEEKLY RHYTHM (1–3 posts/day, pillar rotation, gaps, gentle reshuffle)
     ======================================================================== */
  function buildRhythmPlan(state) {
    const goal = Math.max(1, Math.min(3, Number(state.weeklyRhythm && state.weeklyRhythm.postsPerDay) || 1));
    const pillars = state.settings.pillars.length
      ? state.settings.pillars
      : ['Nostalgia & Rediscovery', 'AI for Everyday Life', 'Creator Growth', 'Real Life & Reinvention'];
    const todayISO = S.toISODate(new Date());

    // Posts that drifted past today without being posted
    const behindPosts = state.posts
      .filter((p) => p.status !== 'Posted' && p.date && p.date < todayISO)
      .sort((a, b) => a.date.localeCompare(b.date));

    const days = [];
    let pillarCursor = 0;
    let totalGaps = 0;
    let totalFilled = 0;

    for (let i = 0; i < 7; i++) {
      const iso = S.addDays(todayISO, i);
      const dayPosts = state.posts.filter((p) => p.date === iso);
      const slots = [];
      for (let s = 0; s < goal; s++) {
        const post = dayPosts[s] || null;
        if (post) {
          totalFilled += 1;
          slots.push({ filled: true, post, suggestedPillar: post.pillar });
        } else {
          totalGaps += 1;
          const suggested = pillars[pillarCursor % pillars.length];
          pillarCursor += 1;
          slots.push({ filled: false, post: null, suggestedPillar: suggested });
        }
      }
      // Include overflow posts beyond daily goal gracefully
      const extraPosts = dayPosts.slice(goal);
      days.push({ iso, dateObj: S.parseISODate(iso), slots, extraPosts });
    }

    return { goal, todayISO, days, behindPosts, totalGaps, totalFilled };
  }

  function gentleReshuffle(state) {
    const plan = buildRhythmPlan(state);
    if (!plan.behindPosts.length) return 0;

    // Gather open slots across the next 14 days
    const openDates = [];
    for (let i = 0; i < 14; i++) {
      const iso = S.addDays(plan.todayISO, i);
      const count = state.posts.filter((p) => p.date === iso && p.status !== 'Posted').length;
      const room = Math.max(0, plan.goal - count);
      for (let r = 0; r < room; r++) {
        openDates.push(iso);
      }
    }

    let moved = 0;
    plan.behindPosts.forEach((post) => {
      const nextDate = openDates.shift() || S.addDays(plan.todayISO, 7 + moved);
      post.date = nextDate;
      moved += 1;
    });
    S.saveState(state);
    return moved;
  }

  function renderRhythmView(mount) {
    const app = getApp();
    const state = app.state;
    const plan = buildRhythmPlan(state);

    const birdieEvent = plan.behindPosts.length
      ? 'rhythm_behind'
      : plan.totalGaps > 0
        ? 'rhythm_gaps'
        : 'rhythm_balanced';
    const birdieMood = plan.behindPosts.length ? 'gentle' : plan.totalGaps > 0 ? 'happy' : 'proud';

    const behindHTML = plan.behindPosts.length
      ? `
        <section class="rhythm-gentle-card" aria-label="Gentle reshuffle helper">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;">
            <div>
              <h3 style="font-size:1.12rem;margin-bottom:4px;">
                ${plan.behindPosts.length} post${plan.behindPosts.length === 1 ? '' : 's'} drifted past ${plan.behindPosts.length === 1 ? 'its' : 'their'} date—no big deal!
              </h3>
              <p style="margin:0;font-size:0.88rem;font-weight:600;color:var(--color-brown-mid);">
                Life happens. There are zero broken streaks or guilt timers here. Let Birdie glide them gently into your next open slots.
              </p>
            </div>
            <button type="button" class="btn btn-primary" id="gentleReshuffleBtn">
              Gentle Reshuffle (${plan.behindPosts.length})
            </button>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px;">
            ${plan.behindPosts
              .map(
                (p) => `<span class="pill-tag pill-platform">${S.escapeHTML(p.title)} (${S.escapeHTML(S.formatReadableDate(p.date))})</span>`
              )
              .join('')}
          </div>
        </section>
      `
      : '';

    mount.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Weekly Rhythm</h1>
          <p class="page-subtitle">Pick your comfortable pace (1 to 3 posts a day). We'll rotate your pillars, highlight open spots, and reshuffle gently when life gets busy.</p>
        </div>
        <div class="segmented" role="group" aria-label="Posts per day goal">
          ${[1, 2, 3]
            .map(
              (n) => `
            <button type="button" class="${plan.goal === n ? 'active' : ''}" data-rhythm-goal="${n}">
              ${n} / day
            </button>
          `
            )
            .join('')}
        </div>
      </div>

      <section class="birdie-focus-card" style="margin-bottom:16px;">
        <div class="birdie-focus-avatar">${B.getSVG(birdieMood)}</div>
        <div>
          <div style="font-weight:800;font-size:0.96rem;color:var(--color-brown-dark);">
            &ldquo;${S.escapeHTML(B.Brain.getMessage(birdieEvent))}&rdquo;
          </div>
          <div class="birdie-speech-meta">${S.escapeHTML(B.Brain.getLabel())}</div>
        </div>
      </section>

      ${behindHTML}

      <div class="rhythm-stats-line">
        <span class="pill-tag status-Scheduled">${plan.totalFilled} slot${plan.totalFilled === 1 ? '' : 's'} planned</span>
        <span class="pill-tag pill-platform">${plan.totalGaps} open gap${plan.totalGaps === 1 ? '' : 's'} this week</span>
        <span class="pill-tag pill-pillar">Goal: ${plan.goal} post${plan.goal === 1 ? '' : 's'} / day</span>
      </div>

      <div class="rhythm-grid">
        ${plan.days
          .map((day, idx) => {
            const label = idx === 0
              ? 'Today'
              : idx === 1
                ? 'Tomorrow'
                : day.dateObj.toLocaleDateString(undefined, { weekday: 'short' });
            return `
              <section class="rhythm-day-card ${idx === 0 ? 'is-today' : ''}">
                <div class="rhythm-day-head">
                  <div>
                    <div class="week-col-day">${S.escapeHTML(label)}</div>
                    <div class="week-col-date">${S.escapeHTML(day.dateObj.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))}</div>
                  </div>
                  <span class="tiny-pill">${day.slots.filter((s) => s.filled).length} / ${plan.goal}</span>
                </div>

                <div class="rhythm-slots">
                  ${day.slots
                    .map((slot) => {
                      if (slot.filled) {
                        const pt = app.getPostType(slot.post.postTypeId);
                        return `
                          <button type="button" class="rhythm-slot filled" style="border-left-color:${S.escapeHTML(pt.color)}" data-open-post="${S.escapeHTML(slot.post.id)}">
                            <div class="rhythm-slot-title">${S.escapeHTML(slot.post.title)}</div>
                            <div class="rhythm-slot-meta">${S.escapeHTML(slot.post.pillar)} &bull; ${S.escapeHTML(slot.post.status)}</div>
                          </button>
                        `;
                      }
                      return `
                        <button type="button" class="rhythm-slot gap" data-fill-date="${S.escapeHTML(day.iso)}" data-fill-pillar="${S.escapeHTML(slot.suggestedPillar)}">
                          <div class="rhythm-gap-label">Open spot &bull; Suggested pillar:</div>
                          <div class="rhythm-gap-pillar">${S.escapeHTML(slot.suggestedPillar)}</div>
                          <span class="rhythm-gap-cta">+ Plan post</span>
                        </button>
                      `;
                    })
                    .join('')}
                  ${day.extraPosts
                    .map((p) => {
                      const pt = app.getPostType(p.postTypeId);
                      return `
                        <button type="button" class="rhythm-slot filled" style="border-left-color:${S.escapeHTML(pt.color)}" data-open-post="${S.escapeHTML(p.id)}">
                          <div class="rhythm-slot-title">${S.escapeHTML(p.title)}</div>
                          <div class="rhythm-slot-meta">Bonus &bull; ${S.escapeHTML(p.pillar)}</div>
                        </button>
                      `;
                    })
                    .join('')}
                </div>
              </section>
            `;
          })
          .join('')}
      </div>
    `;

    mount.querySelectorAll('[data-rhythm-goal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.weeklyRhythm = { postsPerDay: Number(btn.dataset.rhythmGoal) };
        app.save();
        app.toast(`Weekly pace set to ${state.weeklyRhythm.postsPerDay} post${state.weeklyRhythm.postsPerDay === 1 ? '' : 's'} per day.`);
        renderRhythmView(mount);
      });
    });

    const reshuffleBtn = document.getElementById('gentleReshuffleBtn');
    if (reshuffleBtn) {
      reshuffleBtn.addEventListener('click', () => {
        const moved = gentleReshuffle(state);
        app.toast(`${B.Brain.getMessage('rhythm_reshuffled')} (${moved} moved)`);
        app.refresh();
      });
    }

    mount.querySelectorAll('[data-open-post]').forEach((btn) => {
      btn.addEventListener('click', () => app.openPostingPack(btn.dataset.openPost));
    });

    mount.querySelectorAll('[data-fill-date]').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.openPostingPack(null, btn.dataset.fillDate, btn.dataset.fillPillar);
      });
    });
  }

  window.AdhdHelpers = {
    launchFocusForTask,
    renderFocusView,
    renderRhythmView,
    buildRhythmPlan,
    gentleReshuffle
  };
})(window, document);
