/* ==========================================================================
   Film today: the exact shots to get, right on Home.
   Shots come from the FILM part of a post's notes. Checkmarks stay on this device.
   ========================================================================== */
(function (window) {
  'use strict';
  const KEY = 'birdie_shots_v1';
  const LOOK_AHEAD = 2;

  /* Finds "FILM: 1) this 2) that" in the notes and hands back { tip, shots }. */
  function parse(notes) {
    const text = String(notes || '').replace(/\r/g, '');
    const m = text.match(/(?:^|\n)[ \t]*FILM(?:[ \t]*\(([^)\n]*)\))?[ \t]*:[ \t]*/);
    if (!m) return { tip: '', shots: [] };
    let body = text.slice(m.index + m[0].length);
    const end = body.search(/\n\s*\n?[A-Z][A-Z0-9 ,'’&/-]{2,}(?:\([^)\n]*\))?[^\n:a-z]{0,20}:/);
    if (end >= 0) body = body.slice(0, end);
    body = body.trim();
    const parts = body.split(/(?:^|\s)\d{1,2}\)\s+/);
    const tidy = (s) => { const t = s.replace(/\s+/g, ' ').trim(); return t && t[0].toUpperCase() + t.slice(1); };
    if (parts.length > 1) {
      const shots = parts.slice(1);
      let extra = '';
      const cut = shots[shots.length - 1].indexOf('\n');
      if (cut >= 0) { extra = shots[shots.length - 1].slice(cut); shots[shots.length - 1] = shots[shots.length - 1].slice(0, cut); }
      return { tip: [m[1], tidy(parts[0]), tidy(extra)].filter(Boolean).map((s) => s[0].toUpperCase() + s.slice(1)).join('. ').replace(/([.!?:])\.\s/g, '$1 '), shots: shots.map(tidy).filter(Boolean) };
    }
    return { tip: m[1] ? m[1][0].toUpperCase() + m[1].slice(1) : '', shots: body.split(/\n+|(?<=[.!?])\s+(?=[A-Z])/).map(tidy).filter(Boolean) };
  }

  const finished = (p) => /^(posted|published|ready)/i.test(String(p.status || '').trim());

  /* Which videos to film today: due today or in the next two days, plus any you added. */
  function pick(posts, saved, today, last) {
    const all = (posts || []).filter((p) => p && !p.deletedAt && !finished(p)).map((p) => ({ post: p, ...parse(p.notes) })).filter((x) => x.shots.length);
    const mine = saved.date === today ? saved : { add: [], skip: [] };
    const on = all.filter((x) => mine.add.includes(x.post.id) || (x.post.date >= today && x.post.date <= last && !mine.skip.includes(x.post.id)));
    const byDate = (a, b) => String(a.post.date || '9').localeCompare(String(b.post.date || '9'));
    return { on: on.sort(byDate), more: all.filter((x) => !on.includes(x)).sort(byDate) };
  }

  function load() {
    let d = {};
    try { d = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_e) { /* nothing saved */ }
    const list = (v) => (Array.isArray(v) ? v : []);
    return { date: d.date || '', add: list(d.add), skip: list(d.skip), done: list(d.done) };
  }
  const save = (d) => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (_e) { /* storage blocked */ } };
  const mark = (id, shot) => `${id}|${shot}`;

  const S = () => window.Storage;
  const esc = (v) => S().escapeHTML(String(v));

  function html(state) {
    const today = S().toISODate(new Date());
    const d = load();
    const { on, more } = pick(state.posts, d, today, S().addDays(today, LOOK_AHEAD));
    const total = on.reduce((n, x) => n + x.shots.length, 0);
    const got = on.reduce((n, x) => n + x.shots.filter((s) => d.done.includes(mark(x.post.id, s))).length, 0);
    const videos = on.map(({ post, tip, shots }) => `<div class="shots-video"><div class="shots-title"><h3>${esc(post.title)}</h3><span><button type="button" class="hub-link" data-open-post="${esc(post.id)}">Open the script</button><button type="button" class="hub-link" data-shot-skip="${esc(post.id)}">Not today</button></span></div>
      ${tip ? `<p class="shots-tip">${esc(tip)}</p>` : ''}
      <ul>${shots.map((s) => { const k = mark(post.id, s); return `<li><label><input type="checkbox" data-shot="${esc(k)}"${d.done.includes(k) ? ' checked' : ''}><span>${esc(s)}</span></label></li>`; }).join('')}</ul></div>`).join('');
    return `<section class="hub-tile shots" id="hubShots" aria-label="Film today"><div class="hub-fab hub-fab-ging" aria-hidden="true"></div><div class="hub-in">
      <div class="shots-head"><h2>Film today</h2>${total ? `<b>${got === total ? "That's a wrap!" : `${got} of ${total} shots`}</b>` : ''}</div>
      ${videos ? `<div class="shots-list">${videos}</div>` : '<p class="hub-quiet">Nothing to film today.</p>'}
      ${more.length ? `<label class="shots-more"><span>Film something else</span><select class="input" id="shotAdd"><option value="">Pick a video</option>${more.map((x) => `<option value="${esc(x.post.id)}">${esc(x.post.title)}</option>`).join('')}</select></label>` : ''}
    </div></section>`;
  }

  function bind(mount, redraw) {
    const today = S().toISODate(new Date());
    const change = (fn) => { const d = load(); if (d.date !== today) { d.date = today; d.add = []; d.skip = []; } fn(d); save(d); redraw(); };
    mount.querySelectorAll('[data-shot]').forEach((box) => box.addEventListener('change', () => {
      const k = box.dataset.shot;
      change((d) => { d.done = box.checked ? d.done.concat(k).slice(-400) : d.done.filter((x) => x !== k); });
      const again = [...mount.querySelectorAll('[data-shot]')].find((x) => x.dataset.shot === k);
      if (again) again.focus({ preventScroll: true });
    }));
    mount.querySelectorAll('[data-shot-skip]').forEach((b) => b.addEventListener('click', () => change((d) => { d.add = d.add.filter((x) => x !== b.dataset.shotSkip); d.skip.push(b.dataset.shotSkip); })));
    const add = mount.querySelector('#shotAdd');
    if (add) add.addEventListener('change', () => { if (add.value) change((d) => { d.skip = d.skip.filter((x) => x !== add.value); d.add.push(add.value); }); });
  }

  window.ShotList = { parse, pick, html, bind };
})(window);
