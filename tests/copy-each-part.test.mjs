/**
 * Copy each part of the posting pack: headings are never copied, and SEO always comes in from the Sheet.
 * Run with: node tests/copy-each-part.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const win = {};
win.window = win;
vm.runInNewContext(fs.readFileSync(path.join(REPO, 'js/sheet-import.js'), 'utf8'), Object.assign(win, { console }));
const SI = win.SheetImport;

const pack = [
  '## TikTok caption', 'A crime was committed. #catmom', '',
  '## Pinned comment', 'Should I press charges?', '',
  '## Reply: does it hurt?', 'She was fine!', '',
  '## SEO keywords (hide in the video background, not the caption)', 'cat hair, cat brush', '',
  '## Before posting', '1. Upload the FINAL copy'
].join('\n');

const parsed = SI.parsePostingPackSections(pack);
assert.equal(parsed.seoKeywords, 'cat hair, cat brush', 'SEO with extra words in its heading must import');
assert.equal(parsed.caption, 'A crime was committed. #catmom');
console.log('PASS: SEO keywords import even when the heading has extra words');

const list = SI.listPostingPackSections(pack);
assert.equal(list.length, 5);
list.forEach((s) => assert.ok(!s.body.includes('##') && !s.body.startsWith(s.heading)));
assert.equal(list[2].body, 'She was fine!');
assert.equal(list[2].field, '');
assert.equal(list[3].field, 'seoKeywords');
console.log('PASS: every part is split out with no label in the text');

assert.equal(SI.listPostingPackSections('').length, 0);
assert.equal(SI.listPostingPackSections('Just text')[0].body, 'Just text');
console.log('PASS: empty packs and packs with no headings are safe');
