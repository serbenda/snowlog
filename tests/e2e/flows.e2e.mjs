// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Main flows in a real (headless) Chrome, against a fake in-memory GitHub.
// They run with `npm run test:e2e` and in the CI. Without Chrome, they are skipped.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, findChrome } from './cdp.mjs';
import { createFakeGitHub } from '../fake-github.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PUBLIC = join(ROOT, 'public');
const chrome = findChrome();
const skip = chrome ? false : 'No Chrome (set CHROME_BIN)';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

let server;
let base;
let browser;

before(async () => {
  if (skip) return;
  server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    const file = join(PUBLIC, path.endsWith('/') ? `${path}index.html` : path);
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://localhost:${server.address().port}/`;
  browser = await launch(chrome);
});

after(async () => {
  await browser?.close();
  server?.close();
});

const PASS = 'a test passphrase';

async function newVault(page) {
  await page.goto(base);
  await page.fill('#pat', 'github_pat_test');
  await page.click('button', 'Continue');
  await page.waitFor('!!document.querySelector("#p1")');
  await page.fill('#p1', PASS);
  await page.fill('#p2', PASS);
  await page.click('button', 'Create encrypted vault');
  await page.waitFor('!!document.querySelector(".recovery-code")', 30000);
  await page.click('#saved');
  await page.click('button', 'Enter Snowlog');
  await page.waitFor('!document.querySelector("#note").hidden');
}

async function unlock(page) {
  await page.waitFor('!!document.querySelector("#pp")');
  await page.fill('#pp', PASS);
  await page.click('button', 'Unlock');
  await page.waitFor('!document.querySelector("#app").hidden && !document.querySelector("#note").hidden', 30000);
}

const realErrors = (page) => page.errors.filter((e) => !/status of 4(09|22)/.test(e));

test('create a vault, write, lock and enter again: nothing in plaintext in the repository', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  await newVault(page);
  await page.press('N', { ctrl: true });
  await page.waitFor('document.activeElement?.id === "title"');
  await page.eval('document.getElementById("title").value = ""');
  await page.type('Secret plan\n');
  await page.waitFor('document.activeElement?.id === "editor"');
  await page.type('- buy a present\ncall mamá');
  assert.equal(await page.eval('document.getElementById("editor").value'), '- buy a present\n- call mamá', 'Enter continues the list');
  await page.press('S', { ctrl: true });
  await page.waitFor('document.getElementById("st-sync").textContent === "Saved"');
  for (const [path, content] of fake.files()) {
    for (const secret of ['Secret plan', 'present', 'mamá']) assert.ok(!path.includes(secret) && !content.includes(secret), `${path} in plaintext`);
  }
  await page.click('.ribbon [data-action=lock]');
  assert.equal(await page.eval('document.title'), 'Snowlog');
  await unlock(page);
  await page.click('.tree-row', 'Secret plan');
  await page.waitFor('document.getElementById("editor").value.includes("call mamá")');
  assert.deepEqual(realErrors(page), []);
  await page.close();
});

// P30: first run against a notes repository that does not exist yet. The 404 must route to a create-or-pick step
// (not the "… cannot be found" dead-end), and creating it must lead to an unlocked vault with nothing in plaintext.
const onSetupStep = 'document.querySelector("#lock-card h1")?.textContent?.includes("Set up your notes repository")';
// The browser logs the deliberate 404 (repo missing) and 409 (empty repo) as resource errors; those are not app bugs.
const realSetupErrors = (page) => page.errors.filter((e) => !/status of (40[0-9]|4(09|22))/.test(e));

test('first run: a missing notes repository is created from the sign-in step, then the vault opens', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes', exists: false });
  const page = await browser.newPage({ intercept: fake.fetch });
  await page.goto(base);
  await page.fill('#pat', 'github_pat_test');
  await page.click('button', 'Continue');
  await page.waitFor(onSetupStep, 30000);
  assert.equal(fake.repoExists(), false, 'the repository does not exist yet');
  // Create → confirm in the modal.
  await page.click('button', 'as a private repository');
  await page.waitFor('document.querySelector(".modal")?.textContent?.includes("Create this repository?")');
  await page.click('.modal button', 'Create the repository');
  // Continues to the normal "Create your vault" screen.
  await page.waitFor('!!document.querySelector("#p1")', 30000);
  assert.ok(fake.repoExists(), 'the private repository was created');
  assert.deepEqual(fake.createdRepos(), ['snowlog-notes']);
  await page.fill('#p1', PASS);
  await page.fill('#p2', PASS);
  await page.click('button', 'Create encrypted vault');
  await page.waitFor('!!document.querySelector(".recovery-code")', 30000);
  await page.click('#saved');
  await page.click('button', 'Enter Snowlog');
  await page.waitFor('!document.querySelector("#note").hidden', 30000);
  // No auto_init README/LICENSE: nothing in plaintext ever reaches the notes repository.
  for (const [path] of fake.files()) assert.ok(!/readme|license/i.test(path), `plaintext ${path}`);
  assert.deepEqual(realSetupErrors(page), []);
  await page.close();
});

test('first run: a token that cannot create repositories is told clearly, without looping', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes', exists: false, canCreate: false });
  const page = await browser.newPage({ intercept: fake.fetch });
  await page.goto(base);
  await page.fill('#pat', 'github_pat_test');
  await page.click('button', 'Continue');
  await page.waitFor(onSetupStep, 30000);
  await page.click('button', 'as a private repository');
  await page.click('.modal button', 'Create the repository');
  await page.waitFor('document.querySelector(".error-text")?.textContent?.includes("cannot create repositories")', 30000);
  assert.ok(await page.eval(onSetupStep), 'still on the create-or-pick step (no loop, no dead-end)');
  assert.equal(fake.repoExists(), false, 'nothing was created');
  await page.close();
});

test('first run: the picker never offers a public repository', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes', exists: false,
    visibleRepos: [{ full_name: 'serbenda/private-notes', private: true }, { full_name: 'serbenda/public-blog', private: false }] });
  const page = await browser.newPage({ intercept: fake.fetch });
  await page.goto(base);
  await page.fill('#pat', 'github_pat_test');
  await page.click('button', 'Continue');
  await page.waitFor(onSetupStep, 30000);
  await page.click('button', 'Choose an existing repository instead');
  await page.waitFor('[...document.querySelectorAll("#lock-card button")].some((b) => b.textContent === "serbenda/private-notes")', 30000);
  // The public repository is excluded from the list, so it cannot be selected or persisted.
  assert.ok(await page.eval('![...document.querySelectorAll("#lock-card button, #lock-card a")].some((b) => b.textContent.includes("public-blog"))'), 'the public repo is not offered');
  assert.equal(await page.eval('localStorage.getItem("snowlog.repo")'), null, 'nothing public was persisted');
  await page.close();
});

test('a public notes repository is refused before any vault read or write', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes', exists: true, privateRepo: false });
  const page = await browser.newPage({ intercept: fake.fetch });
  await page.goto(base);
  await page.fill('#pat', 'github_pat_test');
  await page.click('button', 'Continue');
  await page.waitFor('document.querySelector(".error-text")?.textContent?.includes("private repository")', 30000);
  // The app was never entered and no vault file was written to the public repository.
  assert.ok(await page.eval('document.querySelector("#app").hidden'), 'the app stayed closed');
  assert.ok(!await page.eval('!!document.querySelector("#p1") || !!document.querySelector("#pp")'), 'no create/unlock screen was reached');
  assert.equal(fake.files().size, 0, 'nothing was written to the public repository');
  await page.close();
});

test('a returning device refuses a repository made public since last session (no read, index, write or sync)', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  await newVault(page);
  await page.click('.ribbon [data-action=lock]'); // keep the cached vault; come back as a returning device
  // The repository is made public while we were away.
  fake.setPrivate(false);
  fake.resetCalls();
  await page.goto(base);
  await page.waitFor('!!document.querySelector("#pp")', 30000);
  await page.fill('#pp', PASS);
  await page.click('button', 'Unlock');
  await page.waitFor('document.querySelector(".error-text")?.textContent?.includes("private repository")', 30000);
  const calls = fake.calls();
  assert.equal(calls.read, 0, 'no vault/index read happened');
  assert.equal(calls.write, 0, 'no recovery/sync write happened');
  assert.ok(await page.eval('document.querySelector("#app").hidden'), 'the vault was not opened');
  await page.close();
});

test('a truly-offline returning device opens the cached vault but refuses to sync when the repo is public on reconnect', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  await newVault(page);
  await page.click('.ribbon [data-action=lock]');
  await unlock(page); // one online unlock first, so the encrypted index is cached for the offline open
  await page.click('.ribbon [data-action=lock]');
  // Come back with no connection: the cached vault must still open (offline), without confirming visibility.
  fake.setNetworkDown(true);
  await page.goto(base);
  await page.waitFor('!!document.querySelector("#pp")', 30000);
  await page.fill('#pp', PASS);
  await page.click('button', 'Unlock');
  await page.waitFor('!document.querySelector("#app").hidden && !document.querySelector("#note").hidden', 30000);
  // Back online, but the repository is now public: the guarded sync must refuse to push.
  fake.setNetworkDown(false);
  fake.setPrivate(false);
  fake.resetCalls();
  await page.eval('window.dispatchEvent(new Event("online"))');
  await page.waitFor('[...document.querySelectorAll(".notice")].some((n) => n.textContent.includes("private repository"))', 30000);
  assert.equal(fake.calls().write, 0, 'nothing was pushed to the now-public repository');
  await page.close();
});

// Capture the recovery code during a fresh create, then enter.
async function newVaultWithCode(page) {
  await page.goto(base);
  await page.fill('#pat', 'github_pat_test');
  await page.click('button', 'Continue');
  await page.waitFor('!!document.querySelector("#p1")');
  await page.fill('#p1', PASS);
  await page.fill('#p2', PASS);
  await page.click('button', 'Create encrypted vault');
  await page.waitFor('!!document.querySelector(".recovery-code")', 30000);
  const code = await page.eval('document.querySelector(".recovery-code").textContent.trim()');
  await page.click('#saved');
  await page.click('button', 'Enter Snowlog');
  await page.waitFor('!document.querySelector("#note").hidden');
  return code;
}

test('an offline recovery attempt writes nothing, does not bump the epoch, and leaves the cached vault unlockable', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  const code = await newVaultWithCode(page);
  await page.click('.ribbon [data-action=lock]');
  await unlock(page); // one online unlock caches the encrypted index for the later offline open
  const epochBefore = await page.eval('localStorage.getItem("snowlog.epoch")');
  await page.click('.ribbon [data-action=lock]');
  // Recovery with no connection: the guard reports offline, so no write happens and the epoch must NOT be bumped.
  fake.setNetworkDown(true);
  await page.goto(base);
  await page.waitFor('!!document.querySelector("#pp")', 30000);
  await page.click('button.link-btn', 'I forgot the passphrase');
  await page.fill('#rc', code);
  await page.fill('#n1', 'a different new passphrase');
  await page.fill('#n2', 'a different new passphrase');
  fake.resetCalls();
  await page.click('button', 'Change the passphrase and enter');
  await page.waitFor('document.querySelector(".error-text") && document.querySelector(".error-text").hidden === false', 30000);
  assert.equal(fake.calls().write, 0, 'a failed recovery wrote nothing');
  assert.equal(await page.eval('localStorage.getItem("snowlog.epoch")'), epochBefore, 'the epoch was not bumped by the failed recovery');
  // The unchanged cached vault still opens with the ORIGINAL passphrase — no rolled_back lock-out.
  await page.click('button.link-btn', 'Back');
  await page.waitFor('!!document.querySelector("#pp")');
  await page.fill('#pp', PASS);
  await page.click('button', 'Unlock');
  await page.waitFor('!document.querySelector("#app").hidden && !document.querySelector("#note").hidden', 30000);
  await page.close();
});

test('a recovery refused because the repo is public writes nothing and does not bump the epoch', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  const code = await newVaultWithCode(page);
  const epochBefore = await page.eval('localStorage.getItem("snowlog.epoch")');
  await page.click('.ribbon [data-action=lock]');
  fake.setPrivate(false); // made public while away
  await page.goto(base);
  await page.waitFor('!!document.querySelector("#pp")', 30000);
  await page.click('button.link-btn', 'I forgot the passphrase');
  await page.fill('#rc', code);
  await page.fill('#n1', 'a different new passphrase');
  await page.fill('#n2', 'a different new passphrase');
  fake.resetCalls();
  await page.click('button', 'Change the passphrase and enter');
  await page.waitFor('document.querySelector(".error-text")?.textContent?.includes("private repository")', 30000);
  assert.equal(fake.calls().write, 0, 'a refused recovery wrote nothing');
  assert.equal(await page.eval('localStorage.getItem("snowlog.epoch")'), epochBefore, 'the epoch was not bumped by the refused recovery');
  await page.close();
});

test('recovery whose remote readback fails after the write still leaves the cached vault unlockable (no rolled_back)', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  // Let the recovery commit (ref PATCH) succeed, then make ONLY the post-write readback (GET /git/ref) fail — the
  // old-cache-behind-a-higher-epoch lockout we are guarding against.
  let armed = false; // only start watching once recovery begins (newVault's own commits also PATCH the ref)
  let sawPatch = false;
  const intercept = async (url, opts) => {
    const u = new URL(url);
    if (armed && (opts.method || 'GET') === 'PATCH' && u.pathname.includes('/git/refs/')) { const r = await fake.fetch(url, opts); sawPatch = true; return r; }
    if (armed && sawPatch && (opts.method || 'GET') === 'GET' && u.pathname.endsWith('/git/ref/heads/main')) throw new TypeError('Failed to fetch');
    return fake.fetch(url, opts);
  };
  const page = await browser.newPage({ intercept });
  const code = await newVaultWithCode(page);
  await page.click('.ribbon [data-action=lock]');
  await page.goto(base);
  await page.waitFor('!!document.querySelector("#pp")', 30000);
  await page.click('button.link-btn', 'I forgot the passphrase');
  await page.fill('#rc', code);
  await page.fill('#n1', 'another brand new passphrase');
  await page.fill('#n2', 'another brand new passphrase');
  armed = true; // from here: let the recovery commit through, then fail only the post-write readback (GET /git/ref)
  await page.click('button', 'Change the passphrase and enter');
  // Recovery still succeeds and enters the app: the write landed and the local cache + epoch were set before the
  // (now-failing) readback, which is only reconciliation.
  await page.waitFor('!document.querySelector("#app").hidden && !document.querySelector("#note").hidden', 30000);
  // Lock and unlock with the NEW passphrase: the cached vault opens — no rolled_back lock-out.
  armed = false;
  await page.click('.ribbon [data-action=lock]');
  await page.waitFor('!!document.querySelector("#pp")');
  await page.fill('#pp', 'another brand new passphrase');
  await page.click('button', 'Unlock');
  await page.waitFor('!document.querySelector("#app").hidden && !document.querySelector("#note").hidden', 30000);
  await page.close();
});

test('a failed recovery leaves no live vault: a reconnect loads no index or outbox and pushes nothing', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  const code = await newVaultWithCode(page);
  await page.click('.ribbon [data-action=lock]');
  fake.setPrivate(false); // recovery will be refused (public) — a failure before any state is published
  await page.goto(base);
  await page.waitFor('!!document.querySelector("#pp")', 30000);
  await page.click('button.link-btn', 'I forgot the passphrase');
  await page.fill('#rc', code);
  await page.fill('#n1', 'yet another passphrase');
  await page.fill('#n2', 'yet another passphrase');
  await page.click('button', 'Change the passphrase and enter');
  await page.waitFor('document.querySelector(".error-text")?.textContent?.includes("private repository")', 30000);
  // No decrypted vault was published: a reconnect must not load an index/outbox or push anything behind the screen.
  fake.resetCalls();
  await page.eval('window.dispatchEvent(new Event("online"))');
  await page.eval('new Promise((r) => setTimeout(r, 500))');
  const calls = fake.calls();
  assert.equal(calls.read, 0, 'no index/outbox read happened on reconnect');
  assert.equal(calls.write, 0, 'nothing was pushed on reconnect');
  assert.ok(await page.eval('document.querySelector("#app").hidden'), 'the app was never entered');
  await page.close();
});

test('safe reading: a note\'s HTML does not run and the CSP does not complain', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  await newVault(page);
  await page.press('N', { ctrl: true });
  await page.press('Enter');
  await page.type('<img src=x onerror="window.__pwned=1"> [x](javascript:window.__pwned=2) **bold** [[Welcome]]');
  await page.press('E', { ctrl: true });
  await page.waitFor('!!document.querySelector("#reading strong")');
  assert.equal(await page.eval('window.__pwned || 0'), 0);
  assert.equal(await page.eval('document.querySelectorAll("#reading img").length'), 0);
  assert.ok(await page.eval('!!document.querySelector("#reading a.internal-link")'));
  assert.deepEqual(realErrors(page), []);
  await page.close();
});

test('examples, queries, search and renaming with links', { skip, timeout: 180000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  await newVault(page);
  await page.click('.view-actions [data-action=note-menu]');
  await page.click('.menu-item', 'Load examples');
  await page.click('.modal button', 'Load');
  await page.waitFor('document.getElementById("title").value === "How to use this example"', 60000);
  // Search across all notes
  await page.press('F', { ctrl: true, shift: true });
  await page.type('favorites');
  await page.waitFor('/\\d+ note/.test(document.querySelector("#search-results .search-count")?.textContent || "")', 30000);
  assert.ok(await page.eval('document.querySelectorAll("#search-results mark").length > 0'));
  // Renaming a story rewrites the links that point to it
  await page.click('.left-tab[data-tab=files]');
  await page.eval(`${page.sel('.tree-row.is-note', 'US-02')}.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 100, clientY: 100 }))`);
  await page.click('.menu-item', 'Rename');
  await page.fill('#mp', 'US-02 Favorites');
  await page.press('Enter');
  await page.waitFor('[...document.querySelectorAll(".notice")].some((n) => n.textContent.includes("Links updated"))', 30000);
  await page.click('.tree-row.is-note', 'Sprint 1 planning');
  await page.waitFor('document.getElementById("editor").value.includes("[[US-02 Favorites]]") || document.getElementById("reading").textContent.includes("US-02 Favorites")', 15000);
  assert.deepEqual(realErrors(page), []);
  await page.close();
});

test('portable version: works from disk and without any connection', { skip, timeout: 120000 }, async () => {
  execFileSync(process.execPath, [join(ROOT, 'scripts/build-portable.mjs')], { stdio: 'ignore' });
  const file = join(ROOT, 'dist/snowlog-portable.html');
  assert.ok(existsSync(file));
  // An in-memory folder instead of the system folder picker.
  const memfs = `(() => {
    class F { constructor(n){ this.kind='file'; this.name=n; this.data=new Uint8Array(); this.mtime=Date.now(); }
      async getFile(){ const d=this.data, m=this.mtime; return { size:d.length, lastModified:m, text: async()=>new TextDecoder().decode(d), arrayBuffer: async()=>d.slice().buffer }; }
      async createWritable(){ const ch=[]; return { write: async(x)=>{ ch.push(typeof x==='string'? new TextEncoder().encode(x): new Uint8Array(x)); }, close: async()=>{ const o=new Uint8Array(ch.reduce((a,c)=>a+c.length,0)); let p=0; for(const c of ch){o.set(c,p);p+=c.length;} this.data=o; this.mtime=Date.now(); } }; } }
    class D { constructor(n){ this.kind='directory'; this.name=n; this.c=new Map(); }
      async *entries(){ yield* [...this.c.entries()]; }
      async getDirectoryHandle(n,{create=false}={}){ const h=this.c.get(n); if(h&&h.kind==='directory') return h; if(h||!create){ throw Object.assign(new Error('nf'),{name:'NotFoundError'}); } const d=new D(n); this.c.set(n,d); return d; }
      async getFileHandle(n,{create=false}={}){ const h=this.c.get(n); if(h&&h.kind==='file') return h; if(h||!create){ throw Object.assign(new Error('nf'),{name:'NotFoundError'}); } const f=new F(n); this.c.set(n,f); return f; }
      async removeEntry(n){ this.c.delete(n); } async requestPermission(){ return 'granted'; } }
    const root = new D('Notes'); window.__root = root; window.showDirectoryPicker = async () => root;
  })();`;
  const page = await browser.newPage({ initScript: memfs, offline: true });
  await page.goto(`file://${file}`);
  await page.click('button', 'Open a folder');
  await page.waitFor('!document.querySelector("#app").hidden');
  await page.press('N', { ctrl: true });
  await page.press('Enter');
  await page.type('written offline');
  await page.press('S', { ctrl: true });
  await page.waitFor('window.__root.c.has("Untitled.md")');
  assert.equal(await page.eval('new TextDecoder().decode(window.__root.c.get("Untitled.md").data)'), 'written offline');
  assert.deepEqual(page.requests.filter((u) => !u.startsWith('file:') && !u.startsWith('data:')), [], 'no network requests');
  assert.deepEqual(realErrors(page), []);
  await page.close();
});

test('rotating the key on one device: the other asks for the passphrase and does not lose what it was writing', { skip, timeout: 180000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const a = await browser.newPage({ intercept: fake.fetch });
  await newVault(a);
  await a.press('N', { ctrl: true });
  await a.waitFor('document.activeElement?.id === "title"');
  await a.eval('document.getElementById("title").value = ""');
  await a.type('Shared\n');
  await a.fill('#editor', 'line one\nline two\nline three');
  await a.press('S', { ctrl: true });
  await a.waitFor('document.getElementById("st-sync").textContent === "Saved"');

  // A second device with the note open.
  const b = await browser.newPage({ intercept: fake.fetch });
  await b.goto(base);
  await b.fill('#pat', 'github_pat_test');
  await b.click('button', 'Continue');
  await unlock(b);
  await b.click('.tree-row', 'Shared');
  await b.waitFor('document.getElementById("editor").value.includes("line two")');

  // A rotates the key.
  const before = new Map(fake.files());
  await a.click('.view-actions [data-action=note-menu]');
  await a.click('.menu-item', 'Passphrase and recovery');
  await a.click('.modal button', 'Change the encryption key');
  await a.fill('#rk0', PASS);
  await a.click('.modal button', 'Re-encrypt everything');
  await a.waitFor('!!document.querySelector(".modal .recovery-code")', 60000);
  await a.click('#saved2');
  await a.click('.modal button', 'Done');
  for (const [path, content] of fake.files()) if (/^n\//.test(path)) assert.notEqual(content, before.get(path));

  // B, which knows nothing, keeps writing and saves: it locks, asking for the passphrase…
  await b.fill('#editor', 'line one\nline two\nline three\nwritten on B');
  await b.press('S', { ctrl: true });
  await b.waitFor('!!document.querySelector("#pp") && document.querySelector(".lock-card").textContent.includes("encryption key was changed")', 30000);
  // …and on entering again, what it wrote is uploaded (with the new key).
  await unlock(b);
  await b.waitFor('[...document.querySelectorAll(".notice")].some((n) => n.textContent.includes("Back online") || n.textContent.includes("uploaded"))', 30000);
  await b.click('.tree-row', 'Shared');
  await b.waitFor('document.getElementById("editor").value.includes("written on B")', 15000);
  // A sees it too, and the history from before the rotation is still readable.
  await a.click('.ribbon [data-action=lock]');
  await unlock(a);
  await a.click('.tree-row', 'Shared');
  await a.waitFor('document.getElementById("editor").value.includes("written on B")', 15000);
  assert.deepEqual(realErrors(a), []);
  assert.deepEqual(realErrors(b).filter((e) => !e.includes('OperationError')), []);
  await a.close();
  await b.close();
});

test('renewing the recovery code visibly re-encrypts the vault', { skip, timeout: 180000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  await page.goto(base);
  await page.fill('#pat', 'github_pat_test');
  await page.click('button', 'Continue');
  await page.waitFor('!!document.querySelector("#p1")');
  await page.fill('#p1', PASS);
  await page.fill('#p2', PASS);
  await page.click('button', 'Create encrypted vault');
  await page.waitFor('!!document.querySelector(".recovery-code")', 30000);
  const oldCode = await page.eval('document.querySelector(".recovery-code").textContent.trim()');
  await page.click('#saved');
  await page.click('button', 'Enter Snowlog');
  await page.waitFor('!document.querySelector("#note").hidden');
  const before = new Map(fake.files());

  await page.click('.view-actions [data-action=note-menu]');
  await page.click('.menu-item', 'Passphrase and recovery');
  await page.click('.modal button', 'Generate a new recovery code');
  await page.waitFor('/Everything is encrypted again with a new key/.test(document.querySelector(".modal")?.textContent || "")');
  await page.fill('#sr0', PASS);
  await page.click('.modal button', 'Generate code');
  await page.waitFor('!!document.querySelector(".modal .recovery-code")', 60000);
  const renewed = await page.eval('document.querySelector(".modal .recovery-code").textContent.trim()');
  assert.notEqual(renewed, oldCode);
  for (const [path, content] of fake.files()) if (/^n\//.test(path)) assert.notEqual(content, before.get(path), path);
  await page.click('#saved2');
  await page.click('.modal button', 'Done');
  await page.waitFor('[...document.querySelectorAll(".notice")].some((n) => /Key changed/.test(n.textContent))');
  assert.deepEqual(realErrors(page), []);
  await page.close();
});

// A second device: signed in with a personal token, on the unlock screen.
async function otherDevice(fake) {
  const b = await browser.newPage({ intercept: fake.fetch });
  await b.goto(base);
  await b.fill('#pat', 'github_pat_test');
  await b.click('button', 'Continue');
  await b.waitFor('!!document.querySelector("#pp")');
  return b;
}

test('forgot the passphrase: the recovery code sets a new one, on another device', { skip, timeout: 180000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const a = await browser.newPage({ intercept: fake.fetch });
  await a.goto(base);
  await a.fill('#pat', 'github_pat_test');
  await a.click('button', 'Continue');
  await a.waitFor('!!document.querySelector("#p1")');
  await a.fill('#p1', PASS);
  await a.fill('#p2', PASS);
  await a.click('button', 'Create encrypted vault');
  await a.waitFor('!!document.querySelector(".recovery-code")', 30000);
  const code = await a.eval('document.querySelector(".recovery-code").textContent.trim()');
  await a.click('#saved');
  await a.click('button', 'Enter Snowlog');
  await a.waitFor('!document.querySelector("#note").hidden');

  const b = await otherDevice(fake);
  await b.click('button.link-btn', 'I forgot the passphrase');
  await b.fill('#rc', code);
  await b.fill('#n1', 'a brand new passphrase');
  await b.fill('#n2', 'a brand new passphrase');
  await b.click('button', 'Change the passphrase and enter');
  await b.waitFor('!document.querySelector("#app").hidden && !document.querySelector("#note").hidden', 60000);
  // The new passphrase is the one in the repository: on the first device the old one no longer opens it.
  await a.click('.ribbon [data-action=lock]');
  await a.waitFor('!!document.querySelector("#pp")');
  await a.fill('#pp', PASS);
  await a.click('button', 'Unlock');
  await a.waitFor('document.querySelector(".lock-card").textContent.includes("passphrase was changed on another device")', 60000);
  await a.fill('#pp', 'a brand new passphrase');
  await a.click('button', 'Unlock');
  await a.waitFor('!document.querySelector("#app").hidden', 60000);
  assert.deepEqual(realErrors(a), []);
  assert.deepEqual(realErrors(b), []);
  await a.close();
  await b.close();
});

test('a vault.json from before a key rotation, put back in the repository, is refused', { skip, timeout: 180000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const a = await browser.newPage({ intercept: fake.fetch });
  await newVault(a);
  const old = fake.files().get('.snowlog/vault.json');
  await a.click('.view-actions [data-action=note-menu]');
  await a.click('.menu-item', 'Passphrase and recovery');
  await a.click('.modal button', 'Change the encryption key');
  await a.fill('#rk0', PASS);
  await a.click('.modal button', 'Re-encrypt everything');
  await a.waitFor('!!document.querySelector(".modal .recovery-code")', 60000);
  await a.click('#saved2');
  await a.click('.modal button', 'Done');
  const rotated = fake.files().get('.snowlog/vault.json');
  // Someone with write access to the repository puts the old one back (it opens with the same passphrase).
  fake.externalWrite('.snowlog/vault.json', old);
  await a.click('.ribbon [data-action=lock]');
  await unlock(a);
  await a.waitFor('[...document.querySelectorAll(".notice")].some((n) => n.textContent.includes("older than the one this device last opened"))', 30000);
  // The notes still open with the key this device trusts, and its copy of vault.json is still the rotated one.
  await a.click('.tree-row', 'Welcome');
  await a.waitFor('document.getElementById("editor").value.length > 0 || document.getElementById("reading").textContent.length > 0', 15000);
  assert.equal(await a.eval('localStorage.getItem("snowlog.vault")'), JSON.stringify(JSON.parse(rotated)));
  assert.deepEqual(realErrors(a).filter((e) => !e.includes('OperationError')), []);
  await a.close();
});

test('a vault with 2,000 notes opens and the switcher finds a note quickly', { skip, timeout: 240000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  // Made in Node with the app's own code, through the same fake GitHub.
  const prev = globalThis.fetch;
  globalThis.fetch = fake.fetch;
  const C = await import('../../public/js/crypto.js');
  const { GitHubRepo } = await import('../../public/js/github.js');
  const { Vault } = await import('../../public/js/vault.js');
  const repo = new GitHubRepo({ owner: 'serbenda', repo: 'snowlog-notes', branch: 'main' }, async () => 'token');
  const { vault } = await Vault.create(repo, PASS, C.KDF_LIMITS.min);
  await vault.importNotes(Array.from({ length: 2000 }, (_, i) => ({ path: `Area ${i % 40}/Note ${i}`, text: `# Note ${i}\n[[Note ${(i + 1) % 2000}]] #t${i % 30}\n- [ ] task ${i}` })), { batchSize: 500 });
  globalThis.fetch = prev;

  const b = await otherDevice(fake);
  const t0 = Date.now();
  await b.fill('#pp', PASS);
  await b.click('button', 'Unlock');
  await b.waitFor('!document.querySelector("#app").hidden && document.querySelectorAll(".tree-row").length > 10', 120000);
  const open = Date.now() - t0;
  await b.click('.ribbon [data-action=switcher]');
  // The switcher's field is filled directly once it is there (on a CI machine the page may not get the focus).
  await b.waitFor('!!document.querySelector("#modal-root input")', 15000);
  const t1 = Date.now();
  await b.fill('#modal-root input', 'Note 1999');
  await b.waitFor('[...document.querySelectorAll(".switcher-list *")].some((n) => n.textContent.includes("Note 1999"))', 30000);
  const find = Date.now() - t1;
  console.log(`2,000 notes: unlocked and shown in ${open} ms; switcher found one in ${find} ms`);
  assert.ok(open < 60000, `open: ${open} ms`);
  assert.ok(find < 5000, `switcher: ${find} ms`);
  assert.deepEqual(realErrors(b), []);
  await b.close();
});

test('help: "?" or the palette open a short guide and every shortcut; not while typing', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  await newVault(page);
  // In the editor, "?" is just a character.
  await page.eval('document.getElementById("editor").focus()');
  await page.type('?');
  assert.equal(await page.eval('document.querySelector(".help-modal")'), null);
  // Outside a field, it opens the help.
  await page.eval('document.activeElement.blur(); document.body.focus()');
  await page.press('?', { shift: true });
  await page.waitFor('!!document.querySelector(".help-modal")');
  assert.ok(await page.eval('document.querySelectorAll(".help-modal tbody tr").length') >= 15);
  assert.equal(await page.eval('document.querySelector(".help-modal").getAttribute("role")'), 'dialog');
  await page.press('Escape');
  await page.waitFor('!document.querySelector(".help-modal")');
  // From the palette.
  await page.press('P', { ctrl: true });
  await page.type('help');
  await page.press('Enter');
  await page.waitFor('!!document.querySelector(".help-modal")');
  assert.deepEqual(realErrors(page), []);
  await page.close();
});

test('quick capture lands in the inbox; a note suggests linking the titles it mentions', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  await newVault(page);
  // Ctrl+Shift+Space, from anywhere.
  await page.eval('document.activeElement.blur(); document.body.focus()');
  await page.press('Space', { ctrl: true, shift: true });
  await page.waitFor('!!document.querySelector(".modal.capture, #modal-root .capture-text")');
  await page.fill('#cap-text', 'Kitchen renovation plan\nTiles and paint');
  await page.eval('document.querySelector("#modal-root form").requestSubmit()');
  await page.waitFor('[...document.querySelectorAll(".notice")].some((n) => n.textContent.includes("Inbox"))', 30000);
  assert.equal(await page.eval('document.getElementById("modal-root").childElementCount'), 0);
  // The ribbon's button opens it too; Esc closes it without saving.
  await page.click('.ribbon [data-action=capture]');
  await page.waitFor('!!document.querySelector("#cap-text")');
  await page.press('Escape');
  // Writing its title in another note offers a link to it.
  await page.eval('const e = document.getElementById("editor"); e.focus(); e.setSelectionRange(e.value.length, e.value.length)');
  await page.type('\nNext week: the kitchen renovation plan.');
  await page.press('S', { ctrl: true });
  await page.waitFor('[...document.querySelectorAll("#suggested .outline-item")].some((b) => b.textContent === "Kitchen renovation plan")', 30000);
  await page.click('#suggested .btn', 'Add link');
  await page.waitFor('document.getElementById("editor").value.includes("[[Kitchen renovation plan|kitchen renovation plan]]")', 15000);
  await page.waitFor('![...document.querySelectorAll("#suggested .outline-item")].some((b) => b.textContent === "Kitchen renovation plan")', 15000);
  assert.deepEqual(realErrors(page), []);
  await page.close();
});

// The interface in each language: nothing of it is left in English (the notes are the user's, not the interface's).
for (const [lang, unlockWord] of [['es', 'Desbloquear'], ['fr', 'Déverrouiller'], ['pt', 'Desbloquear'], ['de', 'Entsperren'], ['it', 'Sblocca'], ['zh', '解锁'], ['ja', 'ロック解除']]) {
  test(`the interface in ${lang}: unlock, the app, the palette, settings and help, with no English left`, { skip, timeout: 180000 }, async () => {
    const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
    const page = await browser.newPage({ intercept: fake.fetch });
    await newVault(page);
    await page.eval(`localStorage.setItem('snowlog.lang', '${lang}')`);
    await page.goto(base);
    await page.waitFor('!!document.querySelector("#pp")');
    assert.equal(await page.eval('document.documentElement.lang'), lang);
    assert.ok(await page.eval(`document.querySelector('.lock-card').textContent.includes(${JSON.stringify(unlockWord)})`), 'the unlock screen');
    await page.fill('#pp', PASS);
    await page.eval('document.querySelector(".lock-card form").requestSubmit()');
    await page.waitFor('!document.querySelector("#app").hidden && !document.querySelector("#note").hidden', 60000);
    // Words that only English has (case-sensitive, whole words), in the interface's own text.
    // (Whole words only: "Notes" and "Note" are words in French too.)
    // Loanwords a language really uses (German and Italian write "Backup") don't count as English there.
    const LOANS = { de: ['Backup'], it: ['Backup'] };
    const WORDS = 'the|and|with|Search|Settings|Open|Save|Delete|Unlock|Folder|Backup|Help|Today|Close|Cancel|Rename|Graph|reminder|every|Switch|Untitled|Lock|Sign out|Forget|has a note|January|February|March|April|June|July|August|September|October|November|December|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday'.split('|').filter((w) => !(LOANS[lang] || []).includes(w));
    const ENGLISH = new RegExp(`(?<![\\p{L}·'])(${WORDS.join('|')})(?![\\p{L}·'])`, 'u');
    const scan = () => page.eval(`[...document.querySelectorAll('button, label, h1, h2, h3, caption, th, td, li, p, option, small, [aria-label], [title], [placeholder]')]
      .filter((n) => !n.closest('#editor, #reading, .tree, .switcher-item .switcher-path, .breadcrumb, .bookmarks, #title, datalist, .search-results') && n.offsetParent !== null)
      .flatMap((n) => [n.getAttribute('aria-label'), n.getAttribute('title'), n.getAttribute('placeholder'), n.children.length ? '' : n.textContent])
      .map((x) => (x || '').trim()).filter((x) => ${ENGLISH}.test(x))`);
    const found = new Set(await scan());
    for (const [action, then] of [['palette', null], ['settings', null], ['switcher', null]]) {
      await page.click(`.ribbon [data-action=${action}]`);
      await page.waitFor('!!document.querySelector("#modal-root").childElementCount');
      for (const x of await scan()) found.add(`${action}: ${x}`);
      await page.press('Escape');
      void then;
    }
    await page.eval('document.activeElement.blur(); document.body.focus()');
    await page.press('?', { shift: true });
    await page.waitFor('!!document.querySelector(".help-modal")');
    for (const x of await scan()) found.add(`help: ${x}`);
    await page.press('Escape');
    // The calendar's month in the language, and a new note's default name.
    const month = new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
    assert.equal(await page.eval('document.querySelector(".cal-title")?.textContent'), month, 'the calendar\'s month');
    // The tree's "New note (Ctrl+N)" button, whatever its label says in this language.
    await page.eval('[...document.querySelectorAll("button[aria-label]")].find((b) => /\\((Ctrl|Strg)\\+N\\)$/.test(b.getAttribute("aria-label"))).click()');
    await page.waitFor('document.title.split(" · ")[0] !== document.querySelector(".tree-row[data-note]")?.textContent.trim() || document.querySelectorAll(".tree-row[data-note]").length > 1');
    const untitled = await page.eval('document.getElementById("title").value');
    assert.ok(!/Untitled/.test(untitled), `a new note's name: ${untitled}`);
    assert.deepEqual([...found], [], `still in English: ${[...found].join(' | ')}`);
    assert.deepEqual(realErrors(page), []);
    await page.close();
  });
}

test('the editor highlights Markdown from nodes: HTML typed in a note stays text', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  await newVault(page);
  await page.press('N', { ctrl: true });
  await page.waitFor('document.activeElement?.id === "title"');
  await page.eval('document.getElementById("title").value = ""');
  await page.type('Highlight\n');
  await page.waitFor('document.activeElement?.id === "editor"');
  await page.type('# Title\n<b onclick="x">not bold</b> **bold** & ==mark==');
  await page.waitFor('!!document.querySelector("#editor-hl .hl-strong")');
  assert.equal(await page.eval('document.querySelectorAll("#editor-hl b").length'), 0, 'no <b> element');
  const shown = await page.eval('document.getElementById("editor-hl").textContent');
  assert.ok(shown.includes('<b onclick="x">not bold</b>'), `the tag is shown as text: ${JSON.stringify(shown)}`);
  assert.ok(await page.eval('!!document.querySelector("#editor-hl .hl-heading .hl-mark")'));
  assert.ok(await page.eval('document.getElementById("editor-hl").textContent.includes("& ")'));
  assert.deepEqual(realErrors(page), []);
  await page.close();
});

test('typing in a large note repaints only the edited lines, not the whole document', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  await newVault(page);
  await page.press('N', { ctrl: true });
  await page.waitFor('document.activeElement?.id === "title"');
  await page.eval('document.getElementById("title").value = ""');
  await page.type('Big note\n');
  await page.waitFor('document.activeElement?.id === "editor"');
  // A note of 1,000 lines (well under the plain-text threshold, so it is still fully highlighted).
  const LINES = 1000;
  await page.eval(`(() => { const ed = document.getElementById('editor'); ed.focus(); ed.value = Array.from({ length: ${LINES} }, (_, i) => '# Heading ' + i + ' with **bold** [[Link]] #tag').join('\\n'); ed.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await page.waitFor(`document.querySelectorAll('#editor-hl .hl-line').length === ${LINES}`);
  // The highlight really is applied (not the plain-text fallback): headings and links are coloured.
  assert.ok(await page.eval('!!document.querySelector("#editor-hl .hl-line .hl-heading .hl-mark")'), 'headings highlighted');
  assert.ok(await page.eval('!!document.querySelector("#editor-hl .hl-line .hl-link")'), 'links highlighted');
  // Put the caret in the middle of a line in the middle of the note and watch the highlight layer.
  const caret = await page.eval(`(() => {
    const ed = document.getElementById('editor');
    ed.focus();
    const pos = ed.value.indexOf('Heading 500') + 8;
    ed.setSelectionRange(pos, pos);
    window.__view = document.getElementById('view');
    window.__view.scrollTop = window.__view.scrollHeight / 2;
    window.__scroll = window.__view.scrollTop;
    window.__added = 0;
    window.__obs = new MutationObserver((muts) => { for (const m of muts) window.__added += m.addedNodes.length; });
    window.__obs.observe(document.getElementById('editor-hl'), { childList: true, subtree: true });
    return pos;
  })()`);
  await page.type('X');
  // Let the repaint's requestAnimationFrame run.
  await page.waitFor('window.__added > 0');
  const added = await page.eval('(() => { window.__obs.disconnect(); return window.__added; })()');
  assert.ok(added <= 10, `only a few line nodes are rebuilt, not all ${LINES} (added ${added})`);
  // The caret advanced by the one character typed, and the scroll did not jump.
  assert.equal(await page.eval('document.getElementById("editor").selectionStart'), caret + 1, 'caret preserved');
  assert.ok(await page.eval('document.getElementById("editor").value.includes("Heading X500")'), 'the character landed at the caret');
  // The repaint runs on a layer behind the text and must not move the view (a one-character edit
  // may nudge the scroll a little to keep the caret in sight, but it must not jump).
  assert.ok(Math.abs(await page.eval('window.__view.scrollTop') - await page.eval('window.__scroll')) < 40, 'scroll preserved');
  // Past the threshold the note degrades to plain text: still shown, no colouring, and typing works.
  await page.eval(`(() => { const ed = document.getElementById('editor'); ed.focus(); ed.value = 'x'.repeat(120000); ed.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await page.waitFor('document.querySelectorAll("#editor-hl .hl-line").length === 1');
  assert.equal(await page.eval('document.querySelectorAll("#editor-hl .hl-heading, #editor-hl .hl-link, #editor-hl .hl-tag").length'), 0, 'no colouring for a very large note');
  assert.ok(await page.eval('document.getElementById("editor-hl").textContent.length >= 120000'), 'the text is still shown in full');
  assert.deepEqual(realErrors(page), []);
  await page.close();
});

test('the text box re-measures correctly for replacements, IME commits and undo, not just insertions', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  await newVault(page);
  await page.press('N', { ctrl: true });
  await page.waitFor('document.activeElement?.id === "title"');
  await page.eval('document.getElementById("title").value = ""');
  await page.type('Resize\n');
  await page.waitFor('document.activeElement?.id === "editor"');
  // Each scenario starts from a tall multi-line note and applies one edit, then compares the height
  // autosize left against a fresh full re-measure. A net-longer edit (a long single line replacing
  // many short ones) needs LESS height, so the insertion-only fast path must not be taken for it.
  const results = await page.eval(`(() => {
    const ed = document.getElementById('editor');
    const tall = Array.from({ length: 40 }, (_, i) => 'line ' + i).join('\\n');
    const longOneLine = 'z'.repeat(400);
    const out = {};
    const measure = () => { const keep = ed.style.height; ed.style.height = 'auto'; const c = Math.max(ed.scrollHeight, 200); ed.style.height = keep; return { left: parseFloat(ed.style.height), correct: c }; };
    const baseline = () => { ed.focus(); ed.value = tall; ed.style.height = 'auto'; ed.style.height = Math.max(ed.scrollHeight, 200) + 'px'; };
    const edit = (inputType, selStart, selEnd, value, isComposing) => {
      ed.focus(); ed.setSelectionRange(selStart, selEnd);
      ed.dispatchEvent(new InputEvent('beforeinput', { inputType, isComposing: !!isComposing, bubbles: true, cancelable: true }));
      ed.value = value;
      ed.dispatchEvent(new InputEvent('input', { inputType, isComposing: !!isComposing, bubbles: true }));
    };
    baseline(); edit('insertText', tall.length, tall.length, tall + 'Z', false); out.insertion = measure();
    baseline(); edit('insertText', 0, tall.length, longOneLine, false); out.replacement = measure();
    baseline(); edit('insertFromComposition', 0, tall.length, longOneLine, true); out.imeCommit = measure();
    baseline(); edit('historyUndo', 0, tall.length, longOneLine, false); out.undo = measure();
    return out;
  })()`);
  for (const [name, r] of Object.entries(results)) {
    assert.ok(Math.abs(r.left - r.correct) <= 2, `${name}: text box left at ${r.left}px, should be ${r.correct}px`);
  }

  // A plain mid-line SPACE can REDUCE the wrapped height without removing anything (a too-wide word
  // splits so its halves pack beside neighbours). A collapsed insertText must still re-measure, not
  // assume monotonic growth. Monospace + a `ch` width make the wrap deterministic across platforms.
  const space = await page.eval(`(() => {
    const ed = document.getElementById('editor');
    ed.style.fontFamily = 'monospace';
    ed.style.minHeight = '0px';
    ed.style.width = '10ch';
    const pad = Array.from({ length: 12 }, (_, i) => 'p' + i).join('\\n');
    const value = pad + '\\naa WWWWWWWW bb';        // the last line wraps to 3 visual lines at 10ch
    ed.focus();
    ed.value = value;
    ed.style.height = 'auto'; ed.style.height = Math.max(ed.scrollHeight, 200) + 'px';
    const before = parseFloat(ed.style.height);
    const at = value.indexOf('WWWWWWWW') + 4;         // split the wide word: "WWWW WWWW" -> 2 lines
    const next = value.slice(0, at) + ' ' + value.slice(at);
    ed.setSelectionRange(at, at);
    ed.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', isComposing: false, bubbles: true, cancelable: true }));
    ed.value = next;
    ed.dispatchEvent(new InputEvent('input', { inputType: 'insertText', isComposing: false, bubbles: true }));
    const keep = ed.style.height; ed.style.height = 'auto'; const correct = Math.max(ed.scrollHeight, 200); ed.style.height = keep;
    const left = parseFloat(ed.style.height);
    ed.style.fontFamily = ''; ed.style.minHeight = ''; ed.style.width = ''; ed.style.height = 'auto';
    return { before, left, correct };
  })()`);
  assert.ok(space.correct < space.before, `the mid-line space reduced the wrapped height: ${space.before} -> ${space.correct}`);
  assert.ok(Math.abs(space.left - space.correct) <= 2, `mid-line space: text box left at ${space.left}px, should be ${space.correct}px`);

  assert.deepEqual(realErrors(page), []);
  await page.close();
});

test('another notes repository, typed at sign-in, is used and remembered', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'acme', repo: 'alice-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  try {
    await page.goto(base);
    await page.waitFor('document.getElementById("notes-repo")?.value === "serbenda/snowlog-notes"');
      await page.fill('#notes-repo', 'acme');
    await page.fill('#pat', 'github_pat_test');
    await page.click('button', 'Continue');
    await page.waitFor('/owner\\/name/.test(document.querySelector(".error-text")?.textContent || "")');
    await page.fill('#notes-repo', 'https://github.com/acme/alice-notes');
    await page.fill('#pat', 'github_pat_test');
    await page.click('button', 'Continue');
    await page.waitFor('!!document.querySelector("#p1")');
    await page.fill('#p1', PASS);
    await page.fill('#p2', PASS);
    await page.click('button', 'Create encrypted vault');
    await page.waitFor('!!document.querySelector(".recovery-code")', 30000);
    await page.click('#saved');
    await page.click('button', 'Enter Snowlog');
    await page.waitFor('!document.querySelector("#note").hidden');
    assert.ok(fake.files().has('.snowlog/vault.json'), 'the vault is in acme/alice-notes');
    await page.goto(base);
    await unlock(page);
    assert.deepEqual(realErrors(page), []);
  } finally {
    await page.eval('localStorage.clear()').catch(() => {});
    await page.close();
  }
});

test('portable file for GitHub: from disk, a personal token opens the encrypted vault; it only talks to the GitHub API', { skip, timeout: 120000 }, async () => {
  execFileSync(process.execPath, [join(ROOT, 'scripts/build-portable.mjs'), '--github'], { stdio: 'ignore' });
  const file = join(ROOT, 'dist/snowlog-portable-github.html');
  const fake = createFakeGitHub({ owner: 'acme', repo: 'work-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  try {
    await page.goto(`file://${file}`);
    // Tokens only: no "Sign in with GitHub" (GitHub can't send anyone back to a file on disk).
    await page.waitFor('!!document.querySelector("#pat") && !document.querySelector("#pat").closest("form").hidden');
    assert.equal(await page.eval('[...document.querySelectorAll("button")].some((b) => b.textContent === "Sign in with GitHub")'), false);
    await page.fill('#notes-repo', 'acme/work-notes');
    await page.fill('#pat', 'github_pat_test');
    await page.click('button', 'Continue');
    await page.waitFor('!!document.querySelector("#p1")');
    await page.fill('#p1', PASS);
    await page.fill('#p2', PASS);
    await page.click('button', 'Create encrypted vault');
    await page.waitFor('!!document.querySelector(".recovery-code")', 30000);
    await page.click('#saved');
    await page.click('button', 'Enter Snowlog');
    await page.waitFor('!document.querySelector("#note").hidden');
    await page.press('N', { ctrl: true });
    await page.press('Enter');
    await page.type('meeting at work');
    await page.press('S', { ctrl: true });
    await page.waitFor('document.getElementById("st-sync").textContent === "Saved"');
    assert.ok(fake.files().has('.snowlog/vault.json'));
    for (const [path, content] of fake.files()) assert.ok(!path.includes('meeting') && !content.includes('meeting at work'), `${path} in plaintext`);
    // Opened again from disk, it asks for the passphrase and reads the note back.
    await page.goto(`file://${file}`);
    await unlock(page);
    assert.deepEqual(page.requests.filter((u) => !/^(file|data|blob):/.test(u) && !u.startsWith('https://api.github.com/')), [], 'only the GitHub API');
    assert.deepEqual(realErrors(page), []);
  } finally {
    await page.eval('localStorage.clear()').catch(() => {});
    await page.close();
  }
});

test('settings: what assistants can read is saved, and saving keeps the bookmarks', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  await newVault(page);
  const noteMenu = async () => {
    await page.eval(`(() => { const r = document.querySelector('.tree-row[data-note]'); const b = r.getBoundingClientRect();
      r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: b.left + 5, clientY: b.top + 5 })); })()`);
    await page.waitFor('[...document.querySelectorAll("button")].some((b) => /bookmarks/.test(b.textContent))');
  };
  // A bookmark, from the note's menu in the tree.
  await noteMenu();
  await page.click('button', 'Add to bookmarks');
  await page.waitFor('!!document.querySelector("#bookmark-list .bookmark-row")');
  const openSettings = async () => {
    await page.click('.ribbon [data-action=settings]');
    await page.waitFor('!!document.getElementById("st-ai-mode") && !!document.getElementById("st-ai-folders")');
  };
  // Fixed snippets: no value is pasted into code that runs in the page.
  const SET_MODE = {
    only: `(() => { const m = document.getElementById('st-ai-mode'); m.value = 'only'; m.dispatchEvent(new Event('change')); })()`,
    none: `(() => { const m = document.getElementById('st-ai-mode'); m.value = 'none'; m.dispatchEvent(new Event('change')); })()`,
  };
  const setMode = (v) => page.eval(SET_MODE[v]);
  await openSettings();
  assert.equal(await page.eval('document.getElementById("st-ai-mode").value'), 'all');
  await setMode('only');
  await page.click('button', 'Save');
  await page.waitFor('/at least one folder/.test(document.querySelector("#modal-root .error-text")?.textContent || "")');
  await page.fill('#st-ai-folders', 'Projects\n/Work/Shared/\nProjects');
  assert.equal(await page.eval('document.getElementById("st-ai-secrets").checked'), true, 'secrets are hidden by default');
  await page.eval('document.getElementById("st-ai-secrets").click()');
  await page.click('button', 'Save');
  await page.waitFor('!document.querySelector("#modal-root").childElementCount');
  // After locking and opening again: the choice is there, and the bookmark too.
  await page.click('.ribbon [data-action=lock]');
  await unlock(page);
  await openSettings();
  await page.waitFor('document.getElementById("st-ai-mode").value === "only"');
  assert.equal(await page.eval('document.getElementById("st-ai-folders").value'), 'Projects\nWork/Shared');
  assert.equal(await page.eval('document.getElementById("st-ai-secrets").checked'), false, 'turned off, and kept');
  // Another device disables assistants while this stale modal changes only the backup reminder. The field patch
  // must preserve that concurrent security setting after the 409 retry.
  const prev = globalThis.fetch;
  globalThis.fetch = fake.fetch;
  try {
    const C = await import('../../public/js/crypto.js');
    const { Vault } = await import('../../public/js/vault.js');
    const { GitHubRepo } = await import('../../public/js/github.js');
    const repo = new GitHubRepo({ owner: 'serbenda', repo: 'snowlog-notes', branch: 'main' }, async () => 'token');
    const other = new Vault(repo, await C.unlockVault(await Vault.fetchVaultFile(repo), PASS));
    await other.loadIndex();
    await other.patchSettings({ ai: { mode: 'none', folders: [] } });
  } finally {
    globalThis.fetch = prev;
  }
  await page.fill('#st-bk', '8');
  await page.click('button', 'Save');
  await page.waitFor('!document.querySelector("#modal-root").childElementCount');
  await page.waitFor('[...document.querySelectorAll(".notice")].some((n) => /Settings saved/.test(n.textContent))');
  await openSettings();
  await page.waitFor('document.getElementById("st-ai-mode").value === "none"');
  assert.equal(await page.eval('document.getElementById("st-ai-folders").closest(".field").hidden'), true);
  assert.equal(await page.eval('document.getElementById("st-ai-secrets").closest("label").hidden'), true);
  await page.press('Escape');
  await page.waitFor('!document.querySelector("#modal-root").childElementCount');
  await noteMenu();
  assert.equal(await page.eval('[...document.querySelectorAll("button")].some((b) => b.textContent === "Remove from bookmarks")'), true, 'saving the settings kept the bookmark');
  await page.press('Escape');
  assert.deepEqual(realErrors(page), []);
  await page.close();
});

test('notes to review: a note with a review date that has come is listed with its reason and opens', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  await newVault(page);
  const openReview = async () => {
    await page.press('P', { ctrl: true });
    await page.type('notes to review');
    await page.press('Enter');
    await page.waitFor('!!document.querySelector(".review-notes") && !/Loading/.test(document.querySelector(".review-list").textContent)');
  };
  await openReview();
  assert.match(await page.eval('document.querySelector(".review-list").textContent'), /No note is due for review/);
  await page.press('Escape');
  for (const [title, date] of [['Plan check', '2026-01-01'], ['Far away', '2999-01-01']]) {
    await page.press('N', { ctrl: true });
    await page.waitFor('document.activeElement?.id === "title"');
    await page.eval('document.getElementById("title").value = ""');
    await page.type(`${title}\n`);
    await page.waitFor('document.activeElement?.id === "editor"');
    await page.fill('#editor', `---\nreview: ${date}\nreview-reason: is the plan still paid?\n---\nbody`);
    await page.press('S', { ctrl: true });
    await page.waitFor('document.getElementById("st-sync").textContent === "Saved"');
  }
  await openReview();
  const rows = await page.eval('[...document.querySelectorAll(".review-row")].map((r) => r.textContent)');
  assert.equal(rows.length, 1, 'only the one whose date has come');
  assert.match(rows[0], /Plan check/);
  assert.match(rows[0], /days late/);
  assert.match(rows[0], /is the plan still paid\?/);
  await page.click('.review-row button', 'Plan check');
  await page.waitFor('!document.querySelector(".review-notes") && document.getElementById("title").value === "Plan check"');
  assert.deepEqual(realErrors(page), []);
  await page.close();
});

test('the token: only newly entered fine-grained tokens are accepted, with expiry reminders and renewal', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  await page.goto(base);
  await page.waitFor('!!document.getElementById("pat")');
  const href = () => page.eval('document.querySelector("a[target=_blank]").href');
  assert.match(await href(), /^https:\/\/github\.com\/settings\/personal-access-tokens\/new\?.*target_name=serbenda.*contents=write/);
  await page.fill('#notes-repo', 'acme/notes');
  assert.match(await href(), /target_name=acme&/, 'the link follows the repository owner');
  await page.fill('#notes-repo', 'serbenda/snowlog-notes');
  for (const token of ['gh' + 'p_classic', 'gh' + 'o_oauth', 'gh' + 'u_user', 'unknown-token']) {
    await page.fill('#pat', token);
    await page.click('button', 'Continue');
    await page.waitFor('/not a fine-grained token/.test(document.querySelector(".error-text")?.textContent || "")');
  }
  // A fine-grained token that expires in 5 days: once inside, the reminder.
  await page.fill('#pat', 'github_pat_test');
  await page.eval(`(() => { const d = new Date(Date.now() + 5 * 86400000); document.getElementById('pat-expires').value = d.toISOString().slice(0, 10); })()`);
  await page.click('button', 'Continue');
  await page.waitFor('!!document.querySelector("#p1")');
  await page.fill('#p1', PASS);
  await page.fill('#p2', PASS);
  await page.click('button', 'Create encrypted vault');
  await page.waitFor('!!document.querySelector(".recovery-code")', 30000);
  await page.click('#saved');
  await page.click('button', 'Enter Snowlog');
  await page.waitFor('[...document.querySelectorAll(".notice")].some((n) => /expires in 5 days/.test(n.textContent))', 10000);
  // Renewing it from the palette: the new one is checked against the repository before it replaces the old one.
  await page.click('.ribbon [data-action=palette]');
  await page.waitFor('!!document.querySelector("#modal-root input")');
  await page.fill('#modal-root input', 'GitHub token');
  await page.press('Enter');
  await page.waitFor('!!document.querySelector("#modal-root #pat")');
  await page.fill('#pat', 'github_pat_renewed');
  await page.click('#modal-root button', 'Save');
  await page.waitFor('[...document.querySelectorAll(".notice")].some((n) => /Token saved/.test(n.textContent))');
  assert.deepEqual(realErrors(page), []);
  await page.eval('localStorage.clear()');
  await page.close();
});

test('changes by assistants: listed in the app and undone, newest first', { skip, timeout: 180000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  await newVault(page);
  const welcome = await page.eval('document.querySelector(".tree-row[data-note]").textContent.trim()');
  // An assistant (the agent server's vault, marked as such) edits the welcome note and creates one.
  const prev = globalThis.fetch;
  globalThis.fetch = fake.fetch;
  try {
    const C = await import('../../public/js/crypto.js');
    const { GitHubRepo } = await import('../../public/js/github.js');
    const { Vault } = await import('../../public/js/vault.js');
    const repo = new GitHubRepo({ owner: 'serbenda', repo: 'snowlog-notes', branch: 'main' }, async () => 'token');
    const ai = new Vault(repo, await C.unlockVault(await Vault.fetchVaultFile(repo), PASS), { author: 'assistant' });
    await ai.loadIndex();
    const w = ai.notes()[0];
    await ai.saveNote(w.id, 'Rewritten by the assistant');
    await ai.createNote('From the assistant', 'made by AI');
  } finally {
    globalThis.fetch = prev;
  }
  await page.click('.ribbon [data-action=lock]');
  await unlock(page);
  await page.waitFor('[...document.querySelectorAll(".tree-row")].some((r) => /From the assistant/.test(r.textContent))');
  const openChanges = async () => {
    await page.click('.ribbon [data-action=palette]');
    await page.waitFor('!!document.querySelector("#modal-root input")');
    await page.fill('#modal-root input', 'Changes by assistants');
    await page.press('Enter');
    await page.waitFor('document.querySelectorAll(".assistant-change").length === 2', 15000);
  };
  await openChanges();
  assert.deepEqual(await page.eval('[...document.querySelectorAll(".assistant-head strong")].map((s) => s.textContent)'), ['Created', 'Edited']);
  // The newest: the note it created goes away.
  await page.click('.assistant-change button', 'Undo');
  await page.click('#modal-root .btn.danger', 'Undo');
  await page.waitFor('[...document.querySelectorAll(".notice")].some((n) => /Change undone/.test(n.textContent))');
  await page.waitFor('document.querySelectorAll(".assistant-change").length === 2 && document.querySelector(".assistant-change button").textContent === "Undone"');
  assert.equal(await page.eval('[...document.querySelectorAll(".tree-row")].some((r) => /From the assistant/.test(r.textContent))'), false);
  // Then the edit: the welcome note is back.
  await page.eval('[...document.querySelectorAll(".assistant-change button")][1].click()');
  await page.click('#modal-root .btn.danger', 'Undo');
  await page.waitFor('[...document.querySelectorAll(".assistant-change button")][1]?.textContent === "Undone"');
  await page.press('Escape');
  await page.click('.tree-row', welcome);
  await page.waitFor('!!document.getElementById("editor").value && !document.getElementById("editor").value.includes("Rewritten by the assistant")');
  assert.deepEqual(realErrors(page), []);
  await page.close();
});

test('shared vault: share, a colleague asks to join, a member lets them in after the code, then removes them', { skip, timeout: 300000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const BEA = 'bea own passphrase';
  const a = await browser.newPage({ intercept: fake.fetch });
  await newVault(a);
  await a.press('N', { ctrl: true });
  await a.waitFor('document.activeElement?.id === "title"');
  await a.eval('document.getElementById("title").value = ""');
  await a.type('Team plan\n');
  await a.fill('#editor', 'shared text');
  await a.press('S', { ctrl: true });
  await a.waitFor('document.getElementById("st-sync").textContent === "Saved"');

  // Ana shares the vault: a new recovery code.
  await a.click('.view-actions [data-action=note-menu]');
  await a.click('.menu-item', 'Shared vault');
  await a.fill('#sh-name', 'Ana');
  await a.fill('#sh-pass', PASS);
  await a.click('.modal button', 'Share');
  await a.waitFor('!!document.querySelector(".modal .recovery-code")', 60000);
  await a.click('#saved2');
  await a.click('.modal button', 'Done');

  // Bea, on her own device, asks to join with her own passphrase and sees her code.
  const b = await otherDevice(fake);
  await b.click('.lock-links button', 'ask to join');
  await b.fill('#jn', 'Bea');
  await b.fill('#j1', BEA);
  await b.fill('#j2', BEA);
  await b.click('button', 'Ask to join');
  await b.waitFor('!!document.querySelector(".lock-card .recovery-code")', 60000);
  const code = await b.eval('document.querySelector(".lock-card .recovery-code").textContent');
  assert.match(code, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);

  // Ana sees the request with the same code and lets her in.
  await a.click('.view-actions [data-action=note-menu]');
  await a.click('.menu-item', 'Shared vault');
  await a.waitFor('[...document.querySelectorAll(".modal .member-row")].some((r) => r.textContent.includes("Bea"))', 30000);
  const row = await a.eval('[...document.querySelectorAll(".modal .member-row")].find((r) => r.textContent.includes("Bea")).querySelector(".fingerprint").textContent');
  assert.equal(row, code);
  await a.click('.modal button', 'Let in…');
  await a.waitFor('!!document.querySelector(".modal .recovery-code")');
  assert.equal(await a.eval('document.querySelector(".modal .recovery-code").textContent'), code);
  await a.fill('#ac-pass', PASS);
  await a.click('.modal button', 'Let in');
  await a.waitFor('!!document.querySelector(".modal .error-text:not([hidden])")'); // the box was not ticked
  await a.click('#fp-same');
  await a.click('.modal button', 'Let in');
  await a.waitFor('[...document.querySelectorAll(".notice")].some((n) => n.textContent.includes("Bea is in the vault"))', 60000);
  await a.click('.modal button', 'Close');

  // Bea checks again and enters with her own passphrase.
  await b.click('button', 'Check again');
  await b.waitFor('!!document.querySelector("#pp")', 30000);
  await b.fill('#pp', BEA);
  await b.click('button', 'Unlock');
  await b.waitFor('!document.querySelector("#app").hidden', 60000);
  await b.click('.tree-row', 'Team plan');
  await b.waitFor('document.getElementById("editor").value.includes("shared text")', 15000);
  // No names in the repository's plaintext files.
  for (const [path, content] of fake.files()) if (!path.endsWith('.enc')) assert.ok(!/Ana|Bea|Team plan/.test(content), path);

  // Ana removes Bea: everything is encrypted again.
  await a.click('.view-actions [data-action=note-menu]');
  await a.click('.menu-item', 'Shared vault');
  await a.click('.modal button', 'Remove…');
  await a.fill('#rm-pass', PASS);
  await a.click('.modal button', 'Remove and re-encrypt');
  await a.waitFor('!!document.querySelector(".modal h2") && document.querySelector(".modal h2").textContent.includes("Bea")', 60000);
  await a.waitFor('document.querySelector(".modal").textContent.includes("GitHub")');
  await a.click('.modal button', 'Done');
  await a.click('.modal button', 'Close');

  // Bea's device: on entering again, she is not in the vault any more.
  await b.click('.ribbon [data-action=lock]');
  await b.waitFor('!!document.querySelector("#pp")');
  await b.fill('#pp', BEA);
  await b.click('button', 'Unlock');
  await b.waitFor('document.querySelector(".lock-card").textContent.includes("You are not in this shared vault")', 60000);

  // Ana still opens everything.
  await a.click('.ribbon [data-action=lock]');
  await unlock(a);
  await a.click('.tree-row', 'Team plan');
  await a.waitFor('document.getElementById("editor").value.includes("shared text")', 15000);
  // GitHub answers 404 for an empty requests folder or a file already deleted: expected, not errors.
  assert.deepEqual(realErrors(a).filter((e) => !/status of 404/.test(e)), []);
  await a.close();
  await b.close();
});

test('shared recovery reports failure if the new identity cannot be stored (no success, no epoch bump)', { skip, timeout: 300000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const a = await browser.newPage({ intercept: fake.fetch });
  await newVault(a);
  // Share the vault (it becomes a shared vault with a recovery code for the creator).
  await a.click('.view-actions [data-action=note-menu]');
  await a.click('.menu-item', 'Shared vault');
  await a.fill('#sh-name', 'Ana');
  await a.fill('#sh-pass', PASS);
  await a.click('.modal button', 'Share');
  await a.waitFor('!!document.querySelector(".modal .recovery-code")', 60000);
  const code = await a.eval('document.querySelector(".modal .recovery-code").textContent.trim()');
  await a.click('#saved2');
  await a.click('.modal button', 'Done');
  await a.close();

  // A signed-in device reaches shared recovery (afterAuth sets S.repo, so no sign-in gate), but the identity write
  // is made to fail (as a storage-quota failure would — saveIdentity swallows it silently).
  const b = await otherDevice(fake);
  await b.eval("(() => { const p = Storage.prototype, orig = p.setItem; p.setItem = function (k, v) { if (k === 'snowlog.identity') throw new DOMException('quota', 'QuotaExceededError'); return orig.call(this, k, v); }; })()");
  await b.click('button.link-btn', 'I forgot the passphrase');
  await b.waitFor('!!document.querySelector("#rc")', 30000);
  const epochBefore = await b.eval('localStorage.getItem("snowlog.epoch")');
  await b.fill('#rc', code);
  await b.fill('#n1', 'a recovered passphrase');
  await b.fill('#n2', 'a recovered passphrase');
  await b.click('button', 'Change the passphrase and enter');
  // Recovery must report FAILURE (not success): the identity could not be stored, so the new passphrase could not
  // unlock offline. Nothing is published and the epoch is not bumped.
  await b.waitFor('document.querySelector(".error-text") && document.querySelector(".error-text").hidden === false', 60000);
  assert.ok(await b.eval('document.querySelector("#app").hidden'), 'the app was not entered');
  assert.equal(await b.eval('localStorage.getItem("snowlog.epoch")'), epochBefore, 'the epoch was not bumped by the failed recovery');
  await b.close();
});

test('a drawing change past the format\'s limits is not done, with a notice, and the drawing is kept; such an import is refused', { skip, timeout: 180000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  await newVault(page);
  await page.press('N', { ctrl: true });
  await page.waitFor('document.activeElement?.id === "title"');
  await page.eval('document.getElementById("title").value = ""');
  await page.type('Floor plan\n');
  await page.waitFor('document.activeElement?.id === "editor"');
  await page.press('P', { ctrl: true });
  await page.type('new drawing into');
  await page.press('Enter');
  await page.waitFor('!document.getElementById("drawing").hidden && !!document.querySelector("#drawing .sk-editor")');
  await page.waitFor('document.getElementById("st-sync").textContent === "Saved"');
  // Elements copied in the editor, pasted: three texts fit; 20,000 boxes more would pass what a drawing can hold.
  const paste = (elements) => page.eval(`(() => {
    const dt = new DataTransfer();
    dt.setData('text/plain', JSON.stringify({ type: 'bsketch-clipboard', version: 1, elements: ${elements} }));
    document.querySelector('#drawing .sk-editor').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    return true;
  })()`);
  await paste(`['one', 'two', 'three'].map((text, i) => ({ id: 't' + i, type: 'text', x: 0, y: i * 40, w: 60, h: 30, seed: 1, text }))`);
  await page.waitFor('document.getElementById("st-sync").textContent === "Saved"');
  await paste(`Array.from({ length: 20000 }, (_, i) => ({ id: 'p' + i, type: 'rectangle', x: (i % 100) * 20, y: Math.floor(i / 100) * 20, w: 10, h: 10, seed: 1 }))`);
  await page.waitFor('[...document.querySelectorAll(".notice")].some((n) => /go past what a drawing can hold/.test(n.textContent))', 30000);
  assert.equal(await page.eval('document.getElementById("st-sync").textContent'), 'Saved', 'nothing to save: the change was not done');
  // The drawing kept exactly its three elements: the note shows them (each text is one <text>, and nothing else is).
  await page.click('.tree-row', 'Floor plan');
  await page.waitFor('document.getElementById("drawing").hidden && !document.getElementById("note").hidden');
  await page.press('E', { ctrl: true });
  await page.waitFor('!!document.querySelector("#reading .embed-sketch svg")', 30000);
  assert.deepEqual(await page.eval('[...document.querySelectorAll("#reading .embed-sketch svg text")].map((t) => t.textContent)'), ['one', 'two', 'three']);
  assert.equal(await page.eval('document.querySelectorAll("#reading .embed-sketch svg path").length'), 0, 'no box was kept');
  // A .sketch file past the limits is not attached cut: it is refused with a notice.
  await page.press('E', { ctrl: true });
  const drawings = await page.eval('Object.keys(document.querySelectorAll(".tree-row")).length');
  await page.eval(`(() => {
    const elements = Array.from({ length: 20001 }, (_, i) => ({ id: 'q' + i, type: 'rectangle', x: i, y: 0, w: 10, h: 10, seed: 1 }));
    const dt = new DataTransfer();
    dt.items.add(new File([JSON.stringify({ type: 'sketch', version: 1, elements })], 'huge.sketch', { type: '' }));
    const input = document.getElementById('attach-input');
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await page.waitFor('[...document.querySelectorAll(".notice.error")].some((n) => /huge\\.sketch.+could not be attached: It goes past what a drawing can hold/.test(n.textContent))', 30000);
  assert.equal(await page.eval('Object.keys(document.querySelectorAll(".tree-row")).length'), drawings, 'nothing was added');
  assert.deepEqual(realErrors(page), []);
  await page.close();
});

test('a drawing that cannot be read shows an error and no editor; opening a note afterwards shows the note', { skip, timeout: 180000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const a = await browser.newPage({ intercept: fake.fetch });
  await newVault(a);
  await a.press('N', { ctrl: true });
  await a.waitFor('document.activeElement?.id === "title"');
  await a.eval('document.getElementById("title").value = ""');
  await a.type('Plans\n');
  await a.fill('#editor', 'the plans note');
  await a.press('S', { ctrl: true });
  await a.waitFor('document.getElementById("st-sync").textContent === "Saved"');
  const before = new Set(fake.files().keys());
  await a.press('P', { ctrl: true });
  await a.type('new drawing into');
  await a.press('Enter');
  await a.waitFor('!!document.querySelector("#drawing .sk-editor")');
  await a.waitFor('document.getElementById("st-sync").textContent === "Saved"');
  await a.close();
  // The drawing's encrypted file is replaced in the repository (damaged, or swapped by someone else).
  const drawingFile = [...fake.files().keys()].find((p) => /^a\/.+\.enc$/.test(p) && !before.has(p));
  assert.ok(drawingFile, 'the drawing is in the repository');
  fake.externalWrite(drawingFile, fake.files().get(drawingFile).replace(/^.{8}/, 'AAAAAAAA'));

  // Another device opens it: an error in the drawing's place, and no editor that could save over it.
  const b = await browser.newPage({ intercept: fake.fetch });
  await b.goto(base);
  await b.fill('#pat', 'github_pat_test');
  await b.click('button', 'Continue');
  await unlock(b);
  await b.click('.tree-row.is-folder:not(.open)'); // the drawings folder, closed on a device that just signed in
  await b.click('.tree-row.is-file');
  await b.waitFor('!!document.querySelector("#drawing .drawing-error")', 30000);
  assert.equal(await b.eval('document.getElementById("drawing").hidden'), false);
  assert.equal(await b.eval('!!document.querySelector("#drawing .sk-editor")'), false, 'no editor');
  assert.equal(await b.eval('!!document.querySelector(".tree-row.is-file.active")'), true);
  // Opening a note shows the note: the error panel and the drawing's active row are gone.
  await b.click('.tree-row.is-note', 'Plans');
  await b.waitFor('!document.getElementById("note").hidden && document.getElementById("editor").value.includes("the plans note")');
  assert.equal(await b.eval('document.getElementById("drawing").hidden'), true, 'the drawing pane is hidden');
  assert.equal(await b.eval('!!document.querySelector("#drawing .drawing-error")'), false, 'the error panel is gone');
  assert.equal(await b.eval('!!document.querySelector(".tree-row.is-file.active")'), false, 'the drawing is not the active row');
  assert.deepEqual(realErrors(b).filter((e) => !/file_replaced|could not be opened/.test(e)), []);
  await b.close();
});

test('P29: opening a drawing in a non-English locale shows a translated editor (the engine i18n seam)', { skip, timeout: 240000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const a = await browser.newPage({ intercept: fake.fetch });
  await newVault(a);
  // Make a drawing in the default (English) session so the command palette matches.
  await a.press('N', { ctrl: true });
  await a.waitFor('document.activeElement?.id === "title"');
  await a.eval('document.getElementById("title").value = ""');
  await a.type('Plano\n');
  await a.waitFor('document.activeElement?.id === "editor"');
  await a.press('P', { ctrl: true });
  await a.type('new drawing into');
  await a.press('Enter');
  await a.waitFor('!document.getElementById("drawing").hidden && !!document.querySelector("#drawing .sk-editor")');
  await a.waitFor('document.getElementById("st-sync").textContent === "Saved"');
  await a.close();

  // Another device signs in (the proven English path), then switches to Spanish and comes back in.
  const page = await browser.newPage({ intercept: fake.fetch });
  await page.goto(base);
  await page.fill('#pat', 'github_pat_test');
  await page.click('button', 'Continue');
  await unlock(page);
  await page.eval(`localStorage.setItem('snowlog.lang', 'es')`);
  await page.goto(base); // reload so the app starts in Spanish; the token is already stored on this device
  await page.waitFor('!!document.querySelector("#pp")');
  assert.equal(await page.eval('document.documentElement.lang'), 'es');
  await page.fill('#pp', PASS);
  await page.eval('document.querySelector(".lock-card form").requestSubmit()');
  await page.waitFor('!document.querySelector("#app").hidden && !document.querySelector("#note").hidden', 60000);
  await page.click('.tree-row.is-folder:not(.open)'); // the drawings folder, closed on a fresh sign-in
  await page.click('.tree-row.is-file');
  await page.waitFor('!document.getElementById("drawing").hidden && !!document.querySelector("#drawing .sk-editor")', 30000);
  // The engine built its UI through Snowlog's translator (the `t` seam), so its labels are in Spanish, not English.
  assert.equal(await page.eval('document.querySelector("#drawing .sk-toolbar").getAttribute("aria-label")'), 'Herramientas');
  // P32 scoped role="application" to the drawing surface (.sk-stage): the labelled, focusable application is the
  // stage now (the <canvas> is aria-hidden and carries no label); its aria-label follows the session language.
  assert.equal(await page.eval('document.querySelector("#drawing .sk-stage").getAttribute("role")'), 'application');
  assert.equal(await page.eval('document.querySelector("#drawing .sk-stage").getAttribute("aria-label")'), 'Lienzo de dibujo');
  // The accessible elements list (P32) follows the language too: its listbox label is Spanish, not English.
  assert.equal(await page.eval('document.querySelector("#drawing .sk-scene-list").getAttribute("aria-label")'), 'Elementos del dibujo');
  assert.ok(await page.eval('document.querySelector("#drawing .sk-toolbar .sk-btn").title.startsWith("Seleccionar")'), 'the select tool is translated');
  // The stroke-width "Bold" is the drawing-context override (thick line), not the Markdown "Negrita".
  assert.ok(await page.eval(`[...document.querySelectorAll("#drawing .sk-segbtn")].some((b) => b.textContent === 'Grueso')`), 'the stroke-width label uses the drawing-context translation');
  assert.deepEqual(realErrors(page), []);
  await page.close();
});

test('P29 (part B): auto-lock while a modal is open does not leave the UI inert', { skip, timeout: 180000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  await newVault(page);
  // Shorten the inactivity lock to its minimum (1 minute) so auto-lock fires during the test.
  await page.click('.ribbon [data-action=settings]');
  await page.waitFor('!!document.querySelector(".modal.settings")');
  await page.eval('document.getElementById("st-lock").value = "1"');
  await page.eval('document.querySelector(".modal.settings").requestSubmit()');
  await page.waitFor('!document.querySelector(".modal.settings")');
  // Open a modal (the command palette) and leave it open — this is the modal that auto-lock's wipe() must tear down.
  await page.press('P', { ctrl: true });
  await page.waitFor('!!document.querySelector(".modal.switcher")');
  assert.ok(await page.eval('document.getElementById("app").hasAttribute("inert")'), 'the background is inert while the modal is open');
  // No interaction now: the inactivity timer (checked every 15 s, threshold 60 s) locks the vault with the modal
  // still open, so wipe() runs closeAllModals(). Wait for the lock screen.
  await page.waitFor('!!document.querySelector("#pp")', 100000);
  // The background inert and aria-hidden must be released (not stuck), and no modal left behind.
  assert.equal(await page.eval('document.getElementById("app").hasAttribute("inert")'), false, 'inert released after the lock wipe');
  assert.equal(await page.eval('document.getElementById("app").hasAttribute("aria-hidden")'), false);
  assert.equal(await page.eval('document.getElementById("lock").hasAttribute("inert")'), false, 'the lock screen is usable');
  assert.equal(await page.eval('document.getElementById("lock").hasAttribute("aria-hidden")'), false);
  assert.equal(await page.eval('document.getElementById("modal-root").childElementCount'), 0, 'no modal left behind');
  // The lock screen is actually operable: the passphrase field can be focused and the vault re-unlocked.
  await page.fill('#pp', PASS);
  await page.eval('document.querySelector(".lock-card form").requestSubmit()');
  await page.waitFor('!document.querySelector("#app").hidden && !document.querySelector("#note").hidden', 30000);
  assert.deepEqual(realErrors(page), []);
  await page.close();
});

test('P31: the real IndexedDB cache prunes old scopes but keeps the active one and a pending one', { skip, timeout: 60000 }, async () => {
  const page = await browser.newPage();
  await page.goto(base);
  // Exercise the real cache.js against Chrome's IndexedDB: seed six repository scopes (one active, one with an offline
  // outbox, four plain old ones), then prune to a bound of three and read back what survived.
  const script = `(async () => {
    const C = await import('./js/cache.js');
    await new Promise((res) => { const r = indexedDB.deleteDatabase('snowlog-cache'); r.onsuccess = r.onerror = r.onblocked = () => res(); });
    const seed = async (scope, lastUsed, outbox) => {
      const c = C.openCache(scope);
      await c.put('index', { content: scope });
      await c.put('__scope__', { v: 1, lastUsed });
      if (outbox) await c.put('outbox', { content: 'queued' });
    };
    await seed('me/active', 9000, false);
    await seed('me/pending', 1, true);
    await seed('me/o1', 500, false);
    await seed('me/o2', 400, false);
    await seed('me/o3', 300, false);
    await seed('me/o4', 200, false);
    const evicted = (await C.pruneCache('me/active', { keep: 3 })).sort();
    const has = async (scope, k) => (await C.openCache(scope).get(k)) !== undefined;
    return {
      evicted,
      active: await has('me/active', 'index'),
      pending: await has('me/pending', 'index'),
      pendingOutbox: await has('me/pending', 'outbox'),
      o1: await has('me/o1', 'index'),
      o2: await has('me/o2', 'index'),
      o3: await has('me/o3', 'index'),
      o4: await has('me/o4', 'index'),
    };
  })()`;
  const r = await page.eval(script);
  // keep=3: the active scope and the pending scope always survive (2); one slot is left, filled by the most-recently
  // -used plain scope (o1); the three oldest plain scopes are evicted.
  assert.deepEqual(r.evicted, ['me/o2', 'me/o3', 'me/o4']);
  assert.ok(r.active, 'the active scope is never evicted');
  assert.ok(r.pending && r.pendingOutbox, 'a scope with an offline outbox is never evicted');
  assert.ok(r.o1, 'the most-recently-used old scope stays within the bound');
  assert.ok(!r.o2 && !r.o3 && !r.o4, 'the oldest inactive scopes are pruned');
  assert.deepEqual(realErrors(page), []);
  await page.close();
});

test('P31: a stale scope that still holds unsynced work is never pruned (atomic pending recheck, real IndexedDB)', { skip, timeout: 60000 }, async () => {
  const page = await browser.newPage();
  await page.goto(base);
  // Real Chrome IndexedDB. me/pending is old (long past the recency window) and past the bound, but it still holds an
  // offline outbox. pruneScopeIfIdle re-reads its pending keys in the same transaction as the delete, so it is never
  // deleted — no unsynced work can be lost — while the genuinely idle stale scopes are pruned.
  const script = `(async () => {
    const C = await import('./js/cache.js');
    await new Promise((res) => { const r = indexedDB.deleteDatabase('snowlog-cache'); r.onsuccess = r.onerror = r.onblocked = () => res(); });
    const seed = async (scope, lastUsed, outbox) => {
      const c = C.openCache(scope);
      await c.put('index', { content: scope });
      await c.put('__scope__', { v: 1, lastUsed });
      if (outbox) await c.put('outbox', { content: 'queued' });
    };
    await seed('me/active', 9000, false);
    await seed('me/pending', 1, true);
    await seed('me/o1', 400, false);
    await seed('me/o2', 300, false);
    const evicted = (await C.pruneCache('me/active', { keep: 1 })).sort();
    const has = async (scope, k) => (await C.openCache(scope).get(k)) !== undefined;
    return {
      evicted,
      pendingIndex: await has('me/pending', 'index'),
      pendingOutbox: await has('me/pending', 'outbox'),
      o1: await has('me/o1', 'index'),
      o2: await has('me/o2', 'index'),
    };
  })()`;
  const r = await page.eval(script);
  assert.ok(!r.evicted.includes('me/pending'), 'the scope with unsynced work is never pruned, however stale');
  assert.ok(r.pendingIndex && r.pendingOutbox, 'the pending scope and its queued work both survive');
  assert.deepEqual(r.evicted, ['me/o1', 'me/o2'], 'the genuinely idle stale scopes are pruned');
  assert.deepEqual(realErrors(page), []);
  await page.close();
});

test('P31: a scope stamped in use (as activation does before loadIndex) is not pruned by a concurrent prune', { skip, timeout: 60000 }, async () => {
  const page = await browser.newPage();
  await page.goto(base);
  // Real Chrome IndexedDB. me/activating was last used long ago (stale) and would be past the bound, but an
  // activating tab stamps its lastUsed (as stampActiveScope does before loadIndex). A concurrent prune from another
  // tab then runs: because the stamp is within the recency window, the activating scope and its cache are not pruned,
  // while a genuinely stale scope is.
  const script = `(async () => {
    const C = await import('./js/cache.js');
    await new Promise((res) => { const r = indexedDB.deleteDatabase('snowlog-cache'); r.onsuccess = r.onerror = r.onblocked = () => res(); });
    const seed = async (scope, lastUsed) => {
      const c = C.openCache(scope);
      await c.put('index', { content: scope });
      await c.put('__scope__', { v: 1, lastUsed });
    };
    await seed('me/active', 9000);
    await seed('me/activating', 1); // last used long ago
    await seed('me/stale', 2);
    await C.openCache('me/activating').touch(); // the activating tab stamps lastUsed before reading its cache
    const evicted = (await C.pruneCache('me/active', { keep: 1 })).sort();
    const has = async (scope, k) => (await C.openCache(scope).get(k)) !== undefined;
    return { evicted, activating: await has('me/activating', 'index'), stale: await has('me/stale', 'index') };
  })()`;
  const r = await page.eval(script);
  assert.ok(!r.evicted.includes('me/activating'), 'a scope stamped in use (activation) is not pruned');
  assert.ok(r.activating, 'the activating scope keeps its cache');
  assert.deepEqual(r.evicted, ['me/stale'], 'the genuinely stale scope is still pruned');
  assert.deepEqual(realErrors(page), []);
  await page.close();
});

test('P29: a modal makes the background inert, and the note graph offers a keyboard list', { skip, timeout: 120000 }, async () => {
  const fake = createFakeGitHub({ owner: 'serbenda', repo: 'snowlog-notes' });
  const page = await browser.newPage({ intercept: fake.fetch });
  await newVault(page);

  // A modal makes #app inert and hidden from assistive tech, and restores it on close.
  await page.click('[data-action="settings"]');
  await page.waitFor('!!document.querySelector(".modal.settings")');
  assert.ok(await page.eval('document.getElementById("app").hasAttribute("inert")'), 'the app is inert while a modal is open');
  assert.equal(await page.eval('document.getElementById("app").getAttribute("aria-hidden")'), 'true');
  await page.press('Escape');
  await page.waitFor('!document.querySelector(".modal.settings")');
  assert.ok(!(await page.eval('document.getElementById("app").hasAttribute("inert")')), 'inert is released when the modal closes');
  assert.ok(!(await page.eval('document.getElementById("app").hasAttribute("aria-hidden")')));

  // The graph exposes a keyboard list of notes (buttons), and the canvas is hidden from assistive tech.
  await page.press('G', { ctrl: true });
  await page.waitFor('!!document.querySelector(".graph-list .graph-node")');
  assert.equal(await page.eval('document.querySelector(".graph-canvas").getAttribute("aria-hidden")'), 'true');
  assert.ok(await page.eval('document.querySelectorAll(".graph-list .graph-node").length >= 1'), 'at least one node button');
  assert.equal(await page.eval('document.querySelector(".graph-list .graph-node").tabIndex'), 0, 'the first node is the tab stop');
  await page.press('Escape');

  assert.deepEqual(realErrors(page), []);
  await page.close();
});
