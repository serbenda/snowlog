// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Drawings (.sketch attachments) as bytes: saving, combining two versions and importing a file, on top of the
// drawing engine copied from bsketch (sketch-scene.js).
//
// The engine never writes a drawing past the format's limits (20,000 elements, 5,000 points per line, 10,000
// characters per text, 500 pictures or 60 MB of pictures): `serializeScene` throws Error('over_limits') with
// `.limit`, because opening such a file would cut it. Every caller treats that error as a failed save or a refused
// import, never as a crash. `mergeScenes` never makes such a drawing out of two that fit: when their union would
// pass a limit it gives mine alone with `conflict` and `limit`, and the other version is kept apart like any conflict.

import { parseScene, serializeScene, mergeScenes, MAX_ELEMENTS, MAX_POINTS, MAX_TEXT, MAX_FILES, MAX_FILES_CHARS } from './sketch-scene.js';

// The error the engine throws for a drawing past the limits (the same shape, for a refused import).
export const overLimitsError = (limit) => Object.assign(new Error('over_limits'), { limit });
export const isOverLimits = (e) => e?.message === 'over_limits';

export function readDrawing(bytes) {
  return parseScene(new TextDecoder().decode(bytes));
}

// A drawing's bytes as they are stored. Throws over_limits for a drawing past the limits.
export function drawingBytes(scene) {
  return new TextEncoder().encode(serializeScene(scene));
}

// Combines two versions of a drawing element by element, from the one both started from: { bytes, conflict, limit? }.
// Throws if one of them is not a drawing (the vault then keeps the other version as a copy). If the union would pass
// a limit, the result is my bytes as they are (nothing past the limits is written), with `conflict`, so the other
// version is kept as a copy.
export function mergeDrawing(base, mine, theirs) {
  const r = mergeScenes(readDrawing(base), readDrawing(mine), readDrawing(theirs));
  if (r.limit) return { bytes: mine, conflict: true, limit: r.limit };
  return { bytes: drawingBytes(r.scene), conflict: r.conflict };
}

// Which of the limits a file's drawing passes ('elements', 'points', 'text', 'pictures'), or null, read before the
// engine opens it: opening cuts a file to the limits, and an import must not lose part of a drawing without a word.
// It reads bsketch's format and Excalidraw's (deleted elements don't count; pictures are a data: URL or { dataURL }).
export function fileOverLimits(data) {
  const els = Array.isArray(data?.elements) ? data.elements.filter((e) => e && typeof e === 'object' && !e.isDeleted) : [];
  if (els.length > MAX_ELEMENTS) return 'elements';
  for (const e of els) {
    if (Array.isArray(e.points) && e.points.length > MAX_POINTS) return 'points';
    if (typeof e.text === 'string' && e.text.length > MAX_TEXT) return 'text';
  }
  const files = data?.files && typeof data.files === 'object' ? data.files : {};
  const used = new Set(els.filter((e) => e.type === 'image' && typeof e.fileId === 'string').map((e) => e.fileId));
  let n = 0;
  let chars = 0;
  for (const id of used) {
    if (!Object.hasOwn(files, id)) continue;
    const v = files[id];
    const url = typeof v === 'string' ? v : v?.dataURL;
    if (typeof url !== 'string') continue;
    n += 1;
    chars += url.length;
  }
  return n > MAX_FILES || chars > MAX_FILES_CHARS ? 'pictures' : null;
}

// A .sketch or .excalidraw file → the bytes of the drawing to store. Throws bad_file if it isn't a drawing, and
// over_limits (with `limit`) if it passes the limits: refused, instead of stored cut.
export function importDrawing(bytes) {
  const text = new TextDecoder().decode(bytes);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('bad_file');
  }
  const limit = fileOverLimits(data);
  if (limit) throw overLimitsError(limit);
  return drawingBytes(parseScene(text));
}
