// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Shared vaults (P14): sharing, joining by request and fingerprint, removing with a key rotation, recovering.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGitHub } from './fake-github.mjs';
import { KDF_LIMITS as KDF } from '../public/js/crypto.js';

const ITER = 1000;
KDF.min = 1000; // below the app's floor only so the tests are fast
const fake = createFakeGitHub({ owner: 'acme', repo: 'team-notes' });
globalThis.fetch = fake.fetch;

const { GitHubRepo } = await import('../public/js/github.js');
const { Vault, VAULT_FILE } = await import('../public/js/vault.js');
const C = await import('../public/js/crypto.js');
const M = await import('../public/js/members.js');
const S = await import('../public/js/shared.js');
const { openBackup, makeBackup } = await import('../public/js/backup.js');

const repo = () => new GitHubRepo({ owner: 'acme', repo: 'team-notes', branch: 'main' }, async () => 'token');
const vaultFile = () => Vault.fetchVaultFile(repo());

async function openAs(secret, remembered = null) {
  const vf = await vaultFile();
  const r = repo();
  const { dek, memberId, identity } = await S.openShared(vf, secret, { remembered, identities: await S.readIdentities(r) });
  const v = new Vault(r, dek);
  await v.loadIndex();
  return { vault: v, memberId, identity, vf };
}

let ana; // the creator
let anaId;
let oldCode;
let code;
let bea; // a colleague
let beaRequest;
let noteId;

test('fingerprints are short, stable and differ between keys', async () => {
  const a = await M.newIdentity('one passphrase', ITER);
  const b = await M.newIdentity('one passphrase', ITER);
  const fa = await M.fingerprintOf(a.pub);
  assert.match(fa, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(fa, await M.fingerprintOf({ ...a.pub }));
  assert.notEqual(fa, await M.fingerprintOf(b.pub));
  assert.throws(() => M.cleanPub({ kty: 'EC', crv: 'P-384', x: a.pub.x, y: a.pub.y }), /bad_vault/);
});

test('an identity opens only with its passphrase, and a swapped public key is refused', async () => {
  const a = await M.newIdentity('right passphrase', ITER);
  await M.openIdentity(a.file, 'right passphrase');
  await assert.rejects(M.openIdentity(a.file, 'wrong passphrase'), /bad_secret/);
  const other = await M.newIdentity('x passphrase', ITER);
  await assert.rejects(M.openIdentity({ ...a.file, pub: other.pub }, 'right passphrase'), /bad_vault/);
  const moved = await M.rewrapIdentity(a.file, 'right passphrase', 'new passphrase', ITER);
  assert.deepEqual(moved.pub, a.file.pub);
  await M.openIdentity(moved, 'new passphrase');
});

test('a member slot opens with the member key only, and carries the epoch', async () => {
  const raw = C.randomBytes(32);
  const a = await M.newIdentity('p passphrase', ITER);
  const b = await M.newIdentity('q passphrase', ITER);
  const vf = { members: { [a.id]: await M.memberSlot(raw, a.pub, a.id, 7) } };
  const opened = await M.openMemberSlot(vf, a.id, a.privateKey);
  assert.deepEqual([...opened.raw], [...raw]);
  assert.equal(opened.epoch, 7);
  await assert.rejects(M.openMemberSlot(vf, b.id, b.privateKey), /not_member/);
  // A's slot moved under B's id (or opened with B's key) does not open.
  await assert.rejects(M.openMemberSlot({ members: { [b.id]: vf.members[a.id] } }, b.id, b.privateKey), /bad_vault/);
});

test('the creator shares the vault: old slots and old recovery code stop working', async () => {
  const r = await Vault.create(repo(), 'ana passphrase', ITER);
  ana = r.vault;
  oldCode = r.recoveryCode;
  noteId = await ana.createNote('Team/Plan', 'first plan');
  const res = await S.shareVault(ana, 'ana passphrase', { name: 'Ana', github: 'ana-gh', iterations: ITER });
  code = res.recoveryCode;
  anaId = res.identity.id;
  const vf = await vaultFile();
  assert.ok(M.isShared(vf));
  assert.equal(Object.keys(vf.members).length, 2);
  // Names are not in the repository: only in the encrypted index.
  assert.ok(!JSON.stringify([...fake.files()].filter(([p]) => !p.endsWith('.enc'))).includes('Ana'));
  assert.equal(ana.index.members[anaId].name, 'Ana');
  assert.equal(ana.index.members[anaId].creator, true);
  // The old key slots open nothing, with the passphrase or the old code.
  await assert.rejects(C.unlockVault(vf, 'ana passphrase'), /bad_secret/);
  await assert.rejects(C.unlockWithAny(vf, oldCode), /bad_secret/);
  await assert.rejects(S.shareVault(ana, 'ana passphrase', { name: 'Ana', iterations: ITER }), /already_shared/);
  // The creator opens it as a member, from a new device (identities in the repository).
  const opened = await openAs('ana passphrase');
  assert.equal(opened.memberId, anaId);
  assert.equal(await opened.vault.read(noteId), 'first plan');
});

test('a colleague asks to join: nothing opens until a member accepts', async () => {
  const res = await S.requestToJoin(repo(), 'bea passphrase', 'Bea', { iterations: ITER });
  bea = res.identity;
  const vf = await vaultFile();
  const requests = await S.listRequests(repo(), vf);
  assert.equal(requests.length, 1);
  beaRequest = requests[0];
  assert.equal(beaRequest.name, 'Bea');
  assert.equal(beaRequest.github, 'acme'); // the login the token reports (the fake answers its owner)
  assert.equal(beaRequest.fingerprint, res.fingerprint);
  await assert.rejects(openAs('bea passphrase', bea), /not_member/);
  const waiting = await S.openShared(vf, 'bea passphrase', { remembered: bea, allowWaiting: true });
  assert.equal(waiting.waiting.id, bea.id);
});

test('a request whose key changed after the comparison is refused', async () => {
  const forged = { ...beaRequest, pub: (await M.newIdentity('z passphrase', ITER)).pub };
  await assert.rejects(S.acceptRequest(ana, forged, 'ana passphrase', {}), /bad_request/);
  await assert.rejects(S.acceptRequest(ana, beaRequest, 'not ana passphrase', {}), /bad_secret/);
});

test('a member accepts the request: the colleague opens the vault with their own passphrase', async () => {
  await S.acceptRequest(ana, beaRequest, 'ana passphrase', {});
  assert.equal(ana.index.members[bea.id].name, 'Bea');
  assert.equal(ana.index.members[bea.id].addedBy, anaId);
  assert.equal((await S.listRequests(repo(), await vaultFile())).length, 0);
  const b = await openAs('bea passphrase', bea);
  assert.equal(b.memberId, bea.id);
  assert.equal(await b.vault.read(noteId), 'first plan');
  const { members, unknown } = await S.listMembers(b.vault, b.vf, b.memberId);
  assert.equal(members.length, 3);
  assert.deepEqual(unknown, []);
  assert.ok(members.find((m) => m.me).name === 'Bea');
});

test('refusing a request deletes it', async () => {
  const res = await S.requestToJoin(repo(), 'carl passphrase', 'Carl', { iterations: ITER });
  await S.refuseRequest(ana, res.identity.id);
  assert.equal((await S.listRequests(repo(), await vaultFile())).length, 0);
  assert.ok(!fake.files().has(M.idPath(res.identity.id)));
});

test('a key nobody vouched for gets no new key in a rotation', async () => {
  // Someone with write access adds their own key to vault.json (they can't wrap the real data key to it).
  const intruder = await M.newIdentity('intruder passphrase', ITER);
  const vf = await vaultFile();
  vf.members[intruder.id] = await M.memberSlot(C.randomBytes(32), intruder.pub, intruder.id, 1);
  fake.externalWrite(VAULT_FILE, `${JSON.stringify(vf, null, 2)}\n`);
  const { unknown } = await S.listMembers(ana, await vaultFile(), anaId);
  assert.deepEqual(unknown, [intruder.id]);
  await ana.loadIndex();
  const res = await S.rotateShared(ana, 'ana passphrase', {});
  assert.deepEqual(res.dropped, [intruder.id]);
  assert.ok(!Object.hasOwn((await vaultFile()).members, intruder.id));
});

test('removing a member rotates the key: they can no longer open what is written next', async () => {
  const before = (await vaultFile()).epoch;
  await assert.rejects(S.rotateShared(ana, 'ana passphrase', { remove: anaId }), /remove_self/);
  const b = await openAs('bea passphrase', bea);
  await assert.rejects(S.rotateShared(b.vault, 'bea passphrase', { remembered: bea, remove: anaId }), /remove_creator/);
  await S.rotateShared(ana, 'ana passphrase', { remove: bea.id });
  const vf = await vaultFile();
  assert.ok(vf.epoch > before);
  assert.ok(!Object.hasOwn(vf.members, bea.id));
  assert.ok(!Object.hasOwn(ana.index.members, bea.id));
  assert.ok(!fake.files().has(M.idPath(bea.id)));
  await assert.rejects(openAs('bea passphrase', bea), /not_member|bad_secret/);
  // Bea's old key doesn't open the new index; Ana still reads everything, the history too.
  await b.vault.repo.fetchHead();
  await assert.rejects(b.vault.loadIndex(), /key_changed/);
  await ana.saveNote(noteId, 'second plan');
  const again = await openAs('ana passphrase');
  assert.equal(await again.vault.read(noteId), 'second plan');
});

test('a member changes their passphrase: the old one stops working', async () => {
  const a = await openAs('ana passphrase');
  const file = await S.rewrapMemberKey(a.vault, 'ana passphrase', 'ana new passphrase', { remembered: a.identity, iterations: ITER });
  assert.equal(file.id, anaId);
  await assert.rejects(openAs('ana passphrase'), /bad_secret/);
  await openAs('ana new passphrase');
});

test('the creator renews the recovery code; the old code stops working', async () => {
  const a = await openAs('ana new passphrase');
  const before = new Map(fake.files());
  const historicalVault = JSON.parse(before.get(VAULT_FILE));
  const historicalIdentities = [...before.entries()]
    .filter(([path]) => path.startsWith(`${M.ID_DIR}/`))
    .map(([, text]) => JSON.parse(text));
  const oldRecovery = await S.openShared(historicalVault, code, { identities: historicalIdentities, recovery: true });
  const res = await S.renewSharedRecovery(a.vault, 'ana new passphrase', { remembered: a.identity, iterations: ITER });
  const vf = await vaultFile();
  await assert.rejects(S.openShared(vf, code, { identities: await S.readIdentities(repo()), recovery: true }), /bad_secret/);
  await S.openShared(vf, res.recoveryCode, { identities: await S.readIdentities(repo()), recovery: true });
  await a.vault.saveNote(noteId, 'after recovery renewal');
  const currentCiphertext = fake.files().get(`n/${noteId}.enc`);
  await assert.rejects(C.decryptText(oldRecovery.dek, currentCiphertext, noteId), 'the historical recovery identity cannot open future content');
  code = res.recoveryCode;
  assert.equal(Object.values(a.vault.index.members).filter((m) => m.recovery).length, 1);
});

test('the creator recovers with the code: a new key pair, the same member id', async () => {
  const vf = await vaultFile();
  const res = await S.recoverShared(repo(), vf, code, 'ana third passphrase', { iterations: ITER });
  assert.equal(res.identity.id, anaId);
  const a = await openAs('ana third passphrase');
  assert.equal(a.memberId, anaId);
  assert.equal(await a.vault.read(noteId), 'after recovery renewal');
  const { unknown } = await S.listMembers(a.vault, a.vf, anaId);
  assert.deepEqual(unknown, []);
});

test('a backup of a shared vault opens with the passphrase or the recovery code', async () => {
  const a = await openAs('ana third passphrase');
  const identities = await S.readIdentities(repo());
  const bytes = await makeBackup({ ...a.vf, identities }, a.vault.dek, [{ path: 'Team/Plan.md', text: 'after recovery renewal' }]);
  const byPass = await openBackup(bytes, 'ana third passphrase');
  assert.equal(new TextDecoder().decode(byPass.files[0].data), 'after recovery renewal');
  await openBackup(bytes, code);
  await assert.rejects(openBackup(bytes, 'wrong passphrase'), /bad_secret/);
});
