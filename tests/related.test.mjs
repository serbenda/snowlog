// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseNote } from '../public/js/noteindex.js';
import { words, relatedNotes, suggestedLinks, linkMention } from '../public/js/related.js';

let next = 0;
const note = (path, text) => parseNote({ id: `n${next++}`, path, text });
const names = (list) => list.map((r) => (r.note || r).name);

test('words: folded, no short words, numbers or links; Chinese and Japanese in pairs', () => {
  assert.deepEqual(words('Café con LECHE en [[Otra nota]] `código` 2026 https://x.y/z'), ['cafe', 'con', 'leche']);
  assert.deepEqual(words('笔记本电脑'), ['笔记', '记本', '本电', '电脑']);
});

test('related: shared tags, shared links and rare shared words; not the ones already linked', () => {
  const me = note('Projects/Garden', 'Plant tomatoes and basil in spring. #garden\nSee [[Seeds]].');
  const veg = note('Notes/Vegetables', 'Tomatoes need sun; basil likes heat. Order from [[Seeds]].');
  const tag = note('Notes/Shed', 'Fix the door. #garden');
  const linked = note('Notes/Linked', 'Tomatoes and basil, see [[Garden]].');
  const far = note('Work/Budget', 'Quarterly figures and invoices.');
  const seeds = note('Seeds', 'A list of seeds.');
  const all = [me, veg, tag, linked, far, seeds];
  const out = relatedNotes(me, all);
  assert.deepEqual(names(out).sort(), ['Shed', 'Vegetables']);
  assert.ok(!names(out).includes('Linked'), 'it links to me: already in the backlinks');
  assert.ok(!names(out).includes('Seeds'), 'I link to it: already in the text');
  assert.ok(!names(out).includes('Budget'), 'nothing in common');
  assert.deepEqual(out.find((r) => r.note === tag).tags, ['garden']);
  assert.equal(out.find((r) => r.note === veg).links, 1);
});

test('related: a word in every note says nothing; an empty vault gives nothing', () => {
  const a = note('A', 'common words here');
  const b = note('B', 'common words there');
  const c = note('C', 'common words elsewhere');
  assert.deepEqual(relatedNotes(a, [a, b, c]), []);
  assert.deepEqual(relatedNotes(a, [a]), []);
});

test('suggested links: titles written without a link, as whole words, not in code or links', () => {
  const me = note('Daily/2026-12-02', [
    'Talked with Ana about the Roadmap and the roadmaps.',
    'Already linked: [[Budget]]. In code: `Kitchen`.',
    '```', 'Garden inside a code block', '```',
    'Idea for 电脑 setup',
  ].join('\n'));
  const all = [me, note('Roadmap', ''), note('Budget', ''), note('Kitchen', ''), note('Garden', ''), note('Ana', ''),
    note('Mapping', ''), note('2026-12-01', ''), note('电脑', '')];
  assert.deepEqual(names(suggestedLinks(me, all)), ['Roadmap', '电脑']);
});

test('linkMention: the first plain mention becomes a link, keeping how it was written', () => {
  const text = '---\ntitle: Roadmap\n---\nSee `Roadmap` and [[Roadmap old]]; the roadmap is late. Roadmap again.';
  assert.equal(linkMention(text, 'Roadmap'),
    '---\ntitle: Roadmap\n---\nSee `Roadmap` and [[Roadmap old]]; the [[Roadmap|roadmap]] is late. Roadmap again.');
  assert.equal(linkMention('Plan the Roadmap.', 'Roadmap', 'Work/Roadmap'), 'Plan the [[Work/Roadmap|Roadmap]].');
  assert.equal(linkMention('Plan the Roadmap.', 'Roadmap'), 'Plan the [[Roadmap]].');
  assert.equal(linkMention('Nothing here', 'Roadmap'), null);
});

test('related notes stay fast with 2,000 notes', () => {
  const topics = ['garden', 'budget', 'travel', 'kitchen', 'reading', 'running', 'music', 'family'];
  const all = Array.from({ length: 2000 }, (_, i) => note(`N/${i}`,
    `${topics[i % 8]} ${topics[(i * 3) % 8]} note number ${i} with some text about ${topics[(i * 5) % 8]} #${topics[i % 8]}`));
  const t = performance.now();
  relatedNotes(all[0], all);
  suggestedLinks(all[0], all);
  assert.ok(performance.now() - t < 1500, `${Math.round(performance.now() - t)} ms`);
});
