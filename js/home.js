/* ==========================================================================
   Home Hub + Resources + voice capture
   Home is a board of tiles. Each tile shows something real and opens that
   part of the app. Private links are only ever kept in saved app data,
   never in this file.
   ========================================================================== */

(function (window, document) {
  'use strict';

  const S = window.Storage;
  const esc = (v) => S.escapeHTML(v);
  const app = () => window.CreatorApp;
  const img = (name) => `img/${name}.webp`;

  const RESOURCE_GROUPS = ['Post', 'Make', 'Money', 'My stuff', 'Learn'];
  const STARTER_RESOURCES = [
    { name: 'TikTok Studio', url: 'https://www.tiktok.com/tiktokstudio', group: 'Post', pinned: true },
    { name: 'Pinterest', url: 'https://www.pinterest.com/', group: 'Post', pinned: true },
    { name: 'Facebook', url: 'https://www.facebook.com/', group: 'Post', pinned: false },
    { name: 'Gmail', url: 'https://mail.google.com/', group: 'My stuff', pinned: true },
    { name: 'Google Drive', url: 'https://drive.google.com/', group: 'My stuff', pinned: true },
    { name: 'Canva', url: 'https://www.canva.com/', group: 'Make', pinned: true },
    { name: 'CapCut', url: 'https://www.capcut.com/', group: 'Make', pinned: true }
  ];

  const hub = { skipped: [], lastMarked: null, showAllMissed: false, editTasks: false };

  /* ---------- Facts the tiles are built from ---------- */
  const todayISO = () => S.toISODate(new Date());
  const isPosted = (p) => String(p.status || '').trim() === 'Posted';
  const isReady = (p) => ['Ready', 'Scheduled'].includes(String(p.status || '').trim());

  function weekRange(now) {
    const d = now ? new Date(now) : new Date();
    const back = (d.getDay() + 6) % 7; // Monday first
    const start = S.addDays(d, -back);
    return { start, end: S.addDays(start, 6) };
  }

  function getFacts(state, now) {
    const today = S.toISODate(now ? new Date(now) : new Date());
    const wk = weekRange(now);
    const posts = (state.posts || []).filter((p) => p && !p.deletedAt);
    const rank = (p) => (isReady(p) ? 0 : 1);
    const todays = posts.filter((p) => p.date === today && !isPosted(p)).sort((a, b) => rank(a) - rank(b));
    const missed = posts.filter((p) => p.date && p.date < today && !isPosted(p)).sort((a, b) => b.date.localeCompare(a.date));
    const upcoming = posts.filter((p) => p.date && p.date > today && !isPosted(p)).sort((a, b) => a.date.localeCompare(b.date));
    const newest = (list) => list.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))[0] || null;
    const soonest = (list) => list.filter((p) => p.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0] || list[0] || null;
    const buckets = {
      Ideas: posts.filter((p) => !isPosted(p) && !isReady(p) && ['Idea', ''].includes(String(p.status || '').trim())),
      Ready: posts.filter(isReady),
      Posted: posts.filter(isPosted)
    };
    buckets.Drafts = posts.filter((p) => !isPosted(p) && !isReady(p) && !buckets.Ideas.includes(p));
    const closed = (window.BusinessTools && window.BusinessTools.CLOSED_STAGES) || new Set(['Done', 'Passed']);
    const deadlines = (state.collabs || [])
      .filter((c) => c && c.dueDate && !closed.has(c.stage))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const withViews = posts.filter((p) => p.metrics && p.metrics.views !== '' && p.metrics.views != null && Number.isFinite(Number(p.metrics.views)));
    const cutoff = S.addDays(today, -30);
    const best = withViews.filter((p) => (p.date || '') >= cutoff).sort((a, b) => Number(b.metrics.views) - Number(a.metrics.views))[0] || null;
    return {
      today,
      todays,
      missed,
      upcoming,
      deadlines,
      best,
      postedThisWeek: posts.filter((p) => isPosted(p) && p.date >= wk.start && p.date <= wk.end).length,
      readyToday: todays.filter(isReady).length,
      stages: [
        { key: 'Ideas', list: buckets.Ideas, sample: soonest(buckets.Ideas), art: 't1' },
        { key: 'Drafts', list: buckets.Drafts, sample: soonest(buckets.Drafts), art: 't2' },
        { key: 'Ready', list: buckets.Ready, sample: soonest(buckets.Ready), art: 't3' },
        { key: 'Posted', list: buckets.Posted, sample: newest(buckets.Posted), art: 't4' }
      ]
    };
  }

  /* One suggestion at a time. "Not this one" moves to the next. */
  function getStartQueue(state, facts) {
    const tasks = (state.todayTasks || []).slice(0, 3).filter((t) => !t.done);
    const q = [];
    const add = (post) => { if (post && !q.some((x) => x.id === post.id)) q.push({ kind: 'post', id: post.id, post }); };
    facts.todays.filter(isReady).forEach(add);
    tasks.forEach((t) => {
      const post = t.postId ? (state.posts || []).find((p) => p.id === t.postId && !isPosted(p)) : null;
      if (post) add(post);
      else q.push({ kind: 'task', id: `task:${t.id}`, task: t });
    });
    facts.todays.forEach(add);
    facts.upcoming.slice(0, 4).forEach(add);
    return q;
  }

  const ART_RULES = [
    [/\b(cat|cats|kitty|pet|pets|sleekez|fur)\b/i, 'cat'],
    [/\b(shoe|shoes|bootie|booties|slipper|slippers|boots?)\b/i, 'boot'],
    [/\b(nap|sleep|night|eve|bedtime)\b/i, 'moon'],
    [/\b(hair|mask|cream|perfume|oud|nails?|skin|beauty|unove)\b/i, 'jar'],
    [/\b(outfit|lounge|dress|wear|clothes|styling|two-piece)\b/i, 'bloom2'],
    [/\b(voice|meeting|podcast|intro|talk)\b/i, 'mic'],
    [/\b(ai|ais|robot|claude|chatgpt|agents?|prompt|prompting|app)\b/i, 'robot']
  ];
  function artFor(text) {
    const hit = ART_RULES.find(([re]) => re.test(String(text || '')));
    if (hit) return hit[1];
    const all = ['bloom2', 'bird2', 'mic'];
    let n = 0;
    String(text || '').split('').forEach((c) => { n = (n * 31 + c.charCodeAt(0)) % 997; });
    return all[n % all.length];
  }

  const shortDate = (iso) => S.parseISODate(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  function dueWords(iso, today) {
    const diff = Math.round((S.parseISODate(iso) - S.parseISODate(today)) / 86400000);
    if (diff < 0) return `was due ${shortDate(iso)}`;
    if (diff === 0) return 'due today';
    if (diff === 1) return 'due tomorrow';
    return `due ${shortDate(iso)}`;
  }

  /* ---------- Small builders ---------- */
  const pic = (name, w, h, cls) => `<img src="${img(name)}" alt="" width="${w}" height="${h}" class="${cls || ''}" />`;
  const bloom = (cls) => `<img src="${img('bloom2')}" alt="" class="hub-bloom ${cls}" />`;
  function tile(id, fabric, title, body, extra) {
    return `<section class="hub-tile" id="${id}" aria-label="${esc(title)}"><div class="hub-fab hub-fab-${fabric}" aria-hidden="true"></div>${extra || ''}<div class="hub-in"><h2>${esc(title)}</h2>${body}</div></section>`;
  }
  const row = (art, title, sub, attrs, subCls) => `<button type="button" class="hub-row" ${attrs}>${pic(art, 58, 58, 'hub-thumb')}<span><b>${esc(title)}</b><em class="${subCls || ''}">${esc(sub)}</em></span></button>`;
  const linkBtn = (label, attrs) => `<button type="button" class="hub-link" ${attrs}>${esc(label)}</button>`;

  /* ---------- Filming mode ----------
     A switch for this device only. Hides Comment Scrubber, mail, Drive and links to private Google pages. */
  const FILMING_KEY = 'birdie_filming';
  const isFilming = () => { try { return localStorage.getItem(FILMING_KEY) === '1'; } catch (_e) { return false; } };
  const isPrivateLink = (r) => /^https?:\/\/([\w-]+\.)*google\.com\//i.test(safeUrl(r && r.url));
  const onCamera = (list) => (isFilming() ? list.filter((r) => !isPrivateLink(r)) : list);
  function applyFilming() { document.body.classList.toggle('is-filming', isFilming()); }
  function setFilming(on) {
    try { localStorage.setItem(FILMING_KEY, on ? '1' : '0'); } catch (_e) { /* storage blocked */ }
    applyFilming();
    app().switchView('today');
  }

  /* ---------- Mail and Drive feeds ----------
     Shown only once a feed has been saved on this device. Kept out of the synced app data on purpose.
     localStorage.birdie_feeds_v1 = JSON.stringify({
       updatedAt: ISO time,
       mail:  [{ account: 'Brand deals', from, subject, at: ISO time, url, unread: true }],
       drive: [{ name, kind: 'Sheet', at: ISO time, url }]
     }) */
  const FEEDS_KEY = 'birdie_feeds_v1';
  const FEEDS_HIDDEN_KEY = 'birdie_feeds_hidden';
  function readFeeds() {
    try {
      const d = JSON.parse(localStorage.getItem(FEEDS_KEY) || 'null');
      if (!d) return null;
      const byTime = (a, b) => String(b.at || '').localeCompare(String(a.at || ''));
      const ok = (list) => (Array.isArray(list) ? list.filter(Boolean).sort(byTime).slice(0, 25) : []);
      return { updatedAt: d.updatedAt, mail: ok(d.mail), drive: ok(d.drive), hidden: localStorage.getItem(FEEDS_HIDDEN_KEY) === '1' };
    } catch (_e) { return null; }
  }
  function ago(iso) {
    const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (!Number.isFinite(mins)) return '';
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins} min ago`;
    if (mins < 1440) return `${Math.round(mins / 60)} hr ago`;
    return shortDate(S.toISODate(new Date(iso)));
  }
  function feedsHTML() {
    const d = readFeeds();
    if (!d || isFilming()) return '';
    const hideBtn = linkBtn(d.hidden ? 'Show' : 'Hide', `data-feeds-hide aria-label="${d.hidden ? 'Show' : 'Hide'} mail and Drive"`);
    const item = (url, inner, cls) => `<a class="hub-feed-item ${cls}" href="${esc(safeUrl(url) || 'https://mail.google.com/')}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
    const body = (list, empty, make) => `<div class="hub-feed-top"><span>${d.hidden ? 'Hidden, so you can film' : `Checked ${esc(ago(d.updatedAt))}`}</span>${hideBtn}</div>`
      + (d.hidden ? '' : `<div class="hub-feed" tabindex="0">${list.length ? list.map(make).join('') : `<p class="hub-quiet">${empty}</p>`}</div>`);
    const accounts = [...new Set(d.mail.map((m) => m.account))];
    return `<div class="hub-grid hub-grid-two">
      ${tile('hubMail', 'must', 'Mail', body(d.mail, 'No mail waiting.', (m) => item(m.url, `<span class="hub-feed-who"><b>${esc(m.from)}</b><i class="hub-acct hub-acct-${accounts.indexOf(m.account) % 2}">${esc(m.account)}</i><time>${esc(ago(m.at))}</time></span><span class="hub-feed-sub">${esc(m.subject)}</span>`, m.unread ? 'is-unread' : '')))}
      ${tile('hubDrive', 'blue', 'Drive', body(d.drive, 'Nothing changed lately.', (x) => item(x.url, `<span class="hub-feed-who"><b>${esc(x.name)}</b><time>${esc(ago(x.at))}</time></span><span class="hub-feed-sub">${esc(x.kind || 'File')}</span>`, '')))}
    </div>`;
  }

  /* ======================================================================
     HOME
     ====================================================================== */
  function render(mount) {
    const state = app().state;
    const f = getFacts(state);
    const hour = new Date().getHours();
    const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const who = String(state.settings.ownerName || '').trim();

    const queue = getStartQueue(state, f);
    let next = queue.find((q) => !hub.skipped.includes(q.id));
    if (!next && queue.length) { hub.skipped = []; next = queue[0]; }

    let start;
    if (next && next.kind === 'post') {
      const p = next.post;
      const ready = isReady(p);
      const where = p.platformRaw || (Array.isArray(p.platforms) && p.platforms.length ? p.platforms.join(', ') : p.platform) || '';
      const when = p.date === f.today ? '' : ` ${dueWords(p.date, f.today).replace('due', 'Planned for').replace('Planned for tomorrow', 'Planned for tomorrow')}.`;
      start = {
        title: p.title,
        sub: ready ? `Ready for ${where}.${when}` : `${p.status || 'Idea'} for ${where}.${when}`,
        buttons: `${ready ? '' : `<button type="button" class="hub-btn hub-btn-main" id="hubWorkBtn">Work on it</button>`}<button type="button" class="hub-btn ${ready ? 'hub-btn-main' : 'hub-btn-sky'}" id="postNowDeadlineBtn" data-post-id="${esc(p.id)}">Post now</button>`
      };
    } else if (next) {
      start = { title: next.task.text, sub: 'From your top 3', buttons: '<button type="button" class="hub-btn hub-btn-main" id="hubWorkBtn">Work on it</button>' };
    } else {
      start = { title: 'Nothing is waiting on you', sub: 'Pick an idea from the parking lot, or enjoy the quiet.', buttons: '<button type="button" class="hub-btn hub-btn-main" data-go="calendar">Plan a post</button>' };
    }

    const missedShown = hub.showAllMissed ? f.missed : f.missed.slice(0, 2);
    const undo = hub.lastMarked && (state.posts || []).some((p) => p.id === hub.lastMarked.id)
      ? `<div class="hub-undo" role="status"><span>${esc(hub.lastMarked.word)}: ${esc(hub.lastMarked.title)}</span>${linkBtn('Undo', 'id="hubUndoBtn"')}</div>` : '';
    const missedBody = `${undo}${f.missed.length
      ? missedShown.map((p) => `<div class="hub-missed"><button type="button" class="hub-missed-name" data-open-post="${esc(p.id)}"><b>${esc(p.title)}</b><em>${esc(shortDate(p.date))}</em></button><div class="hub-missed-btns"><button type="button" class="hub-btn hub-btn-deep hub-btn-sm" data-went-out="${esc(p.id)}">It went out</button><button type="button" class="hub-btn hub-btn-sm" data-move-today="${esc(p.id)}">Move to today</button></div></div>`).join('')
        + (f.missed.length > 2 ? linkBtn(hub.showAllMissed ? 'Show fewer' : `See ${f.missed.length - 2} more`, 'id="hubMoreMissed"') : '')
      : '<p class="hub-quiet">All caught up. Nothing slipped by.</p>'}`;

    const todayBody = f.todays.length
      ? f.todays.slice(0, 5).map((p) => row(artFor(p.title), p.title, p.status || 'Idea', `data-open-post="${esc(p.id)}"`)).join('') + (f.todays.length > 5 ? linkBtn(`See ${f.todays.length - 5} more`, 'data-go="calendar"') : '')
      : `<p class="hub-quiet">Nothing left for today.</p>${f.upcoming[0] ? row(artFor(f.upcoming[0].title), f.upcoming[0].title, `Next up, ${shortDate(f.upcoming[0].date)}`, `data-open-post="${esc(f.upcoming[0].id)}"`) : ''}`;

    const dueBody = f.deadlines.length
      ? f.deadlines.slice(0, 3).map((c) => row(artFor(`${c.brand} ${c.product}`), `${c.brand}, ${dueWords(c.dueDate, f.today)}`, c.stage || '', `data-open-collab="${esc(c.id)}"`, c.dueDate <= S.addDays(f.today, 1) ? 'is-soon' : '')).join('') + (f.deadlines.length > 3 ? linkBtn(`See ${f.deadlines.length - 3} more`, 'data-go="collabs"') : '')
      : `<p class="hub-quiet">No brand deadlines coming up.</p>${linkBtn('Add a brand collab', 'data-go="collabs"')}`;

    const tapes = f.stages.map((s) => `<button type="button" class="hub-tape" data-stage="${s.key}"><span class="hub-tape-pic">${pic(s.art, 278, 177)}<span class="hub-tape-label" aria-hidden="true">${s.key}</span></span><b>${s.list.length} ${s.key.toLowerCase().replace(/s$/, s.list.length === 1 ? '' : 's')}</b><em>${esc(s.sample ? s.sample.title : '')}</em></button>`).join('');

    const ideas = state.ideas || [];
    const lotBody = `<div class="hub-lot"><div>${ideas.slice(0, 2).map((i) => `<button type="button" class="hub-idea" data-open-idea="${esc(i.id)}">${esc(i.title || i.text || i.hook)}</button>`).join('') || '<p class="hub-quiet">Got an idea that isn\'t for right now? Park it here.</p>'}</div>${pic('beetle', 168, 112, 'hub-lot-car')}</div>
      <div class="hub-chips hub-lot-btns">${canTalk() ? `<button type="button" class="hub-btn hub-btn-deep" id="hubTalkBtn">${pic('miccut', 30, 40)}<span>Say an idea</span></button>` : ''}<button type="button" class="hub-btn" id="hubTypeBtn">${pic('typewriter', 48, 40)}<span>Type it</span></button>${ideas.length > 2 ? linkBtn(`See all ${ideas.length}`, 'data-go="ideas"') : ''}</div>`;

    const saved = (state.resources || []).filter((r) => r.pinned);
    const shown = onCamera((state.resources || []).length ? saved : STARTER_RESOURCES.filter((r) => r.pinned));
    const resBody = `<div class="hub-chips">${shown.slice(0, 8).map((r) => `<a class="hub-btn" href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener noreferrer">${esc(r.name)}</a>`).join('')}${linkBtn('See all', 'data-go="resources"')}</div>`;

    const tasks = (state.todayTasks || []).slice(0, 3);

    mount.innerHTML = `
      <div class="hub">
        <div id="sheetBannerSlot"></div>
        <section class="hub-start" aria-label="Start here">
          ${bloom('b1')}${bloom('b2')}${bloom('b3')}${bloom('b4')}
          <div class="hub-start-paper">
            <div class="hub-hello">
              <h1>${esc(greet)}${who ? `, ${esc(who)}` : ''}. Here's your week.</h1>
              <div class="hub-counts"><span><b>${f.postedThisWeek}</b> posted</span><span><b>${f.readyToday}</b> ready today</span><span><b>${ideas.length}</b> parked</span></div>
            </div>
            <div class="hub-next">
              <button type="button" class="hub-lark" id="hubLarkBtn" aria-label="Ask Lark for help">${pic('larkyay', 170, 181)}<span class="hub-lark-tag">Ask Lark</span></button>
              <div class="hub-next-words"><div class="hub-script">Start here</div><h2>${esc(start.title)}</h2><p>${esc(start.sub)}</p></div>
              <div class="hub-next-btns">${start.buttons}${queue.length > 1 ? '<button type="button" class="hub-btn hub-btn-ghost" id="hubSkipBtn">Not this one</button>' : ''}</div>
            </div>
          </div>
        </section>
        ${window.ShotList ? window.ShotList.html(state) : ''}
        <div class="hub-grid">
          ${tile('hubToday', 'blue', 'Today', todayBody)}
          ${tile('hubMissed', 'ging', 'Did it go out?', missedBody, f.missed.length ? pic('larkhm', 76, 108, 'hub-peek') : '')}
          ${tile('hubDeadlines', 'must', 'Brand deadlines', dueBody, bloom('b5'))}
        </div>
        ${feedsHTML()}
        ${tile('hubStages', 'paper', 'Where your videos are', `<div class="hub-tapes">${tapes}</div>`)}
        <div class="hub-grid">
          ${tile('hubLot', 'must', 'Parking lot', lotBody)}
          ${tile('hubResources', 'blue', 'Resources', resBody, bloom('b6'))}
          ${tile('hubTools', 'ging', 'Tools', `<div class="hub-chips"><button type="button" class="hub-btn" id="editVideoTodayBtn">Edit a video</button><button type="button" class="hub-btn" data-go="quickcut">Quick Cut</button><button type="button" class="hub-btn" data-go="cgu">CGU games</button><button type="button" class="hub-btn" id="hubOpeningBtn">Play my opening</button><button type="button" class="hub-btn" data-go="broll">B-roll</button><button type="button" class="hub-btn" data-go="scrubber">Comment scrubber</button><button type="button" class="hub-btn" data-go="focus">Focus mode</button><button type="button" class="hub-btn${isFilming() ? ' hub-btn-deep' : ''}" id="hubFilmBtn" aria-pressed="${isFilming()}">${isFilming() ? 'Done filming' : 'Filming mode'}</button></div>`, pic('bird2', 104, 89, 'hub-bird'))}
        </div>
        <div class="hub-grid hub-grid-two">
          ${tile('hubTop3', 'blue', 'Top 3', `${hub.editTasks || !tasks.length ? `
            <form id="editTop3Form">${[0, 1, 2].map((i) => `<input type="text" class="input" name="task_${i}" aria-label="Top task ${i + 1}" placeholder="Small win ${i + 1}" value="${tasks[i] ? esc(tasks[i].text) : ''}" />`).join('')}<button type="submit" class="hub-btn hub-btn-deep">Save my top 3</button></form>`
            : `<ul class="hub-tasks">${tasks.map((t) => `<li><label><input type="checkbox" data-task="${esc(t.id)}" ${t.done ? 'checked' : ''} /> <span>${esc(t.text)}</span></label></li>`).join('')}</ul>${linkBtn('Change these', 'id="hubEditTasks"')}`}`)}
          ${tile('hubResults', 'must', 'Results', f.best
            ? `<p class="hub-quiet">Your best post in the last 30 days</p><button type="button" class="hub-row" data-open-post="${esc(f.best.id)}">${pic(artFor(f.best.title), 58, 58, 'hub-thumb')}<span><b>${esc(f.best.title)}</b><em>${Number(f.best.metrics.views).toLocaleString()} views</em></span></button>${linkBtn('See all results', 'data-go="results"')}`
            : `<p class="hub-quiet">Add the views from a post or two, and your best one shows up here.</p>${linkBtn('Add my numbers', 'data-go="results"')}`)}
        </div>
      </div>`;

    bindHome(mount, { state, next });
    const checker = app().sheetChecker;
    if (checker) {
      if (!checker.isUserTypingOrModalOpen()) checker.renderSheetBannerSlot();
      else if (app().ui.pendingSheetPlan) app().ui.sheetBannerDeferred = true;
    }
  }

  function changePost(mount, id, word, change) {
    const post = app().state.posts.find((p) => p.id === id);
    if (!post) return;
    hub.lastMarked = { id, word, title: post.title, before: { status: post.status, date: post.date } };
    change(post);
    app().save();
    render(mount);
  }

  function bindHome(mount, ctx) {
    const { state, next } = ctx;
    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    const each = (sel, fn) => mount.querySelectorAll(sel).forEach((el) => el.addEventListener('click', () => fn(el)));

    if (window.ShotList) window.ShotList.bind(mount, () => render(mount));
    each('[data-go]', (el) => { if (el.dataset.go === 'calendar') app().ui.calMode = 'content'; app().switchView(el.dataset.go); });
    on('hubFilmBtn', () => setFilming(!isFilming()));
    each('[data-feeds-hide]', () => {
      const hidden = localStorage.getItem(FEEDS_HIDDEN_KEY) === '1';
      try { localStorage.setItem(FEEDS_HIDDEN_KEY, hidden ? '0' : '1'); } catch (_e) { /* storage full or blocked */ }
      render(mount);
    });
    each('[data-open-post]', (el) => app().openPostingPack(el.dataset.openPost));
    each('[data-open-collab]', (el) => window.BusinessTools && window.BusinessTools.openCollabModal(el.dataset.openCollab));
    each('[data-open-idea]', (el) => window.BusinessTools && window.BusinessTools.openIdeaModal(el.dataset.openIdea));
    each('[data-stage]', (el) => app().openStage(el.dataset.stage));
    each('[data-went-out]', (el) => changePost(mount, el.dataset.wentOut, 'Marked posted', (p) => { p.status = 'Posted'; }));
    each('[data-move-today]', (el) => changePost(mount, el.dataset.moveToday, 'Moved to today', (p) => { p.date = todayISO(); }));

    on('hubUndoBtn', () => {
      const last = hub.lastMarked;
      const post = last && state.posts.find((p) => p.id === last.id);
      if (post) { Object.assign(post, last.before); app().save(); }
      hub.lastMarked = null;
      render(mount);
    });
    on('hubMoreMissed', () => { hub.showAllMissed = !hub.showAllMissed; render(mount); });
    on('hubSkipBtn', () => { if (next) hub.skipped.push(next.id); render(mount); });
    on('hubWorkBtn', () => {
      if (!next || !window.AdhdHelpers) return;
      if (next.kind === 'post') window.AdhdHelpers.launchFocusForTask(next.post.title, next.post.id);
      else window.AdhdHelpers.launchFocusForTask(next.task.text, null);
    });
    on('postNowDeadlineBtn', () => app().openPostingPack(next.post.id, null, null, { mode: 'post-now' }));
    on('hubLarkBtn', () => app().openBirdieChat());
    on('editVideoTodayBtn', () => app().openEditVideo());
    on('hubOpeningBtn', () => window.LarkOpening.play());
    on('hubTypeBtn', () => app().openQuickCapture());
    on('hubTalkBtn', () => app().openQuickCapture({ talk: true }));
    on('hubEditTasks', () => { hub.editTasks = true; render(mount); });

    mount.querySelectorAll('[data-task]').forEach((box) => box.addEventListener('change', () => {
      const t = state.todayTasks.find((x) => x.id === box.dataset.task);
      if (t) { t.done = box.checked; app().save(); render(mount); }
    }));
    const form = document.getElementById('editTop3Form');
    if (form) form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const updated = [];
      for (let i = 0; i < 3; i += 1) {
        const val = String(fd.get(`task_${i}`) || '').trim();
        if (!val) continue;
        const prev = state.todayTasks[i];
        const same = prev && prev.text === val;
        updated.push({ id: prev ? prev.id : S.uid('task'), isSample: same ? prev.isSample : false, text: val, postId: same ? prev.postId : null, done: same ? prev.done : false });
      }
      state.todayTasks = updated;
      hub.editTasks = false;
      app().save();
      render(mount);
    });
  }

  /* ======================================================================
     RESOURCES
     ====================================================================== */
  function safeUrl(raw) {
    let s = String(raw || '').trim();
    if (!s) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
    try {
      const u = new URL(s);
      return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u.href : '';
    } catch (_e) { return ''; }
  }

  /* One link per line: Name | link | group. A * at the start pins it to Home. */
  function parseResourceLines(text) {
    const good = [];
    const bad = [];
    String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).forEach((line) => {
      const pinned = line.startsWith('*');
      const parts = line.replace(/^\*\s*/, '').split('|').map((x) => x.trim());
      const urlAt = parts.findIndex((x) => /^https?:\/\//i.test(x) || /^[\w-]+(\.[\w-]+)+(\/|$)/.test(x));
      const url = urlAt > -1 ? safeUrl(parts[urlAt]) : '';
      if (!url) { bad.push(line); return; }
      const rest = parts.filter((_, i) => i !== urlAt);
      const group = RESOURCE_GROUPS.find((g) => g.toLowerCase() === String(rest[1] || '').toLowerCase()) || 'My stuff';
      good.push({ name: rest[0] || new URL(url).hostname.replace(/^www\./, ''), url, group, pinned });
    });
    return { good, bad };
  }

  function addResources(list) {
    const state = app().state;
    state.resources = state.resources || [];
    let added = 0;
    list.forEach((r) => {
      if (state.resources.some((x) => x.url === r.url)) return;
      state.resources.push({ id: S.uid('res'), name: r.name, url: r.url, group: r.group, pinned: Boolean(r.pinned) });
      added += 1;
    });
    if (added) app().save();
    return added;
  }

  const rUI = { editing: null, bulk: false, gone: null };

  function renderResources(mount) {
    const state = app().state;
    renderQuickRow();
    const list = state.resources || [];
    const cur = rUI.editing ? list.find((r) => r.id === rUI.editing) : null;
    mount.innerHTML = `
      <div class="hub hub-resources">
        <section class="hub-tile"><div class="hub-fab hub-fab-paper" aria-hidden="true"></div>${bloom('b6')}<div class="hub-in">
          <h1 class="hub-page-title">Resources</h1>
          <p class="hub-quiet">All your links in one place. Pinned ones show on Home.</p>
          ${rUI.gone ? `<div class="hub-undo" role="status"><span>Removed ${esc(rUI.gone.name)}</span>${linkBtn('Undo', 'id="resUndo"')}</div>` : ''}
          <form id="resForm" class="hub-res-form">
            <label>Name<input class="input" name="name" required value="${cur ? esc(cur.name) : ''}" /></label>
            <label>Link<input class="input" name="url" required inputmode="url" aria-describedby="resErr" value="${cur ? esc(cur.url) : ''}" /></label>
            <label>Group<select class="input" name="group">${RESOURCE_GROUPS.map((g) => `<option ${cur && cur.group === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></label>
            <label class="hub-check"><input type="checkbox" name="pinned" ${!cur || cur.pinned ? 'checked' : ''} /> Pin to Home</label>
            <div class="hub-chips"><button type="submit" class="hub-btn hub-btn-deep">${cur ? 'Save changes' : 'Add link'}</button>${cur ? linkBtn('Cancel', 'id="resCancel"') : linkBtn(rUI.bulk ? 'Close the list box' : 'Paste a whole list', 'id="resBulkToggle"')}</div>
            <p id="resErr" class="hub-err" aria-live="polite"></p>
          </form>
          ${rUI.bulk && !cur ? `<form id="resBulk" class="hub-res-bulk"><label>One per line, like: Canva | canva.com | Make<textarea class="input" name="lines" rows="6" placeholder="* Creator HQ | https://your-link-here.com | My stuff"></textarea></label><p class="hub-quiet">Put a * in front to pin it to Home. Groups are ${RESOURCE_GROUPS.join(', ')}.</p><button type="submit" class="hub-btn hub-btn-deep">Add them all</button></form>` : ''}
          ${!list.length ? `<div class="hub-chips"><button type="button" class="hub-btn" id="resStarter">Start me off with ${STARTER_RESOURCES.length} common ones</button></div>` : ''}
        </div></section>
        <div class="hub-grid">
          ${RESOURCE_GROUPS.map((g, i) => ({ g, items: onCamera(list).filter((r) => (r.group || 'My stuff') === g), fab: ['blue', 'ging', 'must', 'paper', 'blue'][i] })).filter((x) => x.items.length).map((x) => tile(`res-${x.g.replace(/\s/g, '')}`, x.fab, x.g, x.items.map((r) => `
            <div class="hub-res"><a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener noreferrer">${esc(r.name)}</a><div>
              <button type="button" class="hub-link" data-pin="${esc(r.id)}" aria-pressed="${r.pinned ? 'true' : 'false'}" aria-label="${r.pinned ? 'Unpin' : 'Pin'} ${esc(r.name)}">${r.pinned ? 'Unpin' : 'Pin'}</button>
              <button type="button" class="hub-link" data-edit="${esc(r.id)}" aria-label="Edit ${esc(r.name)}">Edit</button>
              <button type="button" class="hub-link" data-del="${esc(r.id)}" aria-label="Remove ${esc(r.name)}">Remove</button></div></div>`).join(''))).join('')}
        </div>
      </div>`;

    const again = () => renderResources(mount);
    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    document.getElementById('resForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const url = safeUrl(fd.get('url'));
      const err = document.getElementById('resErr');
      if (!url) { err.textContent = 'That link doesn\'t look right. It should look like canva.com.'; return; }
      const data = { name: String(fd.get('name')).trim(), url, group: String(fd.get('group')), pinned: Boolean(fd.get('pinned')) };
      if (cur) { Object.assign(cur, data); app().save(); rUI.editing = null; again(); return; }
      if (!addResources([data])) { err.textContent = 'You already saved that link.'; return; }
      again();
    });
    const bulk = document.getElementById('resBulk');
    if (bulk) bulk.addEventListener('submit', (e) => {
      e.preventDefault();
      const { good, bad } = parseResourceLines(new FormData(bulk).get('lines'));
      const n = addResources(good);
      if (!bad.length) rUI.bulk = false;
      again();
      app().toast(`${n} link${n === 1 ? '' : 's'} added.`);
      if (bad.length) {
        const box = document.querySelector('#resBulk textarea');
        if (box) box.value = bad.join('\n');
        document.getElementById('resErr').textContent = 'The lines left in the box need a link.';
      }
    });
    on('resBulkToggle', () => { rUI.bulk = !rUI.bulk; again(); });
    on('resCancel', () => { rUI.editing = null; again(); });
    on('resStarter', () => { addResources(STARTER_RESOURCES); again(); });
    on('resUndo', () => { state.resources.push(rUI.gone); rUI.gone = null; app().save(); again(); });
    mount.querySelectorAll('[data-pin]').forEach((b) => b.addEventListener('click', () => { const r = list.find((x) => x.id === b.dataset.pin); if (r) { r.pinned = !r.pinned; app().save(); again(); } }));
    mount.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => { rUI.editing = b.dataset.edit; again(); document.querySelector('#resForm [name=name]').focus(); }));
    mount.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => { const r = list.find((x) => x.id === b.dataset.del); if (r) { rUI.gone = r; state.resources = list.filter((x) => x !== r); app().save(); again(); } }));
  }

  /* ---------- Talk instead of type (uses the browser's own speech tool) ---------- */
  const Rec = () => window.SpeechRecognition || window.webkitSpeechRecognition;
  function canTalk() { return Boolean(Rec()); }
  function listenInto(input, onState) {
    const R = Rec();
    if (!R) return null;
    const rec = new R();
    rec.lang = navigator.language || 'en-US';
    rec.interimResults = true;
    rec.continuous = false;
    const before = input.value ? `${input.value.trim()} ` : '';
    rec.onresult = (e) => { input.value = before + Array.from(e.results).map((r) => r[0].transcript).join('').trim(); };
    rec.onerror = (e) => onState(e.error === 'not-allowed' ? 'blocked' : 'error');
    rec.onend = () => onState('done');
    try { rec.start(); onState('listening'); } catch (_e) { onState('error'); }
    return rec;
  }

  /* Shortcuts row: Ask Lark plus every pinned link, in group order */
  function renderQuickRow() {
    const row = document.getElementById('quickRow');
    if (!row) return;
    const saved = app().state.resources || [];
    const list = onCamera(saved.length ? saved : STARTER_RESOURCES).filter((r) => r.pinned && safeUrl(r.url));
    const at = (r) => { const i = RESOURCE_GROUPS.indexOf(r.group); return i < 0 ? 99 : i; };
    const html = `<button type="button" class="quick-lark" id="quickLarkBtn">${pic('larkyay', 30, 32)}<span>Ask Lark</span></button>`
      + list.slice().sort((a, b) => at(a) - at(b)).map((r) => `<a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener noreferrer">${esc(r.name)}</a>`).join('');
    if (row.dataset.now === html) return;
    row.dataset.now = html;
    row.innerHTML = html;
    document.getElementById('quickLarkBtn').addEventListener('click', () => app().openBirdieChat());
  }

  window.HomeHub = { render, renderQuickRow, isFilming, applyFilming, setFilming, renderResources, getFacts, getStartQueue, parseResourceLines, safeUrl, artFor, canTalk, listenInto, RESOURCE_GROUPS };
})(window, document);
