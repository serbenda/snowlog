// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Editor helpers: pure functions over (text, selection) that return an edit.
// An edit is { start, end, insert, selStart, selEnd }: replace [start, end) with `insert`
// and leave the selection at [selStart, selEnd) of the resulting text.

import { escapeHtml } from './markdown.js';

const lineStart = (text, pos) => text.lastIndexOf('\n', pos - 1) + 1;
const lineEnd = (text, pos) => {
  const i = text.indexOf('\n', pos);
  return i === -1 ? text.length : i;
};

const ITEM_RE = /^(\s*)((?:>\s*)*)([-*+]|(\d+)([.)]))(\s+)(\[[ xX]\]\s+)?/;

// Enter at the end of a list item, task or quote: continues the list.
// If the item is empty, removes it (ends the list). null = normal behavior.
export function continueList(text, start, end) {
  if (start !== end) return null;
  const ls = lineStart(text, start);
  const line = text.slice(ls, lineEnd(text, start));
  const before = text.slice(ls, start);
  const m = before.match(ITEM_RE);
  const quote = !m && before.match(/^(\s*(?:>\s*)+)/);
  if (quote) {
    if (!line.replace(/^[\s>]*/, '')) return { start: ls, end: ls + line.length, insert: '', selStart: ls, selEnd: ls };
    const insert = `\n${quote[1]}`;
    return { start, end, insert, selStart: start + insert.length, selEnd: start + insert.length };
  }
  if (!m) return null;
  const [prefix, indent, q, bullet, num, sep, space, task] = m;
  if (!line.slice(prefix.length).trim()) {
    // Empty item: if it was indented, move up a level; otherwise end the list.
    if (indent.length) {
      const outdented = indent.replace(/^(\t| {1,4})/, '');
      const insert = `${outdented}${q}${bullet}${space}${task || ''}`;
      return { start: ls, end: ls + line.length, insert, selStart: ls + insert.length, selEnd: ls + insert.length };
    }
    return { start: ls, end: ls + line.length, insert: '', selStart: ls, selEnd: ls };
  }
  const marker = num ? `${Number(num) + 1}${sep}` : bullet;
  const insert = `\n${indent}${q}${marker}${space}${task ? '[ ] ' : ''}`;
  return { start, end, insert, selStart: start + insert.length, selEnd: start + insert.length };
}

// Tab / Shift+Tab on the selected lines (or the current line if it is a list item).
// null = Tab normal (insertar tabulador).
export function indentLines(text, start, end, outdent = false, unit = '    ') {
  const ls = lineStart(text, start);
  const le = lineEnd(text, end > start && text[end - 1] === '\n' ? end - 1 : end);
  const block = text.slice(ls, le);
  const multi = block.includes('\n');
  if (!multi && !outdent && !ITEM_RE.test(block)) return null;
  const lines = block.split('\n');
  let firstDelta = 0;
  let total = 0;
  const out = lines.map((l, i) => {
    let next;
    if (outdent) next = l.replace(/^(\t| {1,4})/, '');
    else next = l.length ? unit + l : l;
    const d = next.length - l.length;
    if (i === 0) firstDelta = d;
    total += d;
    return next;
  }).join('\n');
  if (!total) return null;
  return {
    start: ls,
    end: le,
    insert: out,
    selStart: Math.max(ls, start + firstDelta),
    selEnd: end + total,
  };
}

// Ctrl+B / Ctrl+I: wraps the selection, or unwraps it if it was already wrapped.
export function toggleWrap(text, start, end, mark) {
  const n = mark.length;
  const sel = text.slice(start, end);
  if (text.slice(start - n, start) === mark && text.slice(end, end + n) === mark) {
    return { start: start - n, end: end + n, insert: sel, selStart: start - n, selEnd: end - n };
  }
  if (sel.length >= 2 * n && sel.startsWith(mark) && sel.endsWith(mark)) {
    const inner = sel.slice(n, -n);
    return { start, end, insert: inner, selStart: start, selEnd: start + inner.length };
  }
  return { start, end, insert: `${mark}${sel}${mark}`, selStart: start + n, selEnd: end + n };
}

// Ctrl+K: a Markdown link with the selection as its text.
export function insertLink(text, start, end) {
  const sel = text.slice(start, end);
  if (/^https?:\/\/\S+$/.test(sel)) {
    return { start, end, insert: `[](${sel})`, selStart: start + 1, selEnd: start + 1 };
  }
  const insert = `[${sel}](https://)`;
  const urlAt = start + sel.length + 3;
  return { start, end, insert, selStart: urlAt, selEnd: urlAt + 8 };
}

// The phone's toolbar: the line's heading goes none → # → ## → ### → none.
export function cycleHeading(text, start) {
  const ls = lineStart(text, start);
  const le = lineEnd(text, start);
  const line = text.slice(ls, le);
  const m = line.match(/^(#{1,6})\s+/);
  const level = m ? m[1].length : 0;
  const rest = m ? line.slice(m[0].length) : line;
  const next = level >= 3 ? rest : `${'#'.repeat(level + 1)} ${rest}`;
  const delta = next.length - line.length;
  const at = Math.max(ls, start + delta);
  return { start: ls, end: le, insert: next, selStart: at, selEnd: at };
}

// The phone's toolbar: the line becomes a list item ("- "), or stops being one.
export function toggleBullet(text, start) {
  const ls = lineStart(text, start);
  const le = lineEnd(text, start);
  const line = text.slice(ls, le);
  const task = line.match(/^(\s*[-*+]\s+)\[[ xX]\]\s*/);
  const m = line.match(/^(\s*)[-*+]\s+/);
  // A task becomes a plain item; an item stops being one; anything else becomes one.
  const next = task ? task[1] + line.slice(task[0].length)
    : m ? line.slice(0, m[1].length) + line.slice(m[0].length) : line.replace(/^(\s*)/, '$1- ');
  const delta = next.length - line.length;
  const at = Math.max(ls, start + delta);
  return { start: ls, end: le, insert: next, selStart: at, selEnd: at };
}

// Types `before` and `after` around the selection (the cursor between them when nothing is selected).
export function surround(text, start, end, before, after = '') {
  const sel = text.slice(start, end);
  return { start, end, insert: `${before}${sel}${after}`, selStart: start + before.length, selEnd: start + before.length + sel.length };
}

// Ctrl+Enter: ticks or unticks the line's task; if it is not a task, turns it into one.
export function toggleTask(text, start) {
  const ls = lineStart(text, start);
  const le = lineEnd(text, start);
  const line = text.slice(ls, le);
  let next;
  const t = line.match(/^(\s*(?:>\s*)*[-*+]\s+\[)([ xX])(\].*)$/);
  if (t) next = `${t[1]}${t[2] === ' ' ? 'x' : ' '}${t[3]}`;
  else if (/^\s*(?:>\s*)*[-*+]\s+/.test(line)) next = line.replace(/^(\s*(?:>\s*)*[-*+]\s+)/, '$1[ ] ');
  else next = line.replace(/^(\s*)/, '$1- [ ] ');
  const delta = next.length - line.length;
  return { start: ls, end: le, insert: next, selStart: start + delta, selEnd: start + delta };
}

// Is the cursor inside a half-typed [[link? Returns { start, query } or null.
export function linkQuery(text, pos) {
  const ls = lineStart(text, pos);
  const m = text.slice(ls, pos).match(/\[\[([^\][|#\n]*)$/);
  return m ? { start: pos - m[1].length, query: m[1] } : null;
}

// Completes the link: replaces the query with the name and closes it with ]] if needed.
export function completeLink(text, pos, q, name) {
  const closed = text.slice(pos, pos + 2) === ']]';
  const insert = closed ? name : `${name}]]`;
  const after = q.start + name.length + 2;
  return { start: q.start, end: pos, insert, selStart: after, selEnd: after };
}

// Notes that match what was typed: first those that start the same, then those that contain it.
export function suggestNotes(notes, query, limit = 8) {
  const q = query.trim().toLowerCase();
  const scored = [];
  for (const n of notes) {
    const name = n.path.split('/').pop();
    const lname = name.toLowerCase();
    const lpath = n.path.toLowerCase();
    let score = -1;
    if (!q) score = 1;
    else if (lname.startsWith(q)) score = 3;
    else if (lname.includes(q)) score = 2;
    else if (lpath.includes(q)) score = 1;
    if (score >= 0) scored.push({ n, name, score });
  }
  scored.sort((a, b) => b.score - a.score || (b.n.updated || '').localeCompare(a.n.updated || '') || a.name.localeCompare(b.name, 'en'));
  return scored.slice(0, limit).map(({ n, name }) => ({ id: n.id, name, path: n.path }));
}

// ---------------------------------------------------------------------------
// Highlighting while typing. It only changes colors (never sizes or weights),
// so the highlighted text takes exactly the same space as the text in the text box.
//
// Highlighting is line-based: the only state carried across lines is whether we are inside the
// YAML frontmatter or a code fence. So it is computed one line at a time (hlLine), which lets the
// caller repaint only the lines that changed instead of the whole note on every keystroke
// (app.js → paintHighlight, using diffLines). Past HL_PLAIN_CHARS a note is treated as "very
// large" and shown as plain escaped text (no per-line tokenizing), so typing stays responsive.

// A note this long or longer skips the per-line tokenizing and is shown as plain text while
// editing (reading mode still renders it fully). Well beyond any ordinary note.
export const HL_PLAIN_CHARS = 100000;

function hlInline(raw) {
  const slots = [];
  const keep = (cls, s) => `\u0000${slots.push(`<span class="${cls}">${s}</span>`) - 1}\u0000`;
  let s = escapeHtml(raw);
  s = s.replace(/`[^`]+`/g, (m) => keep('hl-code', m));
  s = s.replace(/!?\[\[[^\]\n]*\]\]/g, (m) => keep('hl-link', m));
  s = s.replace(/\[[^\]\n]*\]\([^)\s]*\)/g, (m) => keep('hl-link', m));
  s = s.replace(/(^|[\s(])(#[\p{L}_][\p{L}\p{N}_/-]*)/gu, (m, pre, tag) => `${pre}${keep('hl-tag', tag)}`);
  s = s.replace(/(\*\*|__)(?=\S)(.+?)\1/g, (m, mk, inner) => `${keep('hl-mark', mk)}<span class="hl-strong">${inner}</span>${keep('hl-mark', mk)}`);
  s = s.replace(/(==)(?=\S)(.+?)==/g, (m, mk, inner) => `${keep('hl-mark', mk)}<span class="hl-hilite">${inner}</span>${keep('hl-mark', mk)}`);
  s = s.replace(/(~~)(?=\S)(.+?)~~/g, (m, mk, inner) => `${keep('hl-mark', mk)}<span class="hl-del">${inner}</span>${keep('hl-mark', mk)}`);
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => slots[Number(i)]);
}

// A single line that is neither frontmatter nor inside a code fence. Pure: no cross-line state.
function hlOther(line) {
  const h = line.match(/^(#{1,6}\s)(.*)$/);
  if (h) return `<span class="hl-heading"><span class="hl-mark">${h[1]}</span>${hlInline(h[2])}</span>`;
  const t = line.match(/^(\s*(?:>\s*)*[-*+]\s+)(\[[ xX]\])(.*)$/);
  if (t) {
    const done = t[2] !== '[ ]';
    return `<span class="hl-mark">${escapeHtml(t[1])}</span><span class="hl-box">${t[2]}</span><span class="${done ? 'hl-done' : ''}">${hlInline(t[3])}</span>`;
  }
  const li = line.match(/^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+)(.*)$/);
  if (li) return `<span class="hl-mark">${escapeHtml(li[1])}</span>${hlInline(li[2])}`;
  const qt = line.match(/^(\s*>\s?)(.*)$/);
  if (qt) {
    const call = qt[2].match(/^(\[![\w-]+\][+-]?)(.*)$/);
    return `<span class="hl-mark">${escapeHtml(qt[1])}</span>${call ? `<span class="hl-callout">${escapeHtml(call[1])}</span>${hlInline(call[2])}` : `<span class="hl-quote">${hlInline(qt[2])}</span>`}`;
  }
  if (/^\s*\|.*\|\s*$/.test(line)) return `<span class="hl-table">${hlInline(line)}</span>`;
  return hlInline(line);
}

// One line of highlight, given the state entering it. `state` is { front, fence }: whether we are
// inside the YAML frontmatter and, if inside a code fence, which marker opened it. Returns the
// line's markup and the state entering the next line. `i` is the absolute line index: the opening
// `---` at line 0 starts the frontmatter rather than closing it.
function hlLine(line, i, state) {
  if (state.front) {
    const close = i > 0 && line === '---';
    return { markup: `<span class="hl-front">${escapeHtml(line)}</span>`, state: close ? { front: false, fence: null } : state };
  }
  const f = line.match(/^\s*(```|~~~)/);
  if (f || state.fence) {
    let fence = state.fence;
    if (f) fence = fence === f[1] ? null : (fence || f[1]);
    return { markup: `<span class="hl-code">${escapeHtml(line)}</span>`, state: { front: false, fence } };
  }
  return { markup: hlOther(line), state };
}

// The state entering a line outside the frontmatter and outside a code fence.
const PLAIN_STATE = Object.freeze({ front: false, fence: null });
const sameState = (a, b) => a.front === b.front && a.fence === b.fence;
const initialState = (lines, plain) => (plain ? PLAIN_STATE : { front: lines[0] === '---', fence: null });

// Tokenize every line of a note, recording each line's markup and the state ENTERING it (states
// has one extra entry: the state leaving the last line). `plain` shows the text escaped only.
function tokenizeAll(lines, plain) {
  const n = lines.length;
  const states = new Array(n + 1);
  const markup = new Array(n);
  let state = initialState(lines, plain);
  for (let i = 0; i < n; i++) {
    states[i] = state;
    if (plain) { markup[i] = escapeHtml(lines[i]); state = PLAIN_STATE; }
    else { const r = hlLine(lines[i], i, state); markup[i] = r.markup; state = r.state; }
  }
  states[n] = state;
  return { states, markup };
}

// Highlight as an array with one entry (HTML markup) per line. A very large note degrades to
// plain escaped text. The full-document entry point, used by highlight().
export function highlightLines(text) {
  const lines = text.split('\n');
  return tokenizeAll(lines, text.length >= HL_PLAIN_CHARS).markup;
}

export function highlight(text) {
  return highlightLines(text).join('\n');
}

// Incremental highlight: re-tokenize only the lines that changed. `prev` is the value this
// returned last time ({ lines, states, markup, plain }) or null. Because highlighting is a line
// lexer whose only cross-line state is { front, fence }, an edit is re-tokenized starting at the
// first changed line and STOPS as soon as both the source line and the entering state reconverge
// with `prev` — so a typical mid-line edit tokenizes one line, and a fence/frontmatter toggle
// cascades down only until the state matches again. `tokenized` is how many lines were
// re-tokenized (for tests/instrumentation). The result equals highlightLines(text) exactly.
export function highlightIncremental(prev, text) {
  const lines = text.split('\n');
  const n = lines.length;
  const plain = text.length >= HL_PLAIN_CHARS;
  if (!prev || prev.plain !== plain) {
    const { states, markup } = tokenizeAll(lines, plain);
    return { lines, states, markup, plain, tokenized: n };
  }
  const { lines: pL, states: pS, markup: pM } = prev;
  const pN = pL.length;
  const lim = Math.min(n, pN);
  let p = 0;
  while (p < lim && lines[p] === pL[p]) p++;
  let s = 0;
  const lim2 = lim - p;
  while (s < lim2 && lines[n - 1 - s] === pL[pN - 1 - s]) s++;
  const states = new Array(n + 1);
  const markup = new Array(n);
  for (let i = 0; i < p; i++) { states[i] = pS[i]; markup[i] = pM[i]; }
  let state = p > 0 ? pS[p] : initialState(lines, plain);
  const changeEnd = n - s;
  let i = p;
  let tokenized = 0;
  for (; i < n; i++) {
    if (i >= changeEnd && sameState(state, pS[i + (pN - n)])) break;
    states[i] = state;
    if (plain) { markup[i] = escapeHtml(lines[i]); state = PLAIN_STATE; }
    else { const r = hlLine(lines[i], i, state); markup[i] = r.markup; state = r.state; }
    tokenized++;
  }
  for (let j = i; j < n; j++) { const pj = j + (pN - n); states[j] = pS[pj]; markup[j] = pM[pj]; }
  states[n] = i === n ? state : pS[pN];
  return { lines, states, markup, plain, tokenized };
}

// Whether a text-box edit can only have made the note taller, so autosize can skip the full
// height re-measure. True only for a verified single pure insertion: a collapsed selection (no
// text removed) and an insertText/insertFromPaste inputType, never during IME composition. Any
// replacement, paste over a selection, composition commit or undo/redo returns false and is
// fully re-measured (a longer edit can still need less height).
export function growOnly(inputType, collapsed, isComposing) {
  return !isComposing && collapsed && (inputType === 'insertText' || inputType === 'insertFromPaste');
}

// The range of lines that differ between two per-line markup arrays, as a common prefix and
// suffix. Editing a note changes a contiguous run of lines, so the caller only rebuilds the DOM
// for [from, to) of the new lines, replacing the old lines [from, prevTo). `prev` null = all new.
export function diffLines(prev, next) {
  const n = next.length;
  if (!prev) return { from: 0, to: n, prevTo: 0 };
  const m = prev.length;
  const lim = Math.min(n, m);
  let from = 0;
  while (from < lim && prev[from] === next[from]) from++;
  let k = 0;
  const lim2 = lim - from;
  while (k < lim2 && prev[m - 1 - k] === next[n - 1 - k]) k++;
  return { from, to: n - k, prevTo: m - k };
}
