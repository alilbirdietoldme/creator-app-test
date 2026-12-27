/**
 * Comment Scrubber tab & small Birdie icon verification suite (zero external deps).
 * Run with: node tests/comment-scrubber-tab.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');

const appJs = fs.readFileSync(path.join(REPO, 'js/app.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');
const stylesCss = fs.readFileSync(path.join(REPO, 'css/styles.css'), 'utf8');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.toString('ascii', 1, 4), 'PNG', `${path.basename(filePath)} must be a valid PNG`);
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

test('No cross-origin iframe in Comment Scrubber view (prevents lost work on renderAll and partitioned Google Sign-In)', () => {
  const fnStart = appJs.indexOf('function renderScrubberView(');
  assert.ok(fnStart !== -1, 'renderScrubberView must exist in js/app.js');
  const fnBody = appJs.slice(fnStart, appJs.indexOf('function buildCollabCalChipHTML', fnStart));

  assert.doesNotMatch(fnBody, /<iframe\b/i, 'renderScrubberView must not mount a cross-origin iframe');
  assert.doesNotMatch(fnBody, /scrubberEmbedFrame/i, 'Old iframe element ID should be removed');
  assert.doesNotMatch(fnBody, /Signed out inside this frame/i, 'Old broken frame tip must be removed');
});

test('Comment Scrubber view renders one big "Open Comment Scrubber" button and accurate tip', () => {
  const fnStart = appJs.indexOf('function renderScrubberView(');
  const fnBody = appJs.slice(fnStart, appJs.indexOf('function buildCollabCalChipHTML', fnStart));

  assert.match(fnBody, /id="openCommentScrubberBtn"/, 'Must render #openCommentScrubberBtn');
  assert.match(fnBody, /href="\$\{COMMENT_SCRUBBER_URL\}"/, 'Button must link to COMMENT_SCRUBBER_URL');
  assert.match(fnBody, /target="_blank"/, 'Button must open in a dedicated tab');
  assert.match(fnBody, /rel="noopener noreferrer"/, 'External tab link must include rel="noopener noreferrer"');
  assert.match(fnBody, /Open Comment Scrubber/, 'Button label must say Open Comment Scrubber');
  assert.match(fnBody, /Google Sign-In works reliably on laptop and phone/, 'Tip must accurately explain why it opens in its own tab');
  assert.match(fnBody, /icons\/icon-192\.png\?v=5/, 'Launcher card should display updated Birdie icon');
  assert.match(appJs, /const COMMENT_SCRUBBER_URL = 'https:\/\/comment-scrubber\.cloud\.run';/);
});

test('Desktop sidebar and mobile More menu both navigate to scrubber view', () => {
  assert.match(indexHtml, /data-view="scrubber"\s+id="navScrubber"/, 'Desktop nav must have #navScrubber');
  assert.match(appJs, /data-jump="scrubber"/, 'Mobile More menu must include Comment Scrubber');
  assert.match(appJs, /else if \(ui\.view === 'scrubber'\)\s*\{\s*renderScrubberView\(mount\);/, 'renderAll must route scrubber view');
});

test('Zero green CSS in Comment Scrubber launcher styles', () => {
  const idx = stylesCss.indexOf('Comment Scrubber Launcher View');
  assert.ok(idx !== -1, 'Comment Scrubber Launcher View CSS section must exist');
  const slice = stylesCss.slice(idx);
  const greenMatch = slice.match(/\bgreen\b|#[0-9a-f]{2}[89a-f][0-9a-f][0-5][0-9a-f]/i);
  assert.equal(greenMatch, null, `Found forbidden green CSS token: ${greenMatch}`);
});

test('Icon PNGs have expected dimensions and cache-busted links in index.html', () => {
  assert.deepEqual(readPngDimensions(path.join(REPO, 'icons/favicon-32.png')), { width: 32, height: 32 });
  assert.deepEqual(readPngDimensions(path.join(REPO, 'icons/favicon-64.png')), { width: 64, height: 64 });
  assert.deepEqual(readPngDimensions(path.join(REPO, 'icons/icon-192.png')), { width: 192, height: 192 });
  assert.deepEqual(readPngDimensions(path.join(REPO, 'icons/apple-touch-icon.png')), { width: 180, height: 180 });
  assert.deepEqual(readPngDimensions(path.join(REPO, 'icons/icon-512.png')), { width: 512, height: 512 });

  assert.match(indexHtml, /href="icons\/favicon-32\.png\?v=5"/);
  assert.match(indexHtml, /href="icons\/favicon-64\.png\?v=5"/);
  assert.match(indexHtml, /href="icons\/icon-192\.png\?v=5"/);
  assert.match(indexHtml, /href="icons\/apple-touch-icon\.png\?v=5"/);
  assert.match(indexHtml, /href="css\/styles\.css\?v=5"/);
  assert.match(indexHtml, /src="js\/app\.js\?v=5"/);
});

test('Public repo hygiene: no personal email addresses or API keys in modified files', () => {
  for (const [name, content] of [['index.html', indexHtml], ['js/app.js', appJs], ['css/styles.css', stylesCss]]) {
    assert.doesNotMatch(content, /@gmail\.com/i, `${name} must not contain personal Gmail addresses`);
    assert.doesNotMatch(content, /AIza[0-9A-Za-z_-]{20,}/, `${name} must not contain Google API keys`);
  }
});

console.log(`\nAll ${passed} Comment Scrubber tab tests passed.`);
