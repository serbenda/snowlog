// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Related notes and suggested links, worked out in the browser from the notes already decrypted: no AI, no network.
// - relatedNotes: the notes closest to one note by shared tags, shared links and shared words (rare words count more).
// - suggestedLinks: notes whose title appears in the text of a note without a [[link]] to them yet.
// - linkMention: turns the first plain mention of a title into a [[link]].

import { contentLines, linksTo } from './noteindex.js';
import { fold } from './search.js';

const WORD_RE = /[\p{L}\p{N}]+/gu;
const CJK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
// Links, embeds, URLs and `code` say little about what a note is about.
const NOISE_RE = /!?\[\[[^\]]*\]\]|`[^`]*`|https?:\/\/\S+|\]\([^)]*\)/g;

// The words of a text, folded (no case, no accents). Chinese and Japanese have no spaces: pairs of characters.
export function words(text) {
  const out = [];
  for (const m of fold(text).replace(NOISE_RE, ' ').matchAll(WORD_RE)) {
    const w = m[0];
    if (CJK_RE.test(w)) {
      const chars = [...w];
      for (let i = 0; i + 1 < chars.length; i++) out.push(chars[i] + chars[i + 1]);
    } else if (w.length >= 3 && !/^\d+$/.test(w)) out.push(w);
  }
  return out;
}

// How often each word appears in a note (its text without the properties, plus its title twice).
const termsCache = new WeakMap();
function terms(note) {
  let t = termsCache.get(note);
  if (!t) {
    t = new Map();
    const body = contentLines(note.text || '').map((l) => l.value).join('\n');
    for (const w of [...words(body), ...words(note.name), ...words(note.name)]) t.set(w, (t.get(w) || 0) + 1);
    termsCache.set(note, t);
  }
  return t;
}

function vector(note, idf) {
  const v = new Map();
  let norm = 0;
  for (const [w, n] of terms(note)) {
    const x = (1 + Math.log(n)) * (idf.get(w) || 0);
    if (x > 0) {
      v.set(w, x);
      norm += x * x;
    }
  }
  return { v, norm: Math.sqrt(norm) };
}

function cosine(a, b) {
  if (!a.norm || !b.norm) return 0;
  const [small, big] = a.v.size < b.v.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [w, x] of small.v) {
    const y = big.v.get(w);
    if (y) dot += x * y;
  }
  return dot / (a.norm * b.norm);
}

// The notes most related to `me` that it is not already linked with (either way: those are in the text and in the
// backlinks). Each comes with why: the tags they share, how many links they share and whether their words are alike.
export function relatedNotes(me, notes, { limit = 6, min = 0.12 } = {}) {
  const others = notes.filter((n) => n.id !== me.id && !linksTo(me, n) && !linksTo(n, me));
  if (!others.length) return [];
  // Inverse document frequency over every note: a word in most notes says nothing.
  const df = new Map();
  for (const n of notes) for (const w of terms(n).keys()) df.set(w, (df.get(w) || 0) + 1);
  const total = notes.length;
  const idf = new Map();
  for (const [w, n] of df) if (n < total || total < 3) idf.set(w, Math.log((total + 1) / n));
  const mine = vector(me, idf);
  const out = [];
  for (const n of others) {
    const tags = [...me.tags].filter((t) => n.tags.has(t));
    const links = [...me.links].filter((l) => n.links.has(l)).length;
    const text = cosine(mine, vector(n, idf));
    const score = Math.min(tags.length, 3) * 0.25 + Math.min(links, 3) * 0.2 + text;
    if (score >= min) out.push({ note: n, score, tags, links, text });
  }
  return out.sort((a, b) => b.score - a.score || a.note.name.localeCompare(b.note.name, 'en')).slice(0, limit);
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A title as a whole word, without case: letters or digits around it make it part of another word.
// Chinese and Japanese have no spaces, so there a title of two characters or more is found anywhere.
function titleRe(name) {
  const edge = CJK_RE.test(name) ? '' : '(?<![\\p{L}\\p{N}])';
  const end = CJK_RE.test(name) ? '' : '(?![\\p{L}\\p{N}])';
  return new RegExp(`${edge}${escapeRe(name)}${end}`, 'iu');
}

// Where the plain text of a line is: links, embeds, `code` and URLs are left out (their places become spaces).
const plainOf = (line) => line.replace(NOISE_RE, (m) => ' '.repeat(m.length));

// Notes whose title is written in `me` without a link to them. Short or very common titles are left out.
export function suggestedLinks(me, notes, { limit = 8 } = {}) {
  const lines = contentLines(me.text || '').map((l) => plainOf(l.value));
  const seen = new Set();
  const out = [];
  for (const n of notes) {
    const name = n.name.trim();
    const key = name.toLowerCase();
    if (n.id === me.id || seen.has(key) || linksTo(me, n)) continue;
    if ([...name].length < (CJK_RE.test(name) ? 2 : 4) || /^\d{4}-\d{2}-\d{2}$/.test(name)) continue;
    const re = titleRe(name);
    if (lines.some((l) => re.test(l))) {
      seen.add(key);
      out.push(n);
    }
  }
  return out.sort((a, b) => b.name.length - a.name.length || a.name.localeCompare(b.name, 'en')).slice(0, limit);
}

// Turns the first plain mention of `name` into [[name]] (or [[path]] when `target` differs, keeping the text as it
// was written: [[path|Text]]). Returns the new text, or null when there is no plain mention left.
export function linkMention(text, name, target = name) {
  const lines = text.split('\n');
  const re = titleRe(name);
  for (const { line, value } of contentLines(text)) {
    const m = re.exec(plainOf(value));
    if (!m) continue;
    const written = value.slice(m.index, m.index + m[0].length);
    const link = target === written ? `[[${written}]]` : `[[${target}|${written}]]`;
    lines[line] = value.slice(0, m.index) + link + value.slice(m.index + m[0].length);
    return lines.join('\n');
  }
  return null;
}
