// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planImport, formatBytes, MAX_NOTE_BYTES, readImportFiles, IMPORT_READ_BATCH } from '../public/js/import.js';

const f = (rel, size = 10) => ({ webkitRelativePath: rel, name: rel.split('/').pop(), size });

test('drops the chosen root folder and keeps only the Markdown notes', () => {
  const { root, notes, skipped } = planImport([
    f('MyVault/Home.md'),
    f('MyVault/Projects/House/Renovation.MD'),
    f('MyVault/.obsidian/app.json'),
    f('MyVault/.obsidian/plugins/dataview/main.js'),
    f('MyVault/.trash/old.md'),
    f('MyVault/.git/HEAD'),
    f('MyVault/assets/photo.png'),
    f('MyVault/Drawing.excalidraw'),
    f('MyVault/.DS_Store'),
    f('MyVault/Huge.md', MAX_NOTE_BYTES + 1),
  ]);
  assert.equal(root, 'MyVault');
  assert.deepEqual(notes.map((n) => n.path), ['Home', 'Projects/House/Renovation']);
  assert.deepEqual(skipped, { config: 5, other: 2, tooBig: 1 });
});

test('cleans characters that Snowlog does not allow in names', () => {
  const { notes } = planImport([f('V/Meeting: team #1 [draft].md'), f('V/a|b/c?.md')]);
  assert.deepEqual(notes.map((n) => n.path), ['a-b/c-', 'Meeting- team -1 -draft-']);
});

test('without a common folder nothing is removed', () => {
  const { root, notes } = planImport([{ name: 'suelta.md', size: 3 }, f('A/b.md')]);
  assert.equal(root, '');
  assert.deepEqual(notes.map((n) => n.path), ['A/b', 'suelta']);
});

test('readable sizes', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2 KB');
  assert.equal(formatBytes(3 * 1024 * 1024), '3.0 MB');
});

test('selected files are read in bounded batches', async () => {
  let active = 0;
  let highest = 0;
  const notes = Array.from({ length: 25 }, (_, i) => ({
    path: `N${i}`,
    file: {
      async text() {
        active += 1;
        highest = Math.max(highest, active);
        await new Promise((resolve) => setImmediate(resolve));
        active -= 1;
        return `text ${i}`;
      },
    },
  }));
  const out = await readImportFiles(notes, (n) => n.path);
  assert.equal(out.length, 25);
  assert.equal(highest, IMPORT_READ_BATCH);
});
