/* ==========================================================================
   Creator Growth University: practice and games.
   Every question comes from the CGU worksheets, and every teacher is credited.
   Scores and tricky ones stay on this device.
   ========================================================================== */
(function (window) {
  'use strict';

  const WORDS = [
    ['Brief', "the brand's instructions"], ['Raw', 'unedited clips'], ['Round of revisions', 'one set of changes they can ask for'],
    ['Rate', 'what you charge'], ['Quote', 'your price for this one job'], ['Budget', 'what the brand can spend'],
    ['Organic social', 'a regular post with no ad money behind it'], ['Paid social', 'the brand pays to show it as an ad'],
    ['Whitelisting', 'they run ads through your account'], ['Usage rights', 'where they can use your video, and for how long'],
    ['Perpetual', 'they can use it forever'], ['Full buyout', 'they own it']
  ];
  const RELOOP = ['Missing piece', 'Escalation', 'Method'];
  const SKIT = ['Regular skit', 'Clone', 'FaceTime', 'Interview', 'Future you'];
  const TI = ['Thing', 'Identity'];

  const DECKS = [
    { id: 'tactic', name: 'Which hook tactic?', art: 't1', fabric: 'must', teacher: 'Macy Kaye', link: 'https://www.tiktok.com/@bymacykaye', items: [
      ['"Put your socks in the freezer."', 'Curiosity loop', ['Curiosity loop', 'Urgency', 'Authority'], "They don't get it yet."],
      ['"It\'s ugly. But I use it every day."', 'Dirt before the gold', ['FOMO', 'Dirt before the gold', 'Urgency'], 'The bad part comes first.'],
      ['"I poured a whole coffee on it."', 'Stress test', ['Gatekeep', 'FOMO', 'Stress test'], 'Prove it on camera.'],
      ['"My whole group chat has one."', 'FOMO', ['FOMO', 'Authority', 'Stress test'], 'Everybody has it but you.'],
      ['"The sale ends tonight."', 'Urgency', ['Stress test', 'Urgency', 'Curiosity loop'], 'A reason to get it now.'],
      ['"Hey, tired moms. This is for you."', 'Call out', ['Call out', 'Stress test', 'Urgency'], 'Talk to "you."'],
      ['"Picture hotel towels every day."', 'Desired outcome', ['FOMO', 'Urgency', 'Desired outcome'], 'The life they want.'],
      ['"I wasn\'t going to tell you this."', 'Gatekeep', ['Authority', 'Gatekeep', 'Stress test'], 'You almost kept it a secret.'],
      ['"My dentist uses this one."', 'Authority', ['Authority', 'Urgency', 'Curiosity loop'], 'Somebody they trust uses it.'],
      ['Red cup, pouring rain: "Watch this."', 'Hook layering', ['Gatekeep', 'Hook layering', 'Urgency'], 'Words, scene and a pop of color together.']
    ] },
    { id: 'reloop', name: 'Which reloop?', art: 't2', fabric: 'blue', teacher: 'LACE', link: 'https://www.tiktok.com/@lacedmedia', items: [
      ['"Everybody leaves out this ingredient."', 'Missing piece', RELOOP, "There's something they don't know."],
      ['"That\'s not even the messiest drawer."', 'Escalation', RELOOP, 'It gets better.'],
      ['"Here\'s exactly what I typed to get this."', 'Method', RELOOP, 'A peek behind the curtain.'],
      ['"It\'s even better with the lights off."', 'Escalation', RELOOP, 'It gets better.'],
      ['"Nobody warned me about this part."', 'Missing piece', RELOOP, "There's something they don't know."],
      ['"Watch how I fit it all in one bag."', 'Method', RELOOP, 'A peek behind the curtain.']
    ] },
    { id: 'identity', name: 'Thing or identity?', art: 't3', fabric: 'ging', teacher: 'Macy Kaye', link: 'https://www.tiktok.com/@bymacykaye', items: [
      ['"This lamp has three settings."', 'Thing', TI, 'That only describes the lamp.'],
      ['"I\'m the mom with the good snacks now."', 'Identity', TI, "It's who they get to be."],
      ['"I feel like I own a coffee shop."', 'Identity', TI, "It's who they get to be."],
      ['"It comes in six colors."', 'Thing', TI, 'That only describes the product.'],
      ['"I\'m finally a morning person."', 'Identity', TI, "It's who they get to be."],
      ['"It\'s machine washable."', 'Thing', TI, 'That only describes the product.']
    ] },
    { id: 'skit', name: 'Which skit style?', art: 't4', fabric: 'paper', teacher: 'Sydney Mohni', link: 'https://www.youtube.com/@mohnimakersUGC', items: [
      ['"Don\'t do it! You\'ll hate it later."', 'Future you', SKIT, 'You come back to stop a mistake.'],
      ['"What do you wish you knew sooner?"', 'Interview', SKIT, 'Somebody off camera asks. You answer.'],
      ['"Still scrubbing? Let me show you."', 'Regular skit', SKIT, 'One struggles. One shows a better way.'],
      ['"Hey girl! Your hair looks so good!"', 'FaceTime', SKIT, 'You call yourself. Both faces show.'],
      ['Two of you on one couch, two mops.', 'Clone', SKIT, 'Two of you, side by side in one shot.']
    ] },
    { id: 'words', name: 'UGC words', art: 'typewriter', fabric: 'must', teacher: 'Lauren Waugh', link: 'https://www.tiktok.com/@laurenwaughcreative', items: WORDS.map(([word, means], i) => {
      const others = [3, 7].map((n) => WORDS[(i + n) % WORDS.length][0]);
      return [`Which word means "${means}"?`, word, [word, ...others], `${word}: ${means}.`];
    }) }
  ];
  const CARDS = DECKS.flatMap((d) => d.items.map((it, i) => ({ id: `${d.id}-${i}`, deck: d.id, ask: it[0], right: it[1], picks: it[2], why: it[3] })));

  const FRAMES = [
    { name: 'Wrong this whole time', start: "You've been " },
    { name: 'Stop wasting', start: 'Stop wasting ' },
    { name: 'Still', start: 'Why are we still ' }
  ];
  const THINGS = ['a phone stand', 'a water bottle', 'laundry baskets', 'a pet hair brush', 'reading glasses', 'a slow cooker', 'fuzzy slippers', 'a desk lamp', 'storage bins', 'a tote bag', 'hair clips', 'a travel mug', 'a throw blanket', 'dish soap', 'a paper planner', 'phone chargers'];

  const KEY = 'birdie_cgu_v1';
  const load = () => { try { const d = JSON.parse(localStorage.getItem(KEY)) || {}; return { tricky: Array.isArray(d.tricky) ? d.tricky : [], best: d.best || {} }; } catch (_e) { return { tricky: [], best: {} }; } };
  const save = (d) => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (_e) { /* storage blocked */ } };
  const shuffle = (list) => {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  /* A miss goes on the tricky list. Getting it right later takes it off. */
  const mark = (tricky, id, ok) => (ok ? tricky.filter((x) => x !== id) : tricky.includes(id) ? tricky : tricky.concat(id));

  const app = () => window.CreatorApp;
  const esc = (v) => window.Storage.escapeHTML(String(v));
  let game = null;
  let root = null;

  const pic = (name, w) => `<img src="img/${name}.webp" alt="" width="${w}" loading="lazy">`;

  function render(mount) {
    root = mount;
    if (game && game.kind === 'quiz') return game.i >= game.cards.length ? quizDone() : quizCard();
    if (game && game.kind === 'drill') return game.i >= game.steps.length ? drillDone() : drillStep();
    return home();
  }

  function home() {
    const d = load();
    const tricky = CARDS.filter((c) => d.tricky.includes(c.id));
    root.innerHTML = `
      <div class="cgu">
        <section class="cgu-hero"><div><h1>Class is in session</h1><p>Creator Growth University. Pick a game. Most take a minute or two.</p>
          <div class="cgu-row"><button type="button" class="hub-btn hub-btn-main" data-cgu="mix">Surprise me</button>${tricky.length ? `<button type="button" class="hub-btn hub-btn-sky" data-cgu="tricky">Practice my ${tricky.length} tricky one${tricky.length === 1 ? '' : 's'}</button>` : ''}</div></div>${pic('larkyay', 170)}</section>
        <section class="cgu-drill card"><div><h2>Hook Drill</h2><p>4 products, 3 hooks each. Save the good ones to your Parking Lot.</p></div><button type="button" class="hub-btn hub-btn-deep" data-cgu="drill">Start the drill</button></section>
        <div class="cgu-decks">${DECKS.map((k) => `<article class="hub-tile"><div class="hub-fab hub-fab-${k.fabric}" aria-hidden="true"></div><div class="hub-in"><button type="button" class="cgu-deck" data-deck="${k.id}">${pic(k.art, 96)}<span><b>${esc(k.name)}</b><em>${d.best[k.id] === undefined ? `${k.items.length} questions` : `Best: ${d.best[k.id]} of ${k.items.length}`}</em></span></button><p class="cgu-teacher">Lesson inspired by <a href="${k.link}" target="_blank" rel="noopener noreferrer">${esc(k.teacher)}</a></p></div></article>`).join('')}</div>
      </div>`;
    const on = (key, fn) => { const b = root.querySelector(`[data-cgu="${key}"]`); if (b) b.addEventListener('click', fn); };
    on('mix', () => startQuiz(shuffle(CARDS).slice(0, 10), 'Surprise me'));
    on('tricky', () => startQuiz(shuffle(tricky), 'My tricky ones'));
    on('drill', startDrill);
    root.querySelectorAll('[data-deck]').forEach((b) => b.addEventListener('click', () => {
      const k = DECKS.find((x) => x.id === b.dataset.deck);
      startQuiz(shuffle(CARDS.filter((c) => c.deck === k.id)), k.name, k.id);
    }));
  }

  const top = (name, i, n) => `<div class="cgu-top"><button type="button" class="hub-link" data-cgu="quit">Back to class</button><b>${esc(name)}</b><span>${i + 1} of ${n}</span></div><progress max="${n}" value="${i}" aria-label="How far along you are"></progress>`;
  function quit() { game = null; render(root); }

  /* ---------- Quiz ---------- */
  function startQuiz(cards, name, deck) {
    game = { kind: 'quiz', name, deck, i: 0, score: 0, cards: cards.map((c) => ({ ...c, picks: c.deck === 'identity' ? c.picks : shuffle(c.picks) })) };
    render(root);
  }
  function quizCard() {
    const c = game.cards[game.i];
    root.innerHTML = `<div class="cgu cgu-play card">${top(game.name, game.i, game.cards.length)}
      <h1 class="cgu-ask" tabindex="-1">${esc(c.ask)}</h1>
      <div class="cgu-picks">${c.picks.map((p) => `<button type="button" class="cgu-pick" data-pick="${esc(p)}">${esc(p)}</button>`).join('')}</div>
      <div class="cgu-say" role="status"></div></div>`;
    root.querySelector('[data-cgu=quit]').addEventListener('click', quit);
    root.querySelector('.cgu-ask').focus({ preventScroll: true });
    root.querySelectorAll('.cgu-pick').forEach((b) => b.addEventListener('click', () => {
      const ok = b.dataset.pick === c.right;
      if (ok) game.score += 1;
      const d = load();
      d.tricky = mark(d.tricky, c.id, ok);
      save(d);
      root.querySelectorAll('.cgu-pick').forEach((x) => {
        x.disabled = true;
        if (x.dataset.pick === c.right) x.classList.add('is-right');
        else if (x === b) x.classList.add('is-miss');
      });
      const last = game.i === game.cards.length - 1;
      root.querySelector('.cgu-say').innerHTML = `${pic(ok ? 'larkyay' : 'larkhm', 92)}<p><b>${ok ? 'You got it!' : `It's ${esc(c.right)}.`}</b> ${esc(c.why)}</p><button type="button" class="hub-btn hub-btn-main">${last ? 'See my score' : 'Next'}</button>`;
      const next = root.querySelector('.cgu-say button');
      next.addEventListener('click', () => { game.i += 1; render(root); });
      next.focus();
    }));
  }
  function quizDone() {
    const n = game.cards.length;
    if (game.deck) { const d = load(); d.best[game.deck] = Math.max(d.best[game.deck] || 0, game.score); save(d); }
    const left = load().tricky.length;
    done(`${game.score} of ${n}`, game.score === n ? 'Perfect score. Gold star for you!' : `Nice work. ${left ? 'The ones you missed are saved, so you can practice them.' : ''}`, game.score / n >= 0.5);
  }
  function done(big, line, happy) {
    root.innerHTML = `<div class="cgu cgu-play cgu-done card">${pic(happy ? 'larkyay' : 'larkhm', 170)}<h1>${esc(big)}</h1><p>${esc(line)}</p><div class="cgu-row"><button type="button" class="hub-btn hub-btn-main" data-cgu="quit">Back to class</button></div></div>`;
    root.querySelector('[data-cgu=quit]').addEventListener('click', quit);
  }

  /* ---------- Hook Drill: 4 products, 3 hooks each ---------- */
  function startDrill() {
    const things = shuffle(THINGS).slice(0, 4);
    game = { kind: 'drill', i: 0, saved: 0, wrote: 0, steps: things.flatMap((t) => FRAMES.map((f) => ({ thing: t, frame: f }))) };
    render(root);
  }
  function drillStep() {
    const s = game.steps[game.i];
    root.innerHTML = `<div class="cgu cgu-play card">${top('Hook Drill', game.i, game.steps.length)}
      <p class="cgu-frame">Your product</p><h1 class="cgu-ask">${esc(s.thing)}</h1>
      <form><label for="cguHook"><b>${esc(s.frame.name)}</b><span>Finish the hook. Silly is fine.</span></label>
      <textarea class="input" id="cguHook" rows="2" maxlength="200">${esc(s.frame.start)}</textarea>
      <div class="cgu-row"><button type="submit" class="hub-btn hub-btn-main">Save it and keep going</button><button type="button" class="hub-btn" data-cgu="next">Next, don't save</button></div></form>
      <p class="cgu-teacher">Lesson inspired by <a href="https://www.tiktok.com/@chasewiniarski" target="_blank" rel="noopener noreferrer">Chase Winiarski</a></p></div>`;
    const box = root.querySelector('#cguHook');
    box.focus({ preventScroll: true });
    box.setSelectionRange(box.value.length, box.value.length);
    const wrote = () => { const v = box.value.trim(); return v && v !== s.frame.start.trim() ? v : ''; };
    root.querySelector('[data-cgu=quit]').addEventListener('click', quit);
    root.querySelector('[data-cgu=next]').addEventListener('click', () => { if (wrote()) game.wrote += 1; game.i += 1; render(root); });
    root.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const hook = wrote();
      if (!hook) { box.focus(); return; }
      app().state.ideas.unshift({ id: window.Storage.uid('idea'), isSample: false, title: hook, text: hook, hook, pillar: '', tags: ['hook-drill'], createdAt: new Date().toISOString() });
      app().save();
      app().toast('Parked in your Parking Lot!');
      game.saved += 1; game.wrote += 1; game.i += 1;
      app().refresh();
    });
  }
  function drillDone() {
    done(`${game.wrote} hook${game.wrote === 1 ? '' : 's'}`, game.saved ? `You saved ${game.saved} to your Parking Lot.` : 'Practice counts, even the silly ones.', true);
  }

  window.CGU = { render, DECKS, CARDS, mark };
})(window);
