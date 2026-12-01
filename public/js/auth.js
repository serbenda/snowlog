// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Sign-in with GitHub (GitHub App + Cloudflare Worker) or with a personal token,
// and local storage of credentials, ALWAYS encrypted with the vault key.

import { CONFIG } from './config.js';
import * as C from './crypto.js';

const LS_VAULT = 'snowlog.vault';
const LS_CRED = 'snowlog.cred';
// The highest vault epoch this device has opened (see crypto.js → Key slots): a lower one is a rollback.
const LS_EPOCH = 'snowlog.epoch';
// The highest index sequence this device has seen (see vault.js → Replays): a lower one is a replay.
const LS_SEQ = 'snowlog.seq';
// The notes repository this device uses, when it isn't the configured one ("owner/name").
const LS_REPO = 'snowlog.repo';
const SS_STATE = 'snowlog.oauthState';

export const oauthAvailable = () => CONFIG.mode !== 'portable' && Boolean(CONFIG.githubClientId && CONFIG.authWorker);

export const redirectUri = () => `${location.origin}${location.pathname}`;

export function startOAuth() {
  const state = C.randomId(16);
  sessionStorage.setItem(SS_STATE, state);
  const url = new URL('/login/oauth/authorize', CONFIG.github?.web || 'https://github.com');
  url.searchParams.set('client_id', CONFIG.githubClientId);
  url.searchParams.set('redirect_uri', redirectUri());
  url.searchParams.set('state', state);
  location.assign(url.toString());
}

// When coming back from GitHub with ?code=…, exchanges it for a token. Otherwise returns null.
export async function finishOAuth() {
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  const state = params.get('state');
  if (!code && !params.get('error')) return null;
  history.replaceState(null, '', redirectUri());
  const expected = sessionStorage.getItem(SS_STATE);
  sessionStorage.removeItem(SS_STATE);
  if (params.get('error')) throw new Error('oauth_denied');
  if (!expected || expected !== state) throw new Error('bad_state');
  return toCred(await workerPost('/token', { code, redirect_uri: redirectUri() }));
}

function toCred(d) {
  const now = Date.now();
  return {
    type: 'oauth',
    token: d.access_token,
    expiresAt: d.expires_in ? now + Number(d.expires_in) * 1000 : null,
    refreshToken: d.refresh_token || null,
    refreshExpiresAt: d.refresh_token_expires_in ? now + Number(d.refresh_token_expires_in) * 1000 : null,
  };
}

async function workerPost(path, body) {
  if (!CONFIG.authWorker) throw new Error('no_worker');
  const res = await fetch(`${CONFIG.authWorker}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error || !data.access_token) throw new Error(data.error || 'auth_failed');
  return data;
}

export const canRefresh = (cred) => cred?.type === 'oauth'
  && Boolean(cred.refreshToken)
  && (!cred.refreshExpiresAt || Date.now() < cred.refreshExpiresAt);

export const needsRefresh = (cred) => cred?.type === 'oauth'
  && Boolean(cred.expiresAt)
  && Date.now() > cred.expiresAt - 5 * 60 * 1000;

export async function refresh(cred) {
  if (!canRefresh(cred)) throw new Error('session_expired');
  return toCred(await workerPost('/refresh', { refresh_token: cred.refreshToken }));
}

export const patCred = (token) => ({ type: 'pat', token: token.trim() });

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
    localStorage.removeItem('snowlog.last');
  } catch { /* nothing to delete */ }
}
