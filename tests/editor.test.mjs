// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Ed from '../public/js/editor.js';

// Applies an edit and returns the text with the selection marked as | (or [ ] for a range).
function run(text, edit) {
  if (!edit) return null;
  const out = text.slice(0, edit.start) + edit.insert + text.slice(edit.end);
  if (edit.selStart === edit.selEnd) return `${out.slice(0, edit.selStart)}|${out.slice(edit.selStart)}`;
  return `${out.slice(0, edit.selStart)}[${out.slice(edit.selStart, edit.selEnd)}]${out.slice(edit.selEnd)}`;
}
const at = (s) => ({ text: s.replace('|', ''), pos: s.indexOf('|') });

test('Enter continues lists, numbered lists, tasks and quotes', () => {
  let c = at('- one|');
  assert.equal(run(c.text, Ed.continueList(c.text, c.pos, c.pos)), '- one\n- |');
  c = at('    * two|');
  assert.equal(run(c.text, Ed.continueList(c.text, c.pos, c.pos)), '    * two\n    * |');
  c = at('9. nine|');
  assert.equal(run(c.text, Ed.continueList(c.text, c.pos, c.pos)), '9. nine\n10. |');
  c = at('- [x] done|');
  assert.equal(run(c.text, Ed.continueList(c.text, c.pos, c.pos)), '- [x] done\n- [ ] |');
  c = at('> quote|');
  assert.equal(run(c.text, Ed.continueList(c.text, c.pos, c.pos)), '> quote\n> |');
  c = at('plain text|');
  assert.equal(Ed.continueList(c.text, c.pos, c.pos), null);
});

test('Enter on an empty item ends the list or moves up a level', () => {
  let c = at('- one\n- |');
  assert.equal(run(c.text, Ed.continueList(c.text, c.pos, c.pos)), '- one\n|');
  c = at('- one\n    - [ ] |');
  assert.equal(run(c.text, Ed.continueList(c.text, c.pos, c.pos)), '- one\n- [ ] |');
  c = at('> one\n> |');
  assert.equal(run(c.text, Ed.continueList(c.text, c.pos, c.pos)), '> one\n|');
});

test('Tab and Shift+Tab indent lists and blocks', () => {
  let c = at('- one\n- tw|o');
  assert.equal(run(c.text, Ed.indentLines(c.text, c.pos, c.pos)), '- one\n    - tw|o');
  c = at('    - tw|o');
  assert.equal(run(c.text, Ed.indentLines(c.text, c.pos, c.pos, true)), '- tw|o');
  c = at('text|');
  assert.equal(Ed.indentLines(c.text, c.pos, c.pos), null);
  const t = 'a\nb\nc';
  assert.equal(run(t, Ed.indentLines(t, 0, t.length)), '    [a\n    b\n    c]');
});

test('Ctrl+B, Ctrl+I and Ctrl+K', () => {
  const t = 'hello world';
  assert.equal(run(t, Ed.toggleWrap(t, 6, 11, '**')), 'hello **[world]**');
  const b = 'hello **world**';
  assert.equal(run(b, Ed.toggleWrap(b, 8, 13, '**')), 'hello [world]');
  assert.equal(run(b, Ed.toggleWrap(b, 6, 15, '**')), 'hello [world]');
  assert.equal(run('', Ed.toggleWrap('', 0, 0, '*')), '*|*');
  assert.equal(run(t, Ed.insertLink(t, 6, 11)), 'hello [world]([https://])');
  const u = 'https://bendi.dev';
  assert.equal(run(u, Ed.insertLink(u, 0, u.length)), '[|](https://bendi.dev)');
});

test('Ctrl+Enter ticks, unticks or creates a task', () => {
  let c = at('- [ ] buy| bread');
  assert.equal(run(c.text, Ed.toggleTask(c.text, c.pos)), '- [x] buy| bread');
  c = at('- [x] done|');
  assert.equal(run(c.text, Ed.toggleTask(c.text, c.pos)), '- [ ] done|');
  c = at('- item|');
  assert.equal(run(c.text, Ed.toggleTask(c.text, c.pos)), '- [ ] item|');
  c = at('  idea|');
  assert.equal(run(c.text, Ed.toggleTask(c.text, c.pos)), '  - [ ] idea|');
});

test('[[link autocomplete', () => {
  const c = at('see [[Reci|');
  const q = Ed.linkQuery(c.text, c.pos);
  assert.deepEqual(q, { start: 6, query: 'Reci' });
  assert.equal(run(c.text, Ed.completeLink(c.text, c.pos, q, 'Recipes')), 'see [[Recipes]]|');
  const d = at('see [[Reci|]] and more');
  const q2 = Ed.linkQuery(d.text, d.pos);
  assert.equal(run(d.text, Ed.completeLink(d.text, d.pos, q2, 'Recipes')), 'see [[Recipes]]| and more');
  assert.equal(Ed.linkQuery('[[Closed]] and', 12), null);
  assert.equal(Ed.linkQuery('[[a|alias', 9), null);

  const notes = [
    { id: '1', path: 'Projects/Recipe website', updated: '2026-11-01' },
    { id: '2', path: 'Recipes I like', updated: '2026-11-02' },
    { id: '3', path: 'Daily/2026-11-13', updated: '2026-11-13' },
  ];
  assert.deepEqual(Ed.suggestNotes(notes, 'rec').map((n) => n.id), ['2', '1']);
  assert.deepEqual(Ed.suggestNotes(notes, 'daily').map((n) => n.id), ['3']);
  assert.equal(Ed.suggestNotes(notes, '').length, 3);
});

test('highlighting escapes HTML and keeps the exact text', () => {
  const md = [
    '---', 'status: <b>', '---',
    '# Título **strong**', '- [x] done #tag', '1. one [[Link|alias]]',
    '> [!info] notice', '```', '<script>alert(1)</script> **no**', '```',
    'text with `code` and ==marked== <img src=x onerror=alert(1)>',
  ].join('\n');
  const html = Ed.highlight(md);
  assert.ok(!/<(script|img|b)\b/i.test(html), html);
  const plain = html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  assert.equal(plain, md);
  assert.ok(html.includes('<span class="hl-tag">#tag</span>'));
  assert.ok(html.includes('class="hl-heading"'));
  assert.ok(!html.includes('hl-strong">no'), 'there is no formatting inside a code block');
});

test('highlightLines joins back to highlight(), one entry per line', () => {
  const md = [
    '---', 'status: draft', '---',
    '# Heading', '- [ ] a task #tag', '> [!note] callout',
    '```', 'code **not bold**', '```', 'plain `code` and ==mark==',
  ].join('\n');
  const lines = Ed.highlightLines(md);
  assert.equal(lines.length, md.split('\n').length);
  assert.equal(lines.join('\n'), Ed.highlight(md));
  // Each line's markup only covers that line (no stray newlines leaked between lines).
  for (const l of lines) assert.ok(!l.includes('\n'), l);
});

test('a very large note degrades to plain escaped text (no per-line tokenizing)', () => {
  const big = `# Heading **bold** #tag\n`.repeat(Math.ceil(Ed.HL_PLAIN_CHARS / 24) + 10);
  assert.ok(big.length >= Ed.HL_PLAIN_CHARS);
  const html = Ed.highlight(big);
  assert.ok(!html.includes('class="hl-'), 'no highlight spans past the threshold');
  // The text is kept exactly (only HTML-escaped), so the editor still shows all of it.
  const plain = html.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  assert.equal(plain, big);
  // Just below the threshold, normal highlighting still applies.
  const small = '# Heading **bold** #tag';
  assert.ok(Ed.highlight(small).includes('class="hl-heading"'));
});

test('diffLines finds the changed run as a common prefix and suffix', () => {
  assert.deepEqual(Ed.diffLines(null, ['a', 'b']), { from: 0, to: 2, prevTo: 0 });
  assert.deepEqual(Ed.diffLines(['a', 'b', 'c'], ['a', 'b', 'c']), { from: 3, to: 3, prevTo: 3 });
  // One line edited in place.
  assert.deepEqual(Ed.diffLines(['a', 'b', 'c'], ['a', 'B', 'c']), { from: 1, to: 2, prevTo: 2 });
  // A line inserted.
  assert.deepEqual(Ed.diffLines(['a', 'b'], ['a', 'x', 'b']), { from: 1, to: 2, prevTo: 1 });
  // A line removed.
  assert.deepEqual(Ed.diffLines(['a', 'x', 'b'], ['a', 'b']), { from: 1, to: 1, prevTo: 2 });
  // Rebuilding only [from, to) of the new lines over [from, prevTo) of the old reconstructs the whole.
  const prev = ['a', 'b', 'c', 'd'];
  const next = ['a', 'B', 'C', 'd'];
  const { from, to, prevTo } = Ed.diffLines(prev, next);
  const rebuilt = [...prev.slice(0, from), ...next.slice(from, to), ...prev.slice(prevTo)];
  assert.deepEqual(rebuilt, next);
});

test('highlightIncremental re-tokenizes only the changed lines and matches the full result', () => {
  const lines = Array.from({ length: 1000 }, (_, i) => `# Heading ${i} with **bold** and \`code\` #tag${i}`);
  const text = lines.join('\n');
  const first = Ed.highlightIncremental(null, text);
  assert.equal(first.tokenized, 1000, 'the first pass tokenizes everything');
  assert.equal(first.markup.join('\n'), Ed.highlight(text), 'incremental from scratch equals highlight()');

  // A mid-line edit: one character into the middle line.
  const pos = text.indexOf('Heading 500') + 8;
  const edited = text.slice(0, pos) + 'X' + text.slice(pos);
  const inc = Ed.highlightIncremental(first, edited);
  assert.equal(inc.tokenized, 1, 'a mid-line edit re-tokenizes exactly one line');
  assert.equal(inc.markup.join('\n'), Ed.highlight(edited), 'bounded result still equals the full highlight');

  // Inserting a whole line shifts the rest but re-tokenizes only the new line.
  const withLine = `${text}\n# Heading new`;
  const ins = Ed.highlightIncremental(first, withLine);
  assert.equal(ins.tokenized, 1, 'appending a line tokenizes one line');
  assert.equal(ins.markup.join('\n'), Ed.highlight(withLine));
});

test('highlightIncremental: a code fence toggle cascades only until the state reconverges', () => {
  const lines = ['para', 'alpha', 'beta', '```', 'code', '```', 'gamma', 'delta'];
  const text = lines.join('\n');
  const base = Ed.highlightIncremental(null, text);
  // Open a fence on line 1 ("alpha" -> "```"): lines below become code until the next fence closes it.
  const toggled = ['para', '```', 'beta', '```', 'code', '```', 'gamma', 'delta'].join('\n');
  const inc = Ed.highlightIncremental(base, toggled);
  assert.equal(inc.markup.join('\n'), Ed.highlight(toggled), 'the cascade result equals the full highlight');
  // It re-tokenizes the changed region but not the whole document (reconverges before the end).
  assert.ok(inc.tokenized > 1 && inc.tokenized < lines.length, `cascade is bounded: ${inc.tokenized}`);
});

test('highlightIncremental stays correct when the note crosses the plain-text threshold', () => {
  const small = '# Heading **bold**';
  const a = Ed.highlightIncremental(null, small);
  assert.ok(a.markup.join('\n').includes('class="hl-heading"'));
  const big = 'x'.repeat(Ed.HL_PLAIN_CHARS + 50);
  const b = Ed.highlightIncremental(a, big);
  assert.equal(b.markup.join('\n'), Ed.highlight(big), 'crossing into plain mode re-tokenizes to plain text');
  assert.ok(!b.markup.join('\n').includes('class="hl-'));
  const c = Ed.highlightIncremental(b, small);
  assert.ok(c.markup.join('\n').includes('class="hl-heading"'), 'crossing back restores highlighting');
});

test('highlightIncremental equals the full highlight across many random edits', () => {
  // A deterministic PRNG so the test is reproducible.
  let seed = 123456789;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const alphabet = 'ab #*`~>-|\n'.split('');
  let text = '---\ntitle: x\n---\n# Note\n```\ncode\n```\n- [ ] a #tag\n> quote\n| a | b |';
  let cache = Ed.highlightIncremental(null, text);
  assert.equal(cache.markup.join('\n'), Ed.highlight(text));
  for (let step = 0; step < 400; step++) {
    const op = rnd();
    if (op < 0.5 || !text.length) {
      const at = Math.floor(rnd() * (text.length + 1));
      text = text.slice(0, at) + alphabet[Math.floor(rnd() * alphabet.length)] + text.slice(at);
    } else {
      const at = Math.floor(rnd() * text.length);
      const len = 1 + Math.floor(rnd() * 3);
      text = text.slice(0, at) + text.slice(at + len);
    }
    cache = Ed.highlightIncremental(cache, text);
    assert.equal(cache.markup.join('\n'), Ed.highlight(text), `mismatch at step ${step}`);
  }
});

test('growOnly only fast-paths a verified pure insertion', () => {
  assert.equal(Ed.growOnly('insertText', true, false), true);
  assert.equal(Ed.growOnly('insertFromPaste', true, false), true);
  // A replacement / paste over a selection is not collapsed.
  assert.equal(Ed.growOnly('insertText', false, false), false);
  assert.equal(Ed.growOnly('insertFromPaste', false, false), false);
  // IME composition and its commit, undo/redo and line breaks all re-measure in full.
  assert.equal(Ed.growOnly('insertText', true, true), false);
  assert.equal(Ed.growOnly('insertCompositionText', true, true), false);
  assert.equal(Ed.growOnly('insertFromComposition', true, false), false);
  assert.equal(Ed.growOnly('historyUndo', true, false), false);
  assert.equal(Ed.growOnly('historyRedo', true, false), false);
  assert.equal(Ed.growOnly('insertLineBreak', true, false), false);
  assert.equal(Ed.growOnly('deleteContentBackward', true, false), false);
});

test('the phone toolbar: headings cycle, bullets toggle, links and tags wrap the selection', () => {
  const apply = (text, e) => text.slice(0, e.start) + e.insert + text.slice(e.end);
  let t = 'Title\nnext';
  for (const want of ['# Title', '## Title', '### Title', 'Title']) {
    const e = Ed.cycleHeading(t, 2);
    t = apply(t, e);
    assert.equal(t.split('\n')[0], want);
    assert.ok(e.selStart >= 0 && e.selStart <= t.indexOf('\n'));
  }
  assert.equal(apply('  item', Ed.toggleBullet('  item', 3)), '  - item');
  assert.equal(apply('  - item', Ed.toggleBullet('  - item', 5)), '  item');
  assert.equal(apply('- [ ] task', Ed.toggleBullet('- [ ] task', 3)), '- task');
  const link = Ed.surround('see Plan now', 4, 8, '[[', ']]');
  assert.equal(apply('see Plan now', link), 'see [[Plan]] now');
  assert.deepEqual([link.selStart, link.selEnd], [6, 10]);
  assert.equal(apply('x ', Ed.surround('x ', 2, 2, '#')), 'x #');
});
