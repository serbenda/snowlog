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

// Codex finding 2: a proxy/degraded link can send the response headers and then stall the body. The timeout has to
// cover the body too — if the timer were cleared when fetch() resolves (headers), the body read would hang forever
// and the retry UI would never show. A body stalled past the bound must become the same retryable TimeoutError.
test('a response whose body stalls after the headers is aborted as a timeout, not left hanging', async () => {
  const orig = globalThis.fetch;
  let bodyAborted = false;
  // fetch() resolves (headers) at once; json()/text() only settle when our AbortController fires (a stalled body).
  const stalled = (signal) => new Promise((_res, rej) => signal.addEventListener('abort', () => {
    bodyAborted = true;
    rej(Object.assign(new Error('aborted'), { name: 'AbortError' }));
  }));
  globalThis.fetch = (_url, opts) => Promise.resolve({
    ok: true, status: 200, type: 'basic', statusText: 'OK',
    json: () => stalled(opts.signal),
    text: () => stalled(opts.signal),
  });
  try {
    const repo = repoOf();
    const started = Date.now();
    await assert.rejects(() => repo.request('GET', '', { timeout: 40 }), (e) => e.message === 'timeout' && e.name === 'TimeoutError');
    assert.ok(bodyAborted, 'the stalled body read was aborted by the timer');
    assert.ok(Date.now() - started < 2000, 'it failed within the bound instead of hanging');
  } finally {
    globalThis.fetch = orig;
  }
});

// Codex confirmation finding 1: a NON-2xx response whose error body stalls must also become the retryable
// TimeoutError — not a GitHubError(503) that hides the retry UI and can force credential re-entry.
test('a non-ok response whose error body stalls is a timeout, not a GitHubError', async () => {
  const orig = globalThis.fetch;
  let bodyAborted = false;
  globalThis.fetch = (_url, opts) => Promise.resolve({
    ok: false, status: 503, type: 'basic', statusText: 'Service Unavailable',
    json: () => new Promise((_res, rej) => opts.signal.addEventListener('abort', () => {
      bodyAborted = true;
      rej(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    })),
  });
  try {
    const repo = repoOf();
    const started = Date.now();
    await assert.rejects(() => repo.request('GET', '', { timeout: 40 }), (e) => e.message === 'timeout' && e.name === 'TimeoutError');
    assert.ok(bodyAborted, 'the stalled error body was aborted by the timer');
    assert.ok(Date.now() - started < 2000, 'it failed within the bound instead of hanging');
  } finally {
    globalThis.fetch = orig;
  }
});

// A non-ok response whose body reads promptly (not aborted) stays a real GitHubError with the status.
test('a non-ok response with a prompt body stays a GitHubError (not a timeout)', async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = () => Promise.resolve({
    ok: false, status: 503, type: 'basic', statusText: 'Service Unavailable',
    json: () => Promise.resolve({ message: 'overloaded' }),
  });
  try {
    const repo = repoOf();
    await assert.rejects(() => repo.request('GET', '', { timeout: 5000 }), (e) => e.name !== 'TimeoutError' && e.status === 503 && /overloaded/.test(e.message));
  } finally {
    globalThis.fetch = orig;
  }
});
