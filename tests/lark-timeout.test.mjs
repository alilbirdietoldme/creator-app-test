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
  const fetchImpl = (url, o) => (String(url).startsWith('https://db.example.test') ? Promise.resolve({ ok: true, json: async () => ({ id: 'u1' }) }) : gemini(url, o));
  let handler;
  let asked = 0;
  const ctx = {
    console: { ...console, error() {} }, Response, Request, URL, JSON, encodeURIComponent,
    Deno: { env: { get: (k) => secrets[k] }, serve: (h) => { handler = h; } },
    AbortSignal: { timeout: (ms) => { asked = ms; return AbortSignal.timeout(20); } },
    fetch: fetchImpl
  };
  vm.createContext(ctx);
  vm.runInContext(stripTypeScriptTypes(fnSrc), ctx);
  const res = await handler(new Request('https://example.test', { method: 'POST', headers: { authorization: 'Bearer fake' }, body: JSON.stringify(payload) }));
  return { status: res.status, body: await res.json(), asked };
}

{
  const keepAlive = setInterval(() => {}, 5);
  const r = await callFunction(hang);
  assert.equal(r.status, 500);
  assert.match(r.body.error, SLOW);
  assert.equal(r.asked, 25000);
  assert.equal((await callFunction(hang, { mode: 'draft_pack' })).asked, 60000);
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
console.log('\nALL 5 LARK TIMEOUT TESTS PASSED!');
