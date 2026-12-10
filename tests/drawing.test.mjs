// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Drawings as bytes (drawing.js) with the engine copied from bsketch, which never writes a drawing past the format's
// limits: a save over them fails without writing, a merge over them keeps the other version apart, and an import
// over them is refused instead of stored cut.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawingBytes, readDrawing, mergeDrawing, importDrawing, fileOverLimits, isOverLimits } from '../public/js/drawing.js';
import { emptyScene, overLimits, MAX_ELEMENTS, MAX_POINTS, MAX_TEXT } from '../public/js/sketch-scene.js';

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
  // Excalidraw's deleted elements don't count.
  const deleted = Array.from({ length: MAX_ELEMENTS + 1 }, (_, i) => ({ id: `d${i}`, type: 'rectangle', x: 0, y: 0, width: 1, height: 1, isDeleted: i > 0 }));
  assert.equal(fileOverLimits({ type: 'excalidraw', elements: deleted }), null);
  assert.equal(readDrawing(importDrawing(enc({ type: 'excalidraw', elements: deleted }))).elements.length, 1);
  // Unused pictures don't count; used ones do.
  assert.equal(fileOverLimits({ elements: [], files: Object.fromEntries(Array.from({ length: 600 }, (_, i) => [`p${i}`, 'data:image/png;base64,AA=='])) }), null);
  const used = Array.from({ length: 501 }, (_, i) => ({ id: `i${i}`, type: 'image', fileId: `p${i}` }));
  assert.equal(fileOverLimits({ elements: used, files: Object.fromEntries(used.map((e) => [e.fileId, { dataURL: 'data:image/png;base64,AA==' }])) }), 'pictures');
  // Within the limits it is stored; not a drawing is bad_file.
  assert.deepEqual(readDrawing(importDrawing(enc({ type: 'sketch', version: 1, elements: [box('a')] }))).elements.map((e) => e.id), ['a']);
  assert.throws(() => importDrawing(new TextEncoder().encode('{nope')), /bad_file/);
  assert.throws(() => importDrawing(enc({ type: 'other' })), /bad_file/);
});
