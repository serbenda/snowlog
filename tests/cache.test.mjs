// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memoryCache, openCache, pruneCache, scopesToEvict, PENDING_KEYS, CACHE_SCHEMA } from '../public/js/cache.js';
import { PENDING_CACHE_KEYS } from '../public/js/vault.js';

// A tiny in-memory IndexedDB backing a Map of full keys, enough for openCache writes and pruneCache (getAllKeys / get
// / delete over a key range). It emulates the transaction lifecycle that pruneScopeIfIdle relies on: each request
// settles on a microtask and the transaction's `oncomplete` fires only once no request is outstanding — including a
// request (the range delete) issued synchronously inside an earlier request's onsuccess. Installs itself on
// globalThis and returns a restore function. `injectBeforeGet(key)` runs synchronously just before a get reads the
// store, so a test can model a write landing concurrently between enumeration and the atomic recheck.
function fakeIdb(store, { failKeys = false, injectBeforeGet = null } = {}) {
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
              if (injectBeforeGet) injectBeforeGet(k);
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

test('scopesToEvict evicts the least-recently-used stale scopes past the bound', () => {
  const now = 1_000_000_000;
  const windowMs = 1000;
  const scopes = [{ scope: 'me/active', lastUsed: now, hasPending: false }];
  // Four stale scopes (well past the recency window), increasing age.
  for (let i = 1; i <= 4; i += 1) scopes.push({ scope: `me/s${i}`, lastUsed: now - i * 1_000_000, hasPending: false });
  const evicted = scopesToEvict(scopes, { activeScope: 'me/active', keep: 3, now, windowMs });
  // keep=3 → active + the 2 most-recently-used stale (s1,s2) survive; s3,s4 (the oldest) are evicted.
  assert.deepEqual(evicted.sort(), ['me/s3', 'me/s4']);
});

test('scopesToEvict never evicts a scope used within the recency window, even past the bound', () => {
  const now = 1_000_000_000;
  const windowMs = 100_000;
  const scopes = [
    { scope: 'me/active', lastUsed: now, hasPending: false },
    { scope: 'me/r1', lastUsed: now - 10_000, hasPending: false },
    { scope: 'me/r2', lastUsed: now - 20_000, hasPending: false },
    { scope: 'me/r3', lastUsed: now - 30_000, hasPending: false },
    { scope: 'me/stale', lastUsed: now - 10_000_000, hasPending: false },
  ];
  const evicted = scopesToEvict(scopes, { activeScope: 'me/active', keep: 1, now, windowMs });
  // Only the stale scope is eligible; the three recent scopes (within windowMs) are protected regardless of keep=1.
  assert.deepEqual(evicted, ['me/stale']);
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

test('pruneCache evicts stale, inactive scopes but never the active one or a scope with unsynced work', async () => {
  const now = 1_000_000_000;
  const store = new Map([
    ['me/a|index', { content: 'x' }],
    ['me/a|__scope__', { v: 1, lastUsed: now - 5_000_000 }],
    ['me/p|outbox', { content: 'queued' }],
    ['me/p|__scope__', { v: 1, lastUsed: now - 9_000_000 }],
    ['me/o1|index', { content: 1 }],
    ['me/o1|__scope__', { v: 1, lastUsed: now - 6_000_000 }],
    ['me/o2|index', { content: 2 }],
    ['me/o2|__scope__', { v: 1, lastUsed: now - 7_000_000 }],
    ['me/o3|index', { content: 3 }],
    ['me/o3|__scope__', { v: 1, lastUsed: now - 8_000_000 }],
  ]);
  const restore = fakeIdb(store);
  try {
    const evicted = await pruneCache('me/a', { keep: 2, now, windowMs: 1000 });
    assert.deepEqual(evicted, ['me/o1', 'me/o2', 'me/o3']);
    // The active scope and the scope with an outbox keep every record.
    assert.ok(store.has('me/a|index') && store.has('me/a|__scope__'));
    assert.ok(store.has('me/p|outbox') && store.has('me/p|__scope__'));
    // The stale inactive scopes are gone entirely.
    for (const k of [...store.keys()]) assert.ok(!k.startsWith('me/o1|') && !k.startsWith('me/o2|') && !k.startsWith('me/o3|'), k);
  } finally {
    restore();
  }
});

test('pruneCache will not delete a scope if a pending write lands between enumeration and the delete (atomic recheck)', async () => {
  // o1 is stale and looks evictable at enumeration (no outbox). A concurrent tab commits an outbox to o1 AFTER
  // enumeration, just before the recheck reads it (modelled by injectBeforeGet). Because the recheck and the delete
  // are one transaction, o1 is seen pending and is NOT deleted — the just-committed work is not lost.
  const now = 1_000_000_000;
  const store = new Map([
    ['me/a|__scope__', { v: 1, lastUsed: now - 5_000_000 }],
    ['me/o1|index', { content: 1 }],
    ['me/o1|__scope__', { v: 1, lastUsed: now - 6_000_000 }],
    ['me/o2|index', { content: 2 }],
    ['me/o2|__scope__', { v: 1, lastUsed: now - 7_000_000 }],
  ]);
  let injected = false;
  const injectBeforeGet = (k) => {
    if (!injected && k === 'me/o1|outbox') { injected = true; store.set('me/o1|outbox', { content: 'queued concurrently' }); }
  };
  const restore = fakeIdb(store, { injectBeforeGet });
  try {
    const evicted = await pruneCache('me/a', { keep: 1, now, windowMs: 1000 });
    assert.ok(!evicted.includes('me/o1'), 'o1 must not be evicted: its pending write raced in before the delete');
    assert.ok(store.has('me/o1|index') && store.has('me/o1|outbox'), 'o1 and its queued work survive');
    assert.deepEqual(evicted, ['me/o2'], 'o2, which stayed idle, is still evicted');
  } finally {
    restore();
  }
});

test('pruneCache will not delete a scope if a heartbeat touch refreshes lastUsed between enumeration and the delete (atomic recency recheck)', async () => {
  // o1 is stale at enumeration, so it is chosen as a candidate. Another tab's heartbeat then refreshes o1's lastUsed
  // to now, committed just before the recheck reads the meta record (the 2nd get of o1's meta: the 1st is the
  // enumeration read). The recency recheck runs in the same transaction as the delete, so o1 is seen fresh and kept.
  const now = 2_000_000_000;
  const store = new Map([
    ['me/a|__scope__', { v: 1, lastUsed: now - 5_000_000 }],
    ['me/o1|index', { content: 1 }],
    ['me/o1|__scope__', { v: 1, lastUsed: now - 6_000_000 }],
    ['me/o2|index', { content: 2 }],
    ['me/o2|__scope__', { v: 1, lastUsed: now - 7_000_000 }],
  ]);
  let seen = 0;
  const injectBeforeGet = (k) => {
    if (k === 'me/o1|__scope__') { seen += 1; if (seen === 2) store.set('me/o1|__scope__', { v: 1, lastUsed: now }); }
  };
  const restore = fakeIdb(store, { injectBeforeGet });
  try {
    const evicted = await pruneCache('me/a', { keep: 1, now, windowMs: 1000 });
    assert.ok(!evicted.includes('me/o1'), 'o1 must not be evicted: its lastUsed was refreshed before the delete');
    assert.ok(store.has('me/o1|index') && store.has('me/o1|__scope__'), 'o1 and its cache survive');
    assert.deepEqual(evicted, ['me/o2'], 'o2, which stayed stale, is still evicted');
  } finally {
    restore();
  }
});

test('a scope touched now is kept by a later prune (recency guard via the heartbeat stamp)', async () => {
  // Models another tab that has me/open open: its heartbeat stamps lastUsed now, so a prune from this tab (active on a
  // different scope) treats me/open as in use and never prunes it, while a genuinely stale scope is pruned.
  const store = new Map([
    ['other/active|__scope__', { v: 1, lastUsed: Date.now() }],
    ['me/stale|index', { content: 'old' }],
    ['me/stale|__scope__', { v: 1, lastUsed: 0 }],
    ['me/open|index', { content: 'open elsewhere' }],
  ]);
  const restore = fakeIdb(store);
  try {
    await openCache('me/open').touch(); // the heartbeat stamp from the tab that has it open
    const meta = store.get('me/open|__scope__');
    assert.equal(meta.v, CACHE_SCHEMA);
    assert.ok(meta.lastUsed > 0, 'the heartbeat updated lastUsed');
    const evicted = await pruneCache('other/active', { keep: 1 }); // default recency window (1 day) and now
    assert.ok(!evicted.includes('me/open'), 'a scope stamped just now is within the window and never pruned');
    assert.ok(store.has('me/open|index'));
    assert.deepEqual(evicted, ['me/stale'], 'the genuinely stale scope is pruned');
  } finally {
    restore();
  }
});

test('pruneCache keeps a scope whose last-used stamp is missing from being treated as newer than stamped ones', async () => {
  // A scope written before P31 (no __scope__ meta) reads as oldest (lastUsed 0 → stale) and is pruned first.
  const now = 1_000_000_000;
  const store = new Map([
    ['me/active|__scope__', { v: 1, lastUsed: now }],
    ['me/legacy|index', { content: 'old version, no meta' }],
    ['me/kept|index', { content: 'y' }],
    ['me/kept|__scope__', { v: 1, lastUsed: now - 5_000_000 }],
  ]);
  const restore = fakeIdb(store);
  try {
    const evicted = await pruneCache('me/active', { keep: 2, now, windowMs: 1000 });
    assert.deepEqual(evicted, ['me/legacy']); // legacy (lastUsed 0) dropped; kept (stale but within the bound) stays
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
