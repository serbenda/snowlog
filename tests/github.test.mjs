// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// P29: the GitHub client bounds every request, so a stalled connection cannot leave the UI busy for ever.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GitHubRepo, isMissingRepo } from '../public/js/github.js';
import { createFakeGitHub } from './fake-github.mjs';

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

// P30: the first-run create-or-pick notes repository. The client can detect a missing repository, create a private
// one (no plaintext README), and list the repositories the token can see — all over the same single-repo client.
const clientOn = (fake, { owner = 'serbenda', repo = 'snowlog-notes' } = {}) => new GitHubRepo({ owner, repo, branch: 'main' }, async () => 'token', null);

test('a missing repository is detected: check() 404s and isMissingRepo is true (not a timeout or token error)', async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes', exists: false });
  const prev = globalThis.fetch;
  globalThis.fetch = fake.fetch;
  try {
    const repo = clientOn(fake);
    await assert.rejects(() => repo.check(), (e) => e.status === 404 && isMissingRepo(e));
  } finally {
    globalThis.fetch = prev;
  }
  assert.equal(isMissingRepo({ status: 404 }), true);
  for (const e of [{ status: 403 }, { status: 401 }, { name: 'TimeoutError', message: 'timeout' }, new TypeError('x'), null]) {
    assert.equal(isMissingRepo(e), false);
  }
});

test('createRepo makes a PRIVATE, non-auto-initialised repository under the user, and then check() finds it empty', async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes', exists: false });
  const bodies = [];
  const prev = globalThis.fetch;
  globalThis.fetch = (url, opts) => { if (opts?.method === 'POST' && new URL(url).pathname.endsWith('/repos')) bodies.push(JSON.parse(opts.body)); return fake.fetch(url, opts); };
  try {
    const repo = clientOn(fake);
    await assert.rejects(() => repo.check(), (e) => isMissingRepo(e));
    await repo.createRepo('snowlog-notes'); // no org → under the user (/user/repos)
    assert.deepEqual(bodies, [{ name: 'snowlog-notes', private: true, auto_init: false }], 'private, no auto_init (no plaintext README)');
    assert.deepEqual(fake.createdRepos(), ['snowlog-notes']);
    assert.equal(fake.repoExists(), true);
    const data = await repo.check(); // now it exists
    assert.equal(data.private, true);
    assert.equal(await repo.fetchHead(), null, 'the created repository is empty (the vault commit initialises it)');
  } finally {
    globalThis.fetch = prev;
  }
});

test('createRepo under an organization posts to /orgs/{org}/repos', async () => {
  const fake = createFakeGitHub({ owner: 'acme', repo: 'notes', exists: false });
  const paths = [];
  const prev = globalThis.fetch;
  globalThis.fetch = (url, opts) => { if (opts?.method === 'POST') paths.push(new URL(url).pathname); return fake.fetch(url, opts); };
  try {
    await clientOn(fake, { owner: 'acme', repo: 'notes' }).createRepo('notes', { org: 'acme' });
    assert.deepEqual(paths, ['/orgs/acme/repos']);
    assert.equal(fake.repoExists(), true);
  } finally {
    globalThis.fetch = prev;
  }
});

test('a token without the scope to create repositories gets a 403 (surfaced, not retried)', async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes', exists: false, canCreate: false });
  const prev = globalThis.fetch;
  globalThis.fetch = fake.fetch;
  try {
    await assert.rejects(() => clientOn(fake).createRepo('snowlog-notes'), (e) => e.status === 403);
    assert.equal(fake.repoExists(), false, 'nothing was created');
  } finally {
    globalThis.fetch = prev;
  }
});

test('listRepos returns the repositories the token can see, as { full_name, private }', async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes', visibleRepos: ['serbenda/snowlog-notes', 'serbenda/diary', 'acme/team-notes'] });
  const prev = globalThis.fetch;
  globalThis.fetch = fake.fetch;
  try {
    const list = await clientOn(fake).listRepos();
    assert.deepEqual(list.map((r) => r.full_name), ['serbenda/snowlog-notes', 'serbenda/diary', 'acme/team-notes']);
    assert.ok(list.every((r) => r.private === true));
  } finally {
    globalThis.fetch = prev;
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
