// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Snowlog service worker: stores the web app itself (HTML, CSS, JS and icon) so it opens offline.
// It never stores anything from GitHub or the sign-in: offline notes come from the app's encrypted
// cache (IndexedDB), not from here.

const VERSION = 'snowlog-v30';
const SHELL = [
  './',
  'index.html',
  'css/app.css',
  'css/sketch.css',
  'fonts/caveat.woff',
  'icon.svg',
  'manifest.webmanifest',
  'js/app.js',
  'js/aiscope.js',
  'js/auth.js',
  'js/backup.js',
  'js/cache.js',
  'js/capture.js',
  'js/config.js',
  'js/crypto.js',
  'js/drawing.js',
  'js/editor.js',
  'js/examples.js',
  'js/github.js',
  'js/graph.js',
  'js/i18n.js',
  'js/i18n-es.js',
  'js/i18n-fr.js',
  'js/i18n-pt.js',
  'js/i18n-de.js',
  'js/i18n-it.js',
  'js/i18n-zh.js',
  'js/i18n-ja.js',
  'js/import.js',
  'js/kanban.js',
  'js/kvdir.js',
  'js/links.js',
  'js/localvault.js',
  'js/markdown.js',
  'js/merge.js',
  'js/noteindex.js',
  'js/policy.js',
  'js/members.js',
  'js/shared.js',
  'js/properties.js',
  'js/query.js',
  'js/related.js',
  'js/review.js',
  'js/search.js',
  'js/secrets.js',
  'js/sketch-editor.js',
  'js/sketch-render.js',
  'js/sketch-scene.js',
  'js/sketch-stroke.js',
  'js/sketch-templates.js',
  'js/sketch-textdiagram.js',
  'js/templates.js',
  'js/vault.js',
  'js/welcome.js',
  'js/zip.js',
];

self.addEventListener('install', (ev) => {
  ev.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Network first (to always have the latest version); if there is none, the stored copy.
self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  const url = new URL(req.url);
  // Shared from another app (the system's share sheet, manifest "share_target"): handed to the page after "#", which
  // is never sent to a server, and nothing is stored here. The page turns it into a note in the inbox.
  if (req.method === 'POST' && url.origin === self.location.origin && url.searchParams.has('share-target')) {
    ev.respondWith((async () => {
      let shared = {};
      try {
        const form = await req.formData();
        for (const k of ['title', 'text', 'url']) shared[k] = String(form.get(k) || '');
      } catch { shared = {}; }
      return Response.redirect(`${self.registration.scope}#share=${encodeURIComponent(JSON.stringify(shared))}`, 303);
    })());
    return;
  }
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (/\/snowlog-portable(-github)?\.html$/.test(url.pathname)) return;

  // Navigations are network-first (with a 5 s bound): a new deployment's index.html wins when online, and the
  // cached shell is the offline fallback. Only the app's own page is kept as that shell.
  if (req.mode === 'navigate') {
    ev.respondWith((async () => {
      const cache = await caches.open(VERSION);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(req, { signal: controller.signal });
        const scope = new URL(self.registration.scope).pathname;
        const isApp = url.pathname === scope || url.pathname === `${scope}index.html`;
        if (res.ok && res.type === 'basic' && isApp) cache.put('index.html', res.clone());
        return res;
      } catch (e) {
        const hit = await cache.match('index.html', { ignoreSearch: true });
        if (hit) return hit;
        throw e;
      } finally {
        clearTimeout(timer);
      }
    })());
    return;
  }

  // The versioned shell (CSS/JS/fonts/icons) is cache-first: the cache is keyed by VERSION and immutable for that
  // version, so a cached asset is served with no network round trip (fast startup offline or on flaky networks). A
  // new deployment bumps VERSION, so the next load installs a fresh service worker and re-caches. A miss is fetched
  // (with a 5 s bound) and cached.
  ev.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(req, { signal: controller.signal });
      if (res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    } finally {
      clearTimeout(timer);
    }
  })());
});
