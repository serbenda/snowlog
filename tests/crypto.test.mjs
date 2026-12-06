// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../public/js/crypto.js';
import { KDF_LIMITS as KDF } from '../public/js/crypto.js';

const ITER = 1000; // low only so the tests are fast
// Below the app's floor of 600,000 only so the tests are fast.
KDF.min = 1000;

test('encrypt and decrypt text round trip', async () => {
  const { dek } = await C.createVault('a long passphrase', ITER);
  const text = 'Hello, ñandú 🐧 — secret notes';
  const ct = await C.encryptText(dek, text, 'id1');
  assert.notEqual(ct, text);
  assert.ok(!ct.includes('Hello'));
  assert.equal(await C.decryptText(dek, ct, 'id1'), text);
});

test('the same text encrypts differently each time (new IV)', async () => {
  const { dek } = await C.createVault('a long passphrase', ITER);
  assert.notEqual(await C.encryptText(dek, 'x', 'a'), await C.encryptText(dek, 'x', 'a'));
});

test('moving the file (another AAD) makes decryption fail', async () => {
  const { dek } = await C.createVault('a long passphrase', ITER);
  const ct = await C.encryptText(dek, 'secret', 'note-a');
  await assert.rejects(C.decryptText(dek, ct, 'note-b'));
});

test('unlock with the right passphrase and reject the wrong one', async () => {
  const { vault, dek } = await C.createVault('right test passphrase', ITER);
  const ct = await C.encryptText(dek, 'data', 'k');
  const dek2 = await C.unlockVault(vault, 'right test passphrase');
  assert.equal(await C.decryptText(dek2, ct, 'k'), 'data');
  await assert.rejects(C.unlockVault(vault, 'wrong passphrase'), /bad_secret/);
});

test('vault.json does not hold the key in plaintext', async () => {
  const { vault } = await C.createVault('right test passphrase', ITER);
  assert.deepEqual(Object.keys(vault.keys).sort(), ['passphrase', 'recovery']);
  assert.equal(vault.keys.passphrase.kdf.iterations, ITER);
  assert.equal(C.fromB64(vault.keys.passphrase.wrapped).length, 12 + 32 + 16);
});

test('the recovery code allows setting a new passphrase', async () => {
  const { vault, dek, recoveryCode } = await C.createVault('old test passphrase', ITER);
  assert.match(recoveryCode, /^[A-Z2-9]{5}(-[A-Z2-9]{5}){4}$/);
  const ct = await C.encryptText(dek, 'data', 'k');
  const { vault: updated } = await C.recoverVault(vault, recoveryCode.toLowerCase().replace(/-/g, ' '), 'new test passphrase');
  const dek2 = await C.unlockVault(updated, 'new test passphrase');
  assert.equal(await C.decryptText(dek2, ct, 'k'), 'data');
  await assert.rejects(C.unlockVault(updated, 'old test passphrase'), /bad_secret/);
  await assert.rejects(C.recoverVault(vault, 'AAAAA-AAAAA-AAAAA-AAAAA-AAAAA', 'x'.repeat(12)), /bad_secret/);
});

test('base64 copes with large data', () => {
  const big = C.randomBytes(300000);
  assert.deepEqual(C.fromB64(C.toB64(big)), big);
});

test('changing the passphrase: the new one opens, the old one does not, and notes stay readable', async () => {
  const { vault, dek } = await C.createVault('old test passphrase', ITER);
  const note = await C.encryptText(dek, 'content', 'n1');
  await assert.rejects(C.changePassphrase(vault, 'not this one', 'new test passphrase'), /bad_secret/);
  const updated = await C.changePassphrase(vault, 'old test passphrase', 'new test passphrase', ITER * 2);
  assert.equal(updated.keys.passphrase.kdf.iterations, ITER * 2);
  assert.notEqual(updated.keys.passphrase.kdf.salt, vault.keys.passphrase.kdf.salt);
  assert.deepEqual(updated.keys.recovery, vault.keys.recovery, 'the recovery code stays the same');
  await assert.rejects(C.unlockVault(updated, 'old test passphrase'), /bad_secret/);
  const dek2 = await C.unlockVault(updated, 'new test passphrase');
  assert.equal(await C.decryptText(dek2, note, 'n1'), 'content');
  assert.equal(vault.keys.passphrase.kdf.iterations, ITER, 'does not modify the original');
});

test('generating a new recovery code invalidates the previous one', async () => {
  const { vault, recoveryCode } = await C.createVault('test passphrase', ITER);
  await assert.rejects(C.renewRecoveryCode(vault, 'wrong', ITER), /bad_secret/);
  const { vault: updated, recoveryCode: renewed } = await C.renewRecoveryCode(vault, 'test passphrase');
  assert.notEqual(renewed, recoveryCode);
  await assert.rejects(C.recoverVault(updated, recoveryCode, 'another new passphrase'), /bad_secret/);
  const { dek } = await C.recoverVault(updated, renewed, 'another new passphrase');
  assert.ok(dek);
  assert.deepEqual(updated.keys.passphrase, vault.keys.passphrase);
});

test('rotate: new DEK, same passphrase, new code, and the old key comes out for the keyring', async () => {
  const { vault, dek: oldDek, recoveryCode } = await C.createVault('test passphrase', ITER);
  const old = await C.encryptText(oldDek, 'before', 'n1');
  await assert.rejects(C.rotateVault(vault, 'wrong', ITER), /bad_secret/);
  const r = await C.rotateVault(vault, 'test passphrase', ITER);
  const fresh = await C.unlockVault(r.vault, 'test passphrase');
  await assert.rejects(C.decryptText(fresh, old, 'n1'), 'the new key does not open old data');
  assert.equal(await C.decryptText(await C.importKey(r.oldKey), old, 'n1'), 'before');
  await assert.rejects(C.recoverVault(r.vault, recoveryCode, 'another new passphrase'), /bad_secret/);
  assert.ok((await C.recoverVault(r.vault, r.recoveryCode, 'another new passphrase')).dek);
  assert.ok(r.vault.rotated);
  assert.ok(!JSON.stringify(r.vault).includes(r.oldKey));
});

test('vault.json can\'t make the PBKDF2 work cheaper or endless', async () => {
  const { vault, recoveryCode } = await C.createVault('a long passphrase', ITER);
  // Iterations below the floor or above the ceiling are refused before anything is derived.
  for (const n of [1, ITER - 1, 2 ** 31, 1.5, '1000']) {
    const bad = structuredClone(vault);
    bad.keys.passphrase.kdf.iterations = n;
    await assert.rejects(C.unlockVault(bad, 'a long passphrase'), /bad_vault/, String(n));
  }
  // Recovery on a vault.json whose passphrase slot was changed to 1 iteration: refused, never copied.
  const tampered = structuredClone(vault);
  tampered.keys.passphrase.kdf.iterations = 1;
  await assert.rejects(C.recoverVault(tampered, recoveryCode, 'a new passphrase'), /bad_vault/);
  // A normal recovery keeps at least the floor and the requested iterations.
  const { vault: recovered } = await C.recoverVault(vault, recoveryCode, 'a new passphrase', { iterations: ITER * 3 });
  assert.equal(recovered.keys.passphrase.kdf.iterations, ITER * 3);
});

test('epochs: sealed in each slot, raised by every key change, and a changed seal is refused', async () => {
  const { vault, recoveryCode } = await C.createVault('a long passphrase', ITER);
  assert.equal((await C.openVault(vault, 'a long passphrase')).epoch, 1);
  const changed = await C.changePassphrase(vault, 'a long passphrase', 'another passphrase');
  assert.equal((await C.openVault(changed, 'another passphrase')).epoch, 2);
  const rotated = await C.rotateVault(changed, 'another passphrase');
  assert.equal(rotated.epoch, 3);
  assert.equal((await C.openVault(rotated.vault, 'another passphrase')).epoch, 3);
  // Recovery goes above every epoch it knows of, even with an older recovery slot.
  const { epoch } = await C.recoverVault(changed, recoveryCode, 'recovered passphrase', { knownEpoch: 7 });
  assert.equal(epoch, 8);
  // The plaintext hint can be raised by anyone, but it is never what is trusted: the seal is.
  const hinted = structuredClone(vault);
  hinted.epoch = 999;
  assert.equal((await C.openVault(hinted, 'a long passphrase')).epoch, 1);
  // A seal copied from another slot, or garbled, doesn't open: bad_vault.
  const swapped = structuredClone(rotated.vault);
  swapped.keys.passphrase.seal = vault.keys.passphrase.seal;
  await assert.rejects(C.openVault(swapped, 'another passphrase'), /bad_vault/);
  // The old vault.json, put back after the rotation, opens with the same passphrase but at a lower epoch: that is
  // what the app compares with the highest epoch the device has opened, and refuses.
  assert.ok((await C.openVault(changed, 'another passphrase')).epoch < rotated.epoch);
});

test('vaults made before epochs still open (epoch 0) and get a seal on their next change', async () => {
  const { vault } = await C.createVault('a long passphrase', ITER);
  const legacy = structuredClone(vault);
  delete legacy.epoch;
  delete legacy.keys.passphrase.seal;
  delete legacy.keys.recovery.seal;
  assert.equal((await C.openVault(legacy, 'a long passphrase')).epoch, 0);
  const changed = await C.changePassphrase(legacy, 'a long passphrase', 'another passphrase');
  assert.equal((await C.openVault(changed, 'another passphrase')).epoch, 1);
  assert.ok(changed.keys.passphrase.seal);
});

test('audit: a plaintext epoch raised to the limit can\'t lock the owner out (key change, passphrase, recovery)', async () => {
  const { vault, recoveryCode } = await C.createVault('a long passphrase', ITER);
  const raised = structuredClone(vault);
  raised.epoch = 1000000000; // anyone with write access to the repository can set this
  // Rotation: the new vault still opens, with the passphrase and with the new recovery code.
  const rotated = await C.rotateVault(raised, 'a long passphrase', 0, { knownEpoch: 1 });
  assert.equal(rotated.epoch, 2);
  assert.equal((await C.openVault(rotated.vault, 'a long passphrase')).epoch, 2);
  await C.unlockWithAny(rotated.vault, rotated.recoveryCode);
  // Passphrase change and recovery: the same.
  const changed = await C.changePassphrase(raised, 'a long passphrase', 'another passphrase', 0, { knownEpoch: 1 });
  assert.equal((await C.openVault(changed, 'another passphrase')).epoch, 2);
  const rec = await C.recoverVault(raised, recoveryCode, 'recovered passphrase', { knownEpoch: 1 });
  assert.ok(rec.epoch >= 2 && rec.epoch <= 1002, 'a raised field moves recovery a bounded step at most');
  assert.equal((await C.openVault(rec.vault, 'recovered passphrase')).epoch, rec.epoch);
  // The device's own highest epoch is honoured, and nothing past the limit is ever sealed.
  assert.equal((await C.rotateVault(vault, 'a long passphrase', 0, { knownEpoch: 40 })).epoch, 41);
  await assert.rejects(C.rotateVault(vault, 'a long passphrase', 0, { knownEpoch: 1000000000 }), /epoch_limit/);
  assert.throws(() => C.checkEpoch(1000000001), /epoch_limit/);
});

test('audit review: a new recovery code keeps the sealed epoch, and recovery on a new device lands above passphrase changes', async () => {
  const { vault, recoveryCode } = await C.createVault('a long passphrase', ITER);
  // A raised plaintext field is not carried forward by a new recovery code.
  const raised = structuredClone(vault);
  raised.epoch = 1000000000;
  const renewed = await C.renewRecoveryCode(raised, 'a long passphrase');
  assert.equal(renewed.vault.epoch, 1);
  // Two passphrase changes (epoch 3; the recovery slot still says 1), then recovery on a device that knows nothing.
  const once = await C.changePassphrase(vault, 'a long passphrase', 'second passphrase', 0, { knownEpoch: 1 });
  const twice = await C.changePassphrase(once, 'second passphrase', 'third passphrase', 0, { knownEpoch: 2 });
  assert.equal(twice.epoch, 3);
  const rec = await C.recoverVault(twice, recoveryCode, 'recovered passphrase', { knownEpoch: 0 });
  assert.ok(rec.epoch > 3, `recovered at ${rec.epoch}`);
  // …but a plaintext field raised to the limit only moves it a bounded step, and the vault still opens.
  const pushed = structuredClone(twice);
  pushed.epoch = 1000000000;
  const rec2 = await C.recoverVault(pushed, recoveryCode, 'recovered passphrase', { knownEpoch: 0 });
  assert.ok(rec2.epoch <= 1 + 1000 + 1);
  assert.equal((await C.openVault(rec2.vault, 'recovered passphrase')).epoch, rec2.epoch);
});
