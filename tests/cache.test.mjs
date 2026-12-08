// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memoryCache, openCache } from '../public/js/cache.js';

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
