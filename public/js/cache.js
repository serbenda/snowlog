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
// timestamp and a schema marker; `pruneCache` evicts the least-recently-used inactive scopes past MAX_CACHE_SCOPES,
// but never the active scope and never a scope that still holds unsynced work (see PENDING_KEYS).

const DB = 'snowlog-cache';
const STORE = 'blobs';

// At most this many repository scopes are kept cached: the active one plus the most-recently-used others. Switching
// between more repositories than this evicts the least-recently-used, so the offline ciphertext mirror can't grow
// without bound.
export const MAX_CACHE_SCOPES = 5;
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
// list of scopes to evict so that at most `keep` scopes remain cached. The active scope and any scope with pending
// work are never evicted (so a scope with unsynced work stays regardless of the bound). `maxAgeMs`, when finite,
// additionally evicts any inactive, non-pending scope older than that.
export function scopesToEvict(scopes, { activeScope = null, keep = MAX_CACHE_SCOPES, now = Date.now(), maxAgeMs = null } = {}) {
  const evict = new Set();
  // Candidates for eviction: everything except the active scope and scopes that still hold unsynced work.
  const candidates = scopes
    .filter((s) => s.scope !== activeScope && !s.hasPending)
    .sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0)); // most-recently-used first
  if (Number.isFinite(maxAgeMs)) {
    for (const s of candidates) if (now - (s.lastUsed || 0) > maxAgeMs) evict.add(s.scope);
  }
  // LRU bound: the active and pending scopes always survive; fill the rest of the budget with the most-recently-used
  // candidates and evict the remainder (the least-recently-used).
  const survive = scopes.length - candidates.length; // active + pending scopes, never evicted
  const room = Math.max(0, keep - survive);
  const remaining = candidates.filter((s) => !evict.has(s.scope)); // most-recently-used first
  for (const s of remaining.slice(room)) evict.add(s.scope);
  return [...evict];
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

function deleteScope(database, scope) {
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(STORE, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
      tx.objectStore(STORE).delete(IDBKeyRange.bound(`${scope}|`, `${scope}|\uffff`));
    } catch { resolve(); }
  });
}

// Reads the cached scopes and evicts the old, inactive ones past the bound. Best-effort and fail-safe: any error (no
// IndexedDB, a failed read or delete) is swallowed and returns [], so pruning never blocks unlock or loses the active
// vault. Returns the scopes it evicted (for tests). `activeScope` is never evicted.
export async function pruneCache(activeScope, { keep = MAX_CACHE_SCOPES, now = Date.now(), maxAgeMs = null } = {}) {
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
    const evicted = scopesToEvict([...byScope.values()], { activeScope, keep, now, maxAgeMs });
    for (const scope of evicted) await deleteScope(database, scope);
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
