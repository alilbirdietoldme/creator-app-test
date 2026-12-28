/**
 * Lark AI can never hang: time limits in the app and in the birdie-ai function.
 * Zero npm dependencies. Run with: node tests/lark-timeout.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const syncSrc = fs.readFileSync(path.join(REPO, 'js/sync.js'), 'utf8');
const fnSrc = fs.readFileSync(path.join(REPO, 'supabase/functions/birdie-ai/index.ts'), 'utf8');
const key = syncSrc.match(/SYNC_STORAGE_KEY = '([^']+)'/)[1];
const SLOW = /taking too long/;

/* A request that never answers unless it is cancelled. */
const hang = (_url, opts = {}) => new Promise((_ok, fail) => {
  if (opts.signal) opts.signal.addEventListener('abort', () => fail(opts.signal.reason), { once: true });
});

function loadSync(fetchImpl) {
  const timers = { waits: [], live: 0 };
  const store = new Map([[key, JSON.stringify({ url: 'https://example.test', anonKey: 'fake', session: { access_token: 'fake', user: { id: 'u1' }, expires_at: 9999999999 } })]]);
  const localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  const window = { localStorage, addEventListener() {}, removeEventListener() {} };
  const ctx = {
    window, localStorage, navigator: { onLine: true }, document: { addEventListener() {}, getElementById: () => null, querySelectorAll: () => [] },
    console, AbortController, URL, structuredClone, fetch: fetchImpl, setInterval: () => 0, clearInterval() {},
    setTimeout: (fn, ms) => { timers.waits.push(ms); timers.live += 1; return setTimeout(fn, Math.min(ms, 20)); },
    clearTimeout: (t) => { timers.live -= 1; clearTimeout(t); }
  };
  vm.createContext(ctx);
  vm.runInContext(syncSrc, ctx);
  return { sync: window.CloudSync, timers };
}

{
  const { sync, timers } = loadSync(hang);
  await assert.rejects(sync.invokeBirdieAI({ mode: 'chat' }), SLOW);
  assert.ok(timers.waits.includes(35000), 'App waits 35 seconds for a chat, longer than the server limit');
  const pack = loadSync(hang);
  await assert.rejects(pack.sync.invokeBirdieAI({ mode: 'draft_pack' }), SLOW);
  assert.ok(pack.timers.waits.includes(70000), 'A whole Posting Pack gets 70 seconds');
  console.log('PASS 1: the app gives up with a friendly message');
}
{
  const { sync, timers } = loadSync(async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ reply: 'I am Lark!' }) }));
  assert.equal((await sync.invokeBirdieAI({ mode: 'chat' })).reply, 'I am Lark!');
  assert.equal(timers.live, 0, 'No timer left running after a good reply');
  console.log('PASS 2: normal replies still work');
}
{
  const { sync } = loadSync(async () => ({ ok: false, status: 500, text: async () => JSON.stringify({ error: 'Real reason' }) }));
  await assert.rejects(sync.invokeBirdieAI({ mode: 'chat' }), /Real reason/);
  console.log('PASS 3: real errors are still shown');
}

async function callFunction(gemini, payload = { mode: 'chat', prompt: 'hi' }) {
  const secrets = { GEMINI_API_KEY: 'fake', SUPABASE_URL: 'https://db.example.test', ALLOWED_USER_ID: 'u1' };
  const models = []; const asked = [];
  const fetchImpl = (url, o) => (String(url).startsWith('https://db.example.test') ? Promise.resolve({ ok: true, json: async () => ({ id: 'u1' }) }) : (models.push(String(url).match(/models\/([^:]+)/)[1]), gemini(url, o)));
  let handler;
  const ctx = {
    console: { ...console, error() {} }, Response, Request, URL, JSON, encodeURIComponent,
    Deno: { env: { get: (k) => secrets[k] }, serve: (h) => { handler = h; } },
    AbortSignal: { timeout: (ms) => { asked.push(ms); return AbortSignal.timeout(20); } },
    fetch: fetchImpl
  };
  vm.createContext(ctx);
  vm.runInContext(stripTypeScriptTypes(fnSrc), ctx);
  const res = await handler(new Request('https://example.test', { method: 'POST', headers: { authorization: 'Bearer fake' }, body: JSON.stringify(payload) }));
  return { status: res.status, body: await res.json(), asked, models };
}

{
  const keepAlive = setInterval(() => {}, 5);
  const r = await callFunction(hang);
  assert.equal(r.status, 500);
  assert.match(r.body.error, SLOW);
  assert.equal(r.asked.reduce((a, b) => a + b), 25000);
  assert.equal((await callFunction(hang, { mode: 'draft_pack' })).asked.reduce((a, b) => a + b), 60000);
  const stuckBody = await callFunction(async (_u, o) => ({ ok: true, status: 200, json: () => hang('', o) }));
  assert.match(stuckBody.body.error, SLOW, 'Also covers a reply that starts and then stalls');
  clearInterval(keepAlive);
  console.log('PASS 4: the function gives up on time');
}
{
  const r = await callFunction(async () => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'I am Lark!' }] } }] }) }));
  assert.equal(r.status, 200);
  assert.equal(r.body.reply, 'I am Lark!');
  assert.match(fnSrc, /You are Lark/);
  console.log('PASS 5: the function still replies normally');
}
const say = (text) => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) });
{
  let n = 0;
  const busy = { ok: false, status: 503, json: async () => ({ error: { message: 'This model is currently experiencing high demand.' } }) };
  const r = await callFunction(async () => (++n === 1 ? busy : say('Backup bird!')));
  assert.equal(r.body.reply, 'Backup bird!');
  assert.deepEqual(r.models, ['gemini-3.5-flash-lite', 'gemini-3.8-flash'], 'A busy model hands over to the next');
  const all = await callFunction(async () => busy);
  assert.equal(all.models.length, 3);
  assert.match(all.body.error, /swamped/);
  const bad = await callFunction(async () => ({ ok: false, status: 400, json: async () => ({ error: { message: 'API key not valid' } }) }));
  assert.equal(bad.models.length, 1, 'A real setup problem is shown, not retried');
  assert.match(bad.body.error, /API key/);
  assert.equal((await callFunction(async () => busy, { mode: 'draft_pack' })).models[0], 'gemini-3.8-flash', 'Posting Packs start with the strongest model');
  console.log('PASS 6: busy models fall back');
}
{
  const week = { today: '2026-12-28', dayName: 'Monday', ideas: [], posts: [{ id: 'a', title: 'Snacks', date: '2026-12-29', status: 'Ready' }, { id: 'b', title: 'Old', date: '2026-12-20', status: 'Posted' }] };
  const acts = [{ type: 'move_post', postId: 'a', date: '2027-01-01' }, { type: 'move_post', postId: 'b', date: '2027-01-01' }, { type: 'move_post', postId: 'zzz', date: '2027-01-01' }, { type: 'delete_post', postId: 'a' }, { type: 'move_post', postId: 'a', date: 'Friday' }];
  const r = await callFunction(async () => say(JSON.stringify({ reply: 'Want me to move it?', actions: acts })), { mode: 'chat', prompt: 'move snacks to friday', week });
  assert.equal(r.body.reply, 'Want me to move it?');
  assert.deepEqual(r.body.actions, [acts[0]], 'Only real, allowed moves get through');
  const del = { mode: 'chat', prompt: 'delete snacks', week };
  const fib = await callFunction(async () => say(JSON.stringify({ asksForSomethingYouCannotDo: true, reply: 'Poof! Snacks is gone.', actions: [] })), del);
  assert.match(fib.body.reply, /can't do that/, 'Lark never claims a delete');
  const fib2 = await callFunction(async () => say(JSON.stringify({ reply: "I've moved it for you!", actions: [] })), del);
  assert.match(fib2.body.reply, /nothing has changed/);
  console.log('PASS 7: the function only passes on safe moves');
}
{
  const w = {}; w.window = w; vm.createContext(w);
  vm.runInContext(fs.readFileSync(path.join(REPO, 'js/lark-moves.js'), 'utf8'), w);
  const st = { settings: {}, ideas: [], posts: [{ id: 'a', title: 'Snacks', date: '2026-12-29', status: 'Ready', script: 'SECRET', notes: 'SECRET', postedLink: 'SECRET' }, { id: 'b', title: 'Old', date: '2026-12-27', status: 'Posted' }], collabs: [{ brand: 'SECRET' }] };
  const wk = w.LarkMoves.buildWeek(st, new Date(2026, 11, 28));
  assert.ok(!JSON.stringify(wk).includes('SECRET'), 'Only titles, dates and statuses are shared');
  assert.equal(wk.today, '2026-12-28');
  const mv = w.LarkMoves.checkMoves(st, [{ type: 'move_post', postId: 'a', date: '2027-01-01' }, { type: 'move_post', postId: 'b', date: '2027-01-01' }, { type: 'move_post', postId: 'a', date: '2027-02-31' }, { type: 'add_post', title: 'New', date: '2027-01-02' }, { type: 'park_idea', title: 'Hats' }]);
  assert.deepEqual([...mv].map((m) => m.type), ['move_post', 'add_post', 'park_idea']);
  const before = JSON.stringify([st.posts, st.ideas]); let n = 0;
  const undo = w.LarkMoves.applyMoves(st, mv, (p) => `${p}${++n}`);
  assert.equal(st.posts[0].date, '2027-01-01'); assert.equal(st.posts.length, 3); assert.equal(st.ideas.length, 1);
  undo();
  assert.equal(JSON.stringify([st.posts, st.ideas]), before, 'Undo puts everything back');
  console.log('PASS 8: moves apply and undo cleanly');
}
console.log('\nALL 8 LARK TESTS PASSED!');
