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
  assert.match(sw, /setTimeout\(\(\) => controller\.abort\(\), ms\)/);
  assert.match(sw, /\.finally\(\(\) => clearTimeout\(timer\)\)/);
  assert.match(sw, /fetchWithTimeout\(req, 5000\)/);
  assert.ok(!sw.includes('Promise.race(['));
});

// P29 (part B, Codex finding 3): the app page and its modules are served from one immutable cache generation, so
// an old worker can't blend a new deployment's index.html with its own old JS/CSS. Navigations are cache-first
// like subresources, there is no skipWaiting, and the fetch handler never writes to the generation cache.
test('navigations and subresources are cache-first from one immutable generation (no generation mixing)', () => {
  // No skipWaiting() call: a live page keeps its generation until it closes; the new worker takes over a later
  // navigation. (The word may still appear in a comment explaining why, so match the actual call.)
  assert.ok(!/\bskipWaiting\s*\(/.test(sw), 'the worker must not call skipWaiting() (that would switch a live page\'s generation)');
  // The app page is served under one key, cache-first, exactly like the subresources.
  assert.match(sw, /const key = isApp \? 'index\.html' : req;/);
  assert.match(sw, /const hit = await cache\.match\(key, \{ ignoreSearch: true \}\);\s*if \(hit\) return hit;/);
  // The VERSION cache is immutable: only install's addAll fills it; the fetch handler never writes to it.
  const fetchHandler = sw.slice(sw.indexOf("addEventListener('fetch'"));
  assert.ok(!/cache\.put\(/.test(fetchHandler), 'the fetch handler must not write to the generation cache');
  // The generation moved on (a new release: engine re-copy, editor i18n, app/github fixes).
  assert.match(sw, /const VERSION = 'snowlog-v32';/);
});
