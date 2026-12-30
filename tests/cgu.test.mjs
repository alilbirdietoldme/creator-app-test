/* CGU games: every question can be answered. Run with: node tests/cgu.test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const window = {};
vm.runInNewContext(fs.readFileSync(new URL('../js/cgu.js', import.meta.url), 'utf8'), { window, Math, JSON });
const { CARDS, DECKS, mark } = window.CGU;
CARDS.forEach((c) => {
  assert.ok(c.picks.includes(c.right), `${c.id} has its answer`);
  assert.equal(new Set(c.picks).size, c.picks.length, `${c.id} has no repeats`);
  assert.ok(c.why);
});
assert.equal(new Set(CARDS.map((c) => c.id)).size, CARDS.length);
DECKS.forEach((d) => { assert.ok(d.teacher); assert.match(d.link, /^https:\/\//); });
assert.equal(mark(mark([], 'a', false), 'a', false).length, 1);
assert.equal(mark(['a'], 'a', true).length, 0);
console.log(`PASS: all ${CARDS.length} questions have one right answer and a credited teacher`);
