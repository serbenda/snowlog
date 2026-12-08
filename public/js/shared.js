// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Shared vaults (P14, ADR 0012): sharing a vault, asking to join, accepting and refusing requests, removing a member
// (which rotates the key), and opening, changing the passphrase and recovering as a member. The cryptography is in
// members.js; this module reads and writes the repository through a Vault.
//
// Every member holds the same data key, so all can do everything; GitHub decides who may write. Two rules come from
// the owner (2026-12-05): one member accepts a request (after comparing the fingerprint), and only the creator has a
// recovery code. The creator can't be removed: their recovery code would still open the vault.

import * as C from './crypto.js';
import * as M from './members.js';
import { Vault, VAULT_FILE } from './vault.js';

const json = (o) => `${JSON.stringify(o, null, 2)}\n`;
const now = () => new Date().toISOString();

async function readAll(repo, paths) {
  if (!paths.length) return new Map();
  if (repo.readMany) {
    try {
      return await repo.readMany(paths);
    } catch { /* one by one */ }
  }
  const out = new Map();
  for (const p of paths) out.set(p, await repo.readText(p));
  return out;
}

const parse = (text) => {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
};

// The identities in the repository (.snowlog/id/), checked; malformed ones are left out.
export async function readIdentities(repo) {
  const paths = (await repo.list(M.ID_DIR)).filter((p) => /^\.snowlog\/id\/[0-9a-f]{24}\.json$/.test(p)).slice(0, M.MAX_MEMBERS * 2);
  const texts = await readAll(repo, paths);
  const out = [];
  for (const p of paths) {
    const f = parse(texts.get(p));
    try {
      M.checkIdentity(f);
      if (M.idPath(f.id) === p) out.push(f);
    } catch { /* not an identity */ }
  }
  return out;
}

// Opens a shared vault with a passphrase (or, with recovery: true, the recovery code). Tries this device's identity
// first, then the members' identities, then the others (a request not accepted yet).
// Returns { raw, epoch, memberId, identity, privateKey } (the caller zeroes `raw`). Throws bad_secret if nothing
// opens, and not_member if the secret opens an identity that has no slot (a request still waiting, or someone
// removed); with allowWaiting, that identity is returned instead: { waiting }.
export async function unlockShared(vaultFile, secret, { remembered = null, identities = [], recovery = false, allowWaiting = false } = {}) {
  const value = recovery ? C.normalizeRecoveryCode(secret) : secret;
  const members = vaultFile.members || {};
  const seen = new Set();
  const list = [];
  const add = (f) => {
    if (!f || seen.has(f.id) || !!f.recovery !== recovery) return;
    seen.add(f.id);
    list.push(f);
  };
  add(remembered);
  for (const f of identities) if (Object.hasOwn(members, f.id)) add(f);
  for (const f of identities) add(f);
  let waiting = null;
  for (const f of list) {
    try {
      const opened = await M.openWithIdentity(vaultFile, f, value);
      return { ...opened, identity: f };
    } catch (e) {
      if (e.message === 'not_member') {
        waiting ??= f;
        continue;
      }
      if (e.message === 'bad_secret') continue;
      // A changed or malformed identity: this device's own is an error; someone else's is skipped.
      if (f === remembered) throw e;
    }
  }
  if (waiting && allowWaiting) return { waiting };
  if (waiting) throw new Error('not_member');
  throw new Error('bad_secret');
}

// For the app and the agent: { dek, epoch, memberId, identity }, or { waiting } (see unlockShared).
export async function openShared(vaultFile, secret, opts) {
  const opened = await unlockShared(vaultFile, secret, opts);
  if (opened.waiting) return { waiting: opened.waiting };
  const { raw, epoch, memberId, identity } = opened;
  try {
    return { dek: await C.dekFromRaw(raw), epoch, memberId, identity };
  } finally {
    raw.fill(0);
  }
}

// Opens it as the member this device is (its remembered identity), or else with the identities in the repository.
async function unlockMe(repo, vf, secret, remembered) {
  if (remembered) {
    try {
      return await unlockShared(vf, secret, { remembered });
    } catch (e) {
      if (e.message !== 'bad_secret' && e.message !== 'not_member') throw e;
    }
  }
  return unlockShared(vf, secret, { identities: await readIdentities(repo) });
}

// Commits, and once more after reading the branch again if someone wrote first.
async function commitRetry(repo, changes, message) {
  try {
    return await repo.commit(changes, message);
  } catch (e) {
    if (e.status !== 409) throw e;
    await repo.fetchHead();
    return repo.commit(changes, message);
  }
}

async function freshVaultFile(vault) {
  await vault.repo.fetchHead();
  const vf = await Vault.fetchVaultFile(vault.repo);
  if (!vf) throw new Error('bad_vault');
  return vf;
}

// Shares a vault that isn't yet (only its creator can: it needs the passphrase). The creator and their recovery code
// become its first two members, the old key slots are replaced by ones that open nothing, and a new recovery code is
// made (the old one stops working). Returns { vaultFile, identity, recoveryCode, fingerprint }.
export async function shareVault(vault, passphrase, { name, github = null, iterations }) {
  const vf = await freshVaultFile(vault);
  if (M.isShared(vf)) throw new Error('already_shared');
  if (!String(name || '').trim()) throw new Error('bad_request');
  const { raw, epoch } = await C.openRaw(vf, passphrase);
  try {
    const recoveryCode = C.newRecoveryCode();
    const me = await M.newIdentity(passphrase, iterations);
    const rec = await M.newIdentity(C.normalizeRecoveryCode(recoveryCode), iterations, { recovery: true });
    const added = now();
    const next = structuredClone(vf);
    next.keys = M.lockedKeys(iterations);
    next.shared = added;
    next.members = {
      [me.id]: await M.memberSlot(raw, me.pub, me.id, epoch, added),
      [rec.id]: await M.memberSlot(raw, rec.pub, rec.id, epoch, added),
    };
    const fingerprint = await M.fingerprintOf(me.pub);
    const recFingerprint = await M.fingerprintOf(rec.pub);
    await vault.apply('Snowlog: share the vault', (idx) => {
      idx.members = {
        [me.id]: { name: String(name).trim().slice(0, M.MAX_NAME), github: github || null, fingerprint, creator: true, addedBy: me.id, added },
        [rec.id]: { name: '', recovery: true, fingerprint: recFingerprint, addedBy: me.id, added },
      };
    }, async () => [
      { path: VAULT_FILE, content: json(next) },
      { path: M.idPath(me.id), content: json(me.file) },
      { path: M.idPath(rec.id), content: json(rec.file) },
    ]);
    return { vaultFile: next, identity: me.file, recoveryCode, fingerprint };
  } finally {
    raw.fill(0);
  }
}

// Asks to join a shared vault: a new identity (with this passphrase) and a request with its public key. Writing a
// request gives nothing: a member must compare the fingerprint and accept it.
// Returns { identity, fingerprint }.
export async function requestToJoin(repo, passphrase, name, { iterations }) {
  const ident = await M.newIdentity(passphrase, iterations);
  const github = repo.whoami ? await repo.whoami() : null;
  const req = M.makeRequest(ident, name, github);
  await commitRetry(repo, [
    { path: M.idPath(ident.id), content: json(ident.file) },
    { path: M.requestPath(ident.id), content: json(req) },
  ], 'Snowlog: ask to join the shared vault');
  return { identity: ident.file, fingerprint: await M.fingerprintOf(ident.pub) };
}

// The requests waiting, oldest first: [{ id, name, github, date, pub, fingerprint }]. Malformed ones and those of
// people already in are left out.
export async function listRequests(repo, vaultFile) {
  const paths = (await repo.list(M.REQUEST_DIR)).filter((p) => /^\.snowlog\/requests\/[0-9a-f]{24}\.json$/.test(p)).slice(0, 50);
  const texts = await readAll(repo, paths);
  const out = [];
  for (const p of paths) {
    const id = p.slice(M.REQUEST_DIR.length + 1, -'.json'.length);
    try {
      const req = M.checkRequest(parse(texts.get(p)), id);
      if (Object.hasOwn(vaultFile?.members || {}, id)) continue;
      out.push({ id, name: req.name, github: req.github, date: typeof req.date === 'string' ? req.date : '', pub: M.cleanPub(req.pub), fingerprint: await M.fingerprintOf(req.pub) });
    } catch { /* not a request */ }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// The members as the index knows them, plus what vault.json holds that the index doesn't vouch for:
// { members: [{ id, name, github, fingerprint, creator, recovery, addedBy, added, me }], unknown: [id] }.
export async function listMembers(vault, vaultFile, myId) {
  const idx = vault.index.members || {};
  const { trusted, unknown } = await M.trustedMembers(vaultFile, idx);
  const members = trusted.map((id) => ({ id, ...idx[id], me: id === myId }));
  return { members, unknown };
}

// Accepts a request, after its fingerprint was compared: the data key is wrapped to its public key and the person is
// added to the index. `req` is what was shown; if the request in the repository has another key now, it is refused.
export async function acceptRequest(vault, req, passphrase, { remembered }) {
  let me = null;
  try {
    await vault.apply('Snowlog: add a member', (idx) => {
      idx.members ??= {};
      idx.members[req.id] = { name: req.name, github: req.github || null, fingerprint: req.fingerprint, addedBy: me.memberId, added: now() };
    }, async () => {
      const vf = await freshVaultFile(vault);
      const current = M.checkRequest(parse(await vault.repo.readText(M.requestPath(req.id))), req.id);
      if (current.pub.x !== req.pub.x || current.pub.y !== req.pub.y || await M.fingerprintOf(current.pub) !== req.fingerprint) throw new Error('bad_request');
      if (Object.keys(vf.members || {}).length >= M.MAX_MEMBERS) throw new Error('too_many_members');
      me?.raw.fill(0);
      me = await unlockMe(vault.repo, vf, passphrase, remembered);
      const next = structuredClone(vf);
      next.members[req.id] = await M.memberSlot(me.raw, req.pub, req.id, me.epoch);
      return [{ path: VAULT_FILE, content: json(next) }, { path: M.requestPath(req.id), delete: true }];
    });
  } finally {
    me?.raw.fill(0);
  }
}

// Refuses a request: its request and identity files are deleted.
export async function refuseRequest(vault, id) {
  if (!M.validMemberId(id)) throw new Error('bad_request');
  await vault.apply('Snowlog: refuse a request', () => {}, async () => {
    const vf = await freshVaultFile(vault);
    if (Object.hasOwn(vf.members || {}, id)) throw new Error('bad_request');
    const changes = [];
    for (const p of [M.requestPath(id), M.idPath(id)]) if (await vault.repo.readText(p) != null) changes.push({ path: p, delete: true });
    return changes;
  });
}

// Rotates the key of a shared vault: a new data key, everything encrypted again, and the new key wrapped for every
// member the index vouches for, except `remove` (whose slot, identity file and index entry go). With
// `renewRecovery`, a new recovery identity replaces every old one in the same rotation commit. Keys in vault.json
// that the index doesn't vouch for are left out too (returned in `dropped`).
// Returns { vaultFile, dropped, recoveryCode? }.
export async function rotateShared(vault, passphrase, { remembered, remove = null, renewRecovery = false, iterations, onProgress } = {}) {
  let dropped = [];
  let removeFile = false;
  let recoveryFiles = [];
  const recoveryCode = renewRecovery ? C.newRecoveryCode() : null;
  const recovery = renewRecovery
    ? await M.newIdentity(C.normalizeRecoveryCode(recoveryCode), iterations, { recovery: true })
    : null;
  const recoveryFingerprint = recovery ? await M.fingerprintOf(recovery.pub) : null;
  const added = now();
  const res = await vault.rotateWith(async (index) => {
    const vf = await Vault.fetchVaultFile(vault.repo);
    if (!M.isShared(vf)) throw new Error('bad_vault');
    const me = await unlockMe(vault.repo, vf, passphrase, remembered);
    const fresh = C.randomBytes(32);
    try {
      const idx = index.members || {};
      if (remove) {
        if (remove === me.memberId) throw new Error('remove_self');
        if (!Object.hasOwn(idx, remove)) throw new Error('bad_request');
        if (idx[remove].creator || idx[remove].recovery) throw new Error('remove_creator');
        removeFile = await vault.repo.readText(M.idPath(remove)) != null;
      }
      const oldRecovery = Object.entries(idx).filter(([, member]) => member.recovery).map(([id]) => id);
      if (renewRecovery) {
        if (!idx[me.memberId]?.creator) throw new Error('not_creator');
        recoveryFiles = [];
        for (const id of oldRecovery) if (await vault.repo.readText(M.idPath(id)) != null) recoveryFiles.push(id);
      }
      const { trusted, unknown } = await M.trustedMembers(vf, idx);
      if (!trusted.includes(me.memberId)) throw new Error('not_member');
      dropped = unknown;
      const epoch = Math.max(me.epoch, C.epochHint(vf)) + 1;
      const next = structuredClone(vf);
      next.epoch = epoch;
      next.rotated = now();
      next.members = {};
      for (const id of trusted) {
        if (id !== remove && !(renewRecovery && oldRecovery.includes(id))) {
          next.members[id] = await M.memberSlot(fresh, vf.members[id].pub, id, epoch, vf.members[id].added);
        }
      }
      if (recovery) next.members[recovery.id] = await M.memberSlot(fresh, recovery.pub, recovery.id, epoch, added);
      if (Object.keys(next.members).length > M.MAX_MEMBERS) throw new Error('too_many_members');
      return { vault: next, dek: await C.dekFromRaw(fresh), oldKey: C.toB64(me.raw), recoveryCode };
    } finally {
      fresh.fill(0);
      me.raw.fill(0);
    }
  }, onProgress, {
    message: remove ? 'Snowlog: remove a member' : renewRecovery ? 'Snowlog: renew recovery and rotate the key' : 'Snowlog: rotate the key',
    extra: (idx) => {
      const changes = [];
      if (remove) {
        delete idx.members[remove];
        if (removeFile) changes.push({ path: M.idPath(remove), delete: true });
      }
      if (recovery) {
        for (const [id, member] of Object.entries(idx.members || {})) if (member.recovery) delete idx.members[id];
        idx.members[recovery.id] = {
          name: '', recovery: true, fingerprint: recoveryFingerprint, addedBy: Object.entries(idx.members).find(([, m]) => m.creator)?.[0], added,
        };
        changes.push({ path: M.idPath(recovery.id), content: json(recovery.file) });
        for (const id of recoveryFiles) changes.push({ path: M.idPath(id), delete: true });
      }
      return changes;
    },
  });
  return { vaultFile: res.vaultFile, dropped, ...(res.recoveryCode ? { recoveryCode: res.recoveryCode } : {}) };
}

// Changes this member's passphrase: their identity is encrypted again (same key pair; vault.json doesn't change).
// Returns the new identity file.
export async function rewrapMemberKey(vault, oldPass, newPass, { remembered, iterations }) {
  const vf = await freshVaultFile(vault);
  const me = await unlockMe(vault.repo, vf, oldPass, remembered);
  me.raw.fill(0);
  const file = await M.rewrapIdentity(me.identity, oldPass, newPass, iterations);
  await commitRetry(vault.repo, [{ path: M.idPath(file.id), content: json(file) }], 'Snowlog: change passphrase');
  return file;
}

// A new recovery code (only the creator has one): a key rotation in which a new recovery identity replaces the old one,
// so the old code opens nothing written afterwards.
// Returns { vaultFile, recoveryCode }.
export async function renewSharedRecovery(vault, passphrase, { remembered, iterations, onProgress }) {
  return rotateShared(vault, passphrase, { remembered, renewRecovery: true, iterations, onProgress });
}

// The creator forgot their passphrase: the recovery code opens the vault, and the creator gets a new identity (a new
// key pair, with the new passphrase) in place of the old one. Other members who forget theirs ask to join again.
// Returns { vault (a Vault), vaultFile, identity, epoch }.
export async function recoverShared(repo, vaultFile, code, newPass, { iterations, knownEpoch = 0, store = null, knownSeq = null, onSeq = null }) {
  const identities = await readIdentities(repo);
  const opened = await unlockShared(vaultFile, code, { identities, recovery: true });
  try {
    if (opened.epoch < knownEpoch) throw new Error('rolled_back');
    const vault = new Vault(repo, await C.dekFromRaw(opened.raw), { store, knownSeq, onSeq });
    await vault.loadIndex();
    const creator = Object.entries(vault.index.members || {}).find(([, m]) => m.creator)?.[0];
    if (!creator) throw new Error('bad_vault');
    // The creator keeps their member id (the index says who added whom); their key pair is new.
    const me = await M.newIdentity(newPass, iterations, { id: creator });
    const fingerprint = await M.fingerprintOf(me.pub);
    let next = null;
    await vault.apply('Snowlog: recover the vault', (idx) => {
      idx.members[creator] = { ...idx.members[creator], fingerprint };
    }, async () => {
      const vf = await Vault.fetchVaultFile(repo);
      next = structuredClone(vf);
      next.members[creator] = await M.memberSlot(opened.raw, me.pub, creator, opened.epoch, vf.members?.[creator]?.added);
      return [{ path: VAULT_FILE, content: json(next) }, { path: M.idPath(creator), content: json(me.file) }];
    });
    return { vault, vaultFile: next, identity: me.file, epoch: opened.epoch };
  } finally {
    opened.raw.fill(0);
  }
}

