// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memoryCache, openCache, pruneCache, scopesToEvict, holdActiveScope, PENDING_KEYS, CACHE_SCHEMA } from '../public/js/cache.js';
import { PENDING_CACHE_KEYS } from '../public/js/vault.js';

// A tiny in-memory IndexedDB backing a Map of full keys, enough for openCache writes and pruneCache (getAllKeys / get
// / delete over a key range). It emulates the transaction lifecycle that pruneScopeIfIdle relies on: each request
// settles on a microtask and the transaction's `oncomplete` fires only once no request is outstanding — including a
// request (the range delete) issued synchronously inside an earlier request's onsuccess. Installs itself on
// globalThis and returns a restore function. `grantAll` is the claim gate the app uses in a browser; node has no Web
// Locks, so tests pass their own claim to pruneCache.
const grantAll = async () => () => {};

function fakeIdb(store, { failKeys = false } = {}) {
  const realIdb = globalThis.indexedDB;
  const realRange = globalThis.IDBKeyRange;
  globalThis.IDBKeyRange = { bound: (lower, upper) => ({ lower, upper }) };
  globalThis.indexedDB = {
    open() {
      const request = {};
      const db = {
        transaction() {
          const tx = {};
          let outstanding = 0;
          let done = false;
          const run = (r, fn) => {
            outstanding += 1;
            queueMicrotask(() => {
              try { fn(); } catch { /* ignore */ }
              outstanding -= 1;
              queueMicrotask(() => { if (outstanding === 0 && !done) { done = true; tx.oncomplete && tx.oncomplete(); } });
            });
            return r;
          };
          const os = {
            getAllKeys() {
              const r = {};
              return run(r, () => {
                if (failKeys) { r.onerror && r.onerror(); return; }
                r.result = [...store.keys()];
                r.onsuccess && r.onsuccess();
              });
            },
            get(k) {
              const r = {};
              return run(r, () => { r.result = store.get(k); r.onsuccess && r.onsuccess(); });
            },
            put(v, k) {
              const r = {};
              return run(r, () => { store.set(k, v); r.onsuccess && r.onsuccess(); });
            },
            delete(arg) {
              const r = {};
              return run(r, () => {
                if (arg && typeof arg === 'object' && 'lower' in arg) {
                  for (const k of [...store.keys()]) if (k >= arg.lower && k <= arg.upper) store.delete(k);
                } else store.delete(arg);
                r.onsuccess && r.onsuccess();
              });
            },
          };
          tx.objectStore = () => os;
          return tx;
        },
      };
      request.result = db;
      queueMicrotask(() => request.onsuccess && request.onsuccess());
      return request;
    },
  };
  return () => {
    if (realIdb === undefined) delete globalThis.indexedDB; else globalThis.indexedDB = realIdb;
    if (realRange === undefined) delete globalThis.IDBKeyRange; else globalThis.IDBKeyRange = realRange;
  };
}

test('the in-memory cache supports an atomic multi-put', async () => {
  const cache = memoryCache();
  await cache.putMany([['note', { content: 'a' }], ['index', { content: 'b' }], ['outbox', { content: 'c' }]]);
  assert.deepEqual([...cache.map.keys()], ['note', 'index', 'outbox']);
});

test('IndexedDB writes reject and multi-put resolves only when the transaction completes', async () => {
  const real = globalThis.indexedDB;
  const transactions = [];
  let fail = false;
  globalThis.indexedDB = {
    open() {
      const request = {};
      const db = {
        transaction(_store, mode) {
          const tx = {
            mode,
            objectStore: () => ({
              get: () => { throw new Error('read failed'); },
              put: () => {
                if (fail) throw new DOMException('full', 'QuotaExceededError');
              },
              delete: () => {},
            }),
            abort() {},
          };
          transactions.push(tx);
          return tx;
        },
      };
      request.result = db;
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  };
  try {
    const cache = openCache('test');
    const pending = cache.putMany([['a', 1], ['b', 2]]);
    await new Promise((resolve) => setImmediate(resolve));
    let completed = false;
    pending.then(() => { completed = true; });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(completed, false, 'request success is not transaction durability');
    transactions[0].oncomplete();
    await pending;
    assert.equal(completed, true);

    fail = true;
    const failing = openCache('failure');
    await assert.rejects(failing.putMany([['x', 1]]), (e) => e.name === 'QuotaExceededError');
    // A single put is only caching: it resolves (and stores nothing) instead of failing the save around it.
    assert.equal(await failing.put('x', 1), undefined);
  } finally {
    globalThis.indexedDB = real;
  }
});

test('the cache and the vault agree on which records mean a scope has unsynced work', () => {
  assert.deepEqual(PENDING_KEYS, PENDING_CACHE_KEYS);
});

test('scopesToEvict never evicts the active scope, even when it is the oldest', () => {
  const scopes = [
    { scope: 'me/active', lastUsed: 0, hasPending: false },
    { scope: 'me/b', lastUsed: 10, hasPending: false },
    { scope: 'me/c', lastUsed: 20, hasPending: false },
  ];
  const evicted = scopesToEvict(scopes, { activeScope: 'me/active', keep: 1 });
  assert.ok(!evicted.includes('me/active'));
  assert.deepEqual(evicted.sort(), ['me/b', 'me/c']);
});

test('scopesToEvict never evicts a scope with pending work, however old, and even past the bound', () => {
  const scopes = [
    { scope: 'me/active', lastUsed: 100, hasPending: false },
    { scope: 'me/p1', lastUsed: 1, hasPending: true },
    { scope: 'me/p2', lastUsed: 2, hasPending: true },
    { scope: 'me/p3', lastUsed: 3, hasPending: true },
    { scope: 'me/old1', lastUsed: 40, hasPending: false },
    { scope: 'me/old2', lastUsed: 50, hasPending: false },
  ];
  const evicted = scopesToEvict(scopes, { activeScope: 'me/active', keep: 1 });
  // Active + the three pending scopes survive even though that is already four, past keep=1; only the plain old
  // inactive scopes are dropped.
  for (const s of ['me/active', 'me/p1', 'me/p2', 'me/p3']) assert.ok(!evicted.includes(s), `${s} must survive`);
  assert.deepEqual(evicted.sort(), ['me/old1', 'me/old2']);
});

test('scopesToEvict keeps the active scope plus the most-recently-used others up to the bound', () => {
  const scopes = [{ scope: 'me/active', lastUsed: 1000, hasPending: false }];
  for (let i = 1; i <= 6; i += 1) scopes.push({ scope: `me/s${i}`, lastUsed: i * 10, hasPending: false });
  const evicted = scopesToEvict(scopes, { activeScope: 'me/active', keep: 5 });
  // keep=5 → active + the 4 most-recently-used (s6,s5,s4,s3) survive; the 2 oldest (s1,s2) are evicted.
  assert.deepEqual(evicted.sort(), ['me/s1', 'me/s2']);
});

test('scopesToEvict can also drop inactive, non-pending scopes older than a max age', () => {
  const now = 1_000_000;
  const scopes = [
    { scope: 'me/active', lastUsed: now, hasPending: false },
    { scope: 'me/recent', lastUsed: now - 1000, hasPending: false },
    { scope: 'me/stale', lastUsed: now - 999_999, hasPending: false },
    { scope: 'me/pending-stale', lastUsed: 0, hasPending: true },
  ];
  const evicted = scopesToEvict(scopes, { activeScope: 'me/active', keep: 99, now, maxAgeMs: 100_000 });
  assert.deepEqual(evicted, ['me/stale']); // active, the recent one and the pending one all stay
});

test('touch() stamps the active scope with the schema version and a timestamp', async () => {
  const store = new Map();
  const restore = fakeIdb(store);
  try {
    const before = Date.now();
    await openCache('me/repo').touch();
    const meta = store.get('me/repo|__scope__');
    assert.equal(meta.v, CACHE_SCHEMA);
    assert.ok(meta.lastUsed >= before);
  } finally {
    restore();
  }
});

test('pruneCache evicts old, inactive scopes but never the active one or a scope with unsynced work', async () => {
  const store = new Map([
    ['me/a|index', { content: 'x' }],
    ['me/a|__scope__', { v: 1, lastUsed: 5000 }],
    ['me/p|outbox', { content: 'queued' }],
    ['me/p|__scope__', { v: 1, lastUsed: 1 }],
    ['me/o1|index', { content: 1 }],
    ['me/o1|__scope__', { v: 1, lastUsed: 400 }],
    ['me/o2|index', { content: 2 }],
    ['me/o2|__scope__', { v: 1, lastUsed: 300 }],
    ['me/o3|index', { content: 3 }],
    ['me/o3|__scope__', { v: 1, lastUsed: 200 }],
  ]);
  const restore = fakeIdb(store);
  try {
    const evicted = await pruneCache('me/a', { keep: 2, claim: grantAll });
    assert.deepEqual(evicted, ['me/o1', 'me/o2', 'me/o3']);
    // The active scope and the scope with an outbox keep every record.
    assert.ok(store.has('me/a|index') && store.has('me/a|__scope__'));
    assert.ok(store.has('me/p|outbox') && store.has('me/p|__scope__'));
    // The old inactive scopes are gone entirely.
    for (const k of [...store.keys()]) assert.ok(!k.startsWith('me/o1|') && !k.startsWith('me/o2|') && !k.startsWith('me/o3|'), k);
  } finally {
    restore();
  }
});

test('pruneCache will not delete a scope if a pending write lands between enumeration and the delete (TOCTOU)', async () => {
  // o1 looks evictable at enumeration (no outbox). The claim gate fires just before the atomic recheck+delete; here a
  // concurrent tab commits an outbox to o1 inside it. Because the recheck and the delete are one transaction, the
  // scope is seen pending and is NOT deleted — the just-committed work is not lost.
  const store = new Map([
    ['me/a|__scope__', { v: 1, lastUsed: 5000 }],
    ['me/o1|index', { content: 1 }],
    ['me/o1|__scope__', { v: 1, lastUsed: 400 }],
    ['me/o2|index', { content: 2 }],
    ['me/o2|__scope__', { v: 1, lastUsed: 300 }],
  ]);
  const restore = fakeIdb(store);
  try {
    const claim = async (scope) => {
      if (scope === 'me/o1') store.set('me/o1|outbox', { content: 'queued concurrently' }); // the racing write lands
      return () => {};
    };
    const evicted = await pruneCache('me/a', { keep: 1, claim });
    assert.ok(!evicted.includes('me/o1'), 'o1 must not be evicted: its pending write raced in before the delete');
    assert.ok(store.has('me/o1|index') && store.has('me/o1|outbox'), 'o1 and its queued work survive');
    assert.deepEqual(evicted, ['me/o2'], 'o2, which stayed idle, is still evicted');
  } finally {
    restore();
  }
});

test('pruneCache skips a scope that another tab holds active (the cross-tab claim gate returns null)', async () => {
  const store = new Map([
    ['me/a|__scope__', { v: 1, lastUsed: 5000 }],
    ['me/busy|index', { content: 'open in another tab' }],
    ['me/busy|__scope__', { v: 1, lastUsed: 100 }],
    ['me/idle|index', { content: 'nobody has this open' }],
    ['me/idle|__scope__', { v: 1, lastUsed: 50 }],
  ]);
  const restore = fakeIdb(store);
  try {
    const claim = async (scope) => (scope === 'me/busy' ? null : () => {}); // busy is active elsewhere
    const evicted = await pruneCache('me/a', { keep: 1, claim });
    assert.deepEqual(evicted, ['me/idle']);
    assert.ok(store.has('me/busy|index'), 'a scope active in another tab is never pruned');
  } finally {
    restore();
  }
});

test('pruneCache without Web Locks skips pruning rather than risk deleting an active scope (best effort)', async () => {
  const store = new Map([
    ['me/a|__scope__', { v: 1, lastUsed: 5000 }],
    ['me/o1|index', { content: 1 }],
    ['me/o1|__scope__', { v: 1, lastUsed: 1 }],
  ]);
  // With Web Locks unavailable the default claim gate returns null for every candidate (skip, don't delete).
  Object.defineProperty(globalThis.navigator, 'locks', { value: undefined, configurable: true });
  const restore = fakeIdb(store);
  try {
    const evicted = await pruneCache('me/a', { keep: 1 }); // default claim (no override)
    assert.deepEqual(evicted, []);
    assert.ok(store.has('me/o1|index'), 'nothing is pruned when cross-tab safety cannot be established');
  } finally {
    restore();
    delete globalThis.navigator.locks; // drop the shadow, restoring the prototype's LockManager
  }
});

test('a scope another tab holds active (a real shared Web Lock) is skipped by the default claim gate', async () => {
  const store = new Map([
    ['me/a|__scope__', { v: 1, lastUsed: 5000 }],
    ['me/busy|index', { content: 'open in another tab' }],
    ['me/busy|__scope__', { v: 1, lastUsed: 100 }],
    ['me/idle|index', { content: 'nobody has this open' }],
    ['me/idle|__scope__', { v: 1, lastUsed: 50 }],
  ]);
  const restore = fakeIdb(store);
  const release = await holdActiveScope('me/busy'); // another "tab" holds the shared active lock on me/busy
  try {
    const evicted = await pruneCache('me/a', { keep: 1 }); // default gate uses the process-wide LockManager
    assert.deepEqual(evicted, ['me/idle']);
    assert.ok(store.has('me/busy|index'), 'the actively-held scope is not pruned');
  } finally {
    release();
    restore();
  }
});

test('holdActiveScope waits for an exclusive prune claim to release, then holds the scope (exclusive-first)', async () => {
  const locks = globalThis.navigator?.locks;
  assert.ok(locks?.request, 'this runtime has Web Locks');
  const name = 'snowlog-cache-active:me/activating';
  // A prune in another tab holds the EXCLUSIVE claim first.
  let releaseExclusive;
  const exclusiveHeld = new Promise((grant) => {
    locks.request(name, { mode: 'exclusive' }, () => new Promise((rel) => { releaseExclusive = rel; grant(); }));
  });
  await exclusiveHeld;
  // The activating tab asks for the shared active lock: it must NOT be granted while the exclusive claim is held.
  let held = false;
  const holding = holdActiveScope('me/activating').then((release) => { held = true; return release; });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(held, false, 'the shared lock is not granted while an exclusive claim is held');
  // The prune releases WITHOUT having deleted (e.g. it skipped). Activation now proceeds and ends up holding shared.
  releaseExclusive();
  const release = await holding;
  assert.equal(held, true);
  // Holding the shared lock, a prune in another tab can no longer claim it exclusively.
  const claimed = await new Promise((resolve) => {
    locks.request(name, { mode: 'exclusive', ifAvailable: true }, (lock) => { resolve(lock !== null); });
  });
  assert.equal(claimed, false, 'while the scope is active, an exclusive prune claim is refused');
  release();
});

test('an aborted holdActiveScope acquisition leaves the Web Lock queue (no leak)', async () => {
  const locks = globalThis.navigator?.locks;
  assert.ok(locks?.request, 'this runtime has Web Locks');
  const name = 'snowlog-cache-active:me/aborted';
  let releaseExclusive;
  const exclusiveHeld = new Promise((grant) => {
    locks.request(name, { mode: 'exclusive' }, () => new Promise((rel) => { releaseExclusive = rel; grant(); }));
  });
  await exclusiveHeld;
  // A queued shared acquisition that is aborted (as wipe does) before it is granted.
  const controller = new AbortController();
  const aborted = holdActiveScope('me/aborted', { signal: controller.signal });
  controller.abort();
  const release = await aborted; // resolves to a no-op; nothing is held
  release?.();
  // Release the exclusive claim; the aborted request must NOT then grab a shared lock, so an exclusive claim is free.
  releaseExclusive();
  await new Promise((r) => setTimeout(r, 30));
  const free = await new Promise((resolve) => {
    locks.request(name, { mode: 'exclusive', ifAvailable: true }, (lock) => { resolve(lock !== null); });
  });
  assert.equal(free, true, 'the aborted acquisition left no lingering shared holder');
});

test('pruneCache keeps a scope whose last-used stamp is missing from being treated as newer than stamped ones', async () => {
  // A scope written before P31 (no __scope__ meta) reads as oldest and is pruned first.
  const store = new Map([
    ['me/active|__scope__', { v: 1, lastUsed: 100 }],
    ['me/legacy|index', { content: 'old version, no meta' }],
    ['me/kept|index', { content: 'y' }],
    ['me/kept|__scope__', { v: 1, lastUsed: 50 }],
  ]);
  const restore = fakeIdb(store);
  try {
    const evicted = await pruneCache('me/active', { keep: 2, claim: grantAll });
    assert.deepEqual(evicted, ['me/legacy']); // legacy (lastUsed 0) dropped; kept (50) kept within the bound
    assert.ok(store.has('me/kept|index'));
  } finally {
    restore();
  }
});

test('pruneCache is best-effort: a cleanup error is swallowed and returns [] without throwing', async () => {
  // No IndexedDB at all.
  const real = globalThis.indexedDB;
  delete globalThis.indexedDB;
  try {
    assert.deepEqual(await pruneCache('me/a'), []);
  } finally {
    if (real !== undefined) globalThis.indexedDB = real;
  }
  // IndexedDB present, but enumerating the keys fails.
  const store = new Map([['me/a|index', { content: 'x' }]]);
  const restore = fakeIdb(store, { failKeys: true });
  try {
    assert.deepEqual(await pruneCache('me/a'), []);
    assert.ok(store.has('me/a|index')); // nothing deleted
  } finally {
    restore();
  }
});

test('without IndexedDB, reads, puts, deletes and clears never throw; only the atomic multi-put rejects', async () => {
  const real = globalThis.indexedDB;
  delete globalThis.indexedDB;
  try {
    const cache = openCache('none');
    assert.equal(await cache.get('a'), undefined);
    assert.equal(await cache.put('a', 1), undefined);
    assert.equal(await cache.delete('a'), undefined);
    assert.equal(await cache.clear(), undefined);
    await assert.rejects(cache.putMany([['a', 1]]), /no_idb/);
  } finally {
    if (real !== undefined) globalThis.indexedDB = real;
  }
});
