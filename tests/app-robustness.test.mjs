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
  assert.match(step, /bytes = new TextEncoder\(\)\.encode\(serializeSketch\(D\.editor\.getScene\(\)\)\);/);
  // Merged while drawing on: the merge is folded into the editor, so the next save keeps it.
  assert.match(save, /D\.dirty\s*\? mergeDrawing\(bytes,/);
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
