// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// P29: the GitHub client bounds every request, so a stalled connection cannot leave the UI busy for ever.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GitHubRepo } from '../public/js/github.js';

const repoOf = () => new GitHubRepo({ owner: 'o', repo: 'r', branch: 'main' }, async () => 'token', null);

test('a request that never answers is aborted and reported as a timeout the caller can retry', async () => {
  const orig = globalThis.fetch;
  let aborted = false;
  // A fetch that only settles when our AbortController fires.
  globalThis.fetch = (_url, opts) => new Promise((_resolve, reject) => {
    opts.signal.addEventListener('abort', () => { aborted = true; reject(Object.assign(new Error('aborted'), { name: 'AbortError' })); });
  });
  try {
    const repo = repoOf();
    await assert.rejects(() => repo.request('GET', '', { timeout: 30 }), (e) => e.message === 'timeout' && e.name === 'TimeoutError');
    assert.ok(aborted, 'the request was aborted by the timeout');
  } finally {
    globalThis.fetch = orig;
  }
});

test('a real network error stays a TypeError (treated as offline), not a timeout', async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = () => Promise.reject(new TypeError('Failed to fetch'));
  try {
    const repo = repoOf();
    await assert.rejects(() => repo.request('GET', '', { timeout: 5000 }), (e) => e instanceof TypeError);
  } finally {
    globalThis.fetch = orig;
  }
});

test('a prompt answer clears the timer and returns normally', async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = () => Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  try {
    const repo = repoOf();
    const r = await repo.request('GET', '', { timeout: 5000 });
    assert.deepEqual(r, { ok: true });
  } finally {
    globalThis.fetch = orig;
  }
});
