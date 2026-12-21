// Copied from serbenda/bsketch (js/render.js, commit f99a8e7) by scripts/update-sketch.mjs. Do not edit here.
// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. bsketch-7f3a9c2e
// Paints a scene on a <canvas> or turns it into SVG (text to download, or DOM nodes to embed). The
// drawing's texts never go in as HTML: they are escaped or set with textContent.

import { plainText, routeElbows, hachureCap, drawOps, sceneBounds, textLayout, setTextMeasurer, aabb, bounds, center, fontOf, isImageData, imageSize, imageFits, MAX_IMAGE_SIDE, frameOwners, FONT, FONT_NAME, FRAME_TITLE, FRAME_COLOR, FRAME_FONT } from './sketch-scene.js';
import { toSvgD, tracePath } from './sketch-stroke.js';

// Measures texts with a canvas (the handwriting font is narrower than the no-DOM estimate).
let measuring = false;
export function measureWithCanvas(doc) {
  if (measuring) return;
  const ctx = doc.createElement('canvas').getContext('2d');
  if (!ctx) return;
  measuring = true;
  setTextMeasurer((text, fontSize, family = FONT) => {
    ctx.font = `${fontSize}px ${family}`;
    return ctx.measureText(text).width;
  });
}

// A promise that resolves when the handwriting font is ready (or cannot be loaded).
export function fontReady(doc) {
  try {
    return Promise.resolve(doc.fonts?.load(`24px "${FONT_NAME}"`)).catch(() => {});
  } catch {
    return Promise.resolve();
  }
}

// Pictures, decoded once per data: URL. Painting needs them decoded: until then a picture is a grey box, and
// onImageReady() tells the painter (the editor) to paint again.
// What is decoded is bounded. The decoded pictures, and those being decoded, are kept up to PICTURE_CACHE_PIXELS
// (and 300 of them), the least recently painted going first; one painted in the last few seconds stays even past
// it (on screen it would be decoded again at once, over and over). Past that, PICTURE_CEILING (twice the budget) is
// a hard limit on starting a decode: a picture that would pass it is not decoded yet (a grey box) and is tried again
// every half second, as the pictures not painted lately go. A picture over 50 megapixels (`imageFits`; only one
// already in a file: the editor refuses new ones) is decoded only when no other such decode is under way and the
// total is within the ceiling, so it may pass the ceiling by its own size, one at a time. A picture whose header
// gives no size, or a size no decode may take (`decodable`: more pixels than PICTURE_CEILING, or a side over
// MAX_IMAGE_SIDE), is never decoded, on screen or in an export: it stays a grey box. (A small file can claim a huge
// size: a very compressible PNG of 30000 × 30000 would need some 3.6 GB decoded and crash the tab.) An editor that
// is destroyed forgets its pictures (forgetPictures). Exports don't keep pictures in this cache, but a decode they
// start reserves its pixels under the same ceiling (reserveExport), so a cache decode and an export decode together
// never pass it; the reservation is released once the picture has been painted.
export const PICTURE_CACHE_PIXELS = 2 ** 27; // about 134 million pixels, some 512 MB decoded
export const PICTURE_CEILING = 2 * PICTURE_CACHE_PIXELS;
// Whether a picture of this size may ever be decoded (a picture over 50 megapixels already in a file may, up to the
// ceiling).
export const decodable = (size) => !!size && size.w <= MAX_IMAGE_SIDE && size.h <= MAX_IMAGE_SIDE && size.w * size.h <= PICTURE_CEILING;
const PICTURE_CACHE_COUNT = 300;
const RECENT_MS = 5000;
const RETRY_MS = 500;
const pictures = new Map(); // data → { img, ready, failed, done, px, used }; in order of last use
let cachedPixels = 0;
// Transient reservation held by export decodes (paintSceneOnce), which live outside the `pictures` cache but
// consume memory while decoding and painting. It is counted against the ceiling alongside cachedPixels, so a cache
// decode and an export decode can never overlap past PICTURE_CEILING.
let reserved = 0;
let bigDecode = null; // the one >50 MP decode under way: a cache decode's promise, or an export's reservation token
let retry = null;
const notYet = Object.freeze({ img: null, ready: false, failed: false }); // waiting for room: a grey box for now
const waiting = new Set();
export function onImageReady(fn) {
  waiting.add(fn);
  return () => waiting.delete(fn);
}
const tell = () => { for (const fn of waiting) fn(); };
// Wakes any export decode waiting for budget to free up (a cache decode settled, a reservation was released, or the
// one-big-at-a-time slot opened). Woken, it re-checks whether it now fits.
const roomWaiters = new Set();
function tellRoom() { for (const r of roomWaiters) r(); roomWaiters.clear(); }
const waitRoom = () => new Promise((r) => roomWaiters.add(r));
const delay = (ms) => new Promise((r) => { const t = setTimeout(r, ms); t?.unref?.(); });
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
function drop(data) {
  const p = pictures.get(data);
  if (!p) return;
  // A decode still in flight keeps consuming memory until it settles: don't release its reservation now (that
  // would let admit() start more on top of it and pass the ceiling). Mark it for disposal; its settle handler
  // releases the pixels and removes it once the decode has actually stopped.
  if (!p.settled) { p.forgotten = true; return; }
  pictures.delete(data);
  cachedPixels -= p.px;
  tellRoom();
}
// Runs once a decode settles: if the picture was forgotten (editor destroyed) while in flight, release its pixels
// and remove it now that it no longer consumes memory.
function disposeIfForgotten(p, data) {
  if (!p.forgotten) return;
  if (pictures.get(data) === p) pictures.delete(data);
  cachedPixels -= p.px;
  p.px = 0;
  if (p.img) p.img.src = '';
  tellRoom();
}
// Lets the least recently painted pictures go (not those painted in the last few seconds) until `px` more pixels
// and one more picture fit in the budget.
function trimPictures(px) {
  const old = now() - RECENT_MS;
  for (const [data, p] of pictures) {
    if (cachedPixels + px <= PICTURE_CACHE_PIXELS && pictures.size < PICTURE_CACHE_COUNT) break;
    // A decode still in flight is reserved: dropping it would subtract its pixels from the budget while the image
    // is still being decoded in memory, so admit() would let another decode start on top of it and blow past the
    // ceiling. Skip it (it stays counted) and look further down the list.
    if (!p.settled) continue;
    if (p.used > old) break; // this and all newer were used recently
    drop(data);
  }
}
// Whether `px` more pixels fit under the ceiling right now, counting both the cache and export reservations. A big
// picture (over 50 MP) also needs the one-big-at-a-time slot free. A pure check: it evicts nothing.
function fits(px, big) {
  return cachedPixels + reserved + px <= PICTURE_CEILING && (!big || !bigDecode);
}
// Whether a cache decode of `px` pixels may start now (synchronous: no room → a grey box, tried again later). It
// trims pictures not painted lately, but never evicts an on-screen one (trimPictures keeps the recent ones).
function admit(px, big) {
  trimPictures(px);
  return fits(px, big);
}
// Evicts the least-recently-painted SETTLED pictures — regardless of how recently painted — until `px` more pixels
// fit, or only in-flight ones are left. Used by an export waiting for room: unlike trimPictures it ignores
// RECENT_MS, so a scene repainting every frame (an animation) can't starve a queued export forever. In-flight
// decodes are never evicted (their memory is still being used).
function evictSettled(px) {
  for (const [data, p] of pictures) {
    if (cachedPixels + reserved + px <= PICTURE_CEILING) break;
    if (!p.settled) continue;
    pictures.delete(data);
    cachedPixels -= p.px;
  }
}
// Reserves `px` for an export decode and claims the one-big-at-a-time slot if it is a big picture, waiting until it
// fits with everything else (the same ceiling as the cache). Evicts settled pictures to make room, then — only if
// in-flight decodes still hold the budget — waits for them to settle; the wait is bounded, never a deadlock. The
// reservation and the big-slot claim happen together, with no await between the fit check and the claim, so two
// concurrent exports can never both reserve a big one. Returns an idempotent release() to call once painted.
async function reserveExport(px, big) {
  for (;;) {
    evictSettled(px);
    if (fits(px, big)) {
      reserved += px;
      const token = big ? {} : null;
      if (token) bigDecode = token;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        reserved -= px;
        if (token && bigDecode === token) bigDecode = null;
        tellRoom();
      };
    }
    await Promise.race([waitRoom(), delay(RETRY_MS)]);
  }
}
// Marks a cache decode of a picture over 50 megapixels as the one under way until `done` settles.
function holdBig(done) {
  bigDecode = done;
  done.then(() => { if (bigDecode === done) { bigDecode = null; tellRoom(); } });
}
function tryLater() {
  if (retry) return;
  retry = setTimeout(() => { retry = null; tell(); }, RETRY_MS);
  retry.unref?.();
}
function picture(data) {
  if (!isImageData(data) || typeof Image === 'undefined') return null;
  let p = pictures.get(data);
  if (p) {
    pictures.delete(data); // to the end: the most recently used
    pictures.set(data, p);
    p.used = now();
    return p;
  }
  const size = imageSize(data);
  // No size, or one no decode may take: a grey box, never decoded (nothing in flight, so it is settled).
  if (!decodable(size)) {
    p = { img: null, ready: false, failed: true, settled: true, done: Promise.resolve(), px: 0, used: now() };
    pictures.set(data, p);
    return p;
  }
  const px = size.w * size.h;
  const big = !imageFits(data);
  if (!admit(px, big)) {
    tryLater();
    return notYet;
  }
  const img = new Image();
  // settled stays false until the decode resolves: while in flight the picture holds its pixels and must not be
  // evicted (see trimPictures), so the reserved budget always reflects what is really being decoded.
  p = { img, ready: false, failed: false, settled: false, px, used: now() };
  pictures.set(data, p);
  cachedPixels += px;
  img.src = data;
  const done = img.decode().then(() => {
    p.ready = true;
    p.settled = true;
    disposeIfForgotten(p, data); // released and removed if the editor was destroyed mid-decode
  }, () => {
    // One that can't be decoded holds no pixels.
    p.failed = true;
    p.settled = true;
    if (pictures.get(data) === p) cachedPixels -= p.px;
    p.px = 0;
    img.src = '';
    if (p.forgotten && pictures.get(data) === p) pictures.delete(data);
    tellRoom(); // freed budget: an export waiting for room can re-check
  });
  if (big) holdBig(done);
  p.done = done.then(tell);
  return p;
}
// One picture decoded for an export, outside the cache but under the SAME ceiling (null: a grey box). Its pixels
// (and the big slot, if over 50 MP) are reserved before decoding and released by the returned release() once the
// caller has painted it — so a cache decode and an export decode together can never exceed PICTURE_CEILING, and at
// most one big decode runs at a time. The reservation is released exactly once on every path: a decode or
// construction failure here, and a release() the caller calls after painting (idempotent, so a throw mid-paint
// that still releases, plus the normal release, is safe).
async function decodeOnce(data) {
  const size = imageSize(data);
  if (!isImageData(data) || typeof Image === 'undefined' || !decodable(size)) return null;
  const px = size.w * size.h;
  const big = !imageFits(data);
  const release = await reserveExport(px, big); // reserves px and claims the big slot; idempotent release
  let img = null;
  const finish = () => { if (img) img.src = ''; release(); };
  try {
    img = new Image();
    img.src = data;
    if (await img.decode().then(() => true, () => false)) return { img, ready: true, release: finish };
  } catch { /* construction/decode threw: release below, exactly once */ }
  finish();
  return null;
}
// Forgets pictures an editor owned (its current scene's files and its undo history's), given as a files object or
// an iterable of data: URLs. A picture still decoding keeps its pixel reservation until that decode settles (drop()
// defers it), so repeated mount/destroy cycles can't release an in-flight decode's budget and let new ones pass the
// ceiling. They are decoded again if painted later.
export function forgetPictures(files) {
  const list = files == null ? [] : typeof files[Symbol.iterator] === 'function' ? [...files] : Object.values(files);
  for (const data of list) drop(data);
}
// Test-only: how many pictures are kept decoded, and the total reserved pixels (cache + in-flight exports). Not
// part of the engine's API.
export const pictureCache = () => ({ count: pictures.size, pixels: cachedPixels + reserved, big: !!bigDecode });
const frameTitle = (el) => el.name || 'Frame';

// Strokes prepared once per element (Path2D when available): repainting an unchanged element does not
// recompute its hand-drawn stroke or hachure. Elements are never changed in place.
const prepared = new WeakMap();
function opsOf(el, maxLines) {
  const got = prepared.get(el);
  let ops = got?.maxLines === maxLines ? got.ops : null;
  if (!ops) {
    const P = globalThis.Path2D;
    ops = drawOps(el, { maxLines }).map((op) => {
      if (!P) return op;
      const path = new P();
      tracePath(path, op.path);
      let clip = null;
      if (op.clip) {
        clip = new P();
        tracePath(clip, op.clip);
      }
      return { ...op, p2d: path, clip2d: clip };
    });
    prepared.set(el, { ops, maxLines });
  }
  return ops;
}

// `imageFilter`: a canvas filter for pictures (the editor's dark appearance inverts the canvas; pictures are
// inverted back so they keep their colours).
// `pic`: the picture to paint, if the caller decoded it (an export); otherwise it comes from the cache.
export function paintElement(ctx, el, files, imageFilter = '', maxLines = undefined, pic = undefined) {
  ctx.save();
  if (el.type === 'image') {
    const b = bounds(el);
    ctx.globalAlpha = el.opacity;
    if (el.angle) {
      const c = center(el);
      ctx.translate(c.x, c.y);
      ctx.rotate(el.angle);
      ctx.translate(-c.x, -c.y);
    }
    const p = pic === undefined ? picture(files?.[el.fileId]) : pic;
    if (imageFilter) ctx.filter = imageFilter;
    if (p?.ready) ctx.drawImage(p.img, b.x, b.y, b.w, b.h);
    else {
      ctx.fillStyle = 'rgba(134, 142, 150, 0.25)';
      ctx.fillRect(b.x, b.y, b.w, b.h);
    }
    ctx.restore();
    return;
  }
  if (el.type === 'frame') {
    const b = bounds(el);
    ctx.fillStyle = FRAME_COLOR;
    ctx.font = `14px ${FRAME_FONT}`;
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillText(frameTitle(el), b.x, b.y - 4, Math.max(40, b.w));
  }
  if (el.type === 'text') {
    const L = textLayout(el);
    ctx.globalAlpha = el.opacity;
    ctx.fillStyle = el.stroke;
    ctx.font = `${el.fontSize}px ${fontOf(el)}`;
    ctx.textBaseline = 'top';
    ctx.textAlign = L.anchor === 'middle' ? 'center' : 'left';
    if (L.angle) {
      ctx.translate(L.c.x, L.c.y);
      ctx.rotate(L.angle);
      ctx.translate(-L.c.x, -L.c.y);
    }
    for (const l of L.lines) ctx.fillText(l.t, l.x, l.y);
    ctx.restore();
    return;
  }
  for (const op of opsOf(el, maxLines)) {
    ctx.save();
    ctx.globalAlpha = op.opacity ?? 1;
    if (op.clip) {
      if (op.clip2d) ctx.clip(op.clip2d);
      else {
        ctx.beginPath();
        tracePath(ctx, op.clip);
        ctx.clip();
      }
    }
    if (!op.p2d) {
      ctx.beginPath();
      tracePath(ctx, op.path);
    }
    if (op.fill) {
      ctx.fillStyle = op.fill;
      if (op.p2d) ctx.fill(op.p2d);
      else ctx.fill();
    } else {
      ctx.strokeStyle = op.stroke;
      ctx.lineWidth = op.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash(op.dotted ? [0.1, op.width * 2.4] : op.dashed ? [op.width * 4, op.width * 3] : []);
      // A flow moves its dashes from start to end: one pattern length per FLOW_PERIOD.
      if (op.flow) ctx.lineDashOffset = -((flowTime % FLOW_PERIOD) / FLOW_PERIOD) * op.width * 7;
      if (op.p2d) ctx.stroke(op.p2d);
      else ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

// Animated lines: the time their dashes are painted at (ms), set by paintScene; 0 paints them still.
export const FLOW_PERIOD = 700;
let flowTime = 0;
export const hasFlow = (elements) => elements.some((e) => e.animated === true && (e.type === 'arrow' || e.type === 'line'));

// view: { x, y, zoom } (offset in screen pixels, and scale).
// `hideFrames`: frames still clip what lies on them but their border and title aren't painted (presenting).
// Paints a scene, step by step: the steps yield each visible picture's data and take it back decoded, so the
// editor paints from the cache at once (paintScene) and an export decodes one picture at a time (paintSceneOnce).
function* paintSteps(ctx, scene, { view = { x: 0, y: 0, zoom: 1 }, width, height, background = true, imageFilter = '', time = 0, hideFrames = false } = {}) {
  const t = Number.isFinite(time) ? time : 0;
  flowTime = t;
  routeElbows(scene.elements);
  const cap = hachureCap(scene.elements);
  ctx.save();
  if (background) {
    ctx.fillStyle = scene.background || '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.translate(view.x, view.y);
  ctx.scale(view.zoom, view.zoom);
  // Only what is visible (with a margin for the stroke's width and wobble).
  const m = 20 / view.zoom;
  const x1 = -view.x / view.zoom - m;
  const y1 = -view.y / view.zoom - m;
  const x2 = (width - view.x) / view.zoom + m;
  const y2 = (height - view.y) / view.zoom + m;
  const clipTo = frameOwners(scene.elements);
  for (const el of scene.elements) {
    if (hideFrames && el.type === 'frame') continue;
    const b = aabb(el);
    if (b.x > x2 || b.y > y2 || b.x + b.w < x1 || b.y + b.h < y1) continue;
    // What lies on a frame is cut at its border.
    const f = clipTo.get(el.id);
    if (f) {
      const fb = bounds(f);
      ctx.save();
      ctx.beginPath();
      ctx.rect(fb.x, fb.y, fb.w, fb.h);
      ctx.clip();
    }
    // A picture is asked of the caller (yield its data, get it back decoded); meanwhile another paint may run.
    const pic = el.type === 'image' ? yield scene.files?.[el.fileId] : undefined;
    flowTime = t;
    paintElement(ctx, el, scene.files, imageFilter, cap, pic);
    if (f) ctx.restore();
  }
  ctx.restore();
}

export function paintScene(ctx, scene, opts) {
  const steps = paintSteps(ctx, scene, opts);
  for (let r = steps.next(); !r.done;) r = steps.next(picture(r.value));
}
// For an export: every picture decoded in turn, outside the cache, and let go once painted. Painting runs in a
// try/finally so a drawImage (or any paint) failure still releases the reservation — a leaked reservation would
// block every later export until reload.
async function paintSceneOnce(ctx, scene, opts) {
  const steps = paintSteps(ctx, scene, opts);
  for (let r = steps.next(); !r.done;) {
    const p = await decodeOnce(r.value);
    try {
      r = steps.next(p); // paints this picture; may throw
    } finally {
      if (p) p.release(); // always lets the image go AND releases its reserved pixels (idempotent)
    }
  }
}

// Every number written into SVG markup goes through n(): a scene that skipped parseScene (an embedder's own
// object) can't slip markup in through a numeric field.
const n = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const esc = (s) => plainText(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Scene → SVG as text (to download). `padding` around the drawing.
// `background: false` leaves it out (a transparent SVG).
export function toSvgString(scene, { padding = 20, background = true, box = null } = {}) {
  routeElbows(scene.elements);
  const cap = hachureCap(scene.elements);
  const b = box || sceneBounds(scene.elements);
  const W = Math.ceil(b.w + padding * 2);
  const H = Math.ceil(b.h + padding * 2);
  const parts = [];
  let clipN = 0;
  const clipTo = frameOwners(scene.elements);
  const frameClips = new Map(); // frame id → its clipPath's id
  for (const el of scene.elements) {
    const mark = parts.length;
    // One element's markup; `continue` leaves this block (do … while (false)), then it is cut to its frame.
    do {
    if (el.type === 'text') {
      const L = textLayout(el);
      const anchor = L.anchor === 'middle' ? 'middle' : 'start';
      const lines = L.lines.map((l) => `<text x="${n(l.x)}" y="${n(l.y)}" font-size="${n(el.fontSize, 24)}" font-family="${esc(fontOf(el))}" fill="${esc(el.stroke)}" opacity="${n(el.opacity, 1)}" text-anchor="${anchor}" dominant-baseline="hanging">${esc(l.t)}</text>`).join('');
      parts.push(L.angle ? `<g transform="rotate(${(n(L.angle) * 180) / Math.PI} ${n(L.c.x)} ${n(L.c.y)})">${lines}</g>` : lines);
      continue;
    }
    if (el.type === 'image') {
      const data = scene.files?.[el.fileId];
      if (!isImageData(data)) continue; // only checked pictures go into the markup
      const ib = bounds(el);
      const c = center(el);
      const rot = el.angle ? ` transform="rotate(${(n(el.angle) * 180) / Math.PI} ${n(c.x)} ${n(c.y)})"` : '';
      parts.push(`<image href="${data}" x="${n(ib.x)}" y="${n(ib.y)}" width="${n(ib.w)}" height="${n(ib.h)}" preserveAspectRatio="none" opacity="${n(el.opacity, 1)}"${rot}/>`);
      continue;
    }
    if (el.type === 'frame') {
      const fb = bounds(el);
      parts.push(`<text x="${n(fb.x)}" y="${n(fb.y - 4)}" font-size="14" font-family="${esc(FRAME_FONT)}" fill="${FRAME_COLOR}">${esc(frameTitle(el))}</text>`);
    }
    for (const op of drawOps(el, { maxLines: cap })) {
      let clip = '';
      if (op.clip) {
        clipN += 1;
        parts.push(`<clipPath id="c${clipN}"><path d="${toSvgD(op.clip)}"/></clipPath>`);
        clip = ` clip-path="url(#c${clipN})"`;
      }
      const style = op.fill
        ? `fill="${esc(op.fill)}" stroke="none"`
        : `fill="none" stroke="${esc(op.stroke)}" stroke-width="${n(op.width, 2)}" stroke-linecap="round" stroke-linejoin="round"${op.dotted ? ` stroke-dasharray="0.1 ${n(op.width, 2) * 2.4}"` : op.dashed ? ` stroke-dasharray="${n(op.width, 2) * 4} ${n(op.width, 2) * 3}"` : ''}`;
      // A flow: the dashes move with SVG's own animation (no script).
      const flow = op.flow ? `<animate attributeName="stroke-dashoffset" from="${n(op.width, 2) * 7}" to="0" dur="${FLOW_PERIOD / 1000}s" repeatCount="indefinite"/>` : '';
      parts.push(flow ? `<path d="${toSvgD(op.path)}" ${style} opacity="${n(op.opacity, 1)}"${clip}>${flow}</path>` : `<path d="${toSvgD(op.path)}" ${style} opacity="${n(op.opacity, 1)}"${clip}/>`);
    }
    } while (false);
    const f = clipTo.get(el.id);
    if (f && parts.length > mark) {
      const body = parts.splice(mark);
      let id = frameClips.get(f.id);
      if (!id) {
        id = `f${frameClips.size + 1}`;
        frameClips.set(f.id, id);
        const fb = bounds(f);
        parts.push(`<clipPath id="${id}"><rect x="${n(fb.x)}" y="${n(fb.y)}" width="${n(fb.w)}" height="${n(fb.h)}"/></clipPath>`);
      }
      parts.push(`<g clip-path="url(#${id})">${body.join('')}</g>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${n(W)}" height="${n(H)}" viewBox="${n(b.x - padding)} ${n(b.y - padding)} ${n(W)} ${n(H)}">`
    + (background ? `<rect x="${n(b.x - padding)}" y="${n(b.y - padding)}" width="${n(W)}" height="${n(H)}" fill="${esc(scene.background || '#ffffff')}"/>` : '')
    + `${parts.join('')}</svg>\n`;
}

// Scene → an <svg> node built with the DOM (no innerHTML), to embed in another page.
export function toSvgElement(doc, scene, { padding = 20, maxWidth = null, background = true } = {}) {
  measureWithCanvas(doc);
  const NS = 'http://www.w3.org/2000/svg';
  routeElbows(scene.elements);
  const cap = hachureCap(scene.elements);
  const b = sceneBounds(scene.elements);
  const W = Math.ceil(b.w + padding * 2);
  const H = Math.ceil(b.h + padding * 2);
  const mk = (tag, attrs) => {
    const n = doc.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    return n;
  };
  const svg = mk('svg', { viewBox: `${b.x - padding} ${b.y - padding} ${W} ${H}`, width: maxWidth ? Math.min(W, maxWidth) : W, role: 'img' });
  if (background) svg.append(mk('rect', { x: b.x - padding, y: b.y - padding, width: W, height: H, fill: scene.background || '#ffffff' }));
  let clipN = 0;
  const prefix = `s${Math.random().toString(36).slice(2, 8)}`;
  const clipTo = frameOwners(scene.elements);
  const frameClips = new Map();
  for (const el of scene.elements) {
    // What lies on a frame goes in a group cut at the frame's border.
    let host = svg;
    const f = clipTo.get(el.id);
    if (f) {
      if (!frameClips.has(f.id)) {
        const fb = bounds(f);
        const cp = mk('clipPath', { id: `${prefix}f${frameClips.size + 1}` });
        cp.append(mk('rect', { x: fb.x, y: fb.y, width: fb.w, height: fb.h }));
        svg.append(cp);
        frameClips.set(f.id, cp.getAttribute('id'));
      }
      host = mk('g', { 'clip-path': `url(#${frameClips.get(f.id)})` });
      svg.append(host);
    }
    if (el.type === 'text') {
      const L = textLayout(el);
      const g = L.angle ? mk('g', { transform: `rotate(${(L.angle * 180) / Math.PI} ${L.c.x} ${L.c.y})` }) : host;
      for (const l of L.lines) {
        const t = mk('text', { x: l.x, y: l.y, 'font-size': el.fontSize, 'font-family': fontOf(el), fill: el.stroke, opacity: el.opacity, 'text-anchor': L.anchor, 'dominant-baseline': 'hanging' });
        t.textContent = l.t;
        g.append(t);
      }
      if (g !== host) host.append(g);
      continue;
    }
    if (el.type === 'image') {
      const data = scene.files?.[el.fileId];
      // On the page (a library thumbnail, an embedder's preview) the browser decodes it outside the cache's
      // bounds: a picture over 50 megapixels, or whose size can't be read, is left out.
      if (!isImageData(data) || !imageFits(data)) continue;
      const ib = bounds(el);
      const c = center(el);
      const attrs = { href: data, x: ib.x, y: ib.y, width: ib.w, height: ib.h, preserveAspectRatio: 'none', opacity: el.opacity ?? 1 };
      if (el.angle) attrs.transform = `rotate(${(el.angle * 180) / Math.PI} ${c.x} ${c.y})`;
      host.append(mk('image', attrs));
      continue;
    }
    if (el.type === 'frame') {
      const fb = bounds(el);
      const t = mk('text', { x: fb.x, y: fb.y - 4, 'font-size': 14, 'font-family': FRAME_FONT, fill: FRAME_COLOR });
      t.textContent = frameTitle(el);
      svg.append(t);
    }
    for (const op of drawOps(el, { maxLines: cap })) {
      const attrs = op.fill
        ? { d: toSvgD(op.path), fill: op.fill, stroke: 'none', opacity: op.opacity ?? 1 }
        : { d: toSvgD(op.path), fill: 'none', stroke: op.stroke, 'stroke-width': op.width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: op.opacity ?? 1 };
      if (!op.fill && op.dashed) attrs['stroke-dasharray'] = op.dotted ? `0.1 ${op.width * 2.4}` : `${op.width * 4} ${op.width * 3}`;
      if (op.clip) {
        clipN += 1;
        const cp = mk('clipPath', { id: `${prefix}c${clipN}` });
        cp.append(mk('path', { d: toSvgD(op.clip) }));
        svg.append(cp);
        attrs['clip-path'] = `url(#${prefix}c${clipN})`;
      }
      const path = mk('path', attrs);
      if (op.flow) path.append(mk('animate', { attributeName: 'stroke-dashoffset', from: op.width * 7, to: 0, dur: `${FLOW_PERIOD / 1000}s`, repeatCount: 'indefinite' }));
      host.append(path);
    }
  }
  return svg;
}

// Browsers refuse canvases that are too big (toBlob then gives null): Chrome stops at 32,767 px a
// side, Safari on the iPhone at about 16.7 million pixels. A bigger drawing is exported smaller.
export const PNG_MAX_SIDE = 16384;
export const PNG_MAX_AREA = 16777216;
export function pngScale(w, h, scale) {
  const fit = Math.min(scale, PNG_MAX_SIDE / w, PNG_MAX_SIDE / h, Math.sqrt(PNG_MAX_AREA / (w * h)));
  return Number.isFinite(fit) && fit > 0 ? fit : scale;
}

// Scene → PNG (Blob) at `scale` times its size, or less if it would not fit; null if it cannot be made.
// `background: false` gives transparent pixels outside the shapes.
export async function toPngBlob(doc, scene, opts = {}) {
  return toImageBlob(doc, scene, opts);
}

// Scene → an image Blob (PNG by default, or `type: 'image/jpeg'`), with the same options as toPngBlob, plus
// `hideFrames` (frames clip but their border and title aren't painted: a slide).
export async function toImageBlob(doc, scene, { padding = 20, scale = 2, background = true, box = null, type = 'image/png', quality = 0.92, hideFrames = false } = {}) {
  measureWithCanvas(doc);
  await fontReady(doc);
  routeElbows(scene.elements);
  const b = box || sceneBounds(scene.elements);
  scale = pngScale(b.w + padding * 2, b.h + padding * 2, scale);
  const canvas = doc.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil((b.w + padding * 2) * scale));
  canvas.height = Math.max(1, Math.ceil((b.h + padding * 2) * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  await paintSceneOnce(ctx, scene, { background, hideFrames, width: canvas.width, height: canvas.height, view: { x: (padding - b.x) * scale, y: (padding - b.y) * scale, zoom: scale } });
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}
