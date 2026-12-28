/* Lark's moves: what she can see, and the changes she can suggest.
   Nothing changes until the creator taps "Do it", and every change has an Undo. */
(function (window) {
  'use strict';

  const dayLabel = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  };
  const validDay = (v) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) return false;
    const [y, m, d] = v.split('-').map(Number);
    const t = new Date(y, m - 1, d);
    return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
  };
  const shift = (iso, n) => {
    const [y, m, d] = iso.split('-').map(Number);
    const t = new Date(y, m - 1, d + n);
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  };

  /* Titles, dates and statuses only. No scripts, notes, links, emails, pay or brand deal details. */
  function buildWeek(state, now) {
    const t = now || new Date();
    const today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    const from = shift(today, -14);
    const to = shift(today, 35);
    const posts = (state.posts || [])
      .filter((p) => p && !p.deletedAt && (!p.date || (p.date >= from && p.date <= to)))
      .sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')))
      .slice(0, 60)
      .map((p) => ({ id: p.id, title: p.title || 'Untitled', date: p.date || '', status: p.status || '' }));
    const ideas = (state.ideas || []).slice(0, 25).map((i) => i.title || i.text || '').filter(Boolean);
    return { today, dayName: t.toLocaleDateString('en-US', { weekday: 'long' }), posts, ideas };
  }

  /* Keep only moves that make sense for what is really in the app. */
  function checkMoves(state, actions) {
    const out = [];
    (Array.isArray(actions) ? actions : []).slice(0, 10).forEach((a) => {
      if (!a) return;
      const title = String(a.title || '').trim();
      if (a.type === 'move_post') {
        const post = (state.posts || []).find((p) => p.id === a.postId && !p.deletedAt);
        if (!post || post.status === 'Posted' || !validDay(a.date) || post.date === a.date) return;
        out.push({ type: a.type, postId: post.id, date: a.date, text: `Move "${post.title}"${post.date ? ` from ${dayLabel(post.date)}` : ''} to ${dayLabel(a.date)}` });
      } else if (a.type === 'add_post' && title && validDay(a.date)) {
        out.push({ type: a.type, title, date: a.date, text: `Add "${title}" on ${dayLabel(a.date)}` });
      } else if (a.type === 'park_idea' && title) {
        out.push({ type: a.type, title, text: `Park the idea "${title}"` });
      }
    });
    return out;
  }

  /* Makes the changes and returns a function that puts everything back. */
  function applyMoves(state, moves, uid) {
    const undo = [];
    const nowIso = new Date().toISOString();
    moves.forEach((m) => {
      if (m.type === 'move_post') {
        const post = state.posts.find((p) => p.id === m.postId);
        if (!post) return;
        const before = post.date;
        post.date = m.date;
        // Only put it back if nobody has moved it again since.
        undo.push(() => { const p = state.posts.find((x) => x.id === m.postId); if (p && p.date === m.date) p.date = before; });
      } else if (m.type === 'add_post') {
        const st = state.settings || {};
        const id = uid('post');
        const platform = (st.platforms || [])[0] || 'TikTok';
        state.posts.push({ id, isSample: false, title: m.title, date: m.date, platform, platforms: [platform], status: 'Idea', postTypeId: ((st.postTypes || [])[0] || {}).id || 'regular', pillar: '', hook: '', script: '', caption: '', hashtags: '', notes: '', createdAt: nowIso, updatedAt: nowIso });
        undo.push(() => { state.posts = state.posts.filter((p) => p.id !== id); });
      } else if (m.type === 'park_idea') {
        const id = uid('idea');
        state.ideas.unshift({ id, isSample: false, title: m.title, text: m.title, hook: m.title, pillar: '', tags: ['lark'], createdAt: nowIso });
        undo.push(() => { state.ideas = state.ideas.filter((i) => i.id !== id); });
      }
    });
    return () => undo.reverse().forEach((f) => f());
  }

  window.LarkMoves = { buildWeek, checkMoves, applyMoves };
})(window);
