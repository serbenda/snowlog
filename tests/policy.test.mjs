// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { policyOf, ownerAllowed, lockMinutes, policyProblems } from '../public/js/policy.js';
import { CONFIG } from '../public/js/config.js';
import { ownerOfRemote, agentRefusal } from '../agent/mcp.js';

test('policyOf: nothing set allows everything; wrong values fall back to the defaults', () => {
  const open = { allowedOwners: [], maxLockMinutes: 240, localFolders: true, portable: true, backups: 'all', agentAccess: true };
  assert.deepEqual(policyOf({}), open);
  assert.deepEqual(policyOf({ policy: null }), open);
  assert.deepEqual(policyOf({ policy: { maxLockMinutes: 'x', backups: 'some', localFolders: 'no', agentAccess: 0 } }), open);
  assert.deepEqual(policyOf({ policy: { allowedOwners: ['Acme', ' acme-labs '], maxLockMinutes: 15, localFolders: false, portable: false, backups: 'encrypted', agentAccess: false } }),
    { allowedOwners: ['acme', 'acme-labs'], maxLockMinutes: 15, localFolders: false, portable: false, backups: 'encrypted', agentAccess: false });
  assert.equal(policyOf({ policy: { maxLockMinutes: 999 } }).maxLockMinutes, 240);
});

test('policyOf: a wrong owner name is an error, not a silent open door', () => {
  for (const bad of ['acme/notes', '', '-acme', 'a b']) {
    assert.throws(() => policyOf({ policy: { allowedOwners: [bad] } }), /allowedOwners/);
  }
});

test('ownerAllowed and lockMinutes', () => {
  const p = policyOf({ policy: { allowedOwners: ['acme'], maxLockMinutes: 15 } });
  assert.ok(ownerAllowed(p, 'ACME'));
  assert.ok(!ownerAllowed(p, 'someone'));
  assert.ok(ownerAllowed(policyOf({}), 'someone'));
  assert.equal(lockMinutes(p, 60), 15);
  assert.equal(lockMinutes(p, 5), 5);
  assert.equal(lockMinutes(p, undefined), 10);
  assert.equal(lockMinutes(policyOf({}), 60), 60);
});

test('policyProblems: the shipped config.js keeps its own rules', () => {
  assert.deepEqual(policyProblems(CONFIG), []);
  assert.deepEqual(policyProblems({ notesRepo: { owner: 'me' }, lockAfterMinutes: 30, policy: { allowedOwners: ['acme'], maxLockMinutes: 15 } }),
    ['notesRepo.owner is not in policy.allowedOwners', 'lockAfterMinutes is longer than policy.maxLockMinutes']);
});

test('agent server: owner from the remote address, and refused when the rules say so', () => {
  assert.equal(ownerOfRemote('https://github.com/acme/notes.git'), 'acme');
  assert.equal(ownerOfRemote('https://x-access-token@acme.ghe.com/acme/notes'), 'acme');
  assert.equal(ownerOfRemote('git@github.com:Acme/notes.git'), 'Acme');
  assert.equal(ownerOfRemote('ssh://git@ghe.example.com:2222/acme/notes.git'), 'acme');
  assert.equal(ownerOfRemote('/local/path'), null);
  assert.equal(agentRefusal(policyOf({}), null), null);
  assert.match(agentRefusal(policyOf({ policy: { agentAccess: false } }), null), /agentAccess/);
  const p = policyOf({ policy: { allowedOwners: ['acme'] } });
  assert.equal(agentRefusal(p, 'git@github.com:acme/notes.git'), null);
  assert.match(agentRefusal(p, 'git@github.com:other/notes.git'), /allowedOwners/);
  assert.match(agentRefusal(p, null), /allowedOwners/);
});

test('the app applies the rules where it offers each thing', () => {
  const app = readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');
  assert.match(app, /if \(!ownerAllowed\(POLICY, r\.owner\)\)/);
  assert.match(app, /POLICY\.localFolders \? h\('button'/);
  assert.equal((app.match(/!POLICY\.portable \? null/g) || []).length, 2);
  assert.match(app, /lockMinutes\(POLICY, WS\.lockAfterMinutes\) \* 60000\) lock\(\)/);
  assert.match(app, /async function backupNow\(\) \{\n {2}if \(!S\.vault \|\| !canBackUp\(\)\) return;/);
  assert.match(app, /async function exportZip\(\) \{\n {2}if \(!S\.vault \|\| \(!S\.local && !canExportPlain\(\)\) \|\| !canBackUp\(\)\) return;/);
});

test('build-portable: builds nothing when the rules leave the portable files out', () => {
  // A copy of the build with a different config is not practical here: check the rule is read before any output.
  const src = readFileSync(new URL('../scripts/build-portable.mjs', import.meta.url), 'utf8');
  assert.ok(src.indexOf('if (!POLICY.portable') < src.indexOf('writeFileSync(OUT'));
  const out = join(mkdtempSync(join(tmpdir(), 'snowlog-policy-')), 'p.html');
  execFileSync('node', [new URL('../scripts/build-portable.mjs', import.meta.url).pathname, out]);
  assert.ok(readFileSync(out, 'utf8').includes('snowlog-b50d2624'));
});
