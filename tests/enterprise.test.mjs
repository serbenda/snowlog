// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// A company's own copy: another GitHub (Enterprise Cloud or Server) and each person's own notes repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { githubHost, configure } from '../scripts/configure-site.mjs';
import { GitHubRepo } from '../public/js/github.js';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
const { CONFIG } = await import('../public/js/config.js');
const Auth = await import('../public/js/auth.js');

test('the three addresses of github.com, GitHub Enterprise Cloud and GitHub Enterprise Server', () => {
  assert.deepEqual(githubHost('https://github.com'), { web: 'https://github.com', api: 'https://api.github.com', graphql: 'https://api.github.com/graphql' });
  assert.deepEqual(githubHost('https://Acme.ghe.com/'), { web: 'https://acme.ghe.com', api: 'https://api.acme.ghe.com', graphql: 'https://api.acme.ghe.com/graphql' });
  assert.deepEqual(githubHost('https://git.acme.example:8443'), { web: 'https://git.acme.example:8443', api: 'https://git.acme.example:8443/api/v3', graphql: 'https://git.acme.example:8443/api/graphql' });
  for (const bad of ['http://git.acme.example', 'https://git.acme.example/org', 'https://u:p@git.acme.example', 'https://x.y.ghe.com', 'not a url']) {
    assert.throws(() => githubHost(bad), undefined, bad);
  }
});

test('configure-site sets config.js and the CSP together, and the result passes the CSP rule', async () => {
  const configJs = readFileSync(new URL('../public/js/config.js', import.meta.url), 'utf8');
  const indexHtml = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const out = configure({ configJs, indexHtml }, { github: 'https://git.acme.example', repo: 'acme/alice-notes' });
  assert.match(out.configJs, /web: 'https:\/\/git\.acme\.example',\n\s*api: 'https:\/\/git\.acme\.example\/api\/v3',\n\s*graphql: 'https:\/\/git\.acme\.example\/api\/graphql'/);
  assert.match(out.configJs, /notesRepo: \{ owner: 'acme', repo: 'alice-notes', branch: 'main' \}/);
  assert.match(out.indexHtml, /connect-src https:\/\/git\.acme\.example;/);
  // Only connect-src changes in the HTML; everything else in the CSP stays as strict.
  assert.equal(out.indexHtml.replace(/connect-src [^;]*;/, ''), indexHtml.replace(/connect-src [^;]*;/, ''));
  const cloud = configure({ configJs, indexHtml }, { github: 'https://acme.ghe.com' });
  assert.match(cloud.indexHtml, /connect-src https:\/\/api\.acme\.ghe\.com;/);
  assert.throws(() => configure({ configJs, indexHtml }, { github: 'https://github.com', repo: 'acme/../x' }));
  assert.throws(() => configure({ configJs, indexHtml }, { github: 'https://github.com', repo: "x' + alert(1) + '/y" }));
  // Run on the files as they are, it changes nothing.
  const same = configure({ configJs, indexHtml }, { github: CONFIG.github.web });
  assert.equal(same.configJs, configJs);
  assert.equal(same.indexHtml, indexHtml);
});

test('the API client talks to the configured GitHub', async () => {
  const urls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    urls.push(url);
    return new Response(JSON.stringify({ object: { sha: 'abc' }, data: {} }), { status: 200 });
  };
  try {
    const host = { api: 'https://git.acme.example/api/v3/', graphql: 'https://git.acme.example/api/graphql' };
    const repo = new GitHubRepo({ owner: 'acme', repo: 'notes', branch: 'main' }, async () => 't', null, host);
    await repo.fetchHead();
    await repo.request('POST', '', { body: { query: '{}' }, graphql: true });
    assert.deepEqual(urls, ['https://git.acme.example/api/v3/repos/acme/notes/git/ref/heads/main', 'https://git.acme.example/api/graphql']);
    urls.length = 0;
    await new GitHubRepo({ owner: 'a', repo: 'b', branch: 'main' }, async () => 't').fetchHead();
    assert.deepEqual(urls, ['https://api.github.com/repos/a/b/git/ref/heads/main']);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('the repository name typed at sign-in', () => {
  assert.deepEqual(Auth.parseRepo(' acme/alice-notes '), { owner: 'acme', repo: 'alice-notes' });
  assert.deepEqual(Auth.parseRepo('https://git.acme.example/acme/notes.git'), { owner: 'acme', repo: 'notes' });
  assert.deepEqual(Auth.parseRepo('acme/my.notes_2'), { owner: 'acme', repo: 'my.notes_2' });
  for (const bad of ['', 'acme', 'acme/', '/notes', 'acme/notes/extra', 'acme/..', '-acme/notes', 'ac me/notes', 'acme/no tes', null]) {
    assert.equal(Auth.parseRepo(bad), null, String(bad));
  }
});

test('another repository: the device forgets what belonged to the previous vault, and remembers the choice', () => {
  store.clear();
  const def = { ...CONFIG.notesRepo };
  assert.deepEqual(Auth.chosenRepo(), def);
  for (const k of ['snowlog.vault', 'snowlog.cred', 'snowlog.epoch', 'snowlog.seq']) store.set(k, '7');
  // The same repository (in other letters): nothing is forgotten.
  Auth.chooseRepo({ owner: def.owner.toUpperCase(), repo: def.repo });
  assert.equal(store.get('snowlog.epoch'), '7');
  const r = Auth.chooseRepo({ owner: 'acme', repo: 'alice-notes' });
  assert.deepEqual(r, { owner: 'acme', repo: 'alice-notes', branch: def.branch });
  for (const k of ['snowlog.vault', 'snowlog.cred', 'snowlog.epoch', 'snowlog.seq']) assert.equal(store.has(k), false, k);
  assert.deepEqual(Auth.chosenRepo(), r);
  // A tampered value is ignored: the configured repository is used.
  store.set('snowlog.repo', 'acme/../../x');
  assert.deepEqual(Auth.chosenRepo(), def);
  // Back to the configured one: nothing extra is remembered.
  store.set('snowlog.repo', 'acme/alice-notes');
  Auth.chooseRepo(def);
  assert.equal(store.has('snowlog.repo'), false);
});

test('the token: GitHub\'s form filled in, its kind, and the reminder', () => {
  const u = new URL(Auth.tokenUrl('acme'));
  assert.equal(`${u.origin}${u.pathname}`, `${CONFIG.github.web}/settings/personal-access-tokens/new`);
  assert.equal(u.searchParams.get('target_name'), 'acme');
  assert.equal(u.searchParams.get('contents'), 'write');
  assert.equal(u.searchParams.get('expires_in'), '366');
  assert.equal(u.searchParams.get('name'), 'Snowlog');
  assert.equal(Auth.tokenKind('github_pat_11AB'), 'fine');
  assert.equal(Auth.tokenKind('ghp_abc'), 'classic');
  const now = Date.UTC(2026, 11, 1);
  const cred = Auth.patCred('  github_pat_x  ', now + 10 * 86400000);
  assert.deepEqual(cred, { type: 'pat', token: 'github_pat_x', expiresAt: now + 10 * 86400000 });
  assert.equal(Auth.daysLeft(cred, now), 10);
  assert.equal(Auth.daysLeft(cred, now + 10 * 86400000 - 1000), 0, 'its last day');
  assert.equal(Auth.daysLeft(cred, now + 11 * 86400000), -1);
  assert.equal(Auth.daysLeft(Auth.patCred('t'), now), null);
  // A token's date only reminds; a session of the old sign-in with GitHub stops when it expires.
  assert.equal(Auth.credExpired(Auth.patCred('t', now - 86400000 * 30), now), false);
  assert.equal(Auth.credExpired({ type: 'oauth', token: 'ghu', expiresAt: now - 1 }, now), true);
  assert.equal(Auth.credExpired({ type: 'oauth', token: 'ghu', expiresAt: now + 1000 }, now), false);
  assert.equal(Auth.credExpired(null, now), true);
});
