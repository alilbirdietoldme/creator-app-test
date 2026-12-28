/* My Board: a corkboard for posters, photos, sticky notes and stickers.
   Everything lives in state.boards with kind "cork", so it syncs like the Inspo pins.
   Pictures go to private cloud storage; if that is not available, a small copy is kept in the app. */
(function (window) {
  'use strict';
  const S = window.Storage;
  const app = () => window.CreatorApp;
  const BW = 1200;
  const BG_ID = 'cork_background';
  const BACKS = [['cork', 'Cork'], ['floral', 'Blue floral'], ['ging', 'Pink fabric'], ['wood', 'Painted wood']];
  const COLORS = ['yellow', 'pink', 'blue', 'cream', 'coral'];
  const TILTS = [-6, -3, 0, 3, 6];
  const STICKERS = ['larkyay', 'larkhm', 'b-pink', 'b-aqua', 'b-coral', 'b-must', 'b-cream', 'bird2', 'bloom2', 'typewriter', 'miccut'];
  const ui = { selected: null, editing: null, dragging: false, stale: false, whole: false, stickers: false, undo: null, undoTimer: 0 };
  const urls = new Map();

  const all = () => app().state.boards.filter((p) => p && p.kind === 'cork');
  const pieces = () => all().filter((p) => p.type !== 'background');
  const find = (id) => app().state.boards.find((p) => p.id === id);
  const topZ = () => pieces().reduce((m, p) => Math.max(m, Number(p.z) || 0), 0);
  const back = () => { const b = find(BG_ID); return b && BACKS.some((x) => x[0] === b.art) ? b.art : 'cork'; };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const LIMITS = { note: [130, 420], photo: [110, 560], poster: [140, 760], sticker: [50, 420] };
  const NAMES = { note: 'Sticky note', photo: 'Photo', poster: 'Poster', sticker: 'Sticker' };
  const safeImg = (v) => (/^(https:\/\/|data:image\/(png|jpe?g|webp|gif);base64,)/i.test(String(v || '')) ? v : '');
  const mount = () => document.getElementById('mainContent');
  const showing = () => Boolean(document.getElementById('corkStage'));

  /* ---------- Adding things ---------- */
  function openSpot(w, h) {
    // Try spots in the part of the board you can see, and use the emptiest one.
    const view = document.getElementById('corkView');
    const k = scale();
    const left = view ? view.scrollLeft / k : 0;
    const wide = view ? Math.min(BW, view.clientWidth / k) : BW;
    const top = view ? Math.max(0, -view.getBoundingClientRect().top / k) : 0;
    let best = null;
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 6; col += 1) {
        const x = clamp(left + 24 + col * Math.max(40, (wide - w - 48) / 5), 10, BW - w - 10);
        const y = top + 34 + row * 130;
        const hit = pieces().reduce((sum, p) => {
          const ph = num(p.h, 180);
          const ox = Math.max(0, Math.min(x + w, p.x + p.w) - Math.max(x, p.x));
          const oy = Math.max(0, Math.min(y + h, p.y + ph) - Math.max(y, p.y));
          return sum + ox * oy;
        }, 0);
        if (!best || hit < best.hit) best = { x, y, hit };
      }
    }
    return best;
  }

  function add(type, w, h, more) {
    const spot = more && more.at ? more.at : openSpot(w, h);
    const item = Object.assign({
      id: S.uid('cork'), kind: 'cork', board: 'My Board', type,
      x: Math.round(clamp(spot.x, 0, BW - w)), y: Math.round(Math.max(0, spot.y)), w, h,
      tilt: TILTS[1 + (pieces().length % 3)], z: topZ() + 1, title: NAMES[type], createdAt: new Date().toISOString()
    }, more || {});
    delete item.at;
    app().state.boards.push(item);
    ui.selected = item.id;
    return item;
  }

  function addNote(text, at) {
    const item = add('note', 210, 200, { text: text || '', color: COLORS[pieces().filter((p) => p.type === 'note').length % 3], at });
    app().save();
    if (!text) ui.editing = item.id;
    render(mount());
  }

  function shrink(file, max, quality) {
    return new Promise((resolve, reject) => {
      const src = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * k));
        c.height = Math.max(1, Math.round(img.naturalHeight * k));
        const g = c.getContext('2d');
        g.fillStyle = '#fff';
        g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(src);
        resolve({ canvas: c, ratio: c.height / c.width, quality });
      };
      img.onerror = () => { URL.revokeObjectURL(src); reject(new Error('unreadable')); };
      img.src = src;
    });
  }

  async function addPictures(files, type, at) {
    const pics = Array.from(files || []).filter((f) => f && /^image\//.test(f.type));
    if (!pics.length) { app().toast('That is not a picture I can pin. Try a JPG or PNG.', { warn: true }); return; }
    app().toast(pics.length > 1 ? `Pinning ${pics.length} pictures...` : 'Pinning it up...');
    let small = 0;
    for (let i = 0; i < pics.length; i += 1) {
      try {
        const id = S.uid('cork');
        const big = await shrink(pics[i], 2400, 0.86);
        const kind = type || (big.ratio > 1.25 ? 'poster' : 'photo');
        const w = kind === 'poster' ? 270 : 230;
        const more = { id, at: at ? { x: at.x + i * 40, y: at.y + i * 40 } : null };
        const signedIn = window.CloudSync && window.CloudSync.isSignedIn && window.CloudSync.isSignedIn();
        let saved = null;
        if (signedIn && navigator.onLine) {
          try {
            const blob = await new Promise((r) => big.canvas.toBlob(r, 'image/jpeg', big.quality));
            saved = await window.CloudSync.uploadMediaFile(id, new File([blob], 'picture.jpg', { type: 'image/jpeg' }));
            urls.set(saved.storagePath, { url: URL.createObjectURL(blob), until: Infinity });
          } catch (_e) { saved = null; }
        }
        if (saved) more.storagePath = saved.storagePath;
        else {
          const mini = await shrink(pics[i], 560, 0.72);
          more.image = mini.canvas.toDataURL('image/jpeg', mini.quality);
          small += 1;
        }
        more.ratio = Math.round(big.ratio * 1000) / 1000;
        add(kind, w, Math.round(w * big.ratio), more);
        if (!app().save()) app().state.boards = app().state.boards.filter((p) => p.id !== id);
      } catch (_e) {
        app().toast(`I could not open ${pics[i].name || 'that picture'}. Try a JPG or PNG.`, { warn: true, duration: 5000 });
      }
    }
    if (small) app().toast('Pinned! The cloud was not available, so I kept a smaller copy.', { duration: 5000 });
    if (showing()) render(mount());
  }

  async function pictureUrl(item) {
    if (!item.storagePath) return safeImg(item.image);
    const hit = urls.get(item.storagePath);
    if (hit && hit.until > Date.now()) return hit.url;
    const url = await window.CloudSync.getSignedMediaUrl(item.storagePath, 3600);
    urls.set(item.storagePath, { url, until: Date.now() + 50 * 60000 });
    return url;
  }

  /* ---------- Taking things down ---------- */
  function clearFile(item) {
    if (item.storagePath && window.CloudSync) window.CloudSync.deleteMediaFile(item.storagePath).catch(() => {});
  }
  function finishUndo() {
    window.clearTimeout(ui.undoTimer);
    if (ui.undo) clearFile(ui.undo);
    ui.undo = null;
  }
  function takeDown(id) {
    const item = find(id);
    if (!item) return;
    finishUndo();
    app().state.boards = app().state.boards.filter((p) => p.id !== id);
    app().save();
    ui.undo = item;
    ui.selected = null;
    ui.editing = null;
    ui.undoTimer = window.setTimeout(() => { finishUndo(); if (showing()) drawBar(); }, 12000);
    render(mount());
  }
  function putBack() {
    if (!ui.undo) return;
    window.clearTimeout(ui.undoTimer);
    const item = Object.assign({}, ui.undo, { updatedAt: new Date(Date.now() + 1).toISOString() });
    ui.undo = null;
    app().state.boards.push(item);
    ui.selected = item.id;
    app().save();
    render(mount());
  }

  /* ---------- Look closer: one picture, full screen, with zoom ---------- */
  async function lookCloser(item) {
    let url = '';
    try { url = await pictureUrl(item); } catch (_e) { url = ''; }
    if (!url) { app().toast('That picture needs the internet and your cloud sign-in.', { warn: true }); return; }
    const root = document.getElementById('modalRoot');
    const cameFrom = item.id;
    root.innerHTML = `
      <div class="cork-look" role="dialog" aria-modal="true" aria-label="Look closer">
        <div class="cork-look-bar">
          <button type="button" class="btn btn-soft" data-look="out" aria-label="Zoom out">&minus;</button>
          <button type="button" class="btn btn-soft" data-look="fit">Fit</button>
          <button type="button" class="btn btn-soft" data-look="in" aria-label="Zoom in">+</button>
          <button type="button" class="btn btn-primary" data-look="close">Close</button>
        </div>
        <div class="cork-look-view" id="corkLookView" tabindex="0"><img id="corkLookImg" alt="" draggable="false"></div>
      </div>`;
    const box = root.querySelector('.cork-look');
    const view = document.getElementById('corkLookView');
    const img = document.getElementById('corkLookImg');
    img.alt = item.text || NAMES[item.type];
    let zoom = 1;
    const fitWidth = () => {
      const ratio = img.naturalWidth ? img.naturalHeight / img.naturalWidth : 1;
      return Math.max(60, Math.min(view.clientWidth - 24, (view.clientHeight - 24) / ratio));
    };
    // Keeps the spot under (cx, cy) still while the picture grows or shrinks.
    const setZoom = (next, cx, cy) => {
      const r = view.getBoundingClientRect();
      const px = cx === undefined ? r.width / 2 : cx - r.left;
      const py = cy === undefined ? r.height / 2 : cy - r.top;
      const before = img.getBoundingClientRect();
      const fx = (r.left + px - before.left) / (before.width || 1);
      const fy = (r.top + py - before.top) / (before.height || 1);
      zoom = clamp(next, 1, 6);
      img.style.width = `${fitWidth() * zoom}px`;
      const after = img.getBoundingClientRect();
      view.scrollLeft += after.left + fx * after.width - (r.left + px);
      view.scrollTop += after.top + fy * after.height - (r.top + py);
    };
    const refit = () => setZoom(zoom);
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.key === '+' || e.key === '=') setZoom(zoom * 1.4);
      if (e.key === '-') setZoom(zoom / 1.4);
    };
    const close = () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', refit);
      if (box.isConnected) root.innerHTML = '';
      const back2 = document.querySelector(`.cork-piece[data-id="${cameFrom}"]`);
      if (back2) back2.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', refit);
    img.addEventListener('load', refit);
    img.addEventListener('error', () => { urls.delete(item.storagePath); close(); app().toast('I could not open that picture. Try once more.', { warn: true }); });
    img.src = url;
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-look]');
      if (!b) return;
      if (b.dataset.look === 'close') close();
      if (b.dataset.look === 'in') setZoom(zoom * 1.4);
      if (b.dataset.look === 'out') setZoom(zoom / 1.4);
      if (b.dataset.look === 'fit') setZoom(1);
    });
    view.addEventListener('wheel', (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(zoom * Math.exp(-e.deltaY / 200), e.clientX, e.clientY); } }, { passive: false });
    // One finger or the mouse drags the picture around, two fingers pinch, a double tap zooms.
    const down = new Map();
    let gap = 0;
    let lastTap = 0;
    let far = 0;
    const spread = () => { const [a, b] = Array.from(down.values()); return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    view.addEventListener('pointerdown', (e) => {
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      far = 0;
      try { view.setPointerCapture(e.pointerId); } catch (_e) { /* fine */ }
      if (down.size === 2) gap = spread().d;
    });
    view.addEventListener('pointermove', (e) => {
      const p = down.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      far += Math.abs(dx) + Math.abs(dy);
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (down.size === 1) { view.scrollLeft -= dx; view.scrollTop -= dy; } else if (down.size === 2) {
        const now = spread();
        if (gap) setZoom((zoom * now.d) / gap, now.x, now.y);
        gap = now.d;
      }
    });
    const up = (e) => {
      const had = down.size;
      down.delete(e.pointerId);
      gap = 0;
      if (e.type !== 'pointerup' || had !== 1 || far > 12) return;
      const t = Date.now();
      if (t - lastTap < 320) { setZoom(zoom > 1.2 ? 1 : 2.6, e.clientX, e.clientY); lastTap = 0; } else lastTap = t;
    };
    view.addEventListener('pointerup', up);
    view.addEventListener('pointercancel', up);
    box.querySelector('[data-look="close"]').focus();
  }

  /* ---------- Drawing ---------- */
  function scale() {
    const view = document.getElementById('corkView');
    const fit = (view ? view.clientWidth : BW) / BW;
    return ui.whole || fit >= 0.6 ? fit : 0.62;
  }

  function buildPiece(item) {
    const el = document.createElement('div');
    const type = NAMES[item.type] ? item.type : 'note';
    el.className = `cork-piece cork-${type}`;
    el.dataset.id = item.id;
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', `${NAMES[type]}${item.text ? `: ${item.text.slice(0, 80)}` : ''}. Arrow keys move it.`);
    if (type === 'note') {
      el.classList.add(`cork-c-${COLORS.includes(item.color) ? item.color : 'yellow'}`);
      const t = document.createElement(ui.editing === item.id ? 'textarea' : 'div');
      t.className = 'cork-words';
      if (ui.editing === item.id) {
        t.value = item.text || '';
        t.placeholder = 'Write it here...';
        t.maxLength = 1200;
        t.setAttribute('aria-label', 'Sticky note words');
      } else t.textContent = item.text || 'Tap Edit to write';
      el.appendChild(t);
    } else {
      const img = document.createElement('img');
      img.alt = item.text || '';
      img.draggable = false;
      if (item.ratio) img.style.aspectRatio = `1 / ${num(item.ratio, 1)}`;
      if (type === 'sticker') img.src = `img/${STICKERS.includes(item.art) ? item.art : STICKERS[0]}.webp`;
      else {
        let retried = false;
        const load = () => pictureUrl(item).then((u) => { if (u) img.src = u; }).catch(() => { el.classList.add('is-missing'); });
        img.addEventListener('error', () => {
          if (retried || !item.storagePath) { el.classList.add('is-missing'); return; }
          retried = true;
          urls.delete(item.storagePath);
          load();
        });
        load();
      }
      el.appendChild(img);
      if (type === 'photo' && (item.text || ui.editing === item.id)) {
        const c = document.createElement(ui.editing === item.id ? 'textarea' : 'div');
        c.className = 'cork-words';
        if (ui.editing === item.id) { c.value = item.text || ''; c.rows = 1; c.maxLength = 120; c.placeholder = 'Add a caption'; c.setAttribute('aria-label', 'Photo caption'); } else c.textContent = item.text;
        el.appendChild(c);
      }
    }
    if (type === 'poster') el.insertAdjacentHTML('beforeend', '<i class="cork-pin is-left"></i><i class="cork-pin is-right"></i>');
    if (type === 'photo') el.insertAdjacentHTML('beforeend', '<i class="cork-tape"></i>');
    if (type === 'note') el.insertAdjacentHTML('beforeend', '<i class="cork-pin"></i>');
    if (ui.selected === item.id) {
      el.classList.add('is-picked');
      el.insertAdjacentHTML('beforeend', '<span class="cork-size" title="Drag to resize" aria-hidden="true"></span>');
    }
    place(el, item);
    return el;
  }

  function place(el, item) {
    el.style.width = `${num(item.w, 200)}px`;
    el.style.transform = `translate(${num(item.x, 20)}px, ${num(item.y, 20)}px) rotate(${num(item.tilt, 0)}deg)`;
    el.style.zIndex = String(num(item.z, 1));
  }

  function sizeStage() {
    const stage = document.getElementById('corkStage');
    const room = document.getElementById('corkRoom');
    if (!stage || !room) return;
    let low = 0;
    stage.querySelectorAll('.cork-piece').forEach((el) => {
      const item = find(el.dataset.id);
      if (item) low = Math.max(low, num(item.y, 0) + el.offsetHeight);
    });
    const k = scale();
    const h = Math.max(820, Math.round(low + 160));
    stage.style.height = `${h}px`;
    stage.style.transform = `scale(${k})`;
    room.style.width = `${Math.floor(BW * k)}px`;
    room.style.height = `${Math.round(h * k)}px`;
  }

  const btn = (act, label, more) => `<button type="button" class="btn btn-soft btn-sm" data-cork="${act}" ${more || ''}>${label}</button>`;
  function drawBar() {
    const bar = document.getElementById('corkBar');
    if (!bar) return;
    const item = ui.selected && find(ui.selected);
    let html = '';
    if (ui.stickers) {
      html = `<div class="cork-stickers">${STICKERS.map((s) => `<button type="button" data-sticker="${s}" aria-label="Add this sticker"><img src="img/${s}.webp" alt=""></button>`).join('')}</div>${btn('stickers', 'Close')}`;
    } else if (item) {
      const words = item.type === 'note' ? 'Edit' : item.type === 'photo' ? 'Caption' : '';
      html = `<strong>${NAMES[item.type] || 'Note'}</strong>${ui.editing ? btn('done', 'Save words') : (words ? btn('edit', words) : '')}
        ${item.type === 'photo' || item.type === 'poster' ? btn('look', 'Look closer') : ''}
        ${item.type === 'note' ? btn('color', 'Color') : ''}${btn('tilt', 'Tilt')}${btn('small', 'Smaller')}${btn('big', 'Bigger')}
        ${item.type === 'photo' ? btn('swap', 'Make it a poster') : item.type === 'poster' ? btn('swap', 'Make it a photo') : ''}
        ${btn('behind', 'Send behind')}${btn('down', 'Take down')}${btn('close', 'Done')}`;
    } else if (!ui.undo && pieces().length) html = '<span class="cork-hint">Tap anything to pick it up. Then drag it, resize it from the corner, or change it.</span>';
    if (ui.undo) html += `<span class="cork-undo">Took it down. ${btn('undo', 'Undo')}</span>`;
    bar.innerHTML = html;
    bar.hidden = !html;
    bar.classList.toggle('is-tools', Boolean(item || ui.stickers || ui.undo));
  }

  function render(root) {
    if (!root) return;
    if ((ui.dragging || ui.editing) && showing() && root.contains(document.activeElement) && document.activeElement.matches('.cork-words')) { ui.stale = true; return; }
    if (ui.dragging && showing()) { ui.stale = true; return; }
    ui.stale = false;
    if (ui.selected && !find(ui.selected)) { ui.selected = null; ui.editing = null; }
    const old = document.getElementById('corkView');
    const keep = old ? old.scrollLeft : 0;
    root.innerHTML = `
      <div class="page-header cork-head">
        <div>
          <h1 class="page-title">My Board</h1>
          <p class="page-subtitle">Posters, photos, sticky notes. Pin it, drag it, make it yours.</p>
        </div>
        <div class="cork-adds">
          <button type="button" class="btn btn-primary" data-cork="note">+ <span class="cork-long">Sticky note</span><span class="cork-short">Note</span></button>
          <button type="button" class="btn btn-primary" data-cork="photo">+ Photo</button>
          <button type="button" class="btn btn-primary" data-cork="poster">+ Poster</button>
          ${btn('stickers', '+ Sticker')}
          <label class="cork-back">Background <select class="select" id="corkBack">${BACKS.map(([k, n]) => `<option value="${k}" ${back() === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          <button type="button" class="btn btn-soft btn-sm cork-zoom" data-cork="zoom">${ui.whole ? 'Zoom in' : 'See it all'}</button>
        </div>
        <input type="file" id="corkFile" accept="image/*" multiple hidden>
      </div>
      <div class="cork-bar" id="corkBar" aria-live="polite"></div>
      <div class="cork-view" id="corkView"><div id="corkRoom"><div class="cork-stage cork-b-${back()}" id="corkStage"></div></div></div>`;
    const stage = document.getElementById('corkStage');
    const list = pieces().slice().sort((a, b) => num(a.z, 0) - num(b.z, 0));
    list.forEach((p) => stage.appendChild(buildPiece(p)));
    if (!list.length) stage.insertAdjacentHTML('beforeend', '<div class="cork-empty"><img src="img/larkyay.webp" alt=""><h2>What are we pinning first?</h2><p>Add a poster, a photo or a sticky note. On your laptop you can also drop pictures right here or paste them.</p></div>');
    const nav = document.querySelector('.mobile-nav');
    if (nav && nav.offsetHeight) document.documentElement.style.setProperty('--cork-nav', `${nav.offsetHeight}px`);
    drawBar();
    sizeStage();
    const view = document.getElementById('corkView');
    view.scrollLeft = keep;
    wire(root, stage);
    const words = stage.querySelector('textarea.cork-words');
    if (words) { grow(words); words.focus({ preventScroll: true }); words.selectionStart = words.value.length; }
  }

  function grow(t) { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; sizeStage(); }

  function finishWords() {
    const t = document.querySelector('#corkStage textarea.cork-words');
    const item = ui.editing && find(ui.editing);
    ui.editing = null;
    if (!t || !item) return;
    const v = t.value.trim();
    if (v !== (item.text || '')) {
      item.text = v;
      item.title = v ? v.slice(0, 60) : NAMES[item.type];
      app().save();
    }
  }

  function pick(id) {
    if (ui.selected === id) return;
    finishWords();
    ui.selected = id;
    ui.stickers = false;
    render(mount());
  }

  function act(name) {
    const item = ui.selected && find(ui.selected);
    if (name === 'note') { finishWords(); ui.stickers = false; addNote(''); return; }
    if (name === 'photo' || name === 'poster') {
      finishWords();
      const input = document.getElementById('corkFile');
      input.dataset.type = name;
      input.click();
      return;
    }
    if (name === 'stickers') { finishWords(); ui.stickers = !ui.stickers; ui.selected = null; render(mount()); return; }
    if (name === 'zoom') { finishWords(); ui.whole = !ui.whole; render(mount()); return; }
    if (name === 'undo') { putBack(); return; }
    if (!item) return;
    if (name === 'down') { takeDown(item.id); return; }
    if (name === 'look') { lookCloser(item); return; }
    if (name === 'edit') { ui.editing = item.id; render(mount()); return; }
    finishWords();
    if (name === 'close') ui.selected = null;
    if (name === 'color') item.color = COLORS[(COLORS.indexOf(item.color) + 1) % COLORS.length];
    if (name === 'tilt') item.tilt = TILTS[(TILTS.indexOf(num(item.tilt, 0)) + 1) % TILTS.length];
    if (name === 'big' || name === 'small') resize(item, item.w * (name === 'big' ? 1.18 : 1 / 1.18));
    if (name === 'behind') item.z = pieces().reduce((m, p) => Math.min(m, num(p.z, 0)), 0) - 1;
    if (name === 'swap') item.type = item.type === 'photo' ? 'poster' : 'photo';
    if (name !== 'close' && name !== 'done') app().save();
    render(mount());
  }

  function resize(item, w) {
    const lim = LIMITS[item.type] || LIMITS.note;
    item.w = Math.round(clamp(w, lim[0], lim[1]));
    item.x = Math.round(clamp(item.x, 0, BW - item.w));
    if (item.ratio) item.h = Math.round(item.w * item.ratio);
  }

  function wire(root, stage) {
    root.onclick = (e) => {
      if (!showing()) return;
      const b = e.target.closest('[data-cork]');
      if (b) { act(b.dataset.cork); return; }
      const s = e.target.closest('[data-sticker]');
      if (s) {
        ui.stickers = false;
        add('sticker', 130, 130, { art: s.dataset.sticker });
        app().save();
        render(root);
        return;
      }
      if (ui.bare && (e.target === stage || e.target.closest('.cork-empty'))) {
        if (ui.selected || ui.editing) { finishWords(); ui.selected = null; render(root); }
      }
    };
    document.getElementById('corkFile').onchange = (e) => { const f = Array.from(e.target.files); const t = e.target.dataset.type; e.target.value = ''; addPictures(f, t); };
    document.getElementById('corkBack').onchange = (e) => {
      const b = find(BG_ID);
      if (b) b.art = e.target.value;
      else app().state.boards.push({ id: BG_ID, kind: 'cork', type: 'background', board: 'My Board', title: 'Board background', art: e.target.value, createdAt: new Date().toISOString() });
      app().save();
      render(root);
    };

    stage.addEventListener('input', (e) => { if (e.target.matches('textarea.cork-words')) grow(e.target); });
    stage.addEventListener('load', sizeStage, true);
    stage.addEventListener('dblclick', (e) => {
      const p = e.target.closest('.cork-piece');
      const item = p && find(p.dataset.id);
      if (item && item.type === 'poster') { lookCloser(item); return; }
      if (item && (item.type === 'note' || item.type === 'photo') && ui.editing !== item.id) { ui.selected = item.id; ui.editing = item.id; render(root); }
    });
    stage.addEventListener('keydown', (e) => {
      const p = e.target.closest('.cork-piece');
      const item = p && find(p.dataset.id);
      if (!item) return;
      if (e.target.matches('textarea')) { if (e.key === 'Escape') { finishWords(); render(root); } return; }
      const step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key];
      if (step) {
        e.preventDefault();
        item.x = Math.round(clamp(item.x + step[0], 0, BW - item.w));
        item.y = Math.round(Math.max(0, item.y + step[1]));
        place(p, item); sizeStage(); app().save();
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        pick(item.id);
        const again = document.querySelector(`.cork-piece[data-id="${item.id}"]`);
        if (again) again.focus({ preventScroll: true });
      } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); takeDown(item.id); }
    });

    stage.addEventListener('pointerdown', (e) => {
      const p = e.target.closest('.cork-piece');
      ui.bare = !p; // only an actual tap on empty board lets go of things
      if (!p || e.button > 0 || e.target.matches('textarea')) return;
      const item = find(p.dataset.id);
      if (!item) return;
      const sizing = Boolean(e.target.closest('.cork-size'));
      const touch = e.pointerType !== 'mouse';
      // On a phone, tap first, then drag. That way you can still scroll past things.
      const canMove = !touch || ui.selected === item.id;
      const from = { px: e.clientX, py: e.clientY, x: num(item.x, 0), y: num(item.y, 0), w: num(item.w, 200) };
      const k = scale();
      let moved = false;
      const move = (ev) => {
        if (ev.pointerId !== e.pointerId) return;
        const dx = (ev.clientX - from.px) / k;
        const dy = (ev.clientY - from.py) / k;
        if (!moved && Math.hypot(dx * k, dy * k) < 5) return;
        if (!canMove) { moved = true; return; }
        if (!moved) { moved = true; ui.dragging = true; p.classList.add('is-moving'); p.style.zIndex = '99999'; try { p.setPointerCapture(e.pointerId); } catch (_e) { /* fine */ } }
        ev.preventDefault();
        if (sizing) resize(item, from.w + dx);
        else { item.x = Math.round(clamp(from.x + dx, -20, BW - item.w + 20)); item.y = Math.round(Math.max(0, from.y + dy)); }
        place(p, item);
        p.style.zIndex = '99999';
      };
      const end = (ev) => {
        if (ev.pointerId !== e.pointerId) return;
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', end);
        ui.dragging = false;
        if (moved && canMove) {
          // A picked-up piece may have been replaced by a sync, so save onto the current one.
          const live = find(item.id);
          if (!live) { render(root); return; }
          live.x = item.x; live.y = item.y; live.w = item.w; if (item.h) live.h = item.h;
          live.z = topZ() + 1;
          if (ui.selected !== item.id) finishWords();
          ui.selected = item.id;
          app().save();
          render(root);
        } else if (!moved && ev.type === 'pointerup') pick(item.id);
        if (ui.stale) render(root);
      };
      window.addEventListener('pointermove', move, { passive: false });
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
    });

    const spot = (e) => { const r = stage.getBoundingClientRect(); const k = scale(); return { x: (e.clientX - r.left) / k - 110, y: (e.clientY - r.top) / k - 60 }; };
    stage.addEventListener('dragover', (e) => { e.preventDefault(); stage.classList.add('is-drop'); });
    stage.addEventListener('dragleave', () => stage.classList.remove('is-drop'));
    stage.addEventListener('drop', (e) => {
      e.preventDefault();
      stage.classList.remove('is-drop');
      const d = e.dataTransfer;
      if (d.files && d.files.length) addPictures(d.files, '', spot(e));
      else if ((d.getData('text/plain') || '').trim()) addNote(d.getData('text/plain').trim().slice(0, 1200), spot(e));
    });
  }

  document.addEventListener('paste', (e) => {
    if (!showing() || document.querySelector('#modalRoot > *') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
    const d = e.clipboardData;
    if (!d) return;
    if (d.files && d.files.length) { e.preventDefault(); addPictures(d.files); return; }
    const t = (d.getData('text/plain') || '').trim();
    if (t) { e.preventDefault(); addNote(t.slice(0, 1200)); }
  });
  let sizeTimer = 0;
  window.addEventListener('resize', () => { window.clearTimeout(sizeTimer); sizeTimer = window.setTimeout(sizeStage, 80); });
  // Leaving the page or the app never loses a note you were still writing.
  const tuck = () => { if (ui.editing) finishWords(); };
  window.addEventListener('pagehide', tuck);
  function leave() { tuck(); ui.selected = null; ui.stickers = false; }

  window.PinBoard = { render, leave, isCork: (p) => Boolean(p && p.kind === 'cork') };
})(window);
