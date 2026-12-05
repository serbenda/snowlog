// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aiScope, aiPathAllowed, aiFolderVisible, aiHiddenByNote, aiNoteVisible } from '../public/js/aiscope.js';

test('the scope from the settings: everything by default, and nonsense falls back to it', () => {
  assert.deepEqual(aiScope(undefined), { mode: 'all', folders: [], secrets: true });
  assert.deepEqual(aiScope({ ai: { mode: 'weird', folders: 'x' } }), { mode: 'all', folders: [], secrets: true });
  assert.deepEqual(aiScope({ ai: { mode: 'only', folders: [' /Work/ ', 'Work', '', null, 'A\\B//C'] } }), { mode: 'only', folders: ['Work', 'A/B/C'], secrets: true });
});

test('folders: left out, only these, nothing; a folder is matched whole, not by its start', () => {
  const all = aiScope({ ai: { mode: 'all', folders: ['Private'] } });
  assert.equal(aiPathAllowed(all, 'Private/Diary'), false);
  assert.equal(aiPathAllowed(all, 'private/sub/x'), false);
  assert.equal(aiPathAllowed(all, 'Private stuff/x'), true);
  assert.equal(aiPathAllowed(all, 'Work/x'), true);
  const only = aiScope({ ai: { mode: 'only', folders: ['Work/Projects'] } });
  assert.equal(aiPathAllowed(only, 'Work/Projects/A'), true);
  assert.equal(aiPathAllowed(only, 'Work/Other'), false);
  assert.equal(aiPathAllowed(only, 'Home'), false);
  assert.equal(aiFolderVisible(only, 'Work'), true, 'on the way to a shared folder');
  assert.equal(aiFolderVisible(only, 'Personal'), false);
  const none = aiScope({ ai: { mode: 'none' } });
  assert.equal(aiPathAllowed(none, 'Anything'), false);
});

test('a note hides itself with ai: false in its properties', () => {
  for (const v of [false, 'false', 'No', 'off', 'private', 'never']) assert.equal(aiHiddenByNote({ ai: v }), true, String(v));
  for (const v of [undefined, true, 'yes', '']) assert.equal(aiHiddenByNote({ ai: v }), false, String(v));
  const all = aiScope({});
  assert.equal(aiNoteVisible(all, 'A', { ai: false }), false);
  assert.equal(aiNoteVisible(all, 'A', {}), true);
});
