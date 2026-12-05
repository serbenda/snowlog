// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setProperty, propertyKind, propertyValue, applyProperties } from '../public/js/properties.js';
import { parseFrontmatter } from '../public/js/markdown.js';

test('kinds and values: list, checkbox, number, date, text; empty is no value', () => {
  assert.deepEqual([['a'], true, '12', '-1.5', '2026-12-02', 'hello', null].map(propertyKind), ['list', 'checkbox', 'number', 'number', 'date', 'text', 'text']);
  assert.deepEqual(propertyValue('list', ' a, b ,, c '), ['a', 'b', 'c']);
  assert.deepEqual(propertyValue('list', ''), []);
  assert.equal(propertyValue('number', '42'), 42);
  assert.equal(propertyValue('number', 'n/a'), 'n/a');
  assert.equal(propertyValue('checkbox', false), false);
  assert.equal(propertyValue('text', '  '), null);
});

test('applyProperties: edits, renames, removes and adds, keeping the body and the other lines', () => {
  const doc = '---\ntitle: Plan\ntags:\n  - work\n  - q1\nstatus: draft\n# a comment\n---\n# Body\n\ntext\n';
  const before = parseFrontmatter(doc).data;
  const out = applyProperties(doc, before, [
    { key: 'title', kind: 'text', value: 'Plan: 2027' },
    { key: 'tags', kind: 'list', value: 'work, q2' },
    { key: 'state', kind: 'text', value: 'done' },
    { key: 'done', kind: 'checkbox', value: true },
    { key: 'due', kind: 'date', value: '2027-01-15' },
  ]);
  assert.equal(out, '---\ntitle: "Plan: 2027"\ntags: [work, q2]\n# a comment\nstate: done\ndone: true\ndue: 2027-01-15\n---\n# Body\n\ntext\n');
  assert.deepEqual(parseFrontmatter(out).data, { title: 'Plan: 2027', tags: ['work', 'q2'], state: 'done', done: true, due: '2027-01-15' });
  // Untouched properties keep their lines as written.
  const kept = '---\nproject: "[[Recipe website]]"\ntags:\n  - a\n---\nx';
  assert.equal(applyProperties(kept, parseFrontmatter(kept).data, [
    { key: 'project', kind: 'text', value: '[[Recipe website]]' }, { key: 'tags', kind: 'list', value: 'a' },
  ]), kept);
  // Every property removed: the front matter goes too.
  assert.equal(applyProperties('---\na: 1\n---\nbody', { a: '1' }, []), 'body');
  // A note with no front matter gets one.
  assert.equal(applyProperties('body', {}, [{ key: 'tags', kind: 'list', value: 'x' }]), '---\ntags: [x]\n---\nbody');
});

test('setProperty refuses names that are not letters, digits, spaces, - and _', () => {
  for (const bad of ['', 'a:b', 'x\n', '-a', 'tail ']) assert.throws(() => setProperty('x', bad, 1), /bad_property/);
});
