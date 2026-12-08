// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Local cache of encrypted files (IndexedDB). It stores the same thing the repo holds: ciphertext,
// never plaintext. It avoids downloading notes that have not changed again, and allows working
// offline. If IndexedDB is not available, it stores nothing and everything still works: get, put, delete and
// clear never throw. Only putMany (the offline outbox, which must not be reported as stored when it isn't) rejects
// when its transaction fails.

const DB = 'snowlog-cache';
const STORE = 'blobs';

function req(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

// scope separates different repositories (owner/repo). Returns { get, put, putMany, delete, clear }.
export function openCache(scope) {
  let dbp = null;
  const db = () => {
    if (!dbp) {
      dbp = new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') return reject(new Error('no_idb'));
        const r = indexedDB.open(DB, 1);
        r.onupgradeneeded = () => r.result.createObjectStore(STORE);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
    }
    return dbp;
  };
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
    // Deletes everything in this scope.
    clear: () => tryWrite((st) => st.delete(IDBKeyRange.bound(`${scope}|`, `${scope}|￿`))),
  };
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
  };
}
