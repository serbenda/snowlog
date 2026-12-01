// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const out = join(mkdtempSync(join(tmpdir(), 'portable-')), 'snowlog-portable.html');
execFileSync(process.execPath, ['scripts/build-portable.mjs', out]);
const html = readFileSync(out, 'utf8');
const script = html.match(/<script>([\s\S]*)<\/script>\n<\/body>/)[1];
const style = html.match(/<style>([\s\S]*?)<\/style>/)[1];
const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)[1];
const sha = (s) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;

test('a single file: no modules, no external resources', () => {
  assert.ok(!/<script[^>]+src=/.test(html));
  assert.ok(!/<link[^>]+stylesheet/.test(html));
  assert.ok(!/(src|href)="(?!data:|#|snowlog-portable\.html)[^"]+"/.test(html.replace(script, '').replace(style, '')));
  assert.ok(!/^\s*(import|export)\s/m.test(script));
  assert.match(script, /CONFIG\.mode = 'portable';/);
  assert.doesNotThrow(() => new Function(script));
});

test('the CSP forbids every connection and only allows its own code', () => {
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /connect-src 'none'/);
  assert.ok(csp.includes(`script-src ${sha(script)}`));
  assert.ok(csp.includes(`style-src ${sha(style)}`));
  assert.ok(!csp.includes('unsafe'));
});

test('the GitHub variant: the same single file, which can only connect to the configured GitHub API', async () => {
  const { CONFIG } = await import('../public/js/config.js');
  const gOut = join(mkdtempSync(join(tmpdir(), 'portable-')), 'snowlog-portable-github.html');
  execFileSync(process.execPath, ['scripts/build-portable.mjs', '--github', gOut]);
  const g = readFileSync(gOut, 'utf8');
  const gScript = g.match(/<script>([\s\S]*)<\/script>\n<\/body>/)[1];
  const gCsp = g.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)[1];
  const connect = gCsp.match(/connect-src ([^;]*)/)[1].split(' ').sort();
  assert.deepEqual(connect, [...new Set([new URL(CONFIG.github.api).origin, new URL(CONFIG.github.graphql).origin])].sort());
  assert.ok(!connect.includes(new URL(CONFIG.authWorker).origin), 'no sign-in Worker: personal tokens only');
  assert.match(gScript, /CONFIG\.mode = 'portable';\nCONFIG\.portableGithub = true;/);
  assert.ok(gCsp.includes(`script-src ${sha(gScript)}`));
  assert.match(gCsp, /default-src 'none'/);
  assert.ok(!gCsp.includes('unsafe'));
  // Apart from the CSP, the switch and the title, it is the same file as the offline one.
  const strip = (s) => s.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '').replace(/<!-- Snowlog portable[^>]*-->/, '')
    .replace(/<title>[^<]*<\/title>/, '').replace('\nCONFIG.portableGithub = true;', '');
  assert.equal(strip(g), strip(html));
  // And the offline file still has no way to connect.
  assert.ok(!script.includes('CONFIG.portableGithub = true'));
});
