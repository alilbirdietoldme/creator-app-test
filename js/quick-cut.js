/* ==========================================================================
   Quick Cut: drop in a talking clip and the quiet parts get cut out.
   - Runs in the browser. The video is never uploaded anywhere.
   - Lives in its own host outside #mainContent, so a sync never wipes your work.
   ========================================================================== */
(function (window, document) {
  'use strict';

  const TIGHT = {
    natural: { label: 'Natural', gap: 0.6, pad: 0.18 },
    tight: { label: 'Tight', gap: 0.35, pad: 0.1 },
    sharp: { label: 'Super sharp', gap: 0.2, pad: 0.05 }
  };
  const STEP = 0.02;
  const HOOK_SECONDS = 3;

  /* ---------- The thinking part (no page needed, so tests can run it) ---------- */
  function loudness(samples, rate) {
    const size = Math.max(1, Math.round(rate * STEP));
    const out = [];
    for (let i = 0; i < samples.length; i += size) {
      let sum = 0;
      const end = Math.min(samples.length, i + size);
      for (let j = i; j < end; j++) sum += samples[j] * samples[j];
      out.push(20 * Math.log10(Math.sqrt(sum / (end - i)) + 1e-5));
    }
    return out;
  }

  function findParts(db, duration, tightKey) {
    const opt = TIGHT[tightKey] || TIGHT.sharp;
    const whole = [{ s: 0, e: duration, keep: true }];
    if (!db.length) return whole;
    const sorted = db.slice().sort((a, b) => a - b);
    const quiet = sorted[Math.floor(sorted.length * 0.05)];
    const loud = sorted[Math.floor(sorted.length * 0.95)];
    if (loud - quiet < 10) return whole;
    const line = Math.max(quiet + (loud - quiet) * 0.35, loud - 32);
    const runs = [];
    db.forEach((v, i) => {
      if (v < line) return;
      const s = i * STEP;
      const last = runs[runs.length - 1];
      if (last && s - last.e < opt.gap) last.e = s + STEP;
      else runs.push({ s, e: s + STEP });
    });
    const parts = [];
    let at = 0;
    runs.filter((r) => r.e - r.s >= 0.08).forEach((r) => {
      const s = Math.max(at, r.s - opt.pad);
      const e = Math.min(duration, r.e + opt.pad);
      if (s - at > 0.04) parts.push({ s: at, e: s, keep: false });
      parts.push({ s: s - at > 0.04 ? s : at, e, keep: true });
      at = e;
    });
    if (!parts.length) return whole;
    if (duration - at > 0.04) parts.push({ s: at, e: duration, keep: false });
    else parts[parts.length - 1].e = duration;
    return parts;
  }

  const keptLength = (parts) => parts.reduce((n, p) => n + (p.keep ? p.e - p.s : 0), 0);

  function toCutTime(parts, t) {
    let n = 0;
    for (const p of parts) {
      if (t < p.s) break;
      if (p.keep) n += Math.min(t, p.e) - p.s;
    }
    return n;
  }

  function splitAt(parts, t) {
    const i = parts.findIndex((p) => t > p.s + 0.05 && t < p.e - 0.05);
    if (i < 0) return parts;
    const p = parts[i];
    return parts.slice(0, i).concat([{ s: p.s, e: t, keep: p.keep }, { s: t, e: p.e, keep: p.keep }], parts.slice(i + 1));
  }

  function timeCaptions(text, length) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    const chunks = [];
    let cur = [];
    words.forEach((w) => {
      cur.push(w);
      if (cur.length >= 4 || /[.!?,]$/.test(w)) { chunks.push(cur.join(' ')); cur = []; }
    });
    if (cur.length) chunks.push(cur.join(' '));
    const total = chunks.reduce((n, c) => n + c.length + 3, 0);
    let at = 0;
    return chunks.map((c) => {
      const s = at;
      at += ((c.length + 3) / total) * length;
      return { s, e: at, text: c };
    });
  }

  const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  window.QuickCut = { loudness, findParts, keptLength, toCutTime, splitAt, timeCaptions, mount, leave };

  /* ---------- The screen ---------- */
  let host = null;
  let el = {};
  let video = null;
  let audioCtx = null;
  let recordTap = null;
  let raf = 0;
  let jumping = false;
  let job = null;
  const st = { name: '', url: '', db: [], parts: [], duration: 0, tight: 'sharp', shape: 'fill', hook: '', words: '', picked: 0, caps: [] };

  function mount(target) {
    if (host) { drawWave(); return; }
    host = target;
    host.innerHTML = `
      <div class="qc card">
        <div class="qc-head">
          <div><h1 class="page-title">Quick Cut</h1><p>Drop in a clip of you talking. The quiet parts get cut out. Your video never leaves this browser.</p></div>
          <button type="button" class="hub-btn" data-qc="robin">Ask Robin for a fancy edit</button>
        </div>
        <div class="qc-body">
          <div class="qc-left">
            <div class="qc-screen"><canvas width="720" height="1280" data-qc="screen" aria-label="Video preview"></canvas><p data-qc="empty">Your video shows up here</p></div>
            <div class="qc-row"><button type="button" class="hub-btn hub-btn-deep" data-qc="play" disabled>Play</button><button type="button" class="hub-btn" data-qc="split" disabled>Split here</button></div>
          </div>
          <div class="qc-right">
            <div class="qc-row"><label class="hub-btn hub-btn-main qc-pick">Choose a video<input type="file" accept="video/*" data-qc="file"></label><span class="qc-name" data-qc="name">No video yet</span></div>
            <canvas class="qc-wave" data-qc="wave" tabindex="0" role="application" aria-label="Sound of your video. Use the arrow keys to pick a part and Enter to keep it or cut it."></canvas>
            <p class="qc-note" data-qc="note" role="status">Dark parts stay. Pale parts get cut. Tap a part to switch it.</p>
            <div class="qc-two">
              <label><b>How tight?</b><select class="input" data-qc="tight">${Object.keys(TIGHT).map((k) => `<option value="${k}"${k === st.tight ? ' selected' : ''}>${TIGHT[k].label}</option>`).join('')}</select></label>
              <label><b>Shape</b><select class="input" data-qc="shape"><option value="fill">Fill the screen</option><option value="fit">Show the whole picture</option></select></label>
            </div>
            <label><b>Hook on screen</b><span>Shows for the first 3 seconds.</span><input class="input" type="text" maxlength="90" data-qc="hook" placeholder="Type your hook"></label>
            <label><b>Captions</b><span>Paste what you said. The timing is a guess, so watch it once.</span><textarea class="input" rows="3" data-qc="words" placeholder="Paste your script"></textarea></label>
            <div class="qc-row"><button type="button" class="hub-btn hub-btn-main" data-qc="save" disabled>Save my video</button><button type="button" class="hub-btn" data-qc="stop" hidden>Stop</button><progress max="1" value="0" data-qc="bar" hidden></progress></div>
          </div>
        </div>
      </div>`;
    host.querySelectorAll('[data-qc]').forEach((n) => { el[n.dataset.qc] = n; });
    video = document.createElement('video');
    video.playsInline = true;
    video.preload = 'auto';
    el.file.addEventListener('change', () => { if (el.file.files[0]) open(el.file.files[0]); });
    el.robin.addEventListener('click', () => { if (window.EditVideo) window.EditVideo.openModal(); });
    el.play.addEventListener('click', () => (video.paused ? play() : pause()));
    el.split.addEventListener('click', () => { st.parts = splitAt(st.parts, video.currentTime); changed(); });
    el.tight.addEventListener('change', () => { st.tight = el.tight.value; if (st.db.length) { st.parts = findParts(st.db, st.duration, st.tight); st.picked = 0; changed(); } });
    el.shape.addEventListener('change', () => { st.shape = el.shape.value; drawScreen(); });
    el.hook.addEventListener('input', () => { st.hook = el.hook.value; drawScreen(); });
    el.words.addEventListener('input', () => { st.words = el.words.value; changed(); });
    el.save.addEventListener('click', save);
    el.stop.addEventListener('click', () => finish(true));
    el.wave.addEventListener('click', (e) => {
      if (!st.parts.length || job) return;
      const box = el.wave.getBoundingClientRect();
      const t = ((e.clientX - box.left) / box.width) * st.duration;
      flip(Math.max(0, st.parts.findIndex((p) => t >= p.s && t < p.e)), t);
    });
    el.wave.addEventListener('keydown', (e) => {
      if (!st.parts.length || job) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        st.picked = Math.min(st.parts.length - 1, Math.max(0, st.picked + (e.key === 'ArrowRight' ? 1 : -1)));
        video.currentTime = st.parts[st.picked].s;
      } else if (e.key === 'Enter' || e.key === ' ') flip(st.picked, st.parts[st.picked].s);
      else return;
      e.preventDefault();
      drawWave();
    });
    video.addEventListener('seeked', () => { drawScreen(); drawWave(); });
    video.addEventListener('ended', () => { if (job) finish(false); else pause(); });
    window.addEventListener('resize', drawWave);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && job) { finish(true); say('Saving stopped because you left this tab. Stay here while it saves, then try again.'); }
    });
    drawWave();
  }

  const say = (t) => { el.note.textContent = t; };

  function sound() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const src = audioCtx.createMediaElementSource(video);
      recordTap = audioCtx.createMediaStreamDestination();
      src.connect(audioCtx.destination);
      src.connect(recordTap);
    }
    return audioCtx;
  }

  async function open(file) {
    if (job) finish(true);
    pause();
    st.parts = []; st.db = [];
    [el.play, el.split, el.save].forEach((b) => { b.disabled = true; });
    el.name.textContent = file.name;
    if (file.size > 700e6) { say('That video is too big for this. Try one under 700 MB.'); return; }
    say('Listening for the quiet parts...');
    if (st.url) URL.revokeObjectURL(st.url);
    st.name = file.name.replace(/\.[^.]+$/, '');
    st.url = URL.createObjectURL(file);
    try {
      await new Promise((ok, no) => {
        video.addEventListener('loadeddata', ok, { once: true });
        video.addEventListener('error', no, { once: true });
        video.src = st.url;
      });
    } catch (_e) {
      say("This browser can't open that video. Try saving it as an MP4 first.");
      return;
    }
    el.empty.hidden = true;
    st.duration = video.duration;
    try {
      const sound16 = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await file.arrayBuffer());
      if (!Number.isFinite(st.duration)) st.duration = sound16.duration;
      st.db = loudness(sound16.getChannelData(0), sound16.sampleRate);
      st.parts = findParts(st.db, st.duration, st.tight);
    } catch (_e) {
      if (!Number.isFinite(st.duration)) { say("I couldn't read that video. Try saving it as an MP4 first."); return; }
      st.parts = [{ s: 0, e: st.duration, keep: true }];
    }
    st.picked = 0;
    [el.play, el.split].forEach((b) => { b.disabled = false; });
    changed();
  }

  function flip(i, t) {
    st.picked = i;
    st.parts[i].keep = !st.parts[i].keep;
    video.currentTime = Math.min(t, st.duration - 0.01);
    changed();
  }

  function changed() {
    const left = keptLength(st.parts);
    st.caps = timeCaptions(st.words, left);
    if (st.parts.length) {
      el.save.disabled = left < 0.2;
      say(st.db.length && !st.parts.some((p) => !p.keep)
        ? "I didn't find quiet parts to cut. Use Split here, then tap a part to cut it."
        : `${clock(st.duration)} becomes ${clock(left)}. Dark parts stay. Pale parts get cut. Tap a part to switch it.`);
    }
    drawWave();
    drawScreen();
  }

  /* ---------- Drawing ---------- */
  function drawWave() {
    if (!el.wave || !el.wave.clientWidth) return;
    const c = el.wave;
    const scale = window.devicePixelRatio || 1;
    c.width = c.clientWidth * scale;
    c.height = c.clientHeight * scale;
    const g = c.getContext('2d');
    g.scale(scale, scale);
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (!st.parts.length) { g.fillStyle = '#E3CDA6'; g.fillRect(0, h / 2 - 1, w, 2); return; }
    const x = (t) => (t / st.duration) * w;
    st.parts.forEach((p, i) => {
      g.fillStyle = p.keep ? '#E3EFF1' : '#FBEBD9';
      g.fillRect(x(p.s), 0, Math.max(1, x(p.e) - x(p.s) - 1), h);
      if (i === st.picked && document.activeElement === c) { g.strokeStyle = '#A3324A'; g.lineWidth = 2; g.strokeRect(x(p.s) + 1, 1, Math.max(2, x(p.e) - x(p.s) - 3), h - 2); }
    });
    const db = st.db.length ? st.db : [0];
    const top = db.reduce((a, b) => Math.max(a, b), -100);
    let k = 0;
    for (let px = 1; px < w; px += 4) {
      const t = (px / w) * st.duration;
      while (k < st.parts.length - 1 && t >= st.parts[k].e) k++;
      let v = -100;
      const to = ((px + 4) / w) * st.duration / STEP;
      for (let i = Math.floor(t / STEP); i < to && i < db.length; i++) v = Math.max(v, db[i]);
      const tall = Math.max(3, Math.min(1, Math.max(0, (v - top + 42) / 42)) ** 1.6 * (h - 16));
      g.fillStyle = st.parts[k].keep ? '#2B596B' : '#DDBB95';
      g.fillRect(px, (h - tall) / 2, 2.6, tall);
    }
    g.fillStyle = '#A3324A';
    g.fillRect(x(video.currentTime) - 1, 0, 2.5, h);
  }

  function wrap(g, text, max) {
    const lines = [];
    let line = '';
    text.split(/\s+/).forEach((word) => {
      const next = line ? `${line} ${word}` : word;
      if (line && g.measureText(next).width > max) { lines.push(line); line = word; } else line = next;
    });
    if (line) lines.push(line);
    return lines;
  }

  function drawScreen() {
    if (!video || video.readyState < 2) return;
    const c = el.screen;
    const g = c.getContext('2d');
    const W = c.width;
    const H = c.height;
    const u = W / 1080;
    const pick = st.shape === 'fit' ? Math.min : Math.max;
    const z = pick(W / video.videoWidth, H / video.videoHeight);
    const vw = video.videoWidth * z;
    const vh = video.videoHeight * z;
    g.fillStyle = '#2C1A11';
    g.fillRect(0, 0, W, H);
    g.drawImage(video, (W - vw) / 2, (H - vh) / 2, vw, vh);
    const now = toCutTime(st.parts, video.currentTime);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const hook = st.hook.trim();
    if (hook && now < HOOK_SECONDS) {
      g.font = `${70 * u}px Gloock, Georgia, serif`;
      const lines = wrap(g, hook, 780 * u);
      const wide = Math.max(...lines.map((l) => g.measureText(l).width)) + 80 * u;
      const tall = lines.length * 84 * u + 48 * u;
      const y = 250 * u;
      g.fillStyle = '#FDF6E8';
      g.beginPath();
      g.roundRect((W - wide) / 2, y, wide, tall, 24 * u);
      g.fill();
      g.fillStyle = '#A3324A';
      lines.forEach((l, i) => g.fillText(l, W / 2, y + 24 * u + (i + 0.5) * 84 * u));
    }
    const cap = st.caps.find((q) => now >= q.s && now < q.e);
    if (cap) {
      g.font = `700 ${66 * u}px "Josefin Sans", "Segoe UI", sans-serif`;
      g.lineJoin = 'round';
      g.lineWidth = 16 * u;
      g.strokeStyle = '#2C1A11';
      g.fillStyle = '#FFFFFF';
      wrap(g, cap.text, 800 * u).forEach((l, i) => { g.strokeText(l, W / 2, 1360 * u + i * 80 * u); g.fillText(l, W / 2, 1360 * u + i * 80 * u); });
    }
  }

  /* ---------- Playing with the cuts skipped ---------- */
  const seekTo = (t) => new Promise((ok) => {
    if (Math.abs(video.currentTime - t) < 0.005) { ok(); return; }
    video.addEventListener('seeked', ok, { once: true });
    video.currentTime = t;
  });
  const nextKept = (t) => st.parts.find((p) => p.keep && p.e > t + 0.01);

  async function loop() {
    cancelAnimationFrame(raf);
    if (video.paused || jumping) return;
    const t = video.currentTime;
    const next = nextKept(t);
    if (!next) { if (job) finish(false); else pause(); return; }
    if (next.s > t + 0.01) {
      jumping = true;
      if (job && job.rec.state === 'recording') job.rec.pause();
      video.pause();
      await seekTo(next.s);
      drawScreen();
      await video.play().catch(() => {});
      if (job && job.rec.state === 'paused') job.rec.resume();
      jumping = false;
    }
    drawScreen();
    drawWave();
    if (job) el.bar.value = toCutTime(st.parts, video.currentTime) / keptLength(st.parts);
    raf = requestAnimationFrame(loop);
  }

  async function play() {
    sound().resume();
    if (!nextKept(video.currentTime)) await seekTo(0);
    await video.play().catch(() => {});
    el.play.textContent = 'Pause';
    loop();
  }
  function pause() {
    if (!video) return;
    video.pause();
    cancelAnimationFrame(raf);
    jumping = false;
    el.play.textContent = 'Play';
  }

  /* ---------- Saving ---------- */
  async function save() {
    const kinds = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];
    const kind = window.MediaRecorder && kinds.find((k) => MediaRecorder.isTypeSupported(k));
    if (!kind) { say("This browser can't save videos. Try Chrome on your laptop."); return; }
    pause();
    await sound().resume();
    const first = nextKept(0);
    el.screen.width = 1080;
    el.screen.height = 1920;
    await seekTo(first.s);
    drawScreen();
    const stream = el.screen.captureStream(30);
    recordTap.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    const rec = new MediaRecorder(stream, { mimeType: kind, videoBitsPerSecond: 10e6, audioBitsPerSecond: 192e3 });
    job = { rec, bits: [], kind };
    rec.ondataavailable = (e) => { if (e.data.size) job && job.bits.push(e.data); };
    [el.play, el.split, el.save, el.file, el.tight].forEach((b) => { b.disabled = true; });
    el.stop.hidden = false;
    el.bar.hidden = false;
    el.bar.value = 0;
    say('Saving. It plays once all the way through, so stay on this tab.');
    rec.start(500);
    await video.play().catch(() => {});
    loop();
  }

  function finish(dropped) {
    if (!job) return;
    const mine = job;
    pause();
    mine.rec.onstop = () => {
      job = null;
      el.screen.width = 720;
      el.screen.height = 1280;
      [el.play, el.split, el.save, el.file, el.tight].forEach((b) => { b.disabled = false; });
      el.stop.hidden = true;
      el.bar.hidden = true;
      drawScreen();
      if (dropped) { if (/^Saving\. /.test(el.note.textContent)) say('Stopped. Nothing was saved.'); return; }
      const mp4 = mine.kind.includes('mp4');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob(mine.bits, { type: mine.kind.split(';')[0] }));
      link.download = `${st.name} quick cut.${mp4 ? 'mp4' : 'webm'}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      say('Done! Your video is in your Downloads folder. Watch it once before you post it.');
    };
    mine.rec.stop();
  }

  function leave() {
    if (job) finish(true);
    pause();
  }
})(window, document);
