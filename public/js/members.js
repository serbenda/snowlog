// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Shared vaults (P14, ADR 0012): the cryptography of members.
//
// - Each member has an identity: an ECDH P-256 key pair whose private key is encrypted with a key derived from their
//   own passphrase (PBKDF2, as the passphrase slot). It lives in `.snowlog/id/<memberId>.json`, so a new device only
//   needs the passphrase. The recovery code is one more identity (`recovery: true`), so it keeps working after a key
//   rotation without anyone knowing it.
// - The data key (DEK) is wrapped to each member's public key in vault.json → `members`: a fresh ephemeral key pair,
//   ECDH, HKDF-SHA-256 (info `snowlog-dek|<memberId>`), AES-256-GCM with AAD `dek`. Its `seal` is the vault's epoch
//   encrypted with the same key, as for the passphrase slot.
// - A fingerprint is a short code from a public key, compared by people (in person, by phone) before a request is
//   accepted. The encrypted index keeps each member's fingerprint: a public key in vault.json that the index does not
//   vouch for is never given a new key.

import * as C from './crypto.js';

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();
const EC = { name: 'ECDH', namedCurve: 'P-256' };
const AES = { name: 'AES-GCM', length: 256 };

export const ID_DIR = '.snowlog/id';
export const REQUEST_DIR = '.snowlog/requests';
export const MAX_MEMBERS = 100;
export const MAX_NAME = 80;
export const idPath = (id) => `${ID_DIR}/${id}.json`;
export const requestPath = (id) => `${REQUEST_DIR}/${id}.json`;
export const validMemberId = (id) => typeof id === 'string' && /^[0-9a-f]{24}$/.test(id);

// True if the vault has members (it was shared).
export function isShared(vaultFile) {
  const m = vaultFile?.members;
  return !!m && typeof m === 'object' && !Array.isArray(m) && Object.keys(m).length > 0;
}

const B64URL = /^[A-Za-z0-9_-]{43}$/;

// The public part of a P-256 key in JWK, nothing else. Throws bad_vault if it is not one.
export function cleanPub(jwk) {
  if (!jwk || jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !B64URL.test(jwk.x || '') || !B64URL.test(jwk.y || '')) throw new Error('bad_vault');
  return { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y };
}

async function importPub(jwk) {
  try {
    return await subtle.importKey('jwk', cleanPub(jwk), EC, false, []);
  } catch {
    throw new Error('bad_vault');
  }
}

// Fingerprint: SHA-256 of the public key, its first 80 bits in 16 readable characters ("ABCD-EFGH-JKLM-NPQR").
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export async function fingerprintOf(pub) {
  const k = cleanPub(pub);
  const d = new Uint8Array(await subtle.digest('SHA-256', enc.encode(`P-256:${k.x}.${k.y}`)));
  let bits = 0;
  let acc = 0;
  let out = '';
  for (let i = 0; i < 10; i++) {
    acc = (acc << 8) | d[i];
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(acc >> (bits - 5)) & 31];
      bits -= 5;
    }
    acc &= (1 << bits) - 1;
  }
  return out.match(/.{4}/g).join('-');
}

function iterationsOf(file) {
  const n = file?.kdf?.iterations;
  if (!Number.isInteger(n) || n < C.KDF_LIMITS.min || n > C.KDF_LIMITS.max) throw new Error('bad_vault');
  return n;
}

async function sealIdentity(id, pub, pkcs8, secret, iterations, recovery) {
  const salt = C.randomBytes(16);
  const kek = await C.deriveKek(secret, salt, iterations);
  return {
    app: 'snowlog-identity',
    v: 1,
    id,
    pub,
    ...(recovery ? { recovery: true } : {}),
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: C.toB64(salt) },
    key: C.toB64(await C.encryptBytes(kek, pkcs8, `identity:${id}`)),
  };
}

const importPrivate = (pkcs8) => subtle.importKey('pkcs8', pkcs8, EC, false, ['deriveBits']);

// A new identity: { file (for .snowlog/id/), privateKey, id, pub }. `secret` is the passphrase (or the normalized
// recovery code, with recovery: true).
// `id` keeps an existing member's id (the creator recovering their vault gets a new key pair, not a new id).
export async function newIdentity(secret, iterations, { recovery = false, id = C.randomId() } = {}) {
  if (!validMemberId(id)) throw new Error('bad_vault');
  const pair = await subtle.generateKey(EC, true, ['deriveBits']);
  const pub = cleanPub(await subtle.exportKey('jwk', pair.publicKey));
  const pkcs8 = new Uint8Array(await subtle.exportKey('pkcs8', pair.privateKey));
  try {
    const file = await sealIdentity(id, pub, pkcs8, secret, iterations, recovery);
    return { file, id, pub, privateKey: await importPrivate(pkcs8) };
  } finally {
    pkcs8.fill(0);
  }
}

// Checks an identity file's shape. Throws bad_vault.
export function checkIdentity(file) {
  if (file?.app !== 'snowlog-identity' || file.v !== 1 || !validMemberId(file.id) || typeof file.key !== 'string' || typeof file.kdf?.salt !== 'string') throw new Error('bad_vault');
  cleanPub(file.pub);
  iterationsOf(file);
  return file;
}

// The private key's bytes (PKCS#8), checked against the file's public key. bad_secret if the secret is wrong.
async function identityBytes(file, secret) {
  checkIdentity(file);
  let pkcs8;
  try {
    const kek = await C.deriveKek(secret, C.fromB64(file.kdf.salt), iterationsOf(file));
    pkcs8 = await C.decryptBytes(kek, C.fromB64(file.key), `identity:${file.id}`);
  } catch {
    throw new Error('bad_secret');
  }
  // The private key must be the one of the public key written next to it (a changed file is refused).
  try {
    const jwk = await subtle.exportKey('jwk', await subtle.importKey('pkcs8', pkcs8, EC, true, ['deriveBits']));
    if (jwk.x !== file.pub.x || jwk.y !== file.pub.y) throw new Error('mismatch');
  } catch {
    pkcs8.fill(0);
    throw new Error('bad_vault');
  }
  return pkcs8;
}

// Opens an identity: its private key (not extractable). Throws bad_secret or bad_vault.
export async function openIdentity(file, secret) {
  const pkcs8 = await identityBytes(file, secret);
  try {
    return await importPrivate(pkcs8);
  } finally {
    pkcs8.fill(0);
  }
}

// The same identity (same key pair) encrypted with another secret: changing a member's passphrase.
export async function rewrapIdentity(file, oldSecret, newSecret, iterations = 0) {
  const pkcs8 = await identityBytes(file, oldSecret);
  try {
    return await sealIdentity(file.id, cleanPub(file.pub), pkcs8, newSecret, Math.max(iterations, iterationsOf(file)), !!file.recovery);
  } finally {
    pkcs8.fill(0);
  }
}

async function slotKey(privateKey, publicKey, memberId) {
  const bits = await subtle.deriveBits({ name: 'ECDH', public: publicKey }, privateKey, 256);
  const base = await subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(`snowlog-dek|${memberId}`) }, base, AES, false, ['encrypt', 'decrypt']);
}

// The DEK (raw bytes) wrapped to a member's public key, at an epoch: the member's entry in vault.json → members.
export async function memberSlot(rawDek, pub, memberId, epoch, added = new Date().toISOString()) {
  C.checkEpoch(epoch); // a slot past the limit would never open again
  const eph = await subtle.generateKey(EC, true, ['deriveBits']);
  const key = await slotKey(eph.privateKey, await importPub(pub), memberId);
  return {
    pub: cleanPub(pub),
    eph: cleanPub(await subtle.exportKey('jwk', eph.publicKey)),
    wrapped: C.toB64(await C.encryptBytes(key, rawDek, 'dek')),
    seal: await C.encryptText(key, String(epoch), 'epoch'),
    added,
  };
}

// Opens a member's slot with their private key: { raw, epoch }. Throws not_member if there is no slot for them and
// bad_vault if the slot doesn't open (changed, or written for another key).
export async function openMemberSlot(vaultFile, memberId, privateKey) {
  const slot = isShared(vaultFile) && Object.hasOwn(vaultFile.members, memberId) ? vaultFile.members[memberId] : null;
  if (!slot) throw new Error('not_member');
  let key;
  let raw;
  try {
    key = await slotKey(privateKey, await importPub(slot.eph), memberId);
    raw = await C.decryptBytes(key, C.fromB64(slot.wrapped), 'dek');
  } catch {
    throw new Error('bad_vault');
  }
  try {
    const epoch = Number(await C.decryptText(key, slot.seal, 'epoch'));
    if (!Number.isInteger(epoch) || epoch < 0 || epoch > 1e9) throw new Error('bad');
    return { raw, epoch };
  } catch {
    raw.fill(0);
    throw new Error('bad_vault');
  }
}

// Opens a shared vault with an identity and its secret: { raw, epoch, memberId, privateKey }.
export async function openWithIdentity(vaultFile, file, secret) {
  const privateKey = await openIdentity(file, secret);
  if (isShared(vaultFile) && Object.hasOwn(vaultFile.members, file.id)) {
    const p = vaultFile.members[file.id].pub;
    if (p?.x !== file.pub.x || p?.y !== file.pub.y) throw new Error('not_member');
  }
  const { raw, epoch } = await openMemberSlot(vaultFile, file.id, privateKey);
  return { raw, epoch, memberId: file.id, privateKey };
}

// Members of vault.json that the index vouches for: the same fingerprint as when they were added. Returns
// { trusted: [memberId], unknown: [memberId] }.
export async function trustedMembers(vaultFile, indexMembers = {}) {
  const trusted = [];
  const unknown = [];
  for (const [id, slot] of Object.entries(vaultFile?.members || {})) {
    let ok = false;
    try {
      ok = validMemberId(id) && Object.hasOwn(indexMembers, id) && indexMembers[id].fingerprint === await fingerprintOf(slot.pub);
    } catch { /* a malformed key is not trusted */ }
    (ok ? trusted : unknown).push(id);
  }
  return { trusted, unknown };
}

// A join request (.snowlog/requests/<id>.json), checked. Throws bad_request.
export function checkRequest(req, id = req?.id) {
  try {
    if (req?.app !== 'snowlog-request' || req.v !== 1 || !validMemberId(req.id) || req.id !== id) throw new Error();
    cleanPub(req.pub);
    if (typeof req.name !== 'string' || !req.name.trim() || req.name.length > MAX_NAME) throw new Error();
    if (req.github != null && !(typeof req.github === 'string' && /^[A-Za-z0-9-]{1,39}$/.test(req.github))) throw new Error();
  } catch {
    throw new Error('bad_request');
  }
  return req;
}

export function makeRequest(identity, name, github = null, date = new Date()) {
  return checkRequest({ app: 'snowlog-request', v: 1, id: identity.id, pub: cleanPub(identity.pub), name: String(name).trim().slice(0, MAX_NAME), github: github || null, date: date.toISOString() });
}

// The `keys` of a shared vault: slots shaped as always that open nothing (random bytes, random salts). Once a vault is
// shared, only members open it; an older version of Snowlog, which doesn't know members, can't open it either, and so
// can't write a vault.json that leaves the members out. Nobody knows a secret for these slots.
export function lockedKeys(iterations) {
  const slot = () => ({
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: C.toB64(C.randomBytes(16)) },
    wrapped: C.toB64(C.randomBytes(C.IV_BYTES + 32 + 16)),
    seal: C.toB64(C.randomBytes(C.IV_BYTES + 1 + 16)),
  });
  return { passphrase: slot(), recovery: slot() };
}
