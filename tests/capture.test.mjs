// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { captureTitle, captureNote, sharedFromHash } from '../public/js/capture.js';
import { validName } from '../public/js/vault.js';

const now = new Date(2026, 11, 2, 16, 5);

test('captureTitle: a valid note name, cut at a word', () => {
  assert.equal(captureTitle('Buy: milk / eggs #home [[x]]?'), 'Buy milk eggs home x');
  const long = captureTitle('word '.repeat(30));
  assert.ok(long.length <= 60 && !long.endsWith(' '));
  for (const s of ['a\\b|c<d>e*f"g^h', '   ', 'ok']) {
    const t = captureTitle(s);
    if (t) validName(`Inbox/${t}`);
  }
});

test('captureNote: typed text, its first line as title, the time in the properties', () => {
  assert.deepEqual(captureNote({ text: 'Call the plumber\nabout the leak' }, now), {
    name: 'Call the plumber',
    body: '---\ncaptured: 2026-12-02 16:05\n---\nCall the plumber\nabout the leak\n',
  });
  assert.equal(captureNote({ text: '' }, now).name, 'Capture 2026-12-02 16-05');
});

test('captureNote: shared from another app, with a title and a link (not repeated)', () => {
  const a = captureNote({ title: 'An article', text: 'Worth reading', url: 'https://example.com/a' }, now);
  assert.equal(a.name, 'An article');
  assert.equal(a.body, '---\ncaptured: 2026-12-02 16:05\n---\n# An article\n\nWorth reading\n\nhttps://example.com/a\n');
  const b = captureNote({ text: 'Look https://example.com/a', url: 'https://example.com/a' }, now);
  assert.ok(!b.body.includes('\n\nhttps://'));
  assert.equal(captureNote({ url: 'https://news.example.org/x' }, now).name, 'news.example.org');
});

test('sharedFromHash: only #share=<JSON> with text fields', () => {
  const enc = (v) => `#share=${encodeURIComponent(JSON.stringify(v))}`;
  assert.deepEqual(sharedFromHash(enc({ title: 'T', text: 'x', url: 'https://e.x', extra: 1 })), { title: 'T', text: 'x', url: 'https://e.x' });
  assert.deepEqual(sharedFromHash(enc({ text: 5, url: 'u' })), { title: '', text: '', url: 'u' });
  for (const bad of ['', '#', '#other', '#share=%E0', enc(null), enc({}), enc('text')]) assert.equal(sharedFromHash(bad), null, bad);
});

test('sharing from another app: the manifest and the service worker hand it to the page after "#"', () => {
  const manifest = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));
  assert.deepEqual(manifest.share_target, {
    action: './?share-target', method: 'POST', enctype: 'application/x-www-form-urlencoded',
    params: { title: 'title', text: 'text', url: 'url' },
  });
  const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.match(sw, /searchParams\.has\('share-target'\)/);
  assert.match(sw, /Response\.redirect\(`\$\{self\.registration\.scope\}#share=/);
  // Nothing shared is stored: no cache.put in the share branch.
  const branch = sw.slice(sw.indexOf("has('share-target')"), sw.indexOf("if (req.method !== 'GET'"));
  assert.ok(!/cache|caches|indexedDB/.test(branch));
});
