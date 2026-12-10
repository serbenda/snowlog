// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');

test('a drawing stays dirty, and its encrypted pending copy stays, until the latest save succeeds', () => {
  const save = app.slice(app.indexOf('function saveDrawing()'), app.indexOf('// Combines two versions of a drawing'));
  assert.match(save, /if \(D\.id === id && D\.generation === generation\) \{\s*D\.dirty = false;\s*try \{ await vault\.clearPendingDrawing/);
  assert.doesNotMatch(save, /D\.dirty = false;[\s\S]*if \(D\.id === id && D\.generation === generation\)/);
});

test('locking stores drawing bytes before it waits for the network save', () => {
  const lock = app.slice(app.indexOf('async function lock('), app.indexOf('function keyChanged'));
  assert.ok(lock.indexOf('vault.storePendingDrawing(D.id, bytes)') < lock.indexOf('saveNow().then('));
  assert.match(app, /function afterVaultOpened\(\)[\s\S]*offerPendingDrawing\(\)/);
});

test('a drawing save already queued for the same state is not queued again, and reads the scene when it runs', () => {
  const save = app.slice(app.indexOf('function saveDrawing()'), app.indexOf('// Combines two versions of a drawing'));
  assert.match(save, /if \(D\.queued === D\.generation\) return D\.saving;/);
  const step = save.slice(save.indexOf('D.saving = D.saving'), save.indexOf('vault.saveFile('));
  assert.match(step, /if \(!D\.dirty\) return \{ skipped: true \};/);
  assert.match(step, /bytes = drawingBytes\(D\.editor\.getScene\(\)\);/);
  // Merged while drawing on: the merge is folded into the editor, so the next save keeps it.
  assert.match(save, /D\.dirty\s*\? mergeDrawing\(bytes,/);
});

// The drawing engine refuses to write a drawing past the format's limits (serializeScene throws over_limits): no
// caller lets that escape, a save that hits it is a failed save that keeps the change, and an import is refused.
test('a drawing past the format\'s limits is a failed save that keeps the change, never an uncaught error', () => {
  const save = app.slice(app.indexOf('function saveDrawing()'), app.indexOf('// Combines two versions of a drawing'));
  // Every serialization goes through drawing.js; the engine's serializeScene and mergeScenes are not called here.
  assert.doesNotMatch(app, /serializeSketch|mergeSketch|serializeScene|mergeScenes/);
  // The first one runs synchronously (from a timer): caught, a failed save, nothing queued.
  assert.match(save, /try \{\s*queuedBytes = drawingBytes\(D\.editor\.getScene\(\)\);\s*\} catch \(e\) \{[\s\S]*?drawingSaveFailed\(e\);\s*return D\.saving;\s*\}/);
  assert.ok(save.indexOf('drawingSaveFailed(e)') < save.indexOf('D.queued = D.generation;'));
  // The one inside the chain rejects into the chain's catch, which keeps the drawing dirty and says so.
  assert.match(save, /\.catch\(\(e\) => \{\s*if \(D\.id === id\) \{\s*D\.dirty = true;/);
  const failed = app.slice(app.indexOf('function drawingSaveFailed('), app.indexOf('// Drawings as "notes" for search'));
  assert.match(failed, /D\.dirty = true;/);
  assert.match(failed, /notice\(trf\('The drawing could not be saved: \{error\}'/);
  assert.match(app, /over_limits: 'It goes past what a drawing can hold/);
  // Locking and closing keep what they can and go on.
  const lock = app.slice(app.indexOf('async function lock('), app.indexOf('function keyChanged'));
  assert.match(lock, /try \{[^}]*const bytes = drawingBytes\(D\.editor\.getScene\(\)\);/);
  const close = app.slice(app.indexOf('async function closeDrawing()'), app.indexOf('async function offerPendingDrawing()'));
  assert.match(close, /try \{ await S\.vault\.storePendingDrawing\(D\.id, drawingBytes\(D\.editor\.getScene\(\)\)\); \} catch/);
  // Every other drawingBytes call is inside a try (or a promise chain that catches).
  const attach = app.slice(app.indexOf('async function attachFiles('), app.indexOf('async function deleteAttachment('));
  assert.match(attach, /try \{[\s\S]*data = importDrawing\(data\);[\s\S]*\} catch \(e\) \{\s*notice\(trf\('“\{name\}” could not be attached: \{error\}'/);
});

test('a merge past the limits keeps the other version apart, also when it is folded into the open drawing', () => {
  const save = app.slice(app.indexOf('function saveDrawing()'), app.indexOf('// Combines two versions of a drawing'));
  // Folded while drawing on: the editor keeps its drawing and the merged version is stored as a copy beside it.
  assert.match(save, /if \(!fold\.limit\) D\.editor\.setScene\(/);
  assert.match(save, /if \(fold\?\.limit\) \{[\s\S]*apart = await vault\.addFile\(parentPath\(path\), `\$\{conflictName\(/);
  assert.match(save, /if \(apart \|\| \(res\?\.conflict && limit\)\) \{/);
});

test('renewing the recovery code uploads what is being written before rotating, solo and shared', () => {
  const renew = app.slice(app.indexOf('async function renewRecoveryModal()'), app.indexOf('// --- What assistants changed'));
  const saved = renew.indexOf('await saveNow();');
  assert.ok(saved > 0);
  assert.ok(saved < renew.indexOf('Share.renewSharedRecovery('));
  assert.ok(saved < renew.indexOf('S.vault.rotate('));
});

test('locking tells the person before wiping a note that could be neither saved nor stored', () => {
  const lock = app.slice(app.indexOf('async function lock('), app.indexOf('function keyChanged'));
  assert.match(lock, /vault\.queue\(id, text\)\.then\(\(\) => true, \(\) => false\)/);
  assert.match(lock, /if \(!stored && !\(await lockLosingChanges\(/);
  assert.ok(lock.indexOf('lockLosingChanges(') < lock.indexOf('wipe()'));
});

test('signing out wipes the key even if the local cache cannot be cleared', () => {
  const out = app.slice(app.indexOf('async function logout()'), app.indexOf('function trackActivity()'));
  assert.match(out, /try \{\s*await noteCache\(\)\.clear\(\);\s*\} catch \{[^}]*\} finally \{\s*wipe\(\);\s*\}/);
});
