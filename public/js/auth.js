// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Access to GitHub with a fine-grained personal token (no sign-in service, ADR 0011), and local storage of
// credentials, ALWAYS encrypted with the vault key.

import { CONFIG } from './config.js';
import * as C from './crypto.js';

const LS_VAULT = 'snowlog.vault';
// This device's identity in a shared vault (its private key encrypted with the passphrase: members.js).
const LS_IDENTITY = 'snowlog.identity';
const LS_CRED = 'snowlog.cred';
// The highest vault epoch this device has opened (see crypto.js → Key slots): a lower one is a rollback.
const LS_EPOCH = 'snowlog.epoch';
// The highest index sequence this device has seen (see vault.js → Replays): a lower one is a replay.
const LS_SEQ = 'snowlog.seq';
// The notes repository this device uses, when it isn't the configured one ("owner/name").
const LS_REPO = 'snowlog.repo';
// Access to GitHub is a fine-grained personal token, limited to the notes repository: no sign-in service, no
// server (ADR 0011). It is kept on the device encrypted with the vault's key (saveCred).

// GitHub's form for a new fine-grained token, filled in as far as GitHub allows: name, owner, one year and
// "Contents: read and write". The repository itself has to be picked by hand ("Only select repositories").
export function tokenUrl(owner) {
  const u = new URL('/settings/personal-access-tokens/new', CONFIG.github?.web || 'https://github.com');
  u.searchParams.set('name', 'Snowlog');
  u.searchParams.set('description', 'Snowlog: encrypted notes. Only the notes repository, Contents read and write.');
  if (owner) u.searchParams.set('target_name', owner);
  u.searchParams.set('expires_in', String(TOKEN_DAYS));
  u.searchParams.set('contents', 'write');
  return u.href;
}

export const TOKEN_DAYS = 366;

// What kind of token it is, from its prefix: fine-grained, classic (every repository) or something else.
export function tokenKind(token) {
  const t = String(token ?? '').trim();
  if (t.startsWith('github_pat_')) return 'fine';
  if (t.startsWith('ghp_')) return 'classic';
  return 'other';
}

// expiresAt: when the owner says the token expires (GitHub doesn't tell the browser), as a timestamp or null.
export const patCred = (token, expiresAt = null) => ({ type: 'pat', token: token.trim(), expiresAt: Number.isFinite(expiresAt) ? expiresAt : null });

// Whole days left before the token expires (0 on its last day, negative once expired), or null if unknown.
export function daysLeft(cred, now = Date.now()) {
  if (!cred?.expiresAt) return null;
  return Math.floor((cred.expiresAt - now) / 86400000);
}

// Credentials that can't be used any more: none, or a session from the old sign-in with GitHub once it expired (that
// sign-in was removed, so it can't be renewed). A token's date is only for the reminder: GitHub has the last word.
export function credExpired(cred, now = Date.now()) {
  if (!cred?.token) return true;
  if (cred.type === 'pat') return false;
  return !cred.expiresAt || now > cred.expiresAt;
}

// --- The notes repository ---

const OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const NAME_RE = /^[A-Za-z0-9._-]{1,100}$/;

// "owner/name" (also a pasted repository address) → { owner, repo }, or null if it isn't a valid name.
export function parseRepo(text) {
  let t = String(text ?? '').trim().replace(/\.git$/, '').replace(/\/+$/, '');
  const m = t.match(/^https:\/\/[^/]+\/([^/]+\/[^/]+)$/);
  if (m) t = m[1];
  const [owner, repo, ...rest] = t.split('/');
  if (rest.length || !OWNER_RE.test(owner || '') || !NAME_RE.test(repo || '') || repo === '.' || repo === '..') return null;
  return { owner, repo };
}

// The configured repository, kept before app.js points CONFIG.notesRepo at the chosen one.
const DEFAULT_REPO = { ...CONFIG.notesRepo };

const sameRepo = (a, b) => a.owner.toLowerCase() === b.owner.toLowerCase() && a.repo.toLowerCase() === b.repo.toLowerCase();

// The repository this device uses: the one chosen at sign-in, or the configured one.
export function chosenRepo() {
  let saved = null;
  try {
    saved = parseRepo(localStorage.getItem(LS_REPO));
  } catch { /* storage not available */ }
  return saved ? { ...saved, branch: DEFAULT_REPO.branch } : { ...DEFAULT_REPO };
}

// Switches the device to another repository. What the device remembers belongs to one vault (its copy of
// vault.json, the credentials, the highest epoch and sequence seen), so it is forgotten first.
export function chooseRepo(r) {
  if (sameRepo(r, chosenRepo())) return chosenRepo();
  forgetDevice();
  try {
    if (sameRepo(r, DEFAULT_REPO)) localStorage.removeItem(LS_REPO);
    else localStorage.setItem(LS_REPO, `${r.owner}/${r.repo}`);
  } catch { /* storage not available */ }
  return chosenRepo();
}

// --- Local cache (everything sensitive is encrypted with the vault key) ---

export function cachedVault() {
  try {
    return JSON.parse(localStorage.getItem(LS_VAULT) || 'null');
  } catch {
    return null;
  }
}

export function cacheVault(vaultFile) {
  try {
    localStorage.setItem(LS_VAULT, JSON.stringify(vaultFile));
  } catch { /* almacenamiento no disponible */ }
}

export function identity() {
  try {
    return JSON.parse(localStorage.getItem(LS_IDENTITY) || 'null');
  } catch {
    return null;
  }
}

export function saveIdentity(file) {
  try {
    if (file) localStorage.setItem(LS_IDENTITY, JSON.stringify(file));
    else localStorage.removeItem(LS_IDENTITY);
  } catch { /* storage not available */ }
}

export function knownEpoch() {
  try {
    const n = Number(localStorage.getItem(LS_EPOCH) || 0);
    return Number.isInteger(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function rememberEpoch(epoch) {
  try {
    if (Number.isInteger(epoch) && epoch > knownEpoch()) localStorage.setItem(LS_EPOCH, String(epoch));
  } catch { /* storage not available */ }
}

export function knownSeq() {
  try {
    const n = Number(localStorage.getItem(LS_SEQ) || 0);
    return Number.isInteger(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function rememberSeq(seq) {
  try {
    if (Number.isInteger(seq) && seq > knownSeq()) localStorage.setItem(LS_SEQ, String(seq));
  } catch { /* storage not available */ }
}

export async function saveCred(dek, cred) {
  try {
    localStorage.setItem(LS_CRED, await C.encryptText(dek, JSON.stringify(cred), 'cred'));
  } catch { /* almacenamiento no disponible */ }
}

export async function loadCred(dek) {
  try {
    const text = localStorage.getItem(LS_CRED);
    return text ? JSON.parse(await C.decryptText(dek, text, 'cred')) : null;
  } catch {
    return null;
  }
}

export function forgetDevice() {
  try {
    localStorage.removeItem(LS_VAULT);
    localStorage.removeItem(LS_CRED);
    localStorage.removeItem(LS_EPOCH);
    localStorage.removeItem(LS_SEQ);
    localStorage.removeItem(LS_IDENTITY);
    localStorage.removeItem('snowlog.last');
  } catch { /* nothing to delete */ }
}
