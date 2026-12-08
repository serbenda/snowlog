// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Agent and script access to the vault (agent/): local git repository, session, operations and MCP server.
// Everything runs against a test vault in a temporary folder: a bare remote and clones that act as
// devices.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { GitDirRepo } from '../agent/gitdir.js';
import { Session } from '../agent/session.js';
import * as ops from '../agent/ops.js';
import { replaceSection, setProperty } from '../agent/ops.js';
import { createServer } from '../agent/mcp.js';
import { askPassphrase } from '../agent/askpass.js';
import { Vault } from '../public/js/vault.js';
import * as C from '../public/js/crypto.js';
import { KDF_LIMITS as KDF } from '../public/js/crypto.js';

const ITER = 1000;
// Below the app's floor of 600,000 only so the tests are fast.
KDF.min = 1000;
const SECRET = 'very secret test passphrase';
let root;
let remote;

const sh = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

function newClone(name) {
  const dir = join(root, name);
  execFileSync('git', ['init', '-q', '-b', 'main', dir]);
  sh(dir, 'config', 'user.name', 'Test');
  sh(dir, 'config', 'user.email', 'test@example.com');
  sh(dir, 'remote', 'add', 'origin', remote);
  return dir;
}

function newSession(dir, { answers = [SECRET], ...opts } = {}) {
  const asked = [];
  const queue = [...answers];
  const session = new Session({
    repo: new GitDirRepo({ dir }),
    askPassphrase: async (msg) => {
      asked.push(msg);
      return queue.length ? queue.shift() : null;
    },
    refreshMs: 0,
    ...opts,
  });
  return { session, asked };
}

let agentDir;
let s;

before(async () => {
  root = mkdtempSync(join(tmpdir(), 'snowlog-agent-'));
  remote = join(root, 'remote.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
  // The vault is created with the same function the app uses, from another "device".
  const app = newClone('app');
  await Vault.create(new GitDirRepo({ dir: app }), SECRET, ITER);
  agentDir = newClone('agent');
  ({ session: s } = newSession(agentDir));
});

after(() => {
  s?.lock();
  if (root) rmSync(root, { recursive: true, force: true });
});

test('status while locked: does not ask for the passphrase', async () => {
  const { session, asked } = newSession(agentDir);
  assert.deepEqual(await ops.status(session), { unlocked: false, reason: null });
  assert.equal(asked.length, 0);
});

test('unlock: wrong passphrase, retry and cancel', async () => {
  const ok = newSession(agentDir, { answers: ['wrong', SECRET] });
  const st = await ops.unlock(ok.session);
  assert.equal(st.unlocked, true);
  assert.equal(ok.asked.length, 2);
  assert.match(ok.asked[1], /Wrong passphrase/);

  const bad = newSession(agentDir, { answers: ['a', 'b', 'c'] });
  await assert.rejects(ops.unlock(bad.session), (e) => e.code === 'bad_secret' && !e.message.includes('a'.repeat(2)));

  const cancel = newSession(agentDir, { answers: [] });
  await assert.rejects(ops.listNotes(cancel.session), (e) => e.code === 'cancelled');
});

test('list and read the welcome note the app creates', async () => {
  const list = await ops.listNotes(s);
  assert.deepEqual(list.notes.map((n) => n.path), ['Welcome']);
  const n = await ops.readNote(s, { path: '[[Welcome]]' });
  assert.match(n.text, /end-to-end encrypted/);
  await assert.rejects(ops.readNote(s, { path: 'Does not exist' }), (e) => e.code === 'not_found');
});

test('create notes, follow links and backlinks', async () => {
  await ops.createNote(s, { path: 'Projects/Idea', text: '# Idea\nSee [[Welcome]] and [[Nothing]].\n\n## Tasks\n- [ ] try #agent\n\n## Notes\nend\n' });
  await ops.createNote(s, { path: 'Projects/Other.md', text: 'Related to [[Projects/Idea|the idea]]' });
  await assert.rejects(ops.createNote(s, { path: 'Projects/Idea' }), (e) => e.code === 'exists');
  await assert.rejects(ops.createNote(s, { path: 'Bad: name' }), (e) => e.code === 'bad_chars');

  const out = await ops.links(s, { path: 'Idea' });
  assert.deepEqual(out.links.map((l) => [l.target, l.path]), [['Welcome', 'Welcome'], ['Nothing', null]]);
  assert.equal(out.unresolved, 1);

  const back = await ops.backlinks(s, { path: 'Idea' });
  assert.deepEqual(back.backlinks.map((b) => b.path), ['Projects/Other']);
  assert.equal(back.backlinks[0].lines[0].line, 1);
  const welcome = await ops.backlinks(s, { path: 'Welcome' });
  assert.deepEqual(welcome.backlinks.map((b) => b.path), ['Projects/Idea']);

  const list = await ops.listNotes(s, { folder: 'Projects', recursive: false });
  assert.deepEqual(list.notes.map((n) => n.path), ['Projects/Idea', 'Projects/Other']);
});

test('search ignoring case and by tag; list tags', async () => {
  const r = await ops.search(s, { query: 'TRY tag:#agent' });
  assert.equal(r.total, 1);
  assert.equal(r.results[0].path, 'Projects/Idea');
  assert.equal(r.results[0].matches[0].line, 5);
  assert.equal((await ops.search(s, { query: 'encrypted' })).results[0].path, 'Welcome');
  assert.deepEqual((await ops.listTags(s)).tags.find((t) => t.tag === 'agent'), { tag: 'agent', count: 1 });
});

test('append at the end or inside a section', async () => {
  await ops.appendNote(s, { path: 'Idea', text: '- [ ] another task', heading: 'Tasks' });
  await ops.appendNote(s, { path: 'Idea', text: 'Last line ñ' });
  const { text } = await ops.readNote(s, { path: 'Idea' });
  assert.equal(text, '# Idea\nSee [[Welcome]] and [[Nothing]].\n\n## Tasks\n- [ ] try #agent\n- [ ] another task\n\n## Notes\nend\nLast line ñ\n');
  await assert.rejects(ops.appendNote(s, { path: 'Idea', text: 'x', heading: 'Missing' }), (e) => e.code === 'heading_not_found');
});

test('appendText respects subsections and code blocks', () => {
  const doc = '## A\none\n### A1\ntwo\n\n```\n## A\n```\n## B\nthree';
  assert.equal(ops.appendText(doc, 'new', 'A'), '## A\none\n### A1\ntwo\n\n```\n## A\n```\nnew\n\n## B\nthree\n');
  assert.equal(ops.appendText('', 'hello'), 'hello\n');
});

test('daily note from the daily template', async () => {
  const d = await ops.dailyNote(s, { date: '2026-11-13' });
  assert.equal(d.path, 'Daily/2026-11-13');
  assert.equal(d.created, true);
  assert.match(d.text, /date: 2026-11-13/);
  assert.match(d.text, /# Friday, November 13, 2026/);
  const again = await ops.dailyNote(s, { date: '2026-11-13' });
  assert.equal(again.created, false);
  assert.deepEqual(await ops.dailyNote(s, { date: '2026-11-14', create: false }), { path: 'Daily/2026-11-14', created: false, exists: false });
  await assert.rejects(ops.dailyNote(s, { date: 'tomorrow' }), (e) => e.code === 'bad_date');
});

test('the app reads what the agent writes and the agent sees what the app writes', async () => {
  const appRepo = new GitDirRepo({ dir: join(root, 'app') });
  const dek = await C.unlockVault(await Vault.fetchVaultFile(appRepo), SECRET);
  const app = new Vault(appRepo, dek);
  await app.loadIndex();
  const idea = app.findByPath('Projects/Idea');
  assert.match(await app.read(idea.id), /another task/);

  await app.saveNote(idea.id, (await app.read(idea.id)).replace('end', 'end (edited in the app)'));
  assert.match((await ops.readNote(s, { path: 'Idea' })).text, /edited in the app/);
});

test('simultaneous changes in the app and the agent are combined', async () => {
  const appRepo = new GitDirRepo({ dir: join(root, 'app') });
  const app = new Vault(appRepo, await C.unlockVault(await Vault.fetchVaultFile(appRepo), SECRET));
  await app.loadIndex();
  const idea = app.findByPath('Projects/Idea');
  const base = await app.read(idea.id);
  // The agent appends at the end; the app changes the first line without knowing.
  await ops.appendNote(s, { path: 'Idea', text: 'from the agent' });
  const res = await app.saveNote(idea.id, base.replace('# Idea', '# Idea (app)'));
  assert.ok(res.merged, 'the app combines both changes');
  const { text } = await ops.readNote(s, { path: 'Idea' });
  assert.match(text, /^# Idea \(app\)/);
  assert.match(text, /from the agent\n$/);
});

test('push rejected by another device\'s commit: 409 and Vault retries', async () => {
  const a = new GitDirRepo({ dir: agentDir });
  const b = new GitDirRepo({ dir: join(root, 'app') });
  await a.fetchHead();
  await b.fetchHead();
  await b.commit([{ path: 'x.txt', content: 'b' }], 'b');
  await assert.rejects(a.commit([{ path: 'x.txt', content: 'a' }], 'a'), (e) => e.status === 409);
  await b.commit([{ path: 'x.txt', delete: true }], 'clean up');

  // With the session: its in-memory index goes stale and the push is rejected; Vault reloads and repeats.
  const appVault = new Vault(b, await C.unlockVault(await Vault.fetchVaultFile(b), SECRET));
  await appVault.loadIndex();
  const v = await s.open();
  await appVault.createNote('From the app', 'hello');
  await v.createNote('From the agent', 'bye'); // starts from an old head
  const list = (await ops.listNotes(s)).notes.map((n) => n.path);
  assert.ok(list.includes('From the app') && list.includes('From the agent'));
});

test('nothing in the repository is in plaintext', () => {
  const all = execFileSync('git', ['-C', remote, 'cat-file', '--batch-all-objects', '--batch'], { encoding: 'latin1' });
  for (const word of ['Welcome', 'Projects', 'Idea', '#agent', 'Daily', SECRET]) {
    assert.ok(!all.includes(word), `"${word}" appears in plaintext`);
  }
  const msgs = sh(remote, 'log', '--format=%s', 'main');
  const lines = msgs.split('\n').filter(Boolean);
  // Commit messages say what kind of change, never titles or paths; the agent's are marked as an assistant's.
  assert.ok(lines.every((m) => /^Snowlog( \(assistant\))?: [a-z ']+( \(\d+ notes\))?$/.test(m) || ['b', 'clean up'].includes(m)), msgs);
  assert.ok(lines.some((m) => m.startsWith('Snowlog (assistant): ')), 'the agent\'s commits are marked');
  assert.ok(lines.some((m) => m.startsWith('Snowlog: ')), 'the app\'s are not');
});

test('the local clone catches up if it is clean', () => {
  assert.equal(sh(agentDir, 'rev-parse', 'main').trim(), sh(remote, 'rev-parse', 'main').trim());
});

test('locking wipes the key; it locks itself after the idle time', async () => {
  const { session, asked } = newSession(agentDir, { answers: [SECRET, SECRET], lockAfterMs: 30 });
  await ops.unlock(session);
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(session.unlocked, false);
  assert.equal(session.lockedReason, 'idle');
  await ops.listNotes(session);
  assert.equal(asked.length, 2);
  ops.lock(session);
  assert.equal(session.vault, null);
  assert.equal(session.parsed.size, 0);
});

test('MCP server: protocol, tools and errors without secrets', async () => {
  const out = [];
  const { session } = newSession(agentDir);
  const handle = createServer(session, (m) => out.push(m));
  await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } });
  await handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
  await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  await handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'read_note', arguments: { path: 'Idea' } } });
  await handle({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'read_note', arguments: { path: 'Nothing' } } });
  await handle({ jsonrpc: '2.0', id: 5, method: 'nope' });
  const byId = Object.fromEntries(out.map((m) => [m.id, m]));
  assert.equal(byId[1].result.serverInfo.name, 'snowlog');
  assert.ok(byId[2].result.tools.some((t) => t.name === 'backlinks'));
  // Clients are told which tools change notes, and which replaces a whole one.
  const ann = Object.fromEntries(byId[2].result.tools.map((t) => [t.name, t.annotations]));
  assert.equal(ann.read_note.readOnlyHint, true);
  assert.equal(ann.write_note.destructiveHint, true);
  assert.equal(ann.append_note.readOnlyHint, false);
  assert.match(JSON.parse(byId[3].result.content[0].text).text, /from the agent/);
  assert.equal(byId[4].result.isError, true);
  assert.equal(byId[5].error.code, -32601);
  assert.ok(!JSON.stringify(out).includes(SECRET));
  session.lock();
});

test('SNOWLOG_ASKPASS and the server as a process', async () => {
  const askpass = join(root, 'askpass.sh');
  writeFileSync(askpass, `#!/bin/sh\nprintf '%s\\n' '${SECRET}'\n`);
  chmodSync(askpass, 0o700);
  process.env.SNOWLOG_ASKPASS = askpass;
  try {
    assert.equal(await askPassphrase('x'), SECRET);
  } finally {
    delete process.env.SNOWLOG_ASKPASS;
  }

  // The test vault uses fewer PBKDF2 iterations than the app accepts: the server process lowers its floor the same
  // way this file does, through a module loaded before it.
  const lowKdf = `data:text/javascript,import { KDF_LIMITS } from ${JSON.stringify(new URL('../public/js/crypto.js', import.meta.url).href)}; KDF_LIMITS.min = ${ITER};`;
  const p = spawn(process.execPath, ['--import', lowKdf, new URL('../agent/mcp.js', import.meta.url).pathname, '--dir', agentDir], {
    env: { ...process.env, SNOWLOG_ASKPASS: askpass },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  p.stdout.on('data', (d) => { stdout += d; });
  p.stderr.on('data', (d) => { stderr += d; });
  const send = (m) => p.stdin.write(`${JSON.stringify(m)}\n`);
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'backlinks', arguments: { path: 'Welcome' } } });
  for (let i = 0; i < 200 && !stdout.includes('"id":2'); i++) await new Promise((r) => setTimeout(r, 50));
  p.stdin.end();
  await new Promise((r) => p.on('close', r));
  const msgs = stdout.trim().split('\n').map((l) => JSON.parse(l));
  const res = JSON.parse(msgs.find((m) => m.id === 2).result.content[0].text);
  assert.deepEqual(res.backlinks.map((b) => b.path), ['Projects/Idea']);
  assert.ok(!stdout.includes(SECRET) && !stderr.includes(SECRET));
});

test('however busy the agent keeps it, the vault locks after the maximum unlocked time', async () => {
  const { session } = newSession(agentDir, { answers: [SECRET], lockAfterMs: 10000, maxUnlockedMs: 60 });
  await ops.unlock(session);
  for (let i = 0; i < 6; i++) {
    session.touch(); // the agent keeps using it
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.equal(session.unlocked, false);
  assert.equal(session.lockedReason, 'max_time');
});

test('assistants only see what the owner shares: folders left out, "only these", nothing, and ai: false', async () => {
  const appRepo = new GitDirRepo({ dir: join(root, 'app') });
  const app = new Vault(appRepo, await C.unlockVault(await Vault.fetchVaultFile(appRepo), SECRET));
  await app.loadIndex();
  await app.createNote('Private/Diary', 'my secret diary #mood [[Shared/Plan]]');
  await app.createNote('Work/HR/Salary', 'salary review');
  await app.createNote('Shared/Plan', 'the plan, linked from [[Private/Diary]] #mood');
  await app.createNote('Shared/Health', '---\nai: false\n---\nhealth notes #mood');
  await app.createNote('Shared/Template', 'template text');
  const share = async (ai) => {
    await app.loadIndex();
    await app.saveSettings({ ...app.getSettings(), ai });
  };
  const { session } = newSession(agentDir);
  try {
    // All except Private and Work/HR; Health hides itself.
    await share({ mode: 'all', folders: ['Private', 'Work/HR'] });
    const all = await ops.listNotes(session);
    const paths = all.notes.map((n) => n.path);
    assert.ok(paths.includes('Shared/Plan'));
    for (const hidden of ['Private/Diary', 'Work/HR/Salary', 'Shared/Health']) assert.ok(!paths.includes(hidden), hidden);
    assert.ok(!all.folders.includes('Private') && !all.folders.includes('Work/HR') && all.folders.includes('Work'));
    for (const ref of ['Private/Diary', 'Diary', 'Salary', 'Shared/Health', 'Health']) {
      await assert.rejects(ops.readNote(session, { path: ref }), (e) => e.code === 'not_found', ref);
    }
    assert.deepEqual((await ops.search(session, { query: 'secret salary health' })).results, []);
    assert.equal((await ops.search(session, { query: 'tag:#mood' })).results.length, 1);
    assert.equal((await ops.listTags(session)).tags.find((t) => t.tag === 'mood').count, 1, 'tags of hidden notes are not counted');
    assert.deepEqual((await ops.backlinks(session, { path: 'Shared/Plan' })).backlinks, [], 'a hidden note is not a backlink');
    assert.equal((await ops.links(session, { path: 'Shared/Plan' })).links[0].path, null, 'a link to a hidden note leads nowhere');
    await assert.rejects(ops.createNote(session, { path: 'Private/New', text: 'x' }), (e) => e.code === 'not_shared');
    await assert.rejects(ops.createNote(session, { path: 'Shared/Health', text: 'x' }), (e) => e.code === 'not_shared');
    await assert.rejects(ops.writeNote(session, { path: 'Private/Diary', text: 'overwritten' }), (e) => e.code === 'not_found');
    await assert.rejects(ops.writeNote(session, { path: 'Private/Diary', text: 'x', create: true }), (e) => e.code === 'not_shared');
    await assert.rejects(ops.appendNote(session, { path: 'Shared/Health', text: 'x' }), (e) => e.code === 'not_found');
    await assert.rejects(ops.createNote(session, { path: 'Shared/New', template: 'Private/Diary' }), (e) => e.code === 'not_found');
    await app.loadIndex();
    assert.equal(await app.read(app.findByPath('Private/Diary').id), 'my secret diary #mood [[Shared/Plan]]', 'untouched');
    const st = await ops.status(session);
    assert.deepEqual(st.access, { mode: 'all' }, 'the names of the hidden folders are not told');

    // Only Shared: the rest disappears, Shared/Health still hides itself; the daily folder isn't shared.
    await share({ mode: 'only', folders: ['Shared'] });
    assert.deepEqual((await ops.listNotes(session)).notes.map((n) => n.path).sort(), ['Shared/Plan', 'Shared/Template']);
    assert.deepEqual((await ops.status(session)).access, { mode: 'only', folders: ['Shared'] });
    await assert.rejects(ops.dailyNote(session), (e) => e.code === 'not_shared');
    await assert.rejects(ops.readNote(session, { path: 'Projects/Idea' }), (e) => e.code === 'not_found');
    assert.equal((await ops.createNote(session, { path: 'Shared/From the assistant', template: 'Template' })).created, true);

    // Nothing: every tool but the status refuses.
    await share({ mode: 'none', folders: [] });
    assert.equal((await ops.status(session)).notes, 0);
    for (const call of [() => ops.listNotes(session), () => ops.search(session, { query: 'plan' }), () => ops.readNote(session, { path: 'Shared/Plan' }), () => ops.dailyNote(session)]) {
      await assert.rejects(call(), (e) => e.code === 'no_access');
    }
  } finally {
    await share({ mode: 'all', folders: [] });
    session.lock();
  }
});

test('secret-bearing paths and out-of-scope workspace metadata are never shared', async () => {
  const appRepo = new GitDirRepo({ dir: join(root, 'app') });
  const app = new Vault(appRepo, await C.unlockVault(await Vault.fetchVaultFile(appRepo), SECRET));
  await appRepo.fetchHead();
  await app.loadIndex();
  const hidden = ['github', 'pat', 'A'.repeat(30)].join('_');
  const path = `Metadata/${hidden}/Plan`;
  await app.createNote(path, 'must stay hidden');
  await app.patchSettings({
    ai: { mode: 'all', folders: [] },
    home: path,
    dailyFolder: `Metadata/${hidden}`,
    templatesFolder: `Metadata/${hidden}`,
  });
  const { session } = newSession(agentDir);
  try {
    const listed = await ops.listNotes(session);
    assert.ok(!JSON.stringify(listed).includes(hidden));
    const st = await ops.status(session);
    assert.equal('home' in st, false);
    assert.equal('dailyFolder' in st, false);
    assert.equal('templatesFolder' in st, false);
    assert.equal(st.folders, listed.folders.length, 'secret-bearing folders do not count as shared');
    await assert.rejects(ops.readNote(session, { path }), (e) => e.code === 'not_shared');

    await appRepo.fetchHead();
    await app.loadIndex();
    await app.patchSettings({ ai: { mode: 'none', folders: [] } });
    const none = await ops.status(session);
    assert.deepEqual(Object.keys(none).filter((key) => ['home', 'dailyFolder', 'templatesFolder'].includes(key)), []);
  } finally {
    await appRepo.fetchHead();
    await app.loadIndex();
    await app.patchSettings({ ai: { mode: 'all', folders: [] }, home: undefined, dailyFolder: undefined, templatesFolder: undefined });
    session.lock();
  }
});

test('an exact path wins and an ambiguous basename lists only visible candidates', async () => {
  const appRepo = new GitDirRepo({ dir: join(root, 'app') });
  const app = new Vault(appRepo, await C.unlockVault(await Vault.fetchVaultFile(appRepo), SECRET));
  await appRepo.fetchHead();
  await app.loadIndex();
  await app.createNote('Ambiguous/A/Same', 'first');
  await app.createNote('Ambiguous/B/Same', 'second');
  const { session } = newSession(agentDir);
  try {
    assert.equal((await ops.readNote(session, { path: 'Ambiguous/A/Same' })).text, 'first');
    await assert.rejects(ops.writeNote(session, { path: 'Same', text: 'wrong' }), (e) => {
      assert.equal(e.code, 'ambiguous');
      assert.match(e.message, /Ambiguous\/A\/Same/);
      assert.match(e.message, /Ambiguous\/B\/Same/);
      return true;
    });
    await appRepo.fetchHead();
    await app.loadIndex();
    assert.equal(await app.read(app.findByPath('Ambiguous/A/Same').id), 'first');
    assert.equal(await app.read(app.findByPath('Ambiguous/B/Same').id), 'second');
  } finally {
    session.lock();
  }
});

test('the parsed-note cache follows rev when timestamps tie', async () => {
  const appRepo = new GitDirRepo({ dir: join(root, 'app') });
  const app = new Vault(appRepo, await C.unlockVault(await Vault.fetchVaultFile(appRepo), SECRET));
  await appRepo.fetchHead();
  await app.loadIndex();
  const id = await app.createNote('Version cache/Visible', 'visible');
  const { session } = newSession(agentDir);
  const realIso = Date.prototype.toISOString;
  try {
    assert.ok((await ops.listNotes(session)).notes.some((n) => n.path === 'Version cache/Visible'));
    const same = app.index.notes[id].updated;
    Date.prototype.toISOString = () => same;
    await app.saveNote(id, '---\nai: false\n---\nprivate now');
    assert.ok(!(await ops.listNotes(session)).notes.some((n) => n.path === 'Version cache/Visible'));
  } finally {
    Date.prototype.toISOString = realIso;
    session.lock();
  }
});

test('every agent write rechecks authorization after a 409 retry', async () => {
  const appRepo = new GitDirRepo({ dir: join(root, 'app') });
  const app = new Vault(appRepo, await C.unlockVault(await Vault.fetchVaultFile(appRepo), SECRET));
  await appRepo.fetchHead();
  await app.loadIndex();
  await app.createNote('Guard/Target', '# Target\n## Section\nbody\n- [ ] task\n');
  await app.createNote('Guard/Move', 'move me');
  await app.createNote('Guard/Archive', 'archive me');
  const { session } = newSession(agentDir);
  const revokeOnCommit = async (call) => {
    await appRepo.fetchHead();
    await app.loadIndex();
    await app.patchSettings({ ai: { mode: 'all', folders: [] } });
    const v = await session.open({ refresh: true });
    const commit = v.commit.bind(v);
    let injected = false;
    v.commit = async (...args) => {
      if (!injected) {
        injected = true;
        await appRepo.fetchHead();
        await app.loadIndex();
        await app.patchSettings({ ai: { mode: 'none', folders: [] } });
      }
      return commit(...args);
    };
    try {
      await assert.rejects(call, (e) => e.code === 'no_access');
      assert.equal(injected, true, 'the first authorized attempt reached the commit boundary');
    } finally {
      v.commit = commit;
      await appRepo.fetchHead();
      await app.loadIndex();
      await app.patchSettings({ ai: { mode: 'all', folders: [] } });
      await session.open({ refresh: true });
    }
  };
  try {
    const cases = [
      () => ops.createNote(session, { path: 'Guard/New', text: 'x' }),
      () => ops.writeNote(session, { path: 'Guard/Target', text: 'replacement' }),
      () => ops.appendNote(session, { path: 'Guard/Target', text: 'append' }),
      () => ops.dailyNote(session, { date: '2040-01-02' }),
      () => ops.editSection(session, { path: 'Guard/Target', heading: 'Section', text: 'changed' }),
      () => ops.setNoteProperty(session, { path: 'Guard/Target', key: 'status', value: 'x' }),
      () => ops.toggleTask(session, { path: 'Guard/Target', text: 'task' }),
      () => ops.moveNote(session, { path: 'Guard/Move', to: 'Guard/Moved' }),
      () => ops.archiveNote(session, { path: 'Guard/Archive' }),
    ];
    for (const call of cases) await revokeOnCommit(call);
  } finally {
    session.lock();
  }
});

test('agent offline writes are discarded before a retry', async () => {
  const { session } = newSession(agentDir);
  const v = await session.open({ refresh: true });
  const commit = v.commit.bind(v);
  v.commit = async () => { throw new TypeError('offline'); };
  try {
    await assert.rejects(ops.appendNote(session, { path: 'Projects/Idea', text: 'one offline retry' }), (e) => e.code === 'offline');
    assert.equal(v.outbox.size, 0);
    assert.equal(v.offline, false);
  } finally {
    v.commit = commit;
  }
  await ops.appendNote(session, { path: 'Projects/Idea', text: 'one offline retry' });
  const text = (await ops.readNote(session, { path: 'Projects/Idea' })).text;
  assert.equal(text.match(/one offline retry/g)?.length, 1);
  session.lock();
});

test('sections and properties are edited in place, the rest of the note stays as it was', () => {
  const doc = '---\ntitle: X\ntags:\n  - a\n  - b\n---\n# Plan\nintro\n## Steps\nold 1\n### Detail\nold 2\n## Notes\nkeep\n```\n## Steps\n```\n';
  assert.equal(replaceSection(doc, 'Steps', 'new 1\nnew 2\n'), '---\ntitle: X\ntags:\n  - a\n  - b\n---\n# Plan\nintro\n## Steps\nnew 1\nnew 2\n\n## Notes\nkeep\n```\n## Steps\n```\n');
  assert.throws(() => replaceSection(doc, 'Missing', 'x'), (e) => e.code === 'heading_not_found');
  assert.equal(setProperty(doc, 'status', 'in progress'), doc.replace('---\n# Plan', 'status: in progress\n---\n# Plan'));
  assert.equal(setProperty(doc, 'tags', ['x', 'y z']), doc.replace('tags:\n  - a\n  - b\n', 'tags: [x, y z]\n'));
  assert.equal(setProperty(doc, 'title', null), doc.replace('title: X\n', ''));
  assert.equal(setProperty('just text\n', 'due', '2026-12-31'), '---\ndue: 2026-12-31\n---\njust text\n');
  assert.equal(setProperty('just text\n', 'note', 'a: b'), '---\nnote: "a: b"\n---\njust text\n');
  assert.equal(setProperty('just text\n', 'flag', 'true'), '---\nflag: "true"\n---\njust text\n', 'text that looks like another type stays text');
  assert.equal(setProperty('---\nonly: 1\n---\nbody\n', 'only', null), 'body\n');
  for (const bad of ['', 'a:b', 'x\ny', ' lead', 'trail ']) assert.throws(() => setProperty(doc, bad, 1), (e) => e.code === 'bad_property', JSON.stringify(bad));
});

test('the vault\'s helper: tasks, moving and archiving with links, queries, health, recent changes and the guide', async () => {
  const appRepo = new GitDirRepo({ dir: join(root, 'app') });
  const app = new Vault(appRepo, await C.unlockVault(await Vault.fetchVaultFile(appRepo), SECRET));
  await app.loadIndex();
  await app.saveSettings({ ...app.getSettings(), ai: { mode: 'all', folders: ['Private'] } });
  await app.createNote('Helper/Alpha', '---\nstatus: active\ndue: 2026-12-20\n---\n# Alpha\n## Tasks\n- [ ] call Ana\n- [ ] write plan\n- [x] done one\n');
  await app.createNote('Helper/Beta', '---\nstatus: done\n---\nsee [[Alpha]] and [[Helper/Alpha#Tasks]] and [[Nowhere]]');
  await app.createNote('Private/Links', 'secret note pointing to [[Helper/Alpha]]');
  await app.createNote('Helper/Lonely', 'nobody links here');
  const { session } = newSession(agentDir);
  try {
    assert.deepEqual((await ops.assistantGuide(session)).exists, false);
    await ops.createNote(session, { path: 'Assistant', text: 'Projects live in Helper/. Be brief.' });
    assert.match((await ops.assistantGuide(session)).text, /Be brief/);

    const open = await ops.listTasks(session, { folder: 'Helper' });
    assert.deepEqual(open.tasks.map((t) => t.text), ['call Ana', 'write plan']);
    const r = await ops.toggleTask(session, { path: 'Alpha', text: 'call ana' });
    assert.equal(r.done, true);
    await assert.rejects(ops.toggleTask(session, { path: 'Alpha', text: 'nothing like it' }), (e) => e.code === 'task_not_found');
    await ops.toggleTask(session, { path: 'Alpha', line: open.tasks[1].line });
    assert.deepEqual((await ops.listTasks(session, { path: 'Alpha' })).tasks, []);

    await ops.editSection(session, { path: 'Alpha', heading: 'Tasks', text: '- [ ] new task' });
    await ops.setNoteProperty(session, { path: 'Alpha', key: 'status', value: 'paused' });
    assert.equal((await ops.readNote(session, { path: 'Alpha' })).text, '---\nstatus: paused\ndue: 2026-12-20\n---\n# Alpha\n## Tasks\n- [ ] new task\n');

    const q = await ops.query(session, { query: 'TABLE status, due FROM "Helper" WHERE status SORT file.name' });
    assert.deepEqual(q.rows.map((x) => [x.path, x.values[0]]), [['Helper/Alpha', 'paused'], ['Helper/Beta', 'done']]);
    assert.equal(String(q.rows[0].values[1]).slice(0, 10), '2026-12-20');
    await assert.rejects(ops.query(session, { query: 'SELECT *' }), (e) => e.code === 'bad_query');

    const health = await ops.vaultHealth(session);
    assert.ok(health.orphans.includes('Helper/Lonely'));
    assert.ok(health.unresolved.some((u) => u.from === 'Helper/Beta' && u.target === 'nowhere'));
    assert.ok(!JSON.stringify(health).includes('Private'), 'hidden notes are not in the report');
    assert.ok((await ops.recentChanges(session, { days: 1 })).notes.some((n) => n.path === 'Helper/Alpha'));

    // Moving rewrites links everywhere (also in notes the assistant can't see), but only counts the visible ones.
    await assert.rejects(ops.moveNote(session, { path: 'Alpha', to: 'Private/Alpha' }), (e) => e.code === 'not_shared');
    const commitsBeforeMove = Number(sh(remote, 'rev-list', '--count', 'main').trim());
    const mv = await ops.moveNote(session, { path: 'Helper/Alpha', to: 'Projects/Alpha 2' });
    assert.equal(Number(sh(remote, 'rev-list', '--count', 'main').trim()) - commitsBeforeMove, 1, 'rename and link rewrites are one commit');
    assert.deepEqual([mv.path, mv.linksUpdatedIn], ['Projects/Alpha 2', 1]);
    assert.match((await ops.readNote(session, { path: 'Helper/Beta' })).text, /\[\[Alpha 2\]\] and \[\[Projects\/Alpha 2#Tasks\]\]/);
    await appRepo.fetchHead();
    await app.loadIndex();
    assert.equal(await app.read(app.findByPath('Private/Links').id), 'secret note pointing to [[Projects/Alpha 2]]');
    const ar = await ops.archiveNote(session, { path: 'Helper/Lonely' });
    assert.equal(ar.path, 'Archive/Helper/Lonely');
    await assert.rejects(ops.archiveNote(session, { path: 'Archive/Helper/Lonely' }), (e) => e.code === 'archived');
  } finally {
    await appRepo.fetchHead();
    await app.loadIndex();
    await app.saveSettings({ ...app.getSettings(), ai: { mode: 'all', folders: [] } });
    session.lock();
  }
});

test('P26: secrets hidden from assistants and kept when they write; review dates; every list says what it left out', async () => {
  const appRepo = new GitDirRepo({ dir: join(root, 'app') });
  const app = new Vault(appRepo, await C.unlockVault(await Vault.fetchVaultFile(appRepo), SECRET));
  await appRepo.fetchHead();
  await app.loadIndex();
  const GH = `ghp_${'a1B2c3D4e5'.repeat(4)}`;
  const WIFI = `# Wifi\nPassword: CasaRural2026\nCI token ${GH}\n- [ ] change the router\n- [ ] call the landlord\n`;
  await app.createNote('Keys/Wifi', WIFI);
  await app.createNote('Keys/Todo', `---\napi_key: k-123456\n---\n- [ ] rotate ${GH} soon\nsee [[Keys/Wifi]] with ${GH}\n`);
  await app.createNote('Templates/Keys', 'Password: from-the-template\n');
  await app.createNote('Keys/Review', '---\nreview: 2020-01-02\nreview-reason: is the plan still paid?\n---\nplan');
  await app.createNote('Keys/Later', '---\nreview: 2999-01-01\n---\nlater');
  await app.createNote('Keys/Bad', '---\nreview: someday\n---\nbad date');
  const real = async (path) => { await appRepo.fetchHead(); await app.loadIndex(); return app.read(app.findByPath(path).id); };
  let { session } = newSession(agentDir);
  try {
    // Reading, searching and querying never show them, nor find them.
    const r = await ops.readNote(session, { path: 'Keys/Wifi' });
    assert.equal(r.text, '# Wifi\nPassword: [secret hidden #1]\nCI token [secret hidden #2]\n- [ ] change the router\n- [ ] call the landlord\n');
    assert.equal(r.secretsHidden, 2);
    for (const q of ['CasaRural2026', GH, 'a1B2c3D4e5']) assert.equal((await ops.search(session, { query: q })).total, 0, q);
    const found = await ops.search(session, { query: 'Wifi' });
    assert.ok(!JSON.stringify(found).includes('CasaRural2026'));
    // Every other tool that hands over text: tasks, queries (properties too), backlinks, a template, the daily note.
    const leaks = (x) => /CasaRural2026|a1B2c3D4e5|k-123456|from-the-template/.test(JSON.stringify(x));
    const todo = await ops.listTasks(session, { path: 'Keys/Todo' });
    assert.deepEqual(todo.tasks.map((t) => t.text), ['rotate [secret hidden #2] soon']);
    assert.ok(Number.isInteger(todo.tokens) && todo.returned + todo.omitted === todo.total);
    for (const res of [
      todo,
      await ops.query(session, { query: 'TASK FROM "Keys"' }),
      await ops.query(session, { query: 'TABLE api_key FROM "Keys"' }),
      await ops.backlinks(session, { path: 'Keys/Wifi' }),
      await ops.links(session, { path: 'Keys/Todo' }),
      await ops.readNote(session, { path: 'Templates/Keys' }),
    ]) assert.ok(!leaks(res), JSON.stringify(res));
    await assert.rejects(ops.toggleTask(session, { path: 'Keys/Todo', text: 'a1B2c3D4e5' }), (e) => e.code === 'task_not_found', 'not found by its secret');
    await ops.createNote(session, { path: 'Keys/From template', template: 'Keys' });
    assert.equal(await real('Keys/From template'), 'Password: from-the-template\n', 'a template keeps its secret');
    assert.ok(!leaks(await ops.readNote(session, { path: 'Keys/From template' })));

    // Writing back what it was given keeps every secret; an edit around them too.
    await ops.writeNote(session, { path: 'Keys/Wifi', text: r.text.replace('# Wifi', '# Wifi at home') });
    assert.equal(await real('Keys/Wifi'), WIFI.replace('# Wifi', '# Wifi at home'));
    await ops.editSection(session, { path: 'Keys/Wifi', heading: 'Wifi at home', text: 'Old password: [secret hidden #1]\nCI token [secret hidden #2]' });
    assert.equal(await real('Keys/Wifi'), `# Wifi at home\nOld password: CasaRural2026\nCI token ${GH}\n`);
    await ops.setNoteProperty(session, { path: 'Keys/Wifi', key: 'tags', value: 'home' });
    assert.match(await real('Keys/Wifi'), /Old password: CasaRural2026/);

    // Made up, or moved where it would show: refused, nothing written.
    const before = await real('Keys/Wifi');
    await assert.rejects(ops.writeNote(session, { path: 'Keys/Wifi', text: 'x [secret hidden #9]' }), (e) => e.code === 'bad_secret_ref');
    await assert.rejects(ops.appendNote(session, { path: 'Keys/Wifi', text: 'It is [secret hidden #1]' }), (e) => e.code === 'secret_moved');
    await assert.rejects(ops.createNote(session, { path: 'Keys/Copy', text: 'Password: [secret hidden #1]' }), (e) => e.code === 'bad_secret_ref');
    assert.equal(await real('Keys/Wifi'), before);
    assert.equal(app.findByPath('Keys/Copy'), null);

    // An assistant steered against the owner (the security review's cases) gets nothing back:
    // a move whose new name would push a password out of its place is refused before anything moves;
    await app.createNote('Keys/Bank', 'my bank');
    await app.createNote('Keys/Links', '- [[Bank]] password: hunter2\n');
    await assert.rejects(ops.moveNote(session, { path: 'Keys/Bank', to: 'Keys/Bank=x' }), (e) => e.code === 'secret_moved');
    await assert.rejects(ops.moveNote(session, { path: 'Keys/Bank', to: `Keys/${'B'.repeat(45)}` }), (e) => e.code === 'secret_moved');
    assert.equal(await real('Keys/Links'), '- [[Bank]] password: hunter2\n');
    assert.ok(app.findByPath('Keys/Bank'), 'not moved');
    // a heading made of a secret can't be found by guessing it (right and wrong guesses answer the same);
    await app.createNote('Keys/Pin', '## %%secret 4821%%\nbody\n');
    await appRepo.fetchHead();
    const guess = (g) => ops.appendNote(session, { path: 'Keys/Pin', heading: `%%secret ${g}%%`, text: 'x' }).then(() => 'ok', (e) => e.code);
    assert.deepEqual([await guess('1234'), await guess('4821')], ['heading_not_found', 'heading_not_found']);
    assert.equal(await real('Keys/Pin'), '## %%secret 4821%%\nbody\n');
    // a template's title can't push its secret out either.
    await app.createNote('Templates/Login', '{{title}} password: tpl-secret\n');
    await assert.rejects(ops.createNote(session, { path: 'Keys/Site=1', template: 'Login' }), (e) => e.code === 'secret_moved');
    await ops.createNote(session, { path: 'Keys/Site', template: 'Login' });
    assert.equal(await real('Keys/Site'), 'Site password: tpl-secret\n');

    // Review dates: due ones with their reason, not future ones or bad dates.
    const health = await ops.vaultHealth(session);
    assert.deepEqual(health.reviewDue.map((x) => x.path), ['Keys/Review']);
    assert.equal(health.reviewDue[0].reason, 'is the plan still paid?');
    assert.ok(health.reviewDue[0].daysLate > 365);

    // Counts: returned, total, omitted and tokens, and they add up.
    const tasks = await ops.listTasks(session, { folder: 'Helper', limit: 0 });
    assert.equal(tasks.returned + tasks.omitted, tasks.total);
    const one = await ops.search(session, { query: 'Keys', limit: 1 });
    assert.deepEqual([one.returned, one.results.length], [1, 1]);
    assert.ok(one.total >= 1 && one.omitted === one.total - 1);
    const cut = await ops.query(session, { query: 'LIST FROM "Keys" LIMIT 2' });
    assert.deepEqual([cut.returned, cut.omitted], [2, cut.total - 2], 'what LIMIT cut is counted');
    assert.ok(cut.total >= 5);
    for (const res of [one, cut, health, await ops.listNotes(session), await ops.recentChanges(session, { days: 1, limit: 2 }), await ops.query(session, { query: 'LIST FROM "Keys"' })]) {
      assert.ok(Number.isInteger(res.tokens) && res.tokens > 0);
      assert.equal(res.returned + res.omitted, res.total);
    }
    session.lock();

    // The owner turns it off: the text is as it is.
    await app.saveSettings({ ...app.getSettings(), ai: { mode: 'all', folders: [], hideSecrets: false } });
    ({ session } = newSession(agentDir));
    assert.match((await ops.readNote(session, { path: 'Keys/Wifi' })).text, /Old password: CasaRural2026/);
  } finally {
    await appRepo.fetchHead();
    await app.loadIndex();
    await app.saveSettings({ ...app.getSettings(), ai: { mode: 'all', folders: [] } });
    session.lock();
  }
});

test('MCP prompts for a second brain', async () => {
  const out = [];
  const { session } = newSession(agentDir);
  const handle = createServer(session, (m) => out.push(m));
  await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {} } });
  await handle({ jsonrpc: '2.0', id: 2, method: 'prompts/list' });
  await handle({ jsonrpc: '2.0', id: 3, method: 'prompts/get', params: { name: 'distill_note', arguments: { path: 'Projects/Alpha 2' } } });
  await handle({ jsonrpc: '2.0', id: 4, method: 'prompts/get', params: { name: 'nope' } });
  await handle({ jsonrpc: '2.0', id: 5, method: 'tools/list' });
  const byId = Object.fromEntries(out.map((m) => [m.id, m]));
  assert.ok(byId[1].result.capabilities.prompts);
  assert.deepEqual(byId[2].result.prompts.map((p) => p.name), ['process_inbox', 'weekly_review', 'distill_note', 'connect_ideas']);
  assert.match(byId[3].result.messages[0].content.text, /Distill the Snowlog note "Projects\/Alpha 2"/);
  assert.equal(byId[4].error.code, -32602);
  const names = byId[5].result.tools.map((t) => t.name);
  for (const n of ['assistant_guide', 'edit_section', 'set_property', 'list_tasks', 'toggle_task', 'move_note', 'archive_note', 'query', 'vault_health', 'recent_changes']) assert.ok(names.includes(n), n);
  assert.equal(Object.fromEntries(byId[5].result.tools.map((t) => [t.name, t.annotations])).edit_section.destructiveHint, true);
  session.lock();
});

test('the owner sees what an assistant changed and undoes it: edits, a new note, a move; not over later edits unless asked', async () => {
  const appRepo = new GitDirRepo({ dir: join(root, 'app') });
  const app = new Vault(appRepo, await C.unlockVault(await Vault.fetchVaultFile(appRepo), SECRET));
  await appRepo.fetchHead();
  await app.loadIndex();
  await app.createNote('Undo/Plan', 'first version');
  await app.createNote('Undo/Other', 'untouched');
  const { session } = newSession(agentDir);
  try {
    await ops.writeNote(session, { path: 'Undo/Plan', text: 'rewritten by the assistant' });
    await ops.createNote(session, { path: 'Undo/New', text: 'made by the assistant' });
    await ops.moveNote(session, { path: 'Undo/Other', to: 'Undo/Moved/Other' });
    await ops.appendNote(session, { path: 'Undo/Plan', text: 'and more' });

    await appRepo.fetchHead();
    await app.loadIndex();
    const changes = await app.assistantChanges();
    const mine = changes.filter((c) => c.notes.some((n) => n.path.startsWith('Undo/')));
    assert.deepEqual(mine.map((c) => c.action), ['save note', 'move note and update links', 'new note', 'save note'], 'newest first, the app\'s own commits left out');
    const [append, move, create, rewrite] = mine;
    assert.deepEqual(create.notes.map((n) => [n.path, n.created]), [['Undo/New', true]]);
    assert.deepEqual(move.notes.map((n) => [n.movedFrom, n.movedTo]), [['Undo/Other', 'Undo/Moved/Other']]);

    // The rewrite was edited again later (by the append): undoing it asks first, and nothing changes.
    const careful = await app.undoAssistantChange(rewrite);
    assert.deepEqual(careful.changedSince, ['Undo/Plan']);
    assert.equal(await app.read(app.findByPath('Undo/Plan').id), 'rewritten by the assistant\nand more\n');
    // Undoing the newest first is clean.
    assert.equal((await app.undoAssistantChange(append)).restored, 1);
    assert.equal(await app.read(app.findByPath('Undo/Plan').id), 'rewritten by the assistant');
    assert.equal((await app.undoAssistantChange(rewrite)).restored, 1);
    assert.equal(await app.read(app.findByPath('Undo/Plan').id), 'first version');
    assert.deepEqual((await app.undoAssistantChange(move)).moved, [{ from: 'Undo/Moved/Other', to: 'Undo/Other' }]);
    assert.ok(app.findByPath('Undo/Other'));
    assert.equal((await app.undoAssistantChange(create)).deleted, 1);
    assert.equal(app.findByPath('Undo/New'), null);
    // Undoing is the owner's own change, not an assistant's.
    assert.equal((await app.assistantChanges()).filter((c) => c.notes.some((n) => n.path.startsWith('Undo/'))).length, 4);
    assert.match(sh(join(root, 'app'), 'log', '-1', '--format=%s', 'origin/main'), /^Snowlog: /);
  } finally {
    session.lock();
  }
});

// The app's view of the test vault (another device), up to date.
async function appVault() {
  const appRepo = new GitDirRepo({ dir: join(root, 'app') });
  const app = new Vault(appRepo, await C.unlockVault(await Vault.fetchVaultFile(appRepo), SECRET));
  await appRepo.fetchHead();
  await app.loadIndex();
  return { appRepo, app };
}

// Runs `change` on the app (another device) right before the agent's first commit, which then gets a 409.
function beforeFirstCommit(v, appRepo, app, change) {
  const commit = v.commit.bind(v);
  let done = false;
  v.commit = async (...args) => {
    if (!done) {
      done = true;
      await appRepo.fetchHead();
      await app.loadIndex();
      await change();
    }
    return commit(...args);
  };
  return () => { v.commit = commit; };
}

test('with secret hiding off, a path that looks like a secret is found like any other', async () => {
  const { appRepo, app } = await appVault();
  const hidden = ['github', 'pat', 'B'.repeat(30)].join('_');
  const path = `Plain/${hidden}`;
  await app.createNote(path, 'visible when hiding is off');
  await app.patchSettings({ ai: { mode: 'all', folders: [], hideSecrets: false } });
  const { session } = newSession(agentDir);
  try {
    assert.equal((await ops.readNote(session, { path })).text, 'visible when hiding is off');
  } finally {
    await appRepo.fetchHead();
    await app.loadIndex();
    await app.patchSettings({ ai: { mode: 'all', folders: [] } });
    session.lock();
  }
});

test('a template is looked up in the templates folder first, so a note elsewhere with its name is no ambiguity', async () => {
  const { appRepo, app } = await appVault();
  await app.createNote('Tpl folder/Standup', '# Standup from the folder');
  await app.createNote('Elsewhere/Standup', 'just a note');
  await app.patchSettings({ templatesFolder: 'Tpl folder' });
  const { session } = newSession(agentDir);
  try {
    await ops.createNote(session, { path: 'Meetings/Monday', template: 'Standup' });
    assert.match((await ops.readNote(session, { path: 'Meetings/Monday' })).text, /# Standup from the folder/);
  } finally {
    await appRepo.fetchHead();
    await app.loadIndex();
    await app.patchSettings({ templatesFolder: undefined });
    session.lock();
  }
});

test('an agent save on a note deleted on another device meanwhile says so', async () => {
  const { appRepo, app } = await appVault();
  await app.createNote('Gone/Soon', 'here');
  const { session } = newSession(agentDir);
  const v = await session.open({ refresh: true });
  const restore = beforeFirstCommit(v, appRepo, app, () => app.deleteNote(app.findByPath('Gone/Soon').id));
  try {
    await assert.rejects(ops.appendNote(session, { path: 'Gone/Soon', text: 'more' }), (e) => {
      assert.equal(e.code, 'not_found');
      assert.match(e.message, /deleted on another device/);
      return true;
    });
  } finally {
    restore();
    session.lock();
  }
});

test('a move whose linking note changed on another device meanwhile moves nothing and says why', async () => {
  const { appRepo, app } = await appVault();
  await app.createNote('Busy move/Target', 'target');
  const linker = await app.createNote('Busy move/Linker', 'see [[Busy move/Target]]');
  const { session } = newSession(agentDir);
  const v = await session.open({ refresh: true });
  const restore = beforeFirstCommit(v, appRepo, app, async () => {
    await app.read(linker);
    await app.saveNote(linker, 'see [[Busy move/Target]]\nadded elsewhere');
  });
  try {
    await assert.rejects(ops.moveNote(session, { path: 'Busy move/Target', to: 'Busy move/Moved' }), (e) => e.code === 'busy');
    await appRepo.fetchHead();
    await app.loadIndex();
    assert.ok(app.findByPath('Busy move/Target'), 'not moved');
    assert.equal(await app.read(linker), 'see [[Busy move/Target]]\nadded elsewhere');
  } finally {
    restore();
    session.lock();
  }
});
