// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// The interface's languages: every dictionary translates the same strings, keeps their {holes}, and only holds
// strings the code really shows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LANGS, pickLang, translator, fill, dictionaries } from '../public/js/i18n.js';

const app = readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
// The copied drawing engine builds its UI from English literals that Snowlog translates through the createSketch
// `t` seam (app.js), so its strings are shown by the interface too and belong in the dictionaries.
const engine = readFileSync(new URL('../public/js/sketch-editor.js', import.meta.url), 'utf8');

// Blanks comments (keeping line breaks and every string literal intact) so a regex over the result can't be thrown
// off by an apostrophe or `tr(` inside a comment. Strings — '…', "…" and `…` templates — are copied through.
function stripComments(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') { out += ' '; i++; } continue; }
    if (c === '/' && src[i + 1] === '*') { out += '  '; i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { out += src[i] === '\n' ? '\n' : ' '; i++; } out += '  '; i += 2; continue; }
    if (c === "'" || c === '"' || c === '`') { // copy the whole string/template verbatim (templates may hold tr('…'))
      out += c; i++;
      while (i < n) { out += src[i]; if (src[i] === '\\') { out += src[i + 1] ?? ''; i += 2; continue; } if (src[i] === c) { i++; break; } i++; }
      continue;
    }
    out += c; i++;
  }
  return out;
}
// The English strings the engine passes through the translator: every `tr('…')` argument (including inside template
// `${…}`), every `title`/`aria-label` string literal that `ui()` auto-translates, and concatenated `'a' + 'b'`
// screen-reader children (the keyboard-help text). Computed from comment-free source.
function engineSeamStrings(src) {
  const code = stripComments(src);
  const lit = String.raw`(['"])((?:\\.|(?!\1).)*)\1`;
  const out = new Set();
  const unesc = (raw) => { try { return JSON.parse(`"${raw.replace(/\\'/g, "'").replace(/(?<!\\)"/g, '\\"')}"`); } catch { return raw.replace(/\\'/g, "'"); } };
  for (const m of code.matchAll(new RegExp(String.raw`\btr\(\s*${lit}`, 'g'))) out.add(unesc(m[2]));
  for (const m of code.matchAll(new RegExp(String.raw`(?:\btitle|['"]?aria-label['"]?)\s*:\s*${lit}`, 'g'))) out.add(unesc(m[2]));
  // 'a' + 'b' (+ 'c' …) concatenations → the full string (kept when it reads like prose, e.g. the help text).
  for (const m of code.matchAll(new RegExp(`${lit}(?:\\s*\\+\\s*${lit})+`, 'g'))) {
    const parts = [...m[0].matchAll(new RegExp(lit, 'g'))].map((p) => unesc(p[2]));
    const merged = parts.join('');
    if (/[a-z] [a-z]/.test(merged) && merged.length > 24) out.add(merged);
  }
  return out;
}
const engineSeam = engineSeamStrings(engine);

const holes = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
// How a string appears in a JS source: as a string literal ('…' with \' escaped) or as a JSON-quoted literal.
const inJs = (src, s) => src.includes(`'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`) || src.includes(JSON.stringify(s));
// How a string appears in the source: a literal in app.js or the engine (or a concatenated engine seam string, e.g.
// the keyboard-help text built from several literals), or HTML text in index.html.
const inSource = (s) => inJs(app, s) || inJs(engine, s) || engineSeam.has(s)
  || html.includes(s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')) || html.includes(s);

test('the language: the chosen one, else the browser\'s, else English', () => {
  assert.equal(pickLang('ca', ['fr-FR']), 'fr', 'a language no longer offered (Catalan): the browser\'s');
  assert.equal(pickLang('auto', ['pt-PT', 'en']), 'pt');
  assert.equal(pickLang('auto', ['ru-RU']), 'en');
  assert.equal(pickLang('auto', ['de-DE']), 'de');
  assert.equal(pickLang('auto', ['it-IT', 'en']), 'it');
  assert.equal(pickLang('auto', ['ca-ES', 'es']), 'es');
  assert.equal(pickLang('xx'), 'en');
  assert.equal(translator('en')('Unlock'), 'Unlock');
  assert.equal(translator('es')('A string nobody translated'), 'A string nobody translated');
  assert.equal(fill('{a} and {b}', { a: 1 }), '1 and {b}');
});

test('every language translates the same strings, keeping their {holes}', () => {
  const keys = Object.keys(dictionaries.es).sort();
  assert.ok(keys.length > 400, `${keys.length} strings`);
  for (const lang of LANGS.filter((l) => l !== 'en')) {
    const d = dictionaries[lang];
    assert.deepEqual(Object.keys(d).sort(), keys, `${lang} has the same strings as es`);
    for (const [k, v] of Object.entries(d)) {
      assert.equal(typeof v, 'string', `${lang}: ${k}`);
      assert.ok(v.trim(), `${lang}: empty translation for ${k}`);
      assert.deepEqual(holes(v), holes(k), `${lang}: the holes of “${k}”`);
    }
  }
});

test('the dictionaries only hold strings the interface shows', () => {
  const orphans = Object.keys(dictionaries.es).filter((k) => !inSource(k));
  assert.deepEqual(orphans, [], 'strings no longer in app.js or index.html');
});

// P29 (part B, Codex finding 4): the drawing editor (copied engine, sketch-editor.js) builds its UI from English
// literals that Snowlog translates through the createSketch `t` seam (app.js). Membership-in-source is not enough:
// a string reached through `tr(...)` inside a template interpolation, a translated `title`/`aria-label`, or a
// concatenated screen-reader child, is a runtime seam string too, and if a dictionary lacks it the engine falls
// back to English for that language. `engineSeam` (above) extracts them; each must be in all seven dictionaries.
test('every string the drawing engine shows through the translator is in all the dictionaries', () => {
  const seam = [...engineSeam];
  assert.ok(seam.length > 40, `only found ${seam.length} engine seam strings — the scan may be broken`);
  for (const lang of LANGS.filter((l) => l !== 'en')) {
    const missing = seam.filter((s) => !Object.hasOwn(dictionaries[lang], s));
    assert.deepEqual(missing.map((s) => (s.length > 50 ? `${s.slice(0, 47)}…` : s)), [], `${lang} is missing engine strings`);
  }
});

// Codex confirmation finding 2: the source scan above only sees literal `tr('…')`, `title`/`aria-label` and
// concatenations. Other seam strings reach `tr` INDIRECTLY and the scan can't see them, so a future engine re-copy
// could drop them from the dictionaries and still pass: tool names go through `tr(label)` from the TOOLS array and
// `ui()`; element names through `tr(NAMES[type])`; "Grid on/off" through a conditional; style-panel labels are bare
// `ui()` children. These representative indirect seam strings must stay translated in every language. (They all
// exist today — this guards against a silent regression.)
const INDIRECT_SEAM = [
  // TOOLS labels (toolbar title/aria-label and the selected-tool name, via tr(label))
  'Select', 'Pan the canvas', 'Rectangle', 'Diamond', 'Ellipse', 'Arrow', 'Line', 'Pencil', 'Text', 'Frame', 'Eraser',
  // the grid toggle status (a conditional tr argument)
  'Grid on', 'Grid off',
  // element names for the single-selection status (tr(NAMES[type]))
  'rectangle', 'ellipse', 'diamond', 'line', 'arrow', 'text', 'image', 'frame',
  // style-panel labels built as bare ui() children
  'Stroke', 'Fill', 'Width', 'Style', 'Sloppiness', 'Sharp', 'Round',
];
test('indirect drawing-engine seam strings (tool/element names, Grid on/off, style labels) are translated everywhere', () => {
  for (const lang of LANGS.filter((l) => l !== 'en')) {
    const missing = INDIRECT_SEAM.filter((s) => !Object.hasOwn(dictionaries[lang], s));
    assert.deepEqual(missing, [], `${lang} is missing indirect engine seam strings`);
  }
  // Guard the list itself: these English strings must still be present in the engine source (else the test is stale).
  for (const s of INDIRECT_SEAM) assert.ok(engine.includes(`'${s}'`), `"${s}" is no longer in the engine source — update INDIRECT_SEAM`);
});
