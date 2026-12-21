// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Drawings as bytes (drawing.js) with the engine copied from bsketch, which never writes a drawing past the format's
// limits: a save over them fails without writing, a merge over them keeps the other version apart, and an import
// over them is refused instead of stored cut.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawingBytes, readDrawing, mergeDrawing, importDrawing, loadDrawing, lostOnOpen, isOverLimits } from '../public/js/drawing.js';
import { emptyScene, overLimits, MAX_ELEMENTS, MAX_POINTS, MAX_TEXT, MAX_NOTES, MAX_FILE_BYTES } from '../public/js/sketch-scene.js';

const box = (id, x = 0) => ({ id, type: 'rectangle', x, y: 0, w: 10, h: 10, seed: 1 });
const boxes = (prefix, n) => Array.from({ length: n }, (_, i) => box(`${prefix}${i}`, i));
const scene = (elements) => ({ ...emptyScene(), elements });
const enc = (o) => new TextEncoder().encode(JSON.stringify(o));

test('a drawing within the limits saves and reads back as it was', () => {
  const s = scene([box('a'), { id: 't', type: 'text', x: 0, y: 0, w: 10, h: 10, seed: 1, text: 'x'.repeat(MAX_TEXT) }]);
  assert.deepEqual(readDrawing(drawingBytes(s)).elements.map((e) => e.id), ['a', 't']);
});

test('a save over the limits fails with over_limits and its limit, and writes nothing', () => {
  for (const [limit, s] of [
    ['elements', scene(boxes('e', MAX_ELEMENTS + 1))],
    ['points', scene([{ id: 'l', type: 'line', x: 0, y: 0, seed: 1, points: Array.from({ length: MAX_POINTS + 1 }, (_, i) => ({ x: i, y: 0 })) }])],
    ['text', scene([{ id: 't', type: 'text', x: 0, y: 0, w: 10, h: 10, seed: 1, text: 'x'.repeat(MAX_TEXT + 1) }])],
  ]) {
    let bytes = null;
    assert.throws(() => { bytes = drawingBytes(s); }, (e) => isOverLimits(e) && e.limit === limit, limit);
    assert.equal(bytes, null);
  }
});

test('a merge over the limits gives my bytes untouched, as a conflict with the limit', () => {
  const half = MAX_ELEMENTS / 2 + 1;
  const base = drawingBytes(scene([box('b')]));
  const mine = drawingBytes(scene([box('b'), ...boxes('m', half)]));
  const theirs = drawingBytes(scene([box('b'), ...boxes('t', half)]));
  const r = mergeDrawing(base, mine, theirs);
  assert.equal(r.bytes, mine, 'nothing past the limits is serialized');
  assert.equal(r.conflict, true, 'so the other version is kept as a copy');
  assert.equal(r.limit, 'elements');
  assert.equal(overLimits(readDrawing(r.bytes)), null);
  // Within the limits, both sides are combined as before.
  const ok = mergeDrawing(base, drawingBytes(scene([box('b'), box('m')])), drawingBytes(scene([box('b'), box('t')])));
  assert.equal(ok.conflict, false);
  assert.equal(ok.limit, undefined);
  assert.deepEqual(readDrawing(ok.bytes).elements.map((e) => e.id).sort(), ['b', 'm', 't']);
  // Not a drawing: it throws, and the vault keeps the other version as a copy.
  assert.throws(() => mergeDrawing(base, mine, new TextEncoder().encode('not json')));
});

test('an import over the limits is refused, not stored cut; sketch and Excalidraw files alike', () => {
  const refused = (data, limit) => assert.throws(() => importDrawing(enc(data)), (e) => isOverLimits(e) && e.limit === limit, limit);
  refused({ type: 'sketch', version: 1, elements: boxes('e', MAX_ELEMENTS + 1) }, 'elements');
  refused({ type: 'sketch', version: 1, elements: [{ id: 't', type: 'text', x: 0, y: 0, w: 1, h: 1, text: 'x'.repeat(MAX_TEXT + 1) }] }, 'text');
  refused({ type: 'excalidraw', elements: [{ id: 'f', type: 'freedraw', x: 0, y: 0, points: Array.from({ length: MAX_POINTS + 1 }, (_, i) => [i, 0]) }] }, 'points');
  // Excalidraw: the element list is cut at MAX_ELEMENTS before deleted ones are skipped, so deleted ones count for the
  // cut, but losing only deleted ones loses nothing.
  const exBox = (id, isDeleted = false) => ({ id, type: 'rectangle', x: 0, y: 0, width: 1, height: 1, isDeleted });
  const deletedFirst = [...Array.from({ length: MAX_ELEMENTS }, (_, i) => exBox(`d${i}`, true)), exBox('live')];
  refused({ type: 'excalidraw', elements: deletedFirst }, 'elements');
  const deletedLast = [exBox('live'), ...Array.from({ length: MAX_ELEMENTS }, (_, i) => exBox(`d${i}`, true))];
  assert.deepEqual(readDrawing(importDrawing(enc({ type: 'excalidraw', elements: deletedLast }))).elements.map((e) => e.id), ['live']);
  // A .sketch file has no deleted elements: one marked isDeleted is drawn, and counts.
  const marked = Array.from({ length: MAX_ELEMENTS + 1 }, (_, i) => ({ ...box(`s${i}`, i), isDeleted: true }));
  refused({ type: 'sketch', version: 1, elements: marked }, 'elements');
  // Excalidraw's text is originalText when it has one (text is only its wrapped copy).
  refused({ type: 'excalidraw', elements: [{ id: 't', type: 'text', x: 0, y: 0, width: 1, height: 1, text: 'short', originalText: 'x'.repeat(MAX_TEXT + 1) }] }, 'text');
  // Pictures: unused entries listed first can push out a used one (the engine keeps the first 500 entries).
  const pic = 'data:image/png;base64,AA==';
  const image = (id, fileId) => ({ id, type: 'image', x: 0, y: 0, w: 10, h: 10, fileId });
  const unusedFirst = { ...Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`u${i}`, pic])), used: pic };
  refused({ type: 'sketch', version: 1, elements: [image('i', 'used')], files: unusedFirst }, 'pictures');
  // Unused pictures alone lose nothing (they were never part of the drawing).
  assert.equal(lostOnOpen({ type: 'sketch', elements: [], files: unusedFirst }, emptyScene()), null);
  // A used picture over ~7.5 MB (10 MB of base64) is dropped on opening: refused.
  const huge = `data:image/png;base64,${'A'.repeat(10 * 1024 * 1024 + 4)}`;
  refused({ type: 'sketch', version: 1, elements: [image('i', 'big')], files: { big: huge } }, 'pictures');
  refused({ type: 'excalidraw', elements: [{ id: 'i', type: 'image', x: 0, y: 0, width: 10, height: 10, fileId: 'big' }], files: { big: { dataURL: huge } } }, 'pictures');
  // A used picture that fits is kept.
  assert.deepEqual(Object.keys(readDrawing(importDrawing(enc({ type: 'sketch', version: 1, elements: [image('i', 'p')], files: { p: pic } }))).files), ['p']);
  // A file past the engine's size isn't read at all.
  assert.throws(() => loadDrawing({ length: MAX_FILE_BYTES + 1 }), (e) => isOverLimits(e) && e.limit === 'file');
  // Within the limits it is stored; not a drawing is bad_file.
  assert.deepEqual(readDrawing(importDrawing(enc({ type: 'sketch', version: 1, elements: [box('a')] }))).elements.map((e) => e.id), ['a']);
  assert.throws(() => importDrawing(new TextEncoder().encode('{nope')), /bad_file/);
  assert.throws(() => importDrawing(enc({ type: 'other' })), /bad_file/);
});

test('opening a stored drawing says what opening cut, so the app can open it read-only', () => {
  const over = loadDrawing(enc({ type: 'sketch', version: 1, elements: boxes('e', MAX_ELEMENTS + 5) }));
  assert.equal(over.lost, 'elements');
  assert.equal(over.scene.elements.length, MAX_ELEMENTS, 'the scene is the cut one: saving it would lose the rest');
  const fine = loadDrawing(drawingBytes(scene([box('a'), box('b')])));
  assert.equal(fine.lost, null);
  assert.deepEqual(fine.scene.elements.map((e) => e.id), ['a', 'b']);
});

// P32: loadDrawing parses the file only ONCE (the engine exports sceneFrom, so the already-parsed object feeds the
// validation directly instead of re-parsing the text), with behaviour identical to the old parse-twice path for a
// valid scene, an over-limit scene (cut, not thrown) and a non-JSON / non-drawing file (bad_file).
test('loadDrawing parses the file once and behaves identically (valid, over-limit, bad_file)', () => {
  const bytes = enc({ type: 'sketch', version: 1, elements: [box('a'), box('b')] });
  const real = JSON.parse;
  let calls = 0;
  JSON.parse = (...args) => { calls += 1; return real(...args); };
  let loaded;
  try { loaded = loadDrawing(bytes); } finally { JSON.parse = real; }
  assert.equal(calls, 1, 'the file is parsed exactly once');
  // Identical result to readDrawing (which is parseScene(text) = JSON.parse + sceneFrom): the single validation path.
  assert.deepEqual(loaded.scene.elements.map((e) => e.id), readDrawing(bytes).elements.map((e) => e.id));
  assert.equal(loaded.lost, null);
  // Over the element limit: opening still cuts to the limit and reports it (never throws here).
  const over = loadDrawing(enc({ type: 'sketch', version: 1, elements: boxes('e', MAX_ELEMENTS + 3) }));
  assert.equal(over.lost, 'elements');
  assert.equal(over.scene.elements.length, MAX_ELEMENTS);
  // Non-JSON and a valid-JSON non-drawing both still throw bad_file.
  assert.throws(() => loadDrawing(new TextEncoder().encode('{nope')), /bad_file/);
  assert.throws(() => loadDrawing(enc({ type: 'other' })), /bad_file/);
});

test('a frame\'s speaker notes past MAX_NOTES or a name past 100 characters count as cut text', () => {
  const frame = (extra) => ({ type: 'sketch', version: 1, elements: [{ id: 'f', type: 'frame', x: 0, y: 0, w: 100, h: 100, seed: 1, ...extra }] });
  const refused = (data, limit) => assert.throws(() => importDrawing(enc(data)), (e) => isOverLimits(e) && e.limit === limit, limit);
  refused(frame({ notes: 'n'.repeat(MAX_NOTES + 1) }), 'text');
  refused(frame({ name: 'x'.repeat(101) }), 'text');
  refused({ type: 'excalidraw', elements: [{ id: 'f', type: 'frame', x: 0, y: 0, width: 100, height: 100, name: 'x'.repeat(101) }] }, 'text');
  assert.equal(loadDrawing(enc(frame({ notes: 'n'.repeat(MAX_NOTES + 1) }))).lost, 'text', 'a stored one opens read-only');
  // Measured as the engine keeps them: what its trimming or collapsing removes was never content.
  const kept = readDrawing(importDrawing(enc(frame({ name: `  ${'x'.repeat(50)}      ${'y'.repeat(49)}  `, notes: `\r\n${'n'.repeat(MAX_NOTES)}\r\n` })))).elements[0];
  assert.equal(kept.name.length, 100);
  assert.equal(kept.notes.length, MAX_NOTES);
});

test('a picture of another type or a damaged one is its own reason, not the limits', () => {
  const image = (id, fileId) => ({ id, type: 'image', x: 0, y: 0, w: 10, h: 10, seed: 1, fileId });
  const svg = 'data:image/svg+xml;base64,PHN2Zy8+';
  const damaged = 'data:image/png;base64,***';
  for (const bad of [svg, damaged, { dataURL: svg }]) {
    const data = { type: 'sketch', version: 1, elements: [image('i', 'p')], files: { p: bad } };
    assert.throws(() => importDrawing(enc(data)), (e) => e.message === 'bad_picture' && !isOverLimits(e));
    assert.equal(loadDrawing(enc(data)).lost, 'picture_type', 'a stored one still opens read-only');
  }
  // A picture past the limits in the same file is reported as the limits (the stronger reason).
  const both = { type: 'sketch', version: 1, elements: [image('i', 'p'), image('j', 'q')], files: { p: svg, q: `data:image/png;base64,${'A'.repeat(10 * 1024 * 1024 + 4)}` } };
  assert.equal(loadDrawing(enc(both)).lost, 'pictures');
});
