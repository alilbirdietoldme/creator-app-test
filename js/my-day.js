/* ==========================================================================
   My Day: the other side of the Calendar page. Your own schedule, hour by hour.
   Items live in state.schedule, so they sync and back up with everything else.
   ========================================================================== */
(function (window) {
  'use strict';
  const HOUR = 72; // pixels per hour
  const SHORTEST = 35; // minutes a block is drawn at, so short items can still be tapped
  const COLORS = [['sky', 'Blue'], ['rose', 'Rose'], ['tan', 'Tan'], ['rust', 'Rust']];
  const REPEATS = [['', 'Just once'], ['daily', 'Every day'], ['weekdays', 'Monday to Friday'], ['weekly', 'Every week']];
  const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240];

  const S = () => window.Storage;
  const app = () => window.CreatorApp;
  const esc = (v) => S().escapeHTML(String(v == null ? '' : v));
  const list = (v) => (Array.isArray(v) ? v : []);

  const toMin = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '')); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
  const toTime = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const clock = (m) => { const h = Math.floor(m / 60) % 24; const mm = m % 60; return `${h % 12 || 12}${mm ? `:${String(mm).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`; };
  const lengthLabel = (m) => (m < 60 ? `${m} minutes` : m === 60 ? '1 hour' : `${m / 60} hours`);
  const weekday = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).getDay(); };

  /* Does this item land on this day? */
  function isOn(item, iso) {
    if (!item || !item.date || list(item.skip).includes(iso)) return false;
    if (item.date === iso) return item.repeat !== 'weekdays' || ![0, 6].includes(weekday(iso));
    if (!item.repeat || iso < item.date) return false;
    if (item.repeat === 'daily') return true;
    if (item.repeat === 'weekdays') return ![0, 6].includes(weekday(iso));
    return item.repeat === 'weekly' && weekday(iso) === weekday(item.date);
  }

  function itemsFor(schedule, iso) {
    return list(schedule).filter((x) => isOn(x, iso)).sort((a, b) => (toMin(a.time) ?? -1) - (toMin(b.time) ?? -1) || String(a.title).localeCompare(String(b.title)));
  }

  /* Reads pasted lines: "7:05 AM | What | Who | Every day | 30". Who, repeat and minutes can be left off.
     Anything it cannot read comes back in `bad`, so nothing is dropped quietly. */
  const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  function parseLines(text, day) {
    const good = [];
    const bad = [];
    String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((line) => {
      const [when = '', title = '', who = '', rep = '', len = ''] = line.split('|').map((p) => p.trim());
      const t = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i.exec(when);
      const free = !when || /^any ?time$/i.test(when);
      const r = rep.toLowerCase().replace(/^every /, '').replace(/s$/, '');
      const wd = DAYS.indexOf(r);
      const repeat = !r || r === 'once' ? '' : r === 'day' || r === 'daily' ? 'daily' : r === 'weekday' ? 'weekdays' : wd >= 0 ? 'weekly' : null;
      if (!title || (!t && !free) || (t && (+t[1] < 1 || +t[1] > 12 || +(t[2] || 0) > 59)) || repeat === null || (len && !(Number(len) > 0))) { bad.push(line); return; }
      const time = t ? toTime(((+t[1] % 12) + (/pm/i.test(t[3]) ? 12 : 0)) * 60 + +(t[2] || 0)) : '';
      const [y, m, d] = day.split('-').map(Number);
      const start = new Date(y, m - 1, d + (wd >= 0 ? (wd - weekday(day) + 7) % 7 : 0));
      const date = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
      good.push({ title, who: /^(me|)$/i.test(who) ? '' : who, time, mins: Number(len) || 60, repeat, date, color: 'sky', done: [], skip: [] });
    });
    return { good, bad };
  }

  /* Puts items that overlap side by side. */
  function layout(items) {
    const out = [];
    let group = [];
    let groupEnd = -1;
    const close = () => { const cols = Math.max(0, ...group.map((g) => g.col + 1)); group.forEach((g) => { g.cols = cols; }); group = []; };
    items.filter((x) => toMin(x.time) !== null).forEach((item) => {
      const start = toMin(item.time);
      const mins = Math.min(Number(item.mins) || 60, 1440 - start);
      const end = start + Math.max(mins, SHORTEST);
      if (start >= groupEnd) { close(); groupEnd = -1; }
      let col = 0;
      while (group.some((g) => g.col === col && g.end > start)) col += 1;
      const box = { item, start, mins, end, col, cols: 1 };
      group.push(box);
      out.push(box);
      groupEnd = Math.max(groupEnd, end);
    });
    close();
    return out;
  }

  function render(mount, switchHTML) {
    const ui = app().ui;
    const schedule = list(app().state.schedule);
    const today = S().toISODate(new Date());
    const day = ui.myDay || (ui.myDay = today);
    const all = itemsFor(schedule, day);
    const items = all.filter((x) => !x.who);
    const helpers = all.filter((x) => x.who);
    const boxes = layout(items);
    const anytime = items.filter((x) => toMin(x.time) === null);
    const now = new Date().getHours() * 60 + new Date().getMinutes();
    const from = Math.min(7, ...boxes.map((b) => Math.floor(b.start / 60)));
    const to = Math.max(21, ...boxes.map((b) => Math.min(24, Math.ceil(b.end / 60))));
    const top = (m) => ((m - from * 60) / 60) * HOUR;
    const done = (x) => list(x.done).includes(day);
    const sunday = S().addDays(day, -weekday(day));
    const date = S().parseISODate(day);

    const week = Array.from({ length: 7 }, (_v, i) => {
      const iso = S().addDays(sunday, i);
      const d = S().parseISODate(iso);
      const n = itemsFor(schedule, iso).filter((x) => !x.who).length;
      return `<button type="button" class="md-day${iso === day ? ' on' : ''}${iso === today ? ' today' : ''}" data-md-day="${iso}"${iso === day ? ' aria-current="date"' : ''} aria-label="${esc(d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))}, ${n} planned"><span>${esc(d.toLocaleDateString(undefined, { weekday: 'short' }))}</span><b>${d.getDate()}</b><i${n ? ' class="has"' : ''}></i></button>`;
    }).join('');

    const card = (x, when, style, cls) => `<div class="md-item md-${COLORS.some((c) => c[0] === x.color) ? x.color : 'sky'}${done(x) ? ' done' : ''}${cls || ''}"${style ? ` style="${style}"` : ''}>
        <label class="md-check"><input type="checkbox" data-md-done="${esc(x.id)}"${done(x) ? ' checked' : ''} aria-label="Done: ${esc(x.title)}"></label>
        <button type="button" class="md-open" data-md-edit="${esc(x.id)}"><b>${esc(x.title)}</b>${when ? `<span>${esc(when)}</span>` : ''}</button></div>`;

    const hours = Array.from({ length: to - from }, (_v, i) => `<button type="button" class="md-hour" data-md-add="${toTime((from + i) * 60)}" aria-label="Add something at ${clock((from + i) * 60)}"><span>${clock((from + i) * 60)}</span></button>`).join('');
    const blocks = boxes.map((b) => card(b.item, b.end - b.start < 50 ? clock(b.start) : `${clock(b.start)} to ${clock(b.start + b.mins)}`,
      `top:${top(b.start) + 2}px;height:${((b.end - b.start) / 60) * HOUR - 4}px;left:${(b.col / b.cols) * 100}%;width:calc(${100 / b.cols}% - 4px)`, b.end - b.start < 50 ? ' short' : '')).join('');

    mount.innerHTML = `
      <div class="page-header">
        <div>${switchHTML || ''}<h1 class="page-title">My Day</h1></div>
        <button type="button" class="btn btn-primary" id="mdNew">+ Add to my day</button>
      </div>
      <section class="md-paper" aria-label="My day">
        <div class="md-nav">
          <button type="button" class="btn-icon" id="mdPrev" aria-label="Previous day">&larr;</button>
          <h2>${esc(date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }))}</h2>
          <button type="button" class="btn-icon" id="mdNext" aria-label="Next day">&rarr;</button>
          ${day !== today ? '<button type="button" class="btn btn-soft btn-sm" id="mdToday">Today</button>' : ''}
        </div>
        <div class="md-week">${week}</div>
        ${anytime.length ? `<div class="md-any"><h3>Any time</h3>${anytime.map((x) => card(x, '')).join('')}</div>` : ''}
        ${items.length ? '' : '<p class="md-empty">Nothing planned yet. Tap an hour to add something.</p>'}
        <div class="md-grid">${hours}<div class="md-blocks">${blocks}</div>${day === today && now >= from * 60 && now < to * 60 ? `<div class="md-now" style="top:${top(now)}px" aria-hidden="true"></div>` : ''}</div>
      </section>
      ${list(schedule).some((x) => x.who) ? `<details class="md-paper md-help"${ui.myDayHelp ? ' open' : ''}><summary>What everyone else is doing (${helpers.length})</summary>
        ${helpers.length ? `<ul>${helpers.map((x) => `<li><button type="button" data-md-edit="${esc(x.id)}"><span>${toMin(x.time) === null ? 'Any time' : clock(toMin(x.time))}</span><b>${esc(x.title)}</b><em>${esc(x.who)}</em></button></li>`).join('')}</ul>` : '<p class="md-empty">Nothing on this day.</p>'}</details>` : ''}`;

    const go = (iso) => { ui.myDay = iso; app().refresh(); };
    const on = (id, fn) => { const el = mount.querySelector(id); if (el) el.addEventListener('click', fn); };
    on('#mdPrev', () => go(S().addDays(day, -1)));
    on('#mdNext', () => go(S().addDays(day, 1)));
    on('#mdToday', () => go(today));
    const help = mount.querySelector('.md-help');
    if (help) help.addEventListener('toggle', () => { ui.myDayHelp = help.open; });
    on('#mdNew', () => openForm(null, day, ''));
    mount.querySelectorAll('[data-md-day]').forEach((b) => b.addEventListener('click', () => go(b.dataset.mdDay)));
    mount.querySelectorAll('[data-md-add]').forEach((b) => b.addEventListener('click', () => openForm(null, day, b.dataset.mdAdd)));
    mount.querySelectorAll('[data-md-edit]').forEach((b) => b.addEventListener('click', () => openForm(b.dataset.mdEdit, day)));
    mount.querySelectorAll('[data-md-done]').forEach((box) => box.addEventListener('change', () => {
      const x = list(app().state.schedule).find((i) => i.id === box.dataset.mdDone);
      if (!x) return;
      const rest = list(x.done).filter((d) => d !== day);
      x.done = box.checked ? rest.concat(day).slice(-120) : rest;
      app().save();
      app().refresh();
      const again = [...document.querySelectorAll('[data-md-done]')].find((b) => b.dataset.mdDone === x.id);
      if (again) again.focus({ preventScroll: true });
    }));
  }

  function openForm(id, day, time) {
    const found = id ? list(app().state.schedule).find((i) => i.id === id) : null;
    if (id && !found) return;
    const x = found || { title: '', date: day, time: time || '', mins: 60, repeat: '', color: 'sky', who: '' };
    const root = document.getElementById('modalRoot');
    const opt = (v, label, cur) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(label)}</option>`;
    const lengths = LENGTHS.includes(Number(x.mins)) ? LENGTHS : LENGTHS.concat(Number(x.mins) || 60).sort((a, b) => a - b);
    root.innerHTML = `
      <div class="modal-backdrop" id="mdBackdrop" role="dialog" aria-modal="true" aria-labelledby="mdTitle"><div class="modal-panel modal-panel-sm">
        <form id="mdForm">
          <div class="modal-header"><h2 class="modal-title" id="mdTitle">${found ? 'Change this' : 'Add to my day'}</h2><button type="button" class="btn-icon" id="mdClose" aria-label="Close">&times;</button></div>
          <div class="modal-body md-form">
            <div class="field"><label for="mdName">What is it?</label><input class="input" id="mdName" maxlength="120" value="${esc(x.title)}" autocomplete="off" required></div>
            <div class="md-pair">
              <div class="field"><label for="mdTime">Start (blank for any time)</label><input class="input" id="mdTime" type="time" value="${esc(x.time)}"></div>
              <div class="field"><label for="mdMins">How long?</label><select class="input" id="mdMins">${lengths.map((m) => opt(m, lengthLabel(m), x.mins)).join('')}</select></div>
            </div>
            <div class="md-pair">
              ${x.repeat ? '' : `<div class="field"><label for="mdDate">Day</label><input class="input" id="mdDate" type="date" value="${esc(x.date)}" required></div>`}
              <div class="field"><label for="mdRepeat">Repeat</label><select class="input" id="mdRepeat">${REPEATS.map(([v, l]) => opt(v, l, x.repeat || '')).join('')}</select></div>
            </div>
            <div class="field"><label for="mdWho">Who's doing it? (blank if it's you)</label><input class="input" id="mdWho" maxlength="60" value="${esc(x.who)}" autocomplete="off"></div>
            <fieldset class="md-colors"><legend>Color</legend>${COLORS.map(([v, l]) => `<label class="md-${v}"><input type="radio" name="mdColor" value="${v}"${(x.color || 'sky') === v ? ' checked' : ''}><span>${l}</span></label>`).join('')}</fieldset>
            ${found ? '' : '<details class="md-many"><summary>Paste a list instead</summary><p class="md-note">One per line: time | what | who | repeat | minutes</p><textarea class="input" id="mdLines" rows="5" aria-label="List to add" placeholder="9 AM | Film | me | every day | 60"></textarea><p class="md-note" id="mdBad" role="alert"></p><button type="button" class="btn btn-soft" id="mdAddLines">Add the list</button></details>'}
            ${x.repeat ? '<p class="md-note">Saving changes this on every day it repeats.</p>' : ''}
          </div>
          <div class="modal-footer">
            ${found ? (x.repeat ? '<button type="button" class="btn btn-danger-soft" id="mdSkip">Remove this day</button><button type="button" class="btn btn-danger-soft" id="mdDelete">Remove all</button>' : '<button type="button" class="btn btn-danger-soft" id="mdDelete">Remove</button>') : ''}
            <button type="submit" class="btn btn-primary">Save</button>
          </div>
        </form></div></div>`;
    const get = (i) => document.getElementById(i);
    const close = () => { root.innerHTML = ''; };
    const finish = (msg) => { close(); app().save(); app().refresh(); app().toast(msg); };
    // Look the item up again on save: a sync may have replaced it while the form was open.
    const live = () => list(app().state.schedule).find((i) => i.id === id);
    get('mdClose').addEventListener('click', close);
    get('mdBackdrop').addEventListener('click', (e) => { if (e.target.id === 'mdBackdrop') close(); });
    get('mdBackdrop').addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    get('mdForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const title = get('mdName').value.trim();
      if (!title) { get('mdName').focus(); return; }
      const repeat = get('mdRepeat').value;
      const target = live() || { id: id || S().uid('day'), done: [], skip: [], createdAt: new Date().toISOString() };
      // Changing how often it repeats starts the new pattern on the day you are looking at.
      const start = get('mdDate') ? get('mdDate').value || day : repeat === x.repeat ? x.date : day;
      Object.assign(target, { title, time: get('mdTime').value, mins: Number(get('mdMins').value), repeat, date: start, color: root.querySelector('[name=mdColor]:checked').value, who: /^me$/i.test(get('mdWho').value.trim()) ? '' : get('mdWho').value.trim() });
      if (start !== x.date) target.skip = [];
      if (!live()) app().state.schedule = list(app().state.schedule).concat(target);
      if (!isOn(target, day) && !repeat) app().ui.myDay = start;
      finish(found ? 'Saved' : 'Added to your day');
    });
    if (get('mdAddLines')) get('mdAddLines').addEventListener('click', () => {
      const { good, bad } = parseLines(get('mdLines').value, day);
      if (bad.length || !good.length) { get('mdBad').textContent = bad.length ? `Nothing added yet. I couldn't read: ${bad.join(' / ')}` : 'Paste your list in the box first.'; return; }
      const have = list(app().state.schedule);
      const key = (i) => [i.title, i.who || '', i.time, i.repeat, i.repeat && i.repeat !== 'weekly' ? '' : i.repeat ? weekday(i.date) : i.date].join('|').toLowerCase();
      const seen = new Set(have.map(key));
      const fresh = good.filter((i) => !seen.has(key(i)) && seen.add(key(i)));
      app().state.schedule = have.concat(fresh.map((i) => ({ id: S().uid('day'), createdAt: new Date().toISOString(), ...i })));
      const same = good.length - fresh.length;
      finish(`Added ${fresh.length}${same ? `, skipped ${same} already there` : ''}`);
    });
    if (get('mdSkip')) get('mdSkip').addEventListener('click', () => { const t = live(); if (t) t.skip = list(t.skip).concat(day); finish('Removed from this day'); });
    if (get('mdDelete')) get('mdDelete').addEventListener('click', () => { app().state.schedule = list(app().state.schedule).filter((i) => i.id !== id); finish('Removed'); });
    get('mdName').focus();
  }

  window.MyDay = { render, itemsFor, layout, isOn, parseLines };
})(window);
