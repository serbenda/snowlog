// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Drawings (.sketch attachments) as bytes: saving, combining two versions, opening and importing a file, on top of
// the drawing engine copied from bsketch (sketch-scene.js).
//
// The engine never writes a drawing past the format's limits (20,000 elements, 5,000 points per line, 10,000
// characters per text, 500 pictures or 60 MB of pictures): `serializeScene` throws Error('over_limits') with
// `.limit`, because opening such a file would cut it. Every caller treats that error as a failed save or a refused
// import, never as a crash. `mergeScenes` never makes such a drawing out of two that fit: when their union would
// pass a limit it gives mine alone with `conflict` and `limit`, and the other version is kept apart like any conflict.
// Opening a file cuts it to the limits without a word; `loadDrawing` says what was cut, so an import past the limits
// is refused and a stored drawing past them opens read-only (saving it would make the cut permanent).

import { parseScene, sceneFrom, serializeScene, mergeScenes, overLimits, isImageData, TYPES, MAX_ELEMENTS, MAX_POINTS, MAX_TEXT, MAX_NOTES, MAX_IMAGE_CHARS, MAX_FILE_BYTES } from './sketch-scene.js';

// The error the engine throws for a drawing past the limits (the same shape, for a refused import).
export const overLimitsError = (limit) => Object.assign(new Error('over_limits'), { limit });
export const isOverLimits = (e) => e?.message === 'over_limits';

// Which limit a scene is past (or null), WITHOUT serializing it: `serializeScene` runs the same check and throws,
// so the save can fail fast here and then serialize the scene only once. Keeps the engine call in this module.
export const drawingLimit = (scene) => overLimits(scene);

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

// What opening cut from a file ('elements', 'points', 'text', 'pictures', 'picture_type'), or null if nothing: the
// parsed scene compared with the file it came from. The engine cuts the file's element list at MAX_ELEMENTS before
// anything else (deleted Excalidraw elements included), cuts points and texts (Excalidraw's text is
// `originalText ?? text`; a frame's name at 100 characters and its speaker notes at MAX_NOTES, as 'text'), and keeps
// a picture only if it is a PNG, JPEG, GIF or WebP data URL that fits (each up to ~7.5 MB, at most 500 and 60 MB, in
// the order of the file's `files`): anything a kept element had that the scene lacks was lost. A picture of another
// type (SVG, for one) or a damaged one is 'picture_type', not a limit. Elements of unknown types (and Excalidraw's
// deleted ones) were never part of the drawing, so they don't count.
const EXCALIDRAW_TYPES = new Set(['rectangle', 'ellipse', 'diamond', 'line', 'arrow', 'freedraw', 'text', 'image', 'frame', 'magicframe']);
const FRAME_NAME = 100; // the engine's cut for a frame's name (cleanElement)
export function lostOnOpen(data, scene) {
  const excalidraw = data?.type === 'excalidraw';
  const live = (e) => !!e && typeof e === 'object' && (excalidraw ? !e.isDeleted && EXCALIDRAW_TYPES.has(e.type) : TYPES.includes(e.type));
  const raw = Array.isArray(data?.elements) ? data.elements : [];
  if (raw.length > MAX_ELEMENTS && raw.slice(MAX_ELEMENTS).some(live)) return 'elements';
  const kept = raw.slice(0, MAX_ELEMENTS).filter(live);
  for (const e of kept) {
    if (Array.isArray(e.points) && e.points.length > MAX_POINTS) return 'points';
    const text = excalidraw ? (e.originalText ?? e.text) : e.text;
    if (typeof text === 'string' && text.length > MAX_TEXT) return 'text';
    if (e.type === 'frame' || e.type === 'magicframe') {
      // Measured as the engine keeps them (spaces collapsed in names, line ends made \n in notes, both trimmed).
      if (typeof e.name === 'string' && e.name.replace(/\s+/g, ' ').trim().length > FRAME_NAME) return 'text';
      if (!excalidraw && typeof e.notes === 'string' && e.notes.replace(/\r\n?/g, '\n').trim().length > MAX_NOTES) return 'text';
    }
  }
  const files = data?.files && typeof data.files === 'object' ? data.files : {};
  const have = scene.files || {};
  let bad = false;
  for (const e of kept) {
    if (e.type !== 'image' || typeof e.fileId !== 'string' || !Object.hasOwn(files, e.fileId)) continue;
    const v = files[e.fileId];
    const url = typeof v === 'string' ? v : v?.dataURL;
    // A picture the file has for this element that opening didn't keep: past the limits (too big on its own, or
    // pushed out by the count or the total), or of a type the engine doesn't take, or damaged.
    if (typeof url !== 'string' || !url.startsWith('data:image/') || Object.hasOwn(have, e.fileId)) continue;
    if (url.length <= MAX_IMAGE_CHARS && !isImageData(url)) bad = true;
    else return 'pictures';
  }
  return bad ? 'picture_type' : null;
}

// A .sketch or .excalidraw file's bytes → { scene, lost }: the drawing as the engine opens it, and what opening cut
// (lostOnOpen). Throws bad_file if it isn't a drawing, and over_limits ('file') past the engine's file size. The
// file is parsed once: `JSON.parse` here (also needed for the lostOnOpen compare), then the engine's `sceneFrom`
// validates that same object — `parseScene(text)` is exactly `JSON.parse` followed by `sceneFrom`, so this reuses
// the parsed object instead of handing the engine the text to parse again, with identical validation and errors.
export function loadDrawing(bytes) {
  if (bytes.length > MAX_FILE_BYTES) throw overLimitsError('file');
  const text = new TextDecoder().decode(bytes);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('bad_file');
  }
  const scene = sceneFrom(data);
  return { scene, lost: lostOnOpen(data, scene) };
}

// A .sketch or .excalidraw file → the bytes of the drawing to store. Throws bad_file if it isn't a drawing, and
// over_limits (with `limit`) if opening it would cut something, or bad_picture if a picture would be lost because
// of its type or damage: refused, instead of stored cut.
export function importDrawing(bytes) {
  const { scene, lost } = loadDrawing(bytes);
  if (lost === 'picture_type') throw new Error('bad_picture');
  if (lost) throw overLimitsError(lost);
  return drawingBytes(scene);
}
