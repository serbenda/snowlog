// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

test('the service worker stores every module of the web app', () => {
  for (const f of readdirSync(new URL('../public/js/', import.meta.url))) {
    assert.ok(sw.includes(`'js/${f}'`), `js/${f} is missing from sw.js`);
  }
  for (const f of ['index.html', 'css/app.css', 'icon.svg', 'manifest.webmanifest']) assert.ok(sw.includes(`'${f}'`), f);
});

test('the service worker stores nothing from other origins (GitHub, sign-in)', () => {
  assert.match(sw, /url\.origin !== self\.location\.origin\) return;/);
  assert.ok(!/api\.github\.com|workers\.dev/.test(sw));
});

test('the network timeout aborts the request and always clears its timer', () => {
  assert.match(sw, /new AbortController\(\)/);
  assert.match(sw, /fetch\(req, \{ signal: controller\.signal \}\)/);
  assert.match(sw, /setTimeout\(\(\) => controller\.abort\(\), 5000\)/);
  assert.match(sw, /finally \{\s*clearTimeout\(timer\);/);
  assert.ok(!sw.includes('Promise.race(['));
});

// P29: the versioned shell is served cache-first (fast offline/flaky-network startup); navigations stay
// network-first so a new deployment wins; the cache generation is bumped when the behaviour/shell changes.
test('the versioned shell is cache-first and navigations are network-first', () => {
  // A navigation tries the network first, then the cached index.html.
  assert.match(sw, /if \(req\.mode === 'navigate'\) \{[\s\S]*?const res = await fetch\(req, \{ signal: controller\.signal \}\);[\s\S]*?cache\.match\('index\.html'/);
  // The shell: a cache hit is returned before any fetch (cache-first).
  assert.match(sw, /const hit = await cache\.match\(req, \{ ignoreSearch: true \}\);\s*if \(hit\) return hit;/);
  // The cache generation moved on from v29 (new behaviour and changed shell files).
  assert.match(sw, /const VERSION = 'snowlog-v30';/);
});
