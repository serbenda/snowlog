// Copied from serbenda/bsketch (js/scene.js, commit f99a8e7) by scripts/update-sketch.mjs. Do not edit here.
// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. bsketch-7f3a9c2e
// A drawing's scene: a list of elements with their style. Pure functions (no DOM) to create, measure,
// hit-test, move, rotate, resize, bind, save, open (also .excalidraw) and turn into strokes.
//
// Besides x, y, w, h and the style, an element can have:
//   angle         rotation in radians around its center (shapes and text)
//   group         group id: selected and moved together
//   containerId   (text) the shape that holds it: centered inside, follows it
//   startId/endId (arrow) the shapes each end is attached to
//   fileId        (image) its picture, kept once per scene in `scene.files` as a data: URL
//   name          (frame) the frame's title, shown above it
//   notes         (frame) speaker notes, shown only while presenting
//   animated      (arrow, line) true: its dashes move along it, showing a flow
//   dotted        true (with dashed): a dotted line instead of a dashed one
//   rounded       (rectangle) true: round corners
//   bend          (curved arrow, line) how far it bends, as a share of its length (DEFAULT_BEND when missing)
//   locked        true: can't be selected, moved, erased or written into until unlocked
//
// A scene is { type, version, background, elements, files? }; `files` maps a file id to an image's data: URL.

import { polylinePath, ellipsePath, freehandPath, hachurePath, arrowHead, MAX_HACHURE_LINES } from './sketch-stroke.js';

export const TYPES = ['rectangle', 'ellipse', 'diamond', 'line', 'arrow', 'draw', 'text', 'image', 'frame'];
export const FORMAT = 'sketch';
export const VERSION = 1;
export const LINE_HEIGHT = 1.25;
export const FONT_NAME = 'Sketch Hand';
// After the Latin ones, fonts with Chinese and Japanese characters (the handwriting font has none), from each system.
const CJK = '"Hiragino Maru Gothic ProN", "PingFang SC", "Yu Gothic", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans CJK JP"';
export const FONT = `"${FONT_NAME}", "Segoe Print", "Bradley Hand", "Comic Sans MS", "Chalkboard SE", ${CJK}, cursive`;
// Text fonts: the handwriting one (the default, not stored) and two from the system, so nothing more is
// downloaded and the site still works offline.
export const FONTS = {
  hand: FONT,
  normal: `system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, ${CJK}, sans-serif`,
  code: 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
};
export const fontOf = (el) => FONTS[el.font] || FONT;
const ARROW_GAP = 6;
// Frames: the height of the title above them, and their colour (a neutral grey that reads on any background).
export const FRAME_TITLE = 20;
export const MAX_NOTES = 2000; // speaker notes per frame
export const FRAME_COLOR = '#868e96';
export const FRAME_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

// The grid: lines every GRID_SIZE drawing units. snap() rounds a coordinate to the nearest line.
export const GRID_SIZE = 20;
export const snap = (v, size = GRID_SIZE) => Math.round(v / size) * size;
export const snapPoint = (p, size = GRID_SIZE) => ({ x: snap(p.x, size), y: snap(p.y, size) });

export const DEFAULT_STYLE = {
  stroke: '#1e1e1e',
  fill: 'transparent',
  fillStyle: 'hachure', // 'hachure' | 'solid'
  width: 2,
  dashed: false,
  roughness: 1,
  opacity: 1,
  fontSize: 24,
};

let counter = 0;
export const newId = () => `${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const newSeed = () => Math.floor(Math.random() * 2 ** 31);

export function emptyScene() {
  return { type: FORMAT, version: VERSION, elements: [], background: '#ffffff' };
}

// --- Images: a picture is a data: URL of one of these types, in base64, and not too big. Anything else is refused
// (no SVG: it could carry script; no remote URL: the page never connects anywhere). ---
export const IMAGE_TYPES = ['png', 'jpeg', 'gif', 'webp'];
export const MAX_IMAGE_CHARS = 10 * 1024 * 1024; // ~7.5 MB of picture
export const MAX_FILES_CHARS = 60 * 1024 * 1024; // all the pictures of one drawing
export const MAX_FILE_BYTES = 100 * 1024 * 1024; // a file bigger than this isn't read at all
export const MAX_FILES = 500;
const DATA_URL_RE = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
// Names an object must never take from a file (they would reach its prototype).
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
// The format's limits (docs/FORMAT.md): a file is cut to them on opening, so the editor never makes a drawing that
// passes them (see overLimits) and serializeScene refuses one.
export const MAX_ELEMENTS = 20000;
export const MAX_POINTS = 5000; // per line, arrow or pencil stroke
export const MAX_TEXT = 10000; // characters per text
export const isImageData = (v) => typeof v === 'string' && v.length <= MAX_IMAGE_CHARS && DATA_URL_RE.test(v);

// --- A picture's size, read from its header (no decoding): PNG, GIF, JPEG and WebP, by their bytes rather than the
// type the URL claims (browsers go by the bytes). Pictures too big to decode safely are refused before decoding:
// inserting one says so, and one in a file is shown as a grey box (it stays in the file). ---
export const MAX_IMAGE_PIXELS = 50_000_000; // a 48-megapixel phone photo fits; decoded, about 200 MB
export const MAX_IMAGE_SIDE = 32768;
// The first `n` bytes of a base64 data: URL, as a byte string ('' if it isn't one).
function bytesOf(data, n = Infinity) {
  const at = data.indexOf(',');
  if (at < 0) return '';
  const b64 = data.slice(at + 1, n === Infinity ? undefined : at + 1 + Math.ceil(n / 3) * 4);
  try {
    return atob(b64.length % 4 === 1 ? b64.slice(0, -1) : b64);
  } catch {
    return '';
  }
}
const u16be = (b, i) => (b.charCodeAt(i) << 8) | b.charCodeAt(i + 1);
const u16le = (b, i) => b.charCodeAt(i) | (b.charCodeAt(i + 1) << 8);
const u32be = (b, i) => ((b.charCodeAt(i) << 24) >>> 0) + (b.charCodeAt(i + 1) << 16) + (b.charCodeAt(i + 2) << 8) + b.charCodeAt(i + 3);
const u24le = (b, i) => b.charCodeAt(i) | (b.charCodeAt(i + 1) << 8) | (b.charCodeAt(i + 2) << 16);
// A JPEG's size, read from its markers the way libjpeg (and so the browser) reads them before decoding
// (`next_marker` and `read_markers` in jdmarker.c): bytes that are not a marker are skipped, FF 00 included (a
// stuffed byte, not a marker), and so are FF fill bytes; RSTn and TEM have no length; the segments libjpeg skips
// by their length (APPn, COM, DQT, DHT, DAC, DRI, DNL) are skipped by it; the first SOFn gives the size. Anything
// else before it (SOS, EOI, a second SOI, JPG, JPGn, reserved markers, a length under 2) is an error to libjpeg,
// and null here: a picture whose size can't be read is not decoded.
const JPEG_SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
const JPEG_SKIP = new Set([0xc4, 0xcc, 0xdb, 0xdc, 0xdd, 0xfe, ...Array.from({ length: 16 }, (_, k) => 0xe0 + k)]);
function jpegSize(b) {
  let i = 2;
  while (i + 1 < b.length) {
    if (b.charCodeAt(i) !== 0xff) { i += 1; continue; } // not a marker
    const m = b.charCodeAt(i + 1);
    if (m === 0xff) { i += 1; continue; } // fill byte
    if (m === 0x00 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; } // stuffed byte, TEM, RSTn
    if (JPEG_SOF.has(m)) return i + 8 < b.length ? { w: u16be(b, i + 7), h: u16be(b, i + 5) } : null;
    if (!JPEG_SKIP.has(m) || i + 3 >= b.length) return null;
    const len = u16be(b, i + 2);
    if (len < 2) return null;
    i += 2 + len;
  }
  return null;
}
// A GIF's frames may be bigger than its "screen": browsers then grow the picture, so every frame is read.
function gifSize(b) {
  let w = u16le(b, 6);
  let h = u16le(b, 8);
  let i = 13 + (b.charCodeAt(10) & 0x80 ? 3 * 2 ** ((b.charCodeAt(10) & 7) + 1) : 0);
  const blocks = () => {
    while (i < b.length) {
      const n = b.charCodeAt(i);
      i += 1 + n;
      if (!n) return;
    }
  };
  while (i < b.length) {
    const kind = b.charCodeAt(i);
    if (kind === 0x3b) break; // the end
    if (kind === 0x21) { i += 2; blocks(); continue; } // an extension
    if (kind !== 0x2c || i + 10 > b.length) return null;
    w = Math.max(w, u16le(b, i + 1) + u16le(b, i + 5));
    h = Math.max(h, u16le(b, i + 3) + u16le(b, i + 7));
    const flags = b.charCodeAt(i + 9);
    i += 10 + (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0) + 1; // the frame, its colours, its LZW code size
    blocks();
  }
  return { w, h };
}
export function imageSize(data) {
  if (typeof data !== 'string' || !/^data:image\/[a-z]+;base64,/.test(data)) return null;
  let b = bytesOf(data, 64);
  let size = null;
  if (b.startsWith('\x89PNG\r\n\x1a\n') && b.slice(12, 16) === 'IHDR') size = { w: u32be(b, 16), h: u32be(b, 20) };
  else if (/^GIF8[79]a/.test(b)) size = gifSize(bytesOf(data));
  else if (b.startsWith('RIFF') && b.slice(8, 12) === 'WEBP') {
    const chunk = b.slice(12, 16);
    if (chunk === 'VP8 ' && b.length >= 30) size = { w: u16le(b, 26) & 0x3fff, h: u16le(b, 28) & 0x3fff };
    else if (chunk === 'VP8L' && b.length >= 25) {
      const [b0, b1, b2, b3] = [21, 22, 23, 24].map((k) => b.charCodeAt(k));
      size = { w: 1 + (b0 | ((b1 & 0x3f) << 8)), h: 1 + ((b1 >> 6) | (b2 << 2) | ((b3 & 0x0f) << 10)) };
    } else if (chunk === 'VP8X' && b.length >= 30) size = { w: 1 + u24le(b, 24), h: 1 + u24le(b, 27) };
  } else if (b.startsWith('\xff\xd8')) {
    b = bytesOf(data, 256 * 1024);
    size = jpegSize(b) || jpegSize(bytesOf(data));
  }
  return size && size.w > 0 && size.h > 0 ? size : null;
}
// Whether a picture can be decoded: its size is known and within the limits.
export function imageFits(data) {
  const s = imageSize(data);
  return !!s && s.w <= MAX_IMAGE_SIDE && s.h <= MAX_IMAGE_SIDE && s.w * s.h <= MAX_IMAGE_PIXELS;
}

// The files a list of elements uses, taken from `files` (nothing else is kept).
export function filesFor(elements, files) {
  if (!files) return {};
  const used = elements.filter((e) => e.type === 'image' && !UNSAFE_KEYS.has(e.fileId) && Object.hasOwn(files, e.fileId) && isImageData(files[e.fileId]));
  return Object.fromEntries(used.map((e) => [e.fileId, files[e.fileId]]));
}

// Validated files from a file or storage: known ids, data: URLs of allowed types, within the limits.
function cleanFiles(raw) {
  const out = [];
  if (!raw || typeof raw !== 'object') return {};
  let total = 0;
  let n = 0;
  for (const [id, v] of Object.entries(raw)) {
    if (n >= MAX_FILES) break;
    const data = typeof v === 'string' ? v : v?.dataURL; // ours, or Excalidraw's { mimeType, dataURL }
    if (!ref(id) || UNSAFE_KEYS.has(id) || !isImageData(data) || total + data.length > MAX_FILES_CHARS) continue;
    out.push([id, data]);
    total += data.length;
    n += 1;
  }
  // Built from pairs (no `obj[name] = …` with a name from the file).
  return Object.fromEntries(out);
}

// Arrowheads of an arrow: at its end (the default, not stored), its start, both or none.
export const HEADS = ['end', 'start', 'both', 'none'];
// Fills: hachure (the default), cross-hatch or solid.
export const FILL_STYLES = ['hachure', 'cross-hatch', 'solid'];

// How a line or an arrow goes from one end to the other: straight (the default, not stored), with right-angle
// elbows, or along a gentle curve. Only for lines and arrows with two points (their ends).
export const ROUTES = ['straight', 'elbow', 'curve'];

// How much a curve bends: the default, or the one dragged by hand.
export const DEFAULT_BEND = 0.25;
export const bendOf = (el) => (Number.isFinite(el.bend) ? el.bend : DEFAULT_BEND);

// The bend that makes a curve from a to z pass through p (its middle point goes there), as a share of the length.
export function bendThrough(a, z, p) {
  const dx = z.x - a.x;
  const dy = z.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1) return 0;
  // The curve's middle is halfway between the chord's middle and the control point: twice the offset, along (-dy, dx).
  const off = (p.x - (a.x + dx / 2)) * -dy + (p.y - (a.y + dy / 2)) * dx;
  return Math.max(-2, Math.min(2, (2 * off) / len2));
}

// The point in the middle of a two-point line as drawn (on the curve when it is one).
export function midPoint(el) {
  const a = { x: el.x + el.points[0].x, y: el.y + el.points[0].y };
  const z = { x: el.x + el.points[1].x, y: el.y + el.points[1].y };
  const m = { x: (a.x + z.x) / 2, y: (a.y + z.y) / 2 };
  if (el.route !== 'curve') return m;
  const k = bendOf(el) / 2;
  return { x: m.x - (z.y - a.y) * k, y: m.y + (z.x - a.x) * k };
}

// The points a line or arrow is drawn through, from its two ends and its route (absolute coordinates).
export function routePoints(el) {
  const pts = el.points.map((p) => ({ x: el.x + p.x, y: el.y + p.y }));
  if (!el.route || el.route === 'straight' || pts.length !== 2) return pts;
  const [a, z] = pts;
  const dx = z.x - a.x;
  const dy = z.y - a.y;
  if (el.route === 'elbow') {
    const smart = routed.get(el);
    if (smart) return smart;
    if (Math.abs(dx) < 1 || Math.abs(dy) < 1) return pts;
    // Along the longer direction first, turning halfway.
    if (Math.abs(dx) >= Math.abs(dy)) {
      const mx = a.x + dx / 2;
      return [a, { x: mx, y: a.y }, { x: mx, y: z.y }, z];
    }
    const my = a.y + dy / 2;
    return [a, { x: a.x, y: my }, { x: z.x, y: my }, z];
  }
  // curve: a quadratic arc whose control point sits off the middle, `bend` × the length to the left of the way from a
  // to z (right when negative)
  const len = Math.hypot(dx, dy);
  if (len < 1) return pts;
  const k = bendOf(el);
  const c = { x: a.x + dx / 2 - dy * k, y: a.y + dy / 2 + dx * k };
  const out = [];
  const n = 16;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * z.x, y: u * u * a.y + 2 * u * t * c.y + t * t * z.y });
  }
  return out;
}

export function createElement(type, x, y, style = {}) {
  const el = { id: newId(), type, x, y, w: 0, h: 0, seed: newSeed(), ...DEFAULT_STYLE, ...style };
  if (type !== 'arrow' || el.heads === 'end' || !HEADS.includes(el.heads)) delete el.heads;
  if ((type !== 'arrow' && type !== 'line') || el.route === 'straight' || !ROUTES.includes(el.route)) delete el.route;
  if ((type !== 'arrow' && type !== 'line') || el.animated !== true) delete el.animated;
  if (el.route !== 'curve' || !Number.isFinite(el.bend)) delete el.bend;
  if (type !== 'rectangle' || el.rounded !== true) delete el.rounded;
  if (el.dotted !== true || type === 'text' || type === 'image' || type === 'frame') delete el.dotted;
  delete el.locked;
  if (type !== 'text' || el.font === 'hand' || !Object.hasOwn(FONTS, String(el.font))) delete el.font;
  if (type === 'draw' || type === 'line' || type === 'arrow') el.points = [{ x: 0, y: 0 }];
  if (type === 'text') el.text = '';
  if (type === 'frame') el.name = '';
  return el;
}

export const isLinear = (el) => el.type === 'line' || el.type === 'arrow' || el.type === 'draw';
export const isContainer = (el) => el.type === 'rectangle' || el.type === 'ellipse' || el.type === 'diamond';
export const isBoundText = (el) => el.type === 'text' && !!el.containerId;
const isBindable = (el) => isContainer(el) || el.type === 'image' || (el.type === 'text' && !el.containerId);
export const isFrame = (el) => el.type === 'frame';

// --- Text: measuring and lines ---
// The real measure comes from the renderer (canvas.measureText); without a DOM it is estimated.
// measure(text, fontSize, family): `family` is one of FONTS.
// Chinese, Japanese and Korean characters: each one a word of its own, and as wide as the font size.
const CJK_CHAR = /[\u2e80-\u303f\u3040-\u30ff\u3100-\u31ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/u;
const CJK_ALL = new RegExp(CJK_CHAR.source, 'gu');
let measure = (text, fontSize, family = FONT) => {
  const wide = (text.match(CJK_ALL) || []).length;
  return (text.length - wide) * fontSize * (family === FONTS.code ? 0.6 : family === FONTS.normal ? 0.55 : 0.5) + wide * fontSize;
};
// Elements are never changed in place (every change creates a new one), so their box can be cached per
// object. A new text measurer starts the cache again.
let boxes = new WeakMap();
export function setTextMeasurer(fn) {
  measure = fn;
  boxes = new WeakMap();
}
export const measureText = (text, fontSize, family = FONT) => measure(text, fontSize, family);
// Forgets the measured boxes (the font they were measured with has just changed, e.g. it loaded).
export function forgetTextBoxes() {
  boxes = new WeakMap();
}

function wrap(line, width, fontSize, family) {
  if (measure(line, fontSize, family) <= width) return [line];
  const out = [];
  let cur = '';
  // Spaces separate words; in Chinese and Japanese, which don't use them, a line may break between any two characters.
  const tokens = line.match(new RegExp(`\\s+|${CJK_CHAR.source}|[^\\s${CJK_CHAR.source.slice(1, -1)}]+`, 'gu')) || [];
  for (const word of tokens) {
    if (!word) continue;
    const next = cur + word;
    if (measure(next, fontSize, family) <= width || !cur.trim()) {
      cur = next;
    } else {
      out.push(cur.trimEnd());
      cur = word.trimStart();
    }
    // A word much wider than the box is split by letters (if it is only a little wider, it stays).
    while (measure(cur, fontSize, family) > width * 1.6 && cur.length > 1) {
      // The longest start that fits, found by halving (not letter by letter: a long word stays fast).
      let lo = 1;
      let hi = cur.length - 1;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (measure(cur.slice(0, mid), fontSize, family) <= width) lo = mid;
        else hi = mid - 1;
      }
      out.push(cur.slice(0, lo));
      cur = cur.slice(lo);
    }
  }
  out.push(cur.trimEnd());
  return out;
}

// Lines to paint: the text's own, wrapped to the shape's width when it is inside one.
export function textLines(el) {
  const raw = String(el.text || '').split('\n');
  if (!el.containerId || !(el.w > 0)) return raw;
  return raw.flatMap((l) => wrap(l, el.w, el.fontSize, fontOf(el)));
}

// --- Geometry ---
export function rotatePoint(p, c, a) {
  if (!a) return { x: p.x, y: p.y };
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return { x: c.x + (p.x - c.x) * cos - (p.y - c.y) * sin, y: c.y + (p.x - c.x) * sin + (p.y - c.y) * cos };
}

// The element's unrotated box: { x, y, w, h } with positive w and h.
export function bounds(el) {
  let b = boxes.get(el);
  if (!b) {
    b = computeBounds(el);
    boxes.set(el, b);
  }
  return b;
}

function computeBounds(el) {
  if (isLinear(el) && el.points?.length) {
    const rp = el.type === 'draw' ? el.points.map((p) => ({ x: el.x + p.x, y: el.y + p.y })) : routePoints(el);
    const xs = rp.map((p) => p.x);
    const ys = rp.map((p) => p.y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  if (el.type === 'text') {
    const lines = textLines(el);
    const w = el.containerId && el.w > 0 ? el.w : Math.max(...lines.map((l) => measure(l, el.fontSize, fontOf(el))), el.fontSize * 0.5);
    return { x: el.x, y: el.y, w, h: lines.length * el.fontSize * LINE_HEIGHT };
  }
  return { x: Math.min(el.x, el.x + el.w), y: Math.min(el.y, el.y + el.h), w: Math.abs(el.w), h: Math.abs(el.h) };
}

export function center(el) {
  const b = bounds(el);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

// The box's corners, rotated.
export function corners(el) {
  const b = bounds(el);
  const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  return [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }]
    .map((p) => rotatePoint(p, c, isLinear(el) ? 0 : el.angle || 0));
}

// The box it takes on screen (with its rotation).
export function aabb(el) {
  if (el.type === 'frame') {
    const b = bounds(el);
    return { x: b.x, y: b.y - FRAME_TITLE, w: b.w, h: b.h + FRAME_TITLE };
  }
  if (isLinear(el) || !el.angle) return bounds(el);
  const ps = corners(el);
  const x = Math.min(...ps.map((p) => p.x));
  const y = Math.min(...ps.map((p) => p.y));
  return { x, y, w: Math.max(...ps.map((p) => p.x)) - x, h: Math.max(...ps.map((p) => p.y)) - y };
}

export function sceneBounds(elements) {
  if (!elements.length) return { x: 0, y: 0, w: 0, h: 0 };
  const bs = elements.map(aabb);
  const x = Math.min(...bs.map((b) => b.x));
  const y = Math.min(...bs.map((b) => b.y));
  return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y };
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2)) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// A point in the element's unrotated frame.
function toLocal(el, x, y) {
  if (isLinear(el) || !el.angle) return { x, y };
  return rotatePoint({ x, y }, center(el), -el.angle);
}

// Does the point (x, y) hit the element? Shapes without fill are only hit on their outline.
export function hitTest(el, x, y, tol = 6) {
  ({ x, y } = toLocal(el, x, y));
  const b = bounds(el);
  const top = el.type === 'frame' ? FRAME_TITLE : 0;
  if (x < b.x - tol || x > b.x + b.w + tol || y < b.y - top - tol || y > b.y + b.h + tol) return false;
  const filled = (el.fill && el.fill !== 'transparent') || el.type === 'image';
  if (el.type === 'text') return true;
  if (el.type === 'frame') {
    // A frame is taken by its border or its title, so what is drawn inside it stays easy to pick.
    if (y < b.y && y >= b.y - FRAME_TITLE - tol && x <= b.x + Math.max(60, b.w / 2)) return true;
    const edges = [[b.x, b.y, b.x + b.w, b.y], [b.x + b.w, b.y, b.x + b.w, b.y + b.h], [b.x + b.w, b.y + b.h, b.x, b.y + b.h], [b.x, b.y + b.h, b.x, b.y]];
    return edges.some((e) => distToSegment(x, y, ...e) <= tol);
  }
  if (isLinear(el)) {
    const pts = el.type === 'draw' ? el.points.map((p) => ({ x: el.x + p.x, y: el.y + p.y })) : routePoints(el);
    if (pts.length === 1) return Math.hypot(x - pts[0].x, y - pts[0].y) <= tol + el.width;
    return pts.some((p, i) => i > 0 && distToSegment(x, y, pts[i - 1].x, pts[i - 1].y, p.x, p.y) <= tol + el.width / 2);
  }
  if (el.type === 'rectangle' || el.type === 'image') {
    const inside = x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    if (filled && inside) return true;
    const edges = [[b.x, b.y, b.x + b.w, b.y], [b.x + b.w, b.y, b.x + b.w, b.y + b.h], [b.x + b.w, b.y + b.h, b.x, b.y + b.h], [b.x, b.y + b.h, b.x, b.y]];
    return edges.some((e) => distToSegment(x, y, ...e) <= tol);
  }
  if (el.type === 'ellipse') {
    const rx = b.w / 2 || 1;
    const ry = b.h / 2 || 1;
    const d = Math.hypot((x - (b.x + rx)) / rx, (y - (b.y + ry)) / ry);
    if (filled && d <= 1) return true;
    return Math.abs(d - 1) * Math.min(rx, ry) <= tol;
  }
  if (el.type === 'diamond') {
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const d = Math.abs(x - cx) / (b.w / 2 || 1) + Math.abs(y - cy) / (b.h / 2 || 1);
    if (filled && d <= 1) return true;
    const pts = diamondPoints(b);
    return pts.some((p, i) => distToSegment(x, y, p.x, p.y, pts[(i + 1) % 4].x, pts[(i + 1) % 4].y) <= tol);
  }
  return false;
}

// Is the point inside the shape (filled or not)?
export function insideShape(el, x, y, tol = 0) {
  if (!isBindable(el)) return false;
  ({ x, y } = toLocal(el, x, y));
  const b = bounds(el);
  const hw = b.w / 2 + tol;
  const hh = b.h / 2 + tol;
  const dx = Math.abs(x - (b.x + b.w / 2));
  const dy = Math.abs(y - (b.y + b.h / 2));
  if (el.type === 'ellipse') return (dx / (hw || 1)) ** 2 + (dy / (hh || 1)) ** 2 <= 1;
  if (el.type === 'diamond') return dx / (hw || 1) + dy / (hh || 1) <= 1;
  return dx <= hw && dy <= hh;
}

function diamondPoints(b) {
  return [
    { x: b.x + b.w / 2, y: b.y }, { x: b.x + b.w, y: b.y + b.h / 2 },
    { x: b.x + b.w / 2, y: b.y + b.h }, { x: b.x, y: b.y + b.h / 2 },
  ];
}

// The topmost element under the point (the last one drawn).
export function elementAt(elements, x, y, tol) {
  for (let i = elements.length - 1; i >= 0; i--) if (hitTest(elements[i], x, y, tol)) return elements[i];
  return null;
}

// The topmost shape containing the point (to write inside it or attach an arrow).
export function shapeAt(elements, x, y, { tol = 0, except = null, containersOnly = false } = {}) {
  for (let i = elements.length - 1; i >= 0; i--) {
    const e = elements[i];
    if (e.id === except || (containersOnly && !isContainer(e))) continue;
    if (insideShape(e, x, y, tol)) return e;
  }
  return null;
}

// Frames hold what lies on them: an element belongs to a frame when the centre of its box is inside it (the smallest
// frame, when they nest); a frame belongs to one only when it lies wholly inside it. Worked out per list of elements
// and kept while that list is the same.
const centreOf = (e) => {
  const a = aabb(e);
  return { x: a.x + a.w / 2, y: a.y + a.h / 2 };
};
const inside = (p, b) => p.x >= b.x && p.y >= b.y && p.x <= b.x + b.w && p.y <= b.y + b.h;
const owners = new WeakMap();
// id → the frame that clips it.
export function frameOwners(elements) {
  let map = owners.get(elements);
  if (map) return map;
  map = new Map();
  const frames = elements.filter((e) => e.type === 'frame').map((f) => ({ f, b: bounds(f) })).sort((x, y) => x.b.w * x.b.h - y.b.w * y.b.h);
  if (frames.length) {
    for (const e of elements) {
      if (e.type === 'frame') continue;
      const c = centreOf(e);
      const hit = frames.find((x) => inside(c, x.b));
      if (hit) map.set(e.id, hit.f);
    }
  }
  owners.set(elements, map);
  return map;
}

// The slides of a presentation or a PDF: the frames not inside another frame, in reading order (top to bottom, then
// left to right); [null] (the whole drawing) when there are none.
// At most MAX_SLIDES (of the first MAX_SLIDE_FRAMES frames): a presentation or PDF never grows without bound.
export const MAX_SLIDES = 500;
const MAX_SLIDE_FRAMES = 2000;
export function slideFrames(elements) {
  const frames = elements.filter((e) => e.type === 'frame').slice(0, MAX_SLIDE_FRAMES);
  const top = frames.filter((f) => !frames.some((g) => g !== f && inFrame([f], g).length));
  top.sort((a, b) => {
    const pa = bounds(a);
    const pb = bounds(b);
    return Math.abs(pa.y - pb.y) > 40 ? pa.y - pb.y : pa.x - pb.x;
  });
  return top.length ? top.slice(0, MAX_SLIDES) : [null];
}

// What a slide shows: the frame and what lies on it (or every element when the slide is the whole drawing).
export const slideElements = (elements, frame) => (frame ? [frame, ...inFrame(elements, frame)] : elements);

// What a frame carries when it moves: the elements on it (also inside frames nested in it) and those frames.
export function inFrame(elements, frame) {
  const b = bounds(frame);
  return elements.filter((e) => {
    if (e === frame || e.id === frame.id) return false;
    if (e.type !== 'frame') return inside(centreOf(e), b);
    const a = aabb(e);
    return a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
  });
}

export function elementsInBox(elements, box) {
  const x2 = box.x + box.w;
  const y2 = box.y + box.h;
  return elements.filter((el) => {
    const b = aabb(el);
    return b.x >= Math.min(box.x, x2) && b.y >= Math.min(box.y, y2) && b.x + b.w <= Math.max(box.x, x2) && b.y + b.h <= Math.max(box.y, y2);
  });
}

export function moveElement(el, dx, dy) {
  return { ...el, x: el.x + dx, y: el.y + dy };
}

// Resizes so the element's box goes from `from` to `to` (scales points, centers and sizes).
export function resizeElement(el, from, to) {
  const sx = from.w ? to.w / from.w : 1;
  const sy = from.h ? to.h / from.h : 1;
  const mapX = (x) => to.x + (x - from.x) * sx;
  const mapY = (y) => to.y + (y - from.y) * sy;
  if (isLinear(el)) {
    const abs = el.points.map((p) => ({ x: mapX(el.x + p.x), y: mapY(el.y + p.y) }));
    return { ...el, x: abs[0].x, y: abs[0].y, points: abs.map((p) => ({ x: p.x - abs[0].x, y: p.y - abs[0].y })) };
  }
  if (el.type === 'text') {
    if (!el.angle) return { ...el, x: mapX(el.x), y: mapY(el.y), fontSize: Math.max(8, Math.round(el.fontSize * Math.abs(sy))) };
    const c = center(el);
    const fontSize = Math.max(8, Math.round(el.fontSize * Math.abs(sy)));
    const t = { ...el, fontSize };
    const b = bounds(t);
    return { ...t, x: mapX(c.x) - b.w / 2, y: mapY(c.y) - b.h / 2 };
  }
  const b = bounds(el);
  const c = center(el);
  const w = b.w * Math.abs(sx);
  const h = b.h * Math.abs(sy);
  return { ...el, x: mapX(c.x) - w / 2, y: mapY(c.y) - h / 2, w, h };
}

// Resizes one element by dragging a handle (n, s, e, w, ne…) to the point p, in the element's own frame
// (so it works the same when rotated).
export function resizeByHandle(el, handle, p, { keepRatio = false } = {}) {
  const b = bounds(el);
  const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const q = rotatePoint(p, c, -(el.angle || 0));
  let x1 = b.x;
  let y1 = b.y;
  let x2 = b.x + b.w;
  let y2 = b.y + b.h;
  if (handle.includes('w')) x1 = q.x;
  if (handle.includes('e')) x2 = q.x;
  if (handle.includes('n')) y1 = q.y;
  if (handle.includes('s')) y2 = q.y;
  // Texts and pictures keep their proportions (Shift lets a picture stretch).
  const ratio = el.type === 'image' ? !keepRatio : keepRatio || el.type === 'text';
  if (ratio && b.w && b.h) {
    const corner = handle.length === 2;
    const k = corner ? Math.max(Math.abs(x2 - x1) / b.w, Math.abs(y2 - y1) / b.h) : handle === 'n' || handle === 's' ? Math.abs(y2 - y1) / b.h : Math.abs(x2 - x1) / b.w;
    const nw = b.w * k;
    const nh = b.h * k;
    if (handle.includes('w')) x1 = x2 - nw; else if (handle.includes('e')) x2 = x1 + nw; else { x1 = c.x - nw / 2; x2 = c.x + nw / 2; }
    if (handle.includes('n')) y1 = y2 - nh; else if (handle.includes('s')) y2 = y1 + nh; else { y1 = c.y - nh / 2; y2 = c.y + nh / 2; }
  }
  const w = Math.max(1, Math.abs(x2 - x1));
  const h = Math.max(1, Math.abs(y2 - y1));
  // New center, back in the drawing's frame.
  const nc = rotatePoint({ x: (x1 + x2) / 2, y: (y1 + y2) / 2 }, c, el.angle || 0);
  if (el.type === 'text') {
    const t = { ...el, fontSize: Math.max(8, Math.round(el.fontSize * (h / (b.h || 1)))) };
    const tb = bounds(t);
    return { ...t, x: nc.x - tb.w / 2, y: nc.y - tb.h / 2 };
  }
  return { ...el, x: nc.x - w / 2, y: nc.y - h / 2, w, h };
}

const TAU = Math.PI * 2;
const normAngle = (a) => {
  const r = a >= 0 && a < TAU ? a : ((a % TAU) + TAU) % TAU;
  return r < 1e-9 || TAU - r < 1e-9 ? 0 : r;
};

// Rotates the element `delta` radians around the point c.
export function rotateElement(el, c, delta) {
  if (el.type === 'frame') return el; // frames stay upright
  if (isLinear(el)) {
    const abs = el.points.map((p) => rotatePoint({ x: el.x + p.x, y: el.y + p.y }, c, delta));
    return { ...el, x: abs[0].x, y: abs[0].y, points: abs.map((p) => ({ x: p.x - abs[0].x, y: p.y - abs[0].y })) };
  }
  const b = bounds(el);
  const nc = rotatePoint(center(el), c, delta);
  const angle = normAngle((el.angle || 0) + delta);
  const out = { ...el, x: nc.x - b.w / 2, y: nc.y - b.h / 2 };
  if (angle) out.angle = angle;
  else delete out.angle;
  return out;
}

// Grows (or shrinks) an element without moving its center. Texts change their font size.
export function growElement(el, dw, dh) {
  if (el.type === 'text') {
    const fontSize = clamp(el.fontSize + Math.sign(dw || dh) * 2, 6, 400);
    const c = center(el);
    const t = { ...el, fontSize };
    const b = bounds(t);
    return { ...t, x: c.x - b.w / 2, y: c.y - b.h / 2 };
  }
  const b = bounds(el);
  if (isLinear(el)) return resizeElement(el, b, { x: b.x, y: b.y, w: Math.max(1, b.w + dw), h: Math.max(b.h ? 1 : 0, b.h + dh) });
  const w = Math.max(4, b.w + dw);
  const h = Math.max(4, b.h + dh);
  const c = center(el);
  return { ...el, x: c.x - w / 2, y: c.y - h / 2, w, h };
}

// Normalizes: positive width and height (after drawing upwards or to the left).
export function normalize(el) {
  if (isLinear(el) || el.type === 'text') return el;
  const b = bounds(el);
  return { ...el, x: b.x, y: b.y, w: b.w, h: b.h };
}

export function isEmpty(el) {
  if (el.type === 'text') return !String(el.text || '').trim();
  if (el.type === 'draw') return el.points.length < 2;
  const b = bounds(el);
  return b.w < 2 && b.h < 2;
}

// --- Bindings: text inside shapes and attached arrows ---

// The point on the shape's outline in the direction of `toward`, `gap` away from it.
export function outlinePoint(el, toward, gap = ARROW_GAP) {
  const b = bounds(el);
  const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const q = toLocal(el, toward.x, toward.y);
  let dx = q.x - c.x;
  let dy = q.y - c.y;
  if (Math.hypot(dx, dy) < 1e-6) { dx = 1; dy = 0; }
  const hw = b.w / 2 || 0.5;
  const hh = b.h / 2 || 0.5;
  let t;
  if (el.type === 'ellipse') t = 1 / Math.sqrt((dx / hw) ** 2 + (dy / hh) ** 2);
  else if (el.type === 'diamond') t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
  else t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
  const k = t + gap / Math.hypot(dx, dy);
  return rotatePoint({ x: c.x + dx * k, y: c.y + dy * k }, c, isLinear(el) ? 0 : el.angle || 0);
}

// The room for text inside each shape.
function innerBox(el) {
  const b = bounds(el);
  const k = el.type === 'ellipse' ? Math.SQRT1_2 : el.type === 'diamond' ? 0.5 : 1;
  const pad = 8;
  return { w: Math.max(10, b.w * k - pad * 2), cx: b.x + b.w / 2, cy: b.y + b.h / 2 };
}

// Lays out what is bound: texts inside their shape and arrow ends on their shape's outline. Drops
// bindings to elements that no longer exist. Does not change the array it receives.
export function syncBindings(elements) {
  const byId = new Map(elements.map((e) => [e.id, e]));
  const result = elements.map((el) => {
    if (el.type === 'text' && el.containerId) {
      const c = byId.get(el.containerId);
      if (!c || !isContainer(c)) {
        const { containerId, align, ...rest } = el;
        return rest;
      }
      const inner = innerBox(c);
      const t = { ...el, w: inner.w, align: 'center' };
      const h = textLines(t).length * t.fontSize * LINE_HEIGHT;
      const out = { ...t, x: inner.cx - inner.w / 2, y: inner.cy - h / 2 };
      if (c.angle) out.angle = c.angle;
      else delete out.angle;
      return sameAs(el, out);
    }
    if ((el.type === 'arrow' || el.type === 'line') && (el.startId || el.endId)) {
      let s = el.startId ? byId.get(el.startId) : null;
      let e = el.endId ? byId.get(el.endId) : null;
      if (s && !isBindable(s)) s = null;
      if (e && (!isBindable(e) || e === s)) e = null;
      const out = { ...el };
      if (!s) delete out.startId;
      if (!e) delete out.endId;
      if (!s && !e) return out;
      // Every point within ±MAX_COORD, like anything read from a file (before and after laying out the ends), so
      // saving and opening again changes nothing.
      const lim = (v) => Math.max(-MAX_COORD, Math.min(MAX_COORD, v));
      const keep = (list) => {
        for (let i = 0; i < list.length; i++) list[i] = { x: lim(list[i].x), y: lim(list[i].y) };
        return list;
      };
      const pts = keep(el.points.map((p) => ({ x: el.x + p.x, y: el.y + p.y })));
      const n = pts.length;
      if (n < 2) return out;
      const refStart = n > 2 ? pts[1] : e ? center(e) : pts[n - 1];
      const refEnd = n > 2 ? pts[n - 2] : s ? center(s) : pts[0];
      // An elbow connector leaves (and reaches) a shape at the middle of the side facing the other end.
      const elbow = el.route === 'elbow' && n === 2;
      if (s) pts[0] = elbow ? sideOf(s, refStart).p : outlinePoint(s, refStart);
      if (e) pts[n - 1] = elbow ? sideOf(e, refEnd).p : outlinePoint(e, refEnd);
      keep(pts);
      out.x = pts[0].x;
      out.y = pts[0].y;
      out.points = pts.map((p) => ({ x: p.x - pts[0].x, y: p.y - pts[0].y }));
      return sameAs(el, out);
    }
    return el;
  });
  routeElbows(result);
  return result;
}

// --- Elbow connectors: right-angled paths around the shapes in the way ---
// The path of each elbow arrow or line, worked out among the shapes near it and kept per element object (elements are
// never changed in place) and per list (routeElbows runs once per list). routePoints uses it when there is one.
const routed = new WeakMap();
const routedLists = new WeakMap();
const ROUTE_MARGIN = 18; // the room kept around shapes
const ROUTE_STUB = 22; // how far a connector goes straight out of a shape before turning
const ROUTE_TURN = 40; // a turn costs like this many units of length
const ROUTE_MAX_GRID = 4000; // grid points; bigger cases use the plain elbow

// The middle of the side of `shape` that faces `toward`, just outside it, and the direction out of that side.
function sideOf(shape, toward) {
  const b = bounds(shape);
  const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  const g = ARROW_GAP;
  if (Math.abs(dx) * (b.h || 1) >= Math.abs(dy) * (b.w || 1)) {
    return dx >= 0 ? { p: { x: b.x + b.w + g, y: c.y }, d: { x: 1, y: 0 } } : { p: { x: b.x - g, y: c.y }, d: { x: -1, y: 0 } };
  }
  return dy >= 0 ? { p: { x: c.x, y: b.y + b.h + g }, d: { x: 0, y: 1 } } : { p: { x: c.x, y: b.y - g }, d: { x: 0, y: -1 } };
}

// A min-heap of [cost, …] entries.
class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(v) {
    const a = this.a;
    a.push(v);
    for (let i = a.length - 1; i > 0;) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

const isObstacle = (e) => e.type === 'rectangle' || e.type === 'diamond' || e.type === 'ellipse' || e.type === 'image';

// Shortest right-angled path from a to z (each with the direction it must leave/arrive along, or null) that keeps out
// of the boxes, with a cost per turn. Null when there is none (or the grid would be too big).
// `budget.left` (optional) is shared work: each step and box check takes from it, and when it runs out the search
// gives up (null).
export function orthogonalPath(a, z, boxes, { da = null, dz = null, budget = null } = {}) {
  const inflated = boxes.map((b) => ({ x1: b.x - ROUTE_MARGIN + 1, y1: b.y - ROUTE_MARGIN + 1, x2: b.x + b.w + ROUTE_MARGIN - 1, y2: b.y + b.h + ROUTE_MARGIN - 1 }));
  const s = da ? { x: a.x + da.x * ROUTE_STUB, y: a.y + da.y * ROUTE_STUB } : a;
  const t = dz ? { x: z.x + dz.x * ROUTE_STUB, y: z.y + dz.y * ROUTE_STUB } : z;
  const inside = (x, y) => inflated.some((r) => x > r.x1 && x < r.x2 && y > r.y1 && y < r.y2);
  if (inside(s.x, s.y) || inside(t.x, t.y)) return null;
  const xs = [...new Set([s.x, t.x, (s.x + t.x) / 2, ...inflated.flatMap((r) => [r.x1 - 1, r.x2 + 1])])].sort((p, q) => p - q);
  const ys = [...new Set([s.y, t.y, (s.y + t.y) / 2, ...inflated.flatMap((r) => [r.y1 - 1, r.y2 + 1])])].sort((p, q) => p - q);
  if (xs.length * ys.length > ROUTE_MAX_GRID) return null;
  // A segment is clear when it doesn't cross any box's inside.
  const clear = (x1, y1, x2, y2) => !inflated.some((r) => (x1 === x2
    ? x1 > r.x1 && x1 < r.x2 && Math.max(y1, y2) > r.y1 && Math.min(y1, y2) < r.y2
    : y1 > r.y1 && y1 < r.y2 && Math.max(x1, x2) > r.x1 && Math.min(x1, x2) < r.x2));
  const W = xs.length;
  const key = (i, j, d) => (j * W + i) * 3 + d; // d: 0 none, 1 horizontal, 2 vertical
  const si = xs.indexOf(s.x);
  const sj = ys.indexOf(s.y);
  const ti = xs.indexOf(t.x);
  const tj = ys.indexOf(t.y);
  const startDir = da ? (da.x ? 1 : 2) : 0;
  const endDir = dz ? (dz.x ? 1 : 2) : 0;
  // Dijkstra over (point, last direction), with a binary heap.
  const dist = new Map([[key(si, sj, startDir), 0]]);
  const prev = new Map();
  const open = new Heap();
  open.push([0, si, sj, startDir]);
  let found = null;
  let steps = 0;
  const work = 4 * (inflated.length + 1);
  while (open.size && steps++ < 60000) {
    if (budget && (budget.left -= work) < 0) return null;
    const [cost, i, j, d] = open.pop();
    if (cost > (dist.get(key(i, j, d)) ?? Infinity)) continue;
    if (i === ti && j === tj) {
      // Arriving along the end's direction is free; otherwise one more turn.
      found = [i, j, d];
      if (!endDir || d === endDir || d === 0) break;
    }
    for (const [ni, nj, nd] of [[i + 1, j, 1], [i - 1, j, 1], [i, j + 1, 2], [i, j - 1, 2]]) {
      if (ni < 0 || nj < 0 || ni >= W || nj >= ys.length) continue;
      if (!clear(xs[i], ys[j], xs[ni], ys[nj])) continue;
      const turn = d && d !== nd ? ROUTE_TURN : 0;
      const c = cost + Math.abs(xs[ni] - xs[i]) + Math.abs(ys[nj] - ys[j]) + turn + (ni === ti && nj === tj && endDir && nd !== endDir ? ROUTE_TURN : 0);
      const k2 = key(ni, nj, nd);
      if (c < (dist.get(k2) ?? Infinity)) {
        dist.set(k2, c);
        prev.set(k2, key(i, j, d));
        open.push([c, ni, nj, nd]);
      }
    }
  }
  if (!found) return null;
  const path = [];
  for (let k = key(...found); k !== undefined; k = prev.get(k)) {
    const cell = Math.floor(k / 3);
    path.unshift({ x: xs[cell % W], y: ys[Math.floor(cell / W)] });
  }
  const pts = [a, ...(da ? [s] : []), ...path, ...(dz ? [t] : []), z];
  // Drop repeated and in-line points.
  const out = [];
  for (const p of pts) {
    if (out.length && out[out.length - 1].x === p.x && out[out.length - 1].y === p.y) continue;
    if (out.length >= 2) {
      const q = out[out.length - 1];
      const r = out[out.length - 2];
      if ((r.x === q.x && q.x === p.x) || (r.y === q.y && q.y === p.y)) out.pop();
    }
    out.push(p);
  }
  return out;
}

// The work routing may take for one list of elements (path steps and box checks): a drawing with very many elbow
// arrows, or a hostile file, gets plain elbows for the rest instead of freezing the page.
export const ROUTE_BUDGET = 4_000_000;
const ROUTE_CELL = 400;
// Paths already worked out, by everything they depend on: editing one shape doesn't re-route the others.
const routeCache = new Map();

// Shapes in a grid of cells, to find the ones near a box without looking at all of them.
function shapeGrid(shapes) {
  const cells = new Map();
  const big = [];
  for (const sh of shapes) {
    if (sh.angle) continue;
    const b = bounds(sh);
    const i1 = Math.floor(b.x / ROUTE_CELL);
    const i2 = Math.floor((b.x + b.w) / ROUTE_CELL);
    const j1 = Math.floor(b.y / ROUTE_CELL);
    const j2 = Math.floor((b.y + b.h) / ROUTE_CELL);
    if ((i2 - i1 + 1) * (j2 - j1 + 1) > 64) {
      big.push({ sh, b });
      continue;
    }
    for (let i = i1; i <= i2; i++) for (let j = j1; j <= j2; j++) {
      const k = `${i},${j}`;
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push({ sh, b });
    }
  }
  return { cells, big, all: shapes };
}
function shapesNear(grid, box, budget, max) {
  const out = new Set();
  const take = ({ sh, b }) => {
    budget.left -= 1;
    if (out.size < max && b.x < box.x2 && b.x + b.w > box.x1 && b.y < box.y2 && b.y + b.h > box.y1) out.add(sh);
  };
  const i1 = Math.floor(box.x1 / ROUTE_CELL);
  const i2 = Math.floor(box.x2 / ROUTE_CELL);
  const j1 = Math.floor(box.y1 / ROUTE_CELL);
  const j2 = Math.floor(box.y2 / ROUTE_CELL);
  grid.big.forEach(take);
  if ((i2 - i1 + 1) * (j2 - j1 + 1) > grid.cells.size) {
    for (const list of grid.cells.values()) list.forEach(take);
  } else {
    for (let i = i1; i <= i2; i++) for (let j = j1; j <= j2; j++) grid.cells.get(`${i},${j}`)?.forEach(take);
  }
  return [...out];
}

// Works out the path of every elbow arrow or line in a list (once per list).
export function routeElbows(elements) {
  if (routedLists.has(elements)) return;
  routedLists.set(elements, true);
  let byId = null;
  let grid = null;
  const budget = { left: ROUTE_BUDGET };
  for (const el of elements) {
    // Worked out again for each new list: a shape in the way may have moved while the arrow stayed the same.
    if ((el.type !== 'arrow' && el.type !== 'line') || el.route !== 'elbow' || el.points?.length !== 2) continue;
    const a = { x: el.x + el.points[0].x, y: el.y + el.points[0].y };
    const z = { x: el.x + el.points[1].x, y: el.y + el.points[1].y };
    boxes.delete(el); // its box follows the path
    if (budget.left <= 0) {
      routed.delete(el);
      continue;
    }
    byId ??= new Map(elements.map((e) => [e.id, e]));
    grid ??= shapeGrid(elements.filter(isObstacle));
    const sShape = el.startId ? byId.get(el.startId) : null;
    const eShape = el.endId ? byId.get(el.endId) : null;
    // The shapes near the way from a to z are the ones that can be in it.
    const pad = 200;
    const box = { x1: Math.min(a.x, z.x) - pad, y1: Math.min(a.y, z.y) - pad, x2: Math.max(a.x, z.x) + pad, y2: Math.max(a.y, z.y) + pad };
    const near = shapesNear(grid, box, budget, 60).map((sh) => bounds(sh));
    const dirOf = (shape, other) => (shape && !shape.angle && isObstacle(shape) ? sideOf(shape, other).d : null);
    const da = dirOf(sShape, eShape ? center(eShape) : z);
    const dz = dirOf(eShape, sShape ? center(sShape) : a);
    let path = null;
    if (near.length) {
      const k = JSON.stringify([a, z, da, dz, near]);
      if (routeCache.has(k)) path = routeCache.get(k);
      else {
        path = orthogonalPath(a, z, near, { da, dz, budget });
        if (budget.left > 0) {
          if (routeCache.size > 5000) routeCache.clear();
          routeCache.set(k, path);
        }
      }
    }
    if (path && path.length >= 2) routed.set(el, path);
    else routed.delete(el);
  }
}

// The element as it was if nothing changed, so the caches kept per object (boxes, prepared strokes)
// still hold: moving one box does not recompute every attached arrow and text in the drawing.
function sameAs(el, out) {
  const keys = Object.keys(out);
  if (keys.length !== Object.keys(el).length) return out;
  for (const k of keys) {
    if (k === 'points') {
      const a = el.points;
      const b = out.points;
      if (!a || a.length !== b.length || a.some((p, i) => p.x !== b[i].x || p.y !== b[i].y)) return out;
    } else if (out[k] !== el[k]) {
      return out;
    }
  }
  return el;
}

// Three-way merge of two versions of a drawing (mine and another device's) from the one both started
// from, element by element by id. If both changed the same element differently, mine wins and
// `conflict` is true (the caller can keep the other version separately). If the union would pass the format's
// limits, the result is mine alone with `conflict` true and `limit` naming the limit: what theirs adds stays in
// their version, for the caller to keep like any conflict, and the result is never a scene serializeScene refuses
// (unless mine already was).
export function mergeScenes(base, mine, theirs) {
  const key = (e) => JSON.stringify(e);
  const B = new Map(base.elements.map((e) => [e.id, key(e)]));
  const T = new Map(theirs.elements.map((e) => [e.id, e]));
  const M = new Set(mine.elements.map((e) => e.id));
  let conflict = false;
  const out = [];
  for (const m of mine.elements) {
    const t = T.get(m.id);
    const b = B.get(m.id);
    const km = key(m);
    if (!t) {
      // Deleted there: it goes if it was not touched here; if it changed here, it stays.
      if (b === undefined || km !== b) out.push(m);
      continue;
    }
    const kt = key(t);
    if (km === kt || kt === b) out.push(m);
    else if (km === b) out.push(t);
    else {
      conflict = true;
      out.push(m);
    }
  }
  // What is new there, in its relative place (after the element that precedes it there).
  let prev = null;
  for (const t of theirs.elements) {
    if (!M.has(t.id)) {
      const b = B.get(t.id);
      // Deleted here and unchanged there: it stays deleted.
      if (b === undefined || key(t) !== b) {
        const at = prev ? out.findIndex((e) => e.id === prev) + 1 : 0;
        out.splice(at, 0, t);
      } else {
        continue;
      }
    }
    prev = t.id;
  }
  const bg = mine.background === theirs.background || theirs.background === base.background ? mine.background : theirs.background;
  const elements = syncBindings(out);
  const files = filesFor(elements, { ...(theirs.files || {}), ...(mine.files || {}) });
  const scene = { ...mine, background: bg, elements };
  if (Object.keys(files).length) scene.files = files;
  else delete scene.files;
  const limit = overLimits(scene);
  if (limit) return { scene: mine, conflict: true, limit };
  return { scene, conflict };
}

// Copies of some elements, offset: new ids, and bindings and groups remapped between the copies.
export function cloneElements(list, dx = 0, dy = 0) {
  const ids = new Map(list.map((e) => [e.id, newId()]));
  const groups = new Map();
  const gid = (g) => {
    if (!groups.has(g)) groups.set(g, newId());
    return groups.get(g);
  };
  return list.map((e) => {
    const c = { ...structuredClone(e), id: ids.get(e.id), seed: newSeed(), x: e.x + dx, y: e.y + dy };
    if (c.group) c.group = gid(c.group);
    for (const k of ['containerId', 'startId', 'endId']) {
      if (!c[k]) continue;
      if (ids.has(c[k])) c[k] = ids.get(c[k]);
      else delete c[k];
    }
    return c;
  });
}

// --- Open and save (whatever comes from a file is validated: it is never trusted) ---
// Only numbers and numeric strings count: converting anything else (an object whose toString isn't a function) could throw.
const num = (v, d = 0) => {
  const x = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(x) ? x : d;
};
// Text from a file: control characters (other than tab and new lines), lone surrogates and U+FFFE/U+FFFF are
// dropped, so whatever is exported (SVG, PDF) is well-formed.
export const plainText = (s) => {
  const t = String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\uFFFE\uFFFF]/g, '');
  return t.toWellFormed ? t.toWellFormed().replace(/\uFFFD/g, (c, i) => (t[i] === c ? c : '')) : t;
};
const str = (v) => (typeof v === 'string' ? plainText(v) : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const COLOR_RE = /^(#[0-9a-f]{3,8}|transparent|rgba?\([\d\s.,%]+\)|[a-z]{3,20})$/i;
const color = (v, d) => (typeof v === 'string' && COLOR_RE.test(v.trim()) ? v.trim() : d);
export const isColor = (v) => typeof v === 'string' && COLOR_RE.test(v) && v === v.trim();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Coordinates and sizes from a file stay within ±1e6: far bigger than any real drawing, small enough that
// nothing built from them (strokes, fills, exports) can grow without bound.
export const MAX_COORD = 1e6;
const coord = (v) => clamp(num(v), -MAX_COORD, MAX_COORD);
const ref = (v) => (typeof v === 'string' && v.length > 0 && v.length <= 64 ? v : null);

export function cleanElement(raw) {
  if (!raw || typeof raw !== 'object' || !TYPES.includes(raw.type)) return null;
  const el = {
    id: ref(raw.id) || newId(),
    type: raw.type,
    x: coord(raw.x),
    y: coord(raw.y),
    w: coord(raw.w),
    h: coord(raw.h),
    seed: Math.floor(num(raw.seed, newSeed())) >>> 0,
    stroke: color(raw.stroke, DEFAULT_STYLE.stroke),
    fill: color(raw.fill, DEFAULT_STYLE.fill),
    fillStyle: FILL_STYLES.includes(raw.fillStyle) ? raw.fillStyle : 'hachure',
    width: clamp(num(raw.width, 2), 0.5, 40),
    dashed: raw.dashed === true,
    roughness: clamp(num(raw.roughness, 1), 0, 3),
    opacity: clamp(num(raw.opacity, 1), 0.05, 1),
    fontSize: clamp(num(raw.fontSize, 24), 6, 400),
  };
  if (el.type === 'image') {
    if (!ref(raw.fileId)) return null;
    el.fileId = raw.fileId;
  }
  if (el.type === 'frame') {
    el.name = str(raw.name).replace(/\s+/g, ' ').trim().slice(0, 100);
    const notes = str(raw.notes).replace(/\r\n?/g, '\n').trim().slice(0, MAX_NOTES);
    if (notes) el.notes = notes;
  }
  if (isLinear(el)) {
    // Points are relative to x, y; where they land stays within ±MAX_COORD like any coordinate.
    const pts = Array.isArray(raw.points) ? raw.points.slice(0, MAX_POINTS).map((p) => ({ x: coord(el.x + num(p?.x)) - el.x, y: coord(el.y + num(p?.y)) - el.y })) : [];
    if (!pts.length) return null;
    el.points = pts;
  } else if (el.type !== 'frame') {
    const angle = normAngle(num(raw.angle));
    if (angle) el.angle = angle;
  }
  if (el.type === 'text') {
    el.text = str(raw.text).slice(0, MAX_TEXT);
    if (raw.font !== 'hand' && typeof raw.font === 'string' && Object.hasOwn(FONTS, raw.font)) el.font = raw.font;
    if (ref(raw.containerId)) {
      el.containerId = ref(raw.containerId);
      el.align = 'center';
    }
  }
  if (el.type === 'arrow' || el.type === 'line') {
    if (ref(raw.startId)) el.startId = ref(raw.startId);
    if (ref(raw.endId)) el.endId = ref(raw.endId);
  }
  if (el.type === 'arrow' && HEADS.includes(raw.heads) && raw.heads !== 'end') el.heads = raw.heads;
  if ((el.type === 'arrow' || el.type === 'line') && ROUTES.includes(raw.route) && raw.route !== 'straight' && el.points.length === 2) el.route = raw.route;
  if ((el.type === 'arrow' || el.type === 'line') && raw.animated === true) el.animated = true;
  if (el.route === 'curve' && typeof raw.bend === 'number' && Number.isFinite(raw.bend) && raw.bend !== DEFAULT_BEND) el.bend = clamp(raw.bend, -2, 2);
  if (el.type === 'rectangle' && raw.rounded === true) el.rounded = true;
  if (raw.dotted === true && raw.dashed === true && el.type !== 'text' && el.type !== 'image' && el.type !== 'frame') el.dotted = true;
  if (raw.locked === true) el.locked = true;
  if (ref(raw.group)) el.group = ref(raw.group);
  return el;
}

export function parseScene(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('bad_file');
  }
  return sceneFrom(data);
}

// A validated scene from an already-parsed object (a plain object, not text), checked exactly as a file is: the
// same `cleanElement`/`cleanFiles` cleaning, the 20,000-element / 5,000-point / 10,000-character caps, the
// prototype-key guards, unique ids, and the `.excalidraw` branch. `parseScene(text)` is `JSON.parse` followed by
// this, so it is the single validation path and an embedder (Snowlog) can build a scene from an object it already
// parsed WITHOUT parsing the JSON twice, with identical validation. The object is untrusted, exactly as parsed
// text is. Like `parseScene`, it never throws for an over-limit object — opening cuts to the limits and returns a
// within-limit scene; only `serializeScene` refuses an over-limit scene (`over_limits`). Throws `bad_file` when the
// object is not a `sketch` or `.excalidraw` drawing.
export function sceneFrom(data) {
  if (data?.type === 'excalidraw') return fromExcalidraw(data);
  if (data?.type !== FORMAT || !Array.isArray(data.elements)) throw new Error('bad_file');
  return withFiles({
    type: FORMAT,
    version: VERSION,
    background: color(data.background, '#ffffff'),
    elements: data.elements.slice(0, MAX_ELEMENTS).map(cleanElement).filter(Boolean),
  }, cleanFiles(data.files));
}

// Ids must be unique (docs/FORMAT.md). In a file that repeats one, the first element keeps it (and what refers to
// it goes to that one); later ones get new ids, so selecting or deleting one never takes another with it. A valid
// file comes back as it was.
function uniqueIds(elements) {
  const seen = new Set();
  if (elements.every((e) => !seen.has(e.id) && seen.add(e.id))) return elements;
  const taken = new Set(elements.map((e) => e.id));
  const kept = new Set();
  return elements.map((e) => {
    if (!kept.has(e.id)) {
      kept.add(e.id);
      return e;
    }
    let id = newId();
    while (taken.has(id)) id = newId();
    taken.add(id);
    kept.add(id);
    return { ...e, id };
  });
}

// Keeps the pictures the elements use; a picture element whose file is missing or refused is dropped.
function withFiles(scene, files) {
  const elements = syncBindings(uniqueIds(scene.elements).filter((e) => e.type !== 'image' || Object.hasOwn(files, e.fileId)));
  const used = filesFor(elements, files);
  const out = { ...scene, elements };
  if (Object.keys(used).length) out.files = used;
  return out;
}

// Which of the format's limits a scene passes ('elements', 'points', 'text', 'pictures'), or null if it fits. A
// scene that passes one would lose something when opened again (opening cuts a file to them), so the editor undoes
// a change that would pass one, and serializeScene refuses to write it.
export function overLimits(scene) {
  const els = scene?.elements || [];
  if (els.length > MAX_ELEMENTS) return 'elements';
  for (const e of els) {
    if (Array.isArray(e.points) && e.points.length > MAX_POINTS) return 'points';
    if (typeof e.text === 'string' && e.text.length > MAX_TEXT) return 'text';
  }
  // The pictures as they would be written.
  const files = Object.values(filesFor(els, scene.files));
  if (files.length > MAX_FILES || files.reduce((n, v) => n + v.length, 0) > MAX_FILES_CHARS) return 'pictures';
  return null;
}

// Characters of the pictures some elements use, as they would be written.
export const pictureChars = (elements, files) => Object.values(filesFor(elements, files)).reduce((n, v) => n + v.length, 0);

// The same for a library: at most MAX_LIBRARY_ITEMS items, and their pictures within one drawing's limit (as
// parseLibrary keeps them).
export function libraryOverLimits(items) {
  if (items.length > MAX_LIBRARY_ITEMS) return 'items';
  return items.reduce((n, it) => n + pictureChars(it.elements, it.files), 0) > MAX_FILES_CHARS ? 'pictures' : null;
}

export function serializeScene(scene) {
  const over = overLimits(scene);
  if (over) throw Object.assign(new Error('over_limits'), { limit: over });
  const files = filesFor(scene.elements, scene.files);
  const data = { type: FORMAT, version: VERSION, background: scene.background, elements: scene.elements };
  if (Object.keys(files).length) data.files = files;
  return `${JSON.stringify(data)}\n`;
}

// Excalidraw's font numbers: handwriting (Virgil, Excalifont), normal (Helvetica, Nunito), code (Cascadia,
// Comic Shanns). Anything else stays in the handwriting font.
const EXCALIDRAW_FONTS = { 1: 'hand', 5: 'hand', 2: 'normal', 6: 'normal', 3: 'code', 8: 'code' };

// Excalidraw keeps one arrowhead setting per end (null means none; a missing end one means the default arrow).
function excalidrawHeads(e) {
  const start = !!e.startArrowhead;
  const end = e.endArrowhead === undefined ? true : !!e.endArrowhead;
  return start && end ? 'both' : start ? 'start' : end ? 'end' : 'none';
}

// The .excalidraw format (public JSON): the types and styles with an equivalent are translated.
export function fromExcalidraw(data) {
  const map = { rectangle: 'rectangle', ellipse: 'ellipse', diamond: 'diamond', line: 'line', arrow: 'arrow', freedraw: 'draw', text: 'text', image: 'image', frame: 'frame', magicframe: 'frame' };
  const elements = [];
  for (const e of Array.isArray(data.elements) ? data.elements.slice(0, MAX_ELEMENTS) : []) {
    if (!e || e.isDeleted || typeof e.type !== 'string' || !Object.hasOwn(map, e.type)) continue;
    const el = cleanElement({
      id: e.id,
      type: map[e.type],
      x: e.x,
      y: e.y,
      w: e.width,
      h: e.height,
      angle: e.angle,
      seed: e.seed,
      stroke: e.strokeColor,
      fill: e.backgroundColor,
      fillStyle: FILL_STYLES.includes(e.fillStyle) ? e.fillStyle : 'hachure',
      width: e.strokeWidth,
      dashed: e.strokeStyle === 'dashed' || e.strokeStyle === 'dotted',
      dotted: e.strokeStyle === 'dotted',
      rounded: e.type === 'rectangle' && !!e.roundness,
      locked: e.locked === true,
      roughness: e.roughness,
      opacity: e.opacity != null ? num(e.opacity, 100) / 100 : 1,
      fontSize: e.fontSize,
      font: typeof e.fontFamily === 'number' ? EXCALIDRAW_FONTS[e.fontFamily] : undefined,
      text: e.originalText ?? e.text,
      containerId: e.containerId,
      heads: excalidrawHeads(e),
      route: e.elbowed === true ? 'elbow' : undefined,
      startId: e.startBinding?.elementId,
      endId: e.endBinding?.elementId,
      group: Array.isArray(e.groupIds) ? e.groupIds[e.groupIds.length - 1] : undefined,
      // Cut before mapping: a file with millions of points makes no more objects than are kept.
      points: Array.isArray(e.points) ? e.points.slice(0, MAX_POINTS).map((p) => ({ x: p?.[0], y: p?.[1] })) : undefined,
      fileId: e.fileId,
      name: e.name,
    });
    if (el) elements.push(el);
  }
  return withFiles({ type: FORMAT, version: VERSION, background: color(data.appState?.viewBackgroundColor, '#ffffff'), elements }, cleanFiles(data.files));
}

// A scene in the .excalidraw format, to open it in Excalidraw. Hand, Normal and Code become Excalidraw's handwriting,
// normal and code fonts; elbow and curved routes go as the points they are drawn through; animation has no
// equivalent and is left out.
const TO_EXCALIDRAW_FONT = { hand: 1, normal: 2, code: 3 };
export function toExcalidraw(scene) {
  const els = scene.elements;
  const bound = new Map(); // shape id → [{ id, type }] of the texts and arrows attached to it
  const attach = (shapeId, id, type) => {
    if (!shapeId) return;
    if (!bound.has(shapeId)) bound.set(shapeId, []);
    bound.get(shapeId).push({ id, type });
  };
  for (const e of els) {
    if (e.type === 'text' && e.containerId) attach(e.containerId, e.id, 'text');
    if (e.type === 'arrow') {
      attach(e.startId, e.id, 'arrow');
      if (e.endId !== e.startId) attach(e.endId, e.id, 'arrow');
    }
  }
  const frameOf = new Map([...frameOwners(els)].map(([id, f]) => [id, f.id]));
  let nonce = 1;
  const out = els.map((e) => {
    const b = bounds(e);
    const base = {
      id: e.id, type: e.type === 'draw' ? 'freedraw' : e.type, x: e.x, y: e.y, width: b.w, height: b.h,
      angle: isLinear(e) ? 0 : e.angle || 0, strokeColor: e.stroke, backgroundColor: e.fill,
      fillStyle: FILL_STYLES.includes(e.fillStyle) ? e.fillStyle : 'hachure', strokeWidth: e.width, strokeStyle: e.dotted ? 'dotted' : e.dashed ? 'dashed' : 'solid',
      roughness: e.roughness, opacity: Math.round(e.opacity * 100), seed: e.seed, version: 1, versionNonce: nonce++,
      isDeleted: false, groupIds: e.group ? [e.group] : [], frameId: frameOf.get(e.id) || null,
      boundElements: bound.get(e.id) || null, updated: 0, link: null, locked: e.locked === true, roundness: e.rounded ? { type: 3 } : null,
    };
    if (isLinear(e)) {
      const pts = e.type === 'draw' ? e.points.map((p) => ({ x: e.x + p.x, y: e.y + p.y })) : routePoints(e);
      const x0 = pts[0].x;
      const y0 = pts[0].y;
      Object.assign(base, { x: x0, y: y0, width: b.w, height: b.h, points: pts.map((p) => [p.x - x0, p.y - y0]) });
      if (e.type === 'draw') Object.assign(base, { pressures: [], simulatePressure: true });
      else {
        const heads = e.type === 'arrow' ? e.heads || 'end' : 'none';
        Object.assign(base, {
          lastCommittedPoint: null,
          startBinding: e.startId ? { elementId: e.startId, focus: 0, gap: ARROW_GAP } : null,
          endBinding: e.endId ? { elementId: e.endId, focus: 0, gap: ARROW_GAP } : null,
          startArrowhead: heads === 'start' || heads === 'both' ? 'arrow' : null,
          endArrowhead: heads === 'end' || heads === 'both' ? 'arrow' : null,
          elbowed: false,
          ...(e.route === 'curve' ? { roundness: { type: 2 } } : {}),
        });
      }
    } else if (e.type === 'text') {
      Object.assign(base, {
        x: b.x, y: b.y, text: e.text, originalText: e.text, fontSize: e.fontSize, fontFamily: TO_EXCALIDRAW_FONT[e.font || 'hand'],
        textAlign: e.containerId ? 'center' : 'left', verticalAlign: e.containerId ? 'middle' : 'top',
        containerId: e.containerId || null, lineHeight: LINE_HEIGHT, autoResize: true,
      });
    } else if (e.type === 'image') {
      Object.assign(base, { fileId: e.fileId, status: 'saved', scale: [1, 1], backgroundColor: 'transparent' });
    } else if (e.type === 'frame') {
      Object.assign(base, { name: e.name || null, strokeColor: '#bbb', backgroundColor: 'transparent' });
    }
    return base;
  });
  const files = {};
  for (const [id, dataURL] of Object.entries(filesFor(els, scene.files))) {
    files[id] = { id, mimeType: dataURL.slice(5, dataURL.indexOf(';')), dataURL, created: 0 };
  }
  return {
    type: 'excalidraw', version: 2, source: 'https://bsketch.bendi.dev/', elements: out,
    appState: { viewBackgroundColor: scene.background || '#ffffff', gridSize: null }, files,
  };
}

// --- Element → strokes to paint: [{ path, stroke?, fill?, width, dashed, opacity, clip? }] ---
const turnPath = (path, c, a) => path.map((cmd) => {
  if (cmd.op === 'Z') return cmd;
  const p = rotatePoint(cmd, c, a);
  if (cmd.op !== 'Q') return { ...cmd, x: p.x, y: p.y };
  const q = rotatePoint({ x: cmd.cx, y: cmd.cy }, c, a);
  return { ...cmd, x: p.x, y: p.y, cx: q.x, cy: q.y };
});

// A rectangle's outline with round corners: the straight sides and a few points along each corner.
function roundedCorners(b) {
  const r = Math.min(32, Math.min(b.w, b.h) * 0.2);
  const pts = [];
  const corner = (cx, cy, a0) => {
    for (let i = 0; i <= 4; i++) {
      const a = a0 + (i / 4) * (Math.PI / 2);
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
  };
  corner(b.x + b.w - r, b.y + r, -Math.PI / 2);
  corner(b.x + b.w - r, b.y + b.h - r, 0);
  corner(b.x + r, b.y + b.h - r, Math.PI / 2);
  corner(b.x + r, b.y + r, Math.PI);
  return pts;
}

// A path mirrored left to right around x = axis / 2.
const mirrorX = (path, axis) => path.map((c) => (c.op === 'Z' ? c : c.op === 'Q' ? { ...c, x: axis - c.x, cx: axis - c.cx } : { ...c, x: axis - c.x }));

// The hachure of a whole drawing stays within HACHURE_BUDGET lines: with many hatched shapes each gets fewer lines
// (wider gaps), so a file full of giant cross-hatched shapes can't use up the page's memory. A normal drawing (up to
// a few hundred hatched shapes) is drawn as before.
export const HACHURE_BUDGET = 300000;
const capOf = new WeakMap();
const hatched = (e) => (e.type === 'rectangle' || e.type === 'ellipse' || e.type === 'diamond') && e.fill && e.fill !== 'transparent' && e.fillStyle !== 'solid';
export function hachureCap(elements) {
  if (!Array.isArray(elements)) return MAX_HACHURE_LINES;
  let cap = capOf.get(elements);
  if (cap === undefined) {
    let n = 0;
    for (const e of elements) if (hatched(e)) n += e.fillStyle === 'cross-hatch' ? 2 : 1;
    cap = Math.max(4, Math.min(MAX_HACHURE_LINES, Math.floor(HACHURE_BUDGET / Math.max(1, n))));
    capOf.set(elements, cap);
  }
  return cap;
}

export function drawOps(el, { maxLines = MAX_HACHURE_LINES } = {}) {
  const opts = { seed: el.seed, roughness: el.roughness };
  const base = { stroke: el.stroke, width: el.width, dashed: el.dashed, opacity: el.opacity, ...(el.dotted ? { dotted: true } : {}) };
  const b = bounds(el);
  const ops = [];
  const filled = el.fill && el.fill !== 'transparent';
  let outline = null;
  let shape = null; // clean outline to fill or to clip the hachure
  if (el.type === 'rectangle') {
    const pts = el.rounded ? roundedCorners(b) : [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }];
    outline = polylinePath(pts, { ...opts, closed: true });
    shape = [{ op: 'M', ...pts[0] }, ...pts.slice(1).map((p) => ({ op: 'L', ...p })), { op: 'Z' }];
  } else if (el.type === 'diamond') {
    const pts = diamondPoints(b);
    outline = polylinePath(pts, { ...opts, closed: true });
    shape = [{ op: 'M', ...pts[0] }, ...pts.slice(1).map((p) => ({ op: 'L', ...p })), { op: 'Z' }];
  } else if (el.type === 'ellipse') {
    outline = ellipsePath(b.x, b.y, b.w, b.h, opts);
    shape = ellipsePath(b.x, b.y, b.w, b.h, { seed: el.seed, roughness: 0, passes: 1 });
  } else if (el.type === 'frame') {
    // A clean, thin border (not hand-drawn): it frames the drawing rather than being part of it.
    const pts = [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }];
    return [{ stroke: FRAME_COLOR, width: 1, dashed: false, opacity: 1, path: [{ op: 'M', ...pts[0] }, ...pts.slice(1).map((p) => ({ op: 'L', ...p })), { op: 'Z' }] }];
  } else if (el.type === 'draw') {
    ops.push({ ...base, path: freehandPath(el.points.map((p) => ({ x: el.x + p.x, y: el.y + p.y }))) });
    return ops;
  } else if (el.type === 'line' || el.type === 'arrow') {
    const pts = routePoints(el);
    // A curve is drawn smooth (the hand-drawn wobble is for straight strokes); straight and elbow lines wobble.
    // An animated line is dashed and its dashes move (`flow`); its arrowheads stay solid.
    ops.push({ ...base, ...(el.animated ? { flow: true, dashed: true } : {}), path: el.route === 'curve' ? freehandPath(pts) : polylinePath(pts, opts) });
    if (el.type === 'arrow' && pts.length > 1) {
      const heads = el.heads || 'end';
      const size = 10 + el.width * 3;
      if (heads === 'end' || heads === 'both') {
        const a = pts[pts.length - 2];
        const z = pts[pts.length - 1];
        ops.push({ ...base, dashed: false, path: arrowHead(a.x, a.y, z.x, z.y, size, opts) });
      }
      if (heads === 'start' || heads === 'both') {
        ops.push({ ...base, dashed: false, path: arrowHead(pts[1].x, pts[1].y, pts[0].x, pts[0].y, size, { ...opts, seed: opts.seed + 1 }) });
      }
    }
    return ops;
  } else {
    return ops;
  }
  if (filled) {
    if (el.fillStyle === 'solid') ops.push({ fill: el.fill, opacity: el.opacity, path: shape });
    else {
      ops.push({ stroke: el.fill, width: Math.max(1, el.width / 2), opacity: el.opacity, path: hachurePath(b.x, b.y, b.w, b.h, { ...opts, maxLines }), clip: shape });
      // Cross-hatch: the same lines again, mirrored, so they cross.
      if (el.fillStyle === 'cross-hatch') ops.push({ stroke: el.fill, width: Math.max(1, el.width / 2), opacity: el.opacity, path: mirrorX(hachurePath(b.x, b.y, b.w, b.h, { ...opts, maxLines, seed: opts.seed + 11 }), b.x * 2 + b.w), clip: shape });
    }
  }
  ops.push({ ...base, path: outline });
  if (!el.angle) return ops;
  const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  return ops.map((op) => ({ ...op, path: turnPath(op.path, c, el.angle), ...(op.clip ? { clip: turnPath(op.clip, c, el.angle) } : {}) }));
}

// Text → lines with their position, anchor (start | middle) and rotation around c.
export function textLayout(el) {
  const b = bounds(el);
  const lh = el.fontSize * LINE_HEIGHT;
  const mid = el.align === 'center';
  return {
    anchor: mid ? 'middle' : 'start',
    angle: el.angle || 0,
    c: { x: b.x + b.w / 2, y: b.y + b.h / 2 },
    lines: textLines(el).map((t, i) => ({ t, x: mid ? b.x + b.w / 2 : b.x, y: b.y + i * lh })),
  };
}

// --- Library: pieces of drawings kept to use again ---
// A library file is { type: 'bsketchlib', version: 1, items: [{ id, name, elements, files }] }. Excalidraw's
// libraries are read too (version 2: { type: 'excalidrawlib', libraryItems: [{ name, elements }] }, version 1:
// { library: [[elements]] }). Each item is validated as a scene of its own; empty ones are dropped.
export const LIBRARY_FORMAT = 'bsketchlib';
export const MAX_LIBRARY_ITEMS = 200;

export function parseLibrary(text) {
  let data;
  try {
    data = typeof text === 'string' ? JSON.parse(text) : text;
  } catch {
    throw new Error('bad_file');
  }
  let raw;
  if (data?.type === LIBRARY_FORMAT && Array.isArray(data.items)) {
    raw = data.items.slice(0, MAX_LIBRARY_ITEMS).map((it) => ({ name: it?.name, scene: { type: FORMAT, elements: Array.isArray(it?.elements) ? it.elements : [], files: it?.files } }));
  } else if (data?.type === 'excalidrawlib' && (Array.isArray(data.libraryItems) || Array.isArray(data.library))) {
    // Cut before mapping (as below): only the items that can be kept are looked at.
    const list = Array.isArray(data.libraryItems) ? data.libraryItems.slice(0, MAX_LIBRARY_ITEMS).map((it) => ({ name: it?.name, elements: it?.elements })) : data.library.slice(0, MAX_LIBRARY_ITEMS).map((els) => ({ elements: els }));
    // The pictures are shared by every item: checked once, and each item keeps only the ones it uses.
    const files = cleanFiles(data.files);
    raw = list.map((it) => ({ name: it.name, scene: { type: 'excalidraw', elements: Array.isArray(it.elements) ? it.elements : [], files } }));
  } else {
    throw new Error('bad_file');
  }
  const items = [];
  let total = 0; // characters of pictures in the whole library, as it will be stored
  for (const r of raw.slice(0, MAX_LIBRARY_ITEMS)) {
    let s;
    try {
      s = sceneFrom(r.scene);
    } catch {
      continue;
    }
    if (!s.elements.length) continue;
    const size = Object.values(s.files || {}).reduce((k, v) => k + v.length, 0);
    if (total + size > MAX_FILES_CHARS) continue;
    total += size;
    const item = { id: newId(), name: typeof r.name === 'string' ? r.name.replace(/\s+/g, ' ').trim().slice(0, 80) : '', elements: s.elements };
    if (s.files) item.files = s.files;
    items.push(item);
  }
  return items;
}

export function serializeLibrary(items) {
  return `${JSON.stringify({ type: LIBRARY_FORMAT, version: 1, items: items.map((it) => ({ name: it.name || '', elements: it.elements, ...(it.files ? { files: filesFor(it.elements, it.files) } : {}) })) })}\n`;
}
