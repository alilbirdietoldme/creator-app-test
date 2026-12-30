/* Quick Cut: the cutting math. Run with: node tests/quick-cut.test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const window = {};
vm.runInNewContext(fs.readFileSync(new URL('../js/quick-cut.js', import.meta.url), 'utf8'), { window, document: {}, Math });
const Q = window.QuickCut;
let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`PASS: ${name}`); };

const rate = 8000;
const talk = [[0.5, 2.5], [4, 6], [7, 8.5]];
const samples = Float32Array.from({ length: rate * 9 }, (_, i) => {
  const t = i / rate;
  return (talk.some(([a, b]) => t >= a && t < b) ? 0.5 : 0.002) * Math.sin(2 * Math.PI * 200 * t);
});
const db = Q.loudness(samples, rate);

test('quiet parts are cut and every word is kept', () => {
  const parts = Q.findParts(db, 9, 'sharp');
  assert.equal(parts.filter((p) => p.keep).length, 3);
  talk.forEach(([a, b]) => assert.ok(parts.some((p) => p.keep && p.s <= a && p.e >= b)));
  assert.equal(parts[0].s, 0);
  assert.equal(parts.at(-1).e, 9);
  parts.slice(1).forEach((p, i) => assert.equal(p.s, parts[i].e));
});
test('natural leaves more room than super sharp', () => {
  assert.ok(Q.keptLength(Q.findParts(db, 9, 'natural')) > Q.keptLength(Q.findParts(db, 9, 'sharp')));
});
test('a clip with no quiet parts, or no sound, is left whole', () => {
  assert.equal(Q.findParts(Array(100).fill(-20), 2, 'sharp').length, 1);
  assert.equal(Q.findParts([], 2, 'sharp')[0].keep, true);
});
test('split and cut time line up', () => {
  const parts = Q.splitAt([{ s: 0, e: 10, keep: true }], 4);
  parts[0].keep = false;
  assert.equal(parts.length, 2);
  assert.equal(Q.toCutTime(parts, 6), 2);
});
test('captions keep every word and fill the video', () => {
  const caps = Q.timeCaptions('One two three four five. Six, seven', 6);
  assert.equal(caps.map((c) => c.text).join(' '), 'One two three four five. Six, seven');
  assert.ok(Math.abs(caps.at(-1).e - 6) < 1e-9);
  assert.equal(Q.timeCaptions('', 6).length, 0);
});
console.log(`\nALL ${n} QUICK CUT TESTS PASSED!`);
