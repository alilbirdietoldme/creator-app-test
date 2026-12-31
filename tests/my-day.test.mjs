/* My Day: repeats, overlaps, pasted lists, sync. Made-up items only. Run with: node tests/my-day.test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const store = {};
const window = { localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } }, dispatchEvent() {}, addEventListener() {} };
const box = { window, localStorage: window.localStorage, document: { getElementById: () => null, addEventListener() {} }, console, setTimeout };
const load = (f) => vm.runInNewContext(fs.readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8'), box);
load('storage.js');
load('my-day.js');
const { isOn, itemsFor, layout, parseLines } = window.MyDay;
// 2027-01-06 is a Wednesday
const it = (repeat, date = '2027-01-06', more = {}) => ({ id: 'x', title: 'X', date, repeat, time: '09:00', mins: 60, ...more });
assert.equal(isOn(it(''), '2027-01-06'), true);
assert.equal(isOn(it(''), '2027-01-07'), false);
assert.equal(isOn(it('weekly'), '2027-01-13'), true);
assert.equal(isOn(it('weekly'), '2027-01-14'), false);
assert.equal(isOn(it('weekly'), '2026-12-30'), false);
assert.equal(isOn(it('weekdays'), '2027-01-09'), false);
assert.equal(isOn(it('daily', '2027-01-06', { skip: ['2027-01-08'] }), '2027-01-08'), false);
const boxes = layout(itemsFor([it('', undefined, { id: 'a' }), it('', undefined, { id: 'b', time: '09:30' }), it('', undefined, { id: 'c', time: '12:00' })], '2027-01-06'));
assert.deepEqual([...boxes].map((b) => [b.col, b.cols].join()), ['0,2', '1,2', '0,1']);
const p = parseLines('7:30 PM | Plan the week | me | Every Wednesday | 60\n12 AM | Backup | Helper | every day\nAny time | Laundry\nnoonish | Oops', '2026-12-31');
assert.deepEqual([...p.good].map((g) => [g.time, g.who, g.repeat, g.date].join()), ['19:30,,weekly,2027-01-06', '00:00,Helper,daily,2026-12-31', ',,,2026-12-31']);
assert.deepEqual([...p.bad], ['noonish | Oops']);
// Phone and laptop each add something: both survive, and a device that has never heard of My Day can't erase it.
const S = window.Storage;
const a = S.normalizeState({ schedule: [it('daily', undefined, { id: 'one', updatedAt: '2027-01-01T00:00:00Z' })] });
const b = S.normalizeState({ schedule: [it('', undefined, { id: 'two', updatedAt: '2027-01-02T00:00:00Z' })] });
assert.deepEqual([...S.mergeStates(a, b).state.schedule].map((x) => x.id).sort(), ['one', 'two']);
const old = S.normalizeState({}); delete old.schedule;
assert.equal(S.mergeStates(a, old).state.schedule.length, 1);
console.log('PASS: My Day repeats, overlaps, pasted lists and sync');
