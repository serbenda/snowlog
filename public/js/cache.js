// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Local cache of encrypted files (IndexedDB). It stores the same thing the repo holds: ciphertext,
// never plaintext. It avoids downloading notes that have not changed again, and allows working
// offline. If IndexedDB is not available, it stores nothing and everything still works: get, put, delete and
// clear never throw. Only putMany (the offline outbox, which must not be reported as stored when it isn't) rejects
// when its transaction fails.
//
// One database, one object store, shared by every repository scope (owner/repo): a record's key is `${scope}|${k}`.
// Logout and key rotation clear the active scope; switching repositories leaves the prior scope cached. So the cache
// could grow without bound over time. To bound it (P31), each scope keeps a small meta record with a last-used
// timestamp and a schema marker; `pruneCache` evicts the least-recently-used inactive scopes past MAX_CACHE_SCOPES.
//
// Two scopes are never evicted: a scope that still holds unsynced work (see PENDING_KEYS) — rechecked ATOMICALLY in
// the same transaction as the delete, so no pending write committed by another tab can be lost — and a scope used
// within CACHE_ACTIVE_WINDOW_MS. The cache is a reconstructible mirror of GitHub, so the only hard requirement is
// never losing unsynced work (the atomic recheck guarantees that). Cross-tab safety is a RECENCY window, not a live
// lock: a vault open in any tab stamps its scope's lastUsed on a heartbeat (app.js) well inside the window, so a scope
// open — or recently open — in any tab is never pruned by another tab, with no lock handshake to go wrong.

const DB = 'snowlog-cache';
const STORE = 'blobs';

// At most this many repository scopes are kept cached: the active one plus the most-recently-used others. Switching
// between more repositories than this evicts the least-recently-used stale ones, so the offline ciphertext mirror
// can't grow without bound.
export const MAX_CACHE_SCOPES = 5;
// A scope used within this window is treated as in use (open or recently open, in this or another tab) and is never
// pruned. It must be generously larger than app.js's heartbeat interval so a vault open in another tab always stays
// inside it. Only genuinely stale scopes (not used within the window) are eligible for eviction.
export const CACHE_ACTIVE_WINDOW_MS = 24 * 60 * 60 * 1000; // 1 day
// Stamped on each scope's meta record so a future version can tell a scope's format. Scopes from before this existed
// have no meta and read as oldest (pruned first), which also cleans up accumulated pre-P31 scopes.
export const CACHE_SCHEMA = 1;
// Reserved per-scope key (never a real cache key: note keys are `n/<id>.enc`/`a/<id>.enc`, the others are `index`,
// `outbox`, …) holding `{ v, lastUsed }`.
const META_KEY = '__scope__';
// A scope that holds any of these records still has work not yet uploaded: the offline outbox, retained outboxes no
// key could open, and drawings pending since a lock. Such a scope is NEVER evicted, however old it is. Kept in sync
// with vault.js (PENDING_CACHE_KEYS = ['outbox', UNREADABLE_OUTBOX_KEY, PENDING_DRAWING_KEY]) by a test.
export const PENDING_KEYS = ['outbox', 'outbox-unreadable', 'pending-drawing'];

function req(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

// Opens (and upgrades) the shared database. Rejects with no_idb where IndexedDB is unavailable.
function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no_idb'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

// scope separates different repositories (owner/repo). Returns { get, put, putMany, delete, clear, touch }.
export function openCache(scope) {
  let dbp = null;
  const db = () => (dbp ||= openDb());
  const key = (k) => `${scope}|${k}`;
  const read = async (fn) => {
    try {
      const d = await db();
      return await req(fn(d.transaction(STORE, 'readonly').objectStore(STORE)));
    } catch {
      return undefined;
    }
  };
  const write = async (fn) => {
    const d = await db();
    return new Promise((resolve, reject) => {
      const tx = d.transaction(STORE, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('idb_error'));
      tx.onabort = () => reject(tx.error || new Error('idb_abort'));
      try {
        fn(tx.objectStore(STORE));
      } catch (e) {
        try { tx.abort(); } catch { /* already stopped */ }
        reject(e);
      }
    });
  };
  // Best effort: a cache that can't be written is only a slower cache.
  const tryWrite = (fn) => write(fn).then(() => undefined, () => undefined);
  return {
    get: (k) => read((st) => st.get(key(k))),
    put: (k, v) => tryWrite((st) => st.put(v, key(k))),
    // Strict and atomic: every entry is stored, or none is and it rejects.
    putMany: (entries) => write((st) => {
      for (const [k, v] of entries) st.put(v, key(k));
    }),
    delete: (k) => tryWrite((st) => st.delete(key(k))),
    // Deletes everything in this scope (its meta record included).
    clear: () => tryWrite((st) => st.delete(IDBKeyRange.bound(`${scope}|`, `${scope}|\uffff`))),
    // Marks this scope as used now, so pruning keeps the most-recently-used scopes. Best effort.
    touch: () => tryWrite((st) => st.put({ v: CACHE_SCHEMA, lastUsed: Date.now() }, key(META_KEY))),
  };
}

// --- Bounding the cache across repository scopes (P31) ---

// Pure policy. Given every known scope with its last-used time and whether it still holds pending work, return the
// list of scopes to evict so that at most `keep` scopes remain cached. Never evicted: the active scope, any scope with
// pending (unsynced) work, and any scope used within `windowMs` (in use, or recently in use, in this or another tab).
// Only genuinely stale scopes are candidates, and only the least-recently-used of them, past the bound, are evicted.
export function scopesToEvict(scopes, { activeScope = null, keep = MAX_CACHE_SCOPES, now = Date.now(), windowMs = CACHE_ACTIVE_WINDOW_MS } = {}) {
  const recent = (s) => Number.isFinite(windowMs) && now - (s.lastUsed || 0) <= windowMs;
  // Candidates for eviction: not the active scope, no unsynced work, and not used within the recency window.
  const candidates = scopes
    .filter((s) => s.scope !== activeScope && !s.hasPending && !recent(s))
    .sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0)); // most-recently-used first
  // The protected scopes (active, pending, recent) always survive; fill the rest of the budget with the most-recently
  // -used stale scopes and evict the remainder (the least-recently-used stale ones).
  const survive = scopes.length - candidates.length;
  const room = Math.max(0, keep - survive);
  return candidates.slice(room).map((s) => s.scope);
}

function getKey(database, k) {
  return new Promise((resolve) => {
    try {
      const r = database.transaction(STORE, 'readonly').objectStore(STORE).get(k);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(undefined);
    } catch { resolve(undefined); }
  });
}

// Re-reads a scope's pending-work records AND its lastUsed stamp, then deletes the whole scope, all in ONE readwrite
// transaction. IndexedDB serialises overlapping readwrite transactions (within a tab and across tabs on the same
// database), so a concurrent commit by another tab — a strict putMany of pending work, or a heartbeat touch that
// refreshes lastUsed — either lands BEFORE this recheck (seen here, so the scope is NOT deleted) or AFTER the delete
// (so it survives, re-created by that commit). There is no window between the recheck and the delete, which is what
// makes both the pending guard and the recency guard atomic (the enumeration snapshot that chose this candidate can
// be stale). Resolves true if it deleted the scope, false if it kept it (pending or fresh) or the transaction failed.
function pruneScopeIfIdle(database, scope, { now = Date.now(), windowMs = CACHE_ACTIVE_WINDOW_MS } = {}) {
  return new Promise((resolve) => {
    let deleted = false;
    try {
      const tx = database.transaction(STORE, 'readwrite');
      const os = tx.objectStore(STORE);
      tx.oncomplete = () => resolve(deleted);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
      let keep = false; // a pending record, a fresh lastUsed, or a failed read all mean: do not delete
      // Every read is issued on THIS transaction: the pending-work keys and the scope's meta record.
      const checks = [
        ...PENDING_KEYS.map((pk) => ({ key: `${scope}|${pk}`, kind: 'pending' })),
        { key: `${scope}|${META_KEY}`, kind: 'meta' },
      ];
      let remaining = checks.length;
      const fresh = (meta) => meta && Number.isFinite(meta.lastUsed) && Number.isFinite(windowMs) && now - meta.lastUsed <= windowMs;
      const decide = () => {
        if (!keep) { os.delete(IDBKeyRange.bound(`${scope}|`, `${scope}|\uffff`)); deleted = true; }
      };
      for (const c of checks) {
        const r = os.get(c.key);
        r.onsuccess = () => {
          if (c.kind === 'pending') { if (r.result !== undefined) keep = true; } // unsynced work: never delete
          else if (fresh(r.result)) keep = true; // meta: a lastUsed within the window means the scope is in use
          remaining -= 1;
          if (remaining === 0) decide();
        };
        r.onerror = () => {
          keep = true; // a failed read: never risk deleting
          remaining -= 1;
          if (remaining === 0) decide();
        };
      }
    } catch {
      resolve(false);
    }
  });
}

// Reads the cached scopes and evicts the stale, inactive ones past the bound. Best-effort and fail-safe: any error (no
// IndexedDB, a failed read or delete) is swallowed and returns [], so pruning never blocks unlock or loses the active
// vault. Never evicted: `activeScope`, a scope with pending work (rechecked ATOMICALLY in pruneScopeIfIdle's delete
// transaction, so no unsynced write is lost), and a scope used within `windowMs` (in use or recently in use in any
// tab). Returns the scopes actually deleted.
export async function pruneCache(activeScope, { keep = MAX_CACHE_SCOPES, now = Date.now(), windowMs = CACHE_ACTIVE_WINDOW_MS } = {}) {
  try {
    const database = await openDb();
    const keys = await new Promise((resolve, reject) => {
      const r = database.transaction(STORE, 'readonly').objectStore(STORE).getAllKeys();
      r.onsuccess = () => resolve(r.result || []);
      r.onerror = () => reject(r.error);
    });
    const byScope = new Map();
    for (const full of keys) {
      const k = String(full);
      const i = k.indexOf('|');
      if (i < 0) continue;
      const scope = k.slice(0, i);
      const suffix = k.slice(i + 1);
      let s = byScope.get(scope);
      if (!s) { s = { scope, lastUsed: 0, hasPending: false }; byScope.set(scope, s); }
      if (PENDING_KEYS.includes(suffix)) s.hasPending = true;
    }
    await Promise.all([...byScope.values()].map(async (s) => {
      const meta = await getKey(database, `${s.scope}|${META_KEY}`);
      if (meta && Number.isFinite(meta.lastUsed)) s.lastUsed = meta.lastUsed;
    }));
    const stale = scopesToEvict([...byScope.values()], { activeScope, keep, now, windowMs });
    const evicted = [];
    for (const scope of stale) {
      // The pending AND recency rechecks happen in the same transaction as the delete, so a scope that gained unsynced
      // work — or a fresh lastUsed from another tab's heartbeat — since enumeration is not deleted.
      if (await pruneScopeIfIdle(database, scope, { now, windowMs })) evicted.push(scope);
    }
    return evicted;
  } catch {
    return []; // best effort: pruning never blocks unlock or loses the active vault
  }
}

// In-memory cache with the same shape, for the tests.
export function memoryCache() {
  const m = new Map();
  return {
    map: m,
    get: async (k) => m.get(k),
    put: async (k, v) => { m.set(k, v); },
    putMany: async (entries) => {
      const next = new Map(m);
      for (const [k, v] of entries) next.set(k, v);
      m.clear();
      for (const [k, v] of next) m.set(k, v);
    },
    delete: async (k) => { m.delete(k); },
    clear: async () => m.clear(),
    touch: async () => { m.set(META_KEY, { v: CACHE_SCHEMA, lastUsed: Date.now() }); },
  };
}
