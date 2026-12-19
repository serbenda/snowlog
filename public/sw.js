// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Snowlog service worker: stores the web app itself (HTML, CSS, JS and icon) so it opens offline.
// It never stores anything from GitHub or the sign-in: offline notes come from the app's encrypted
// cache (IndexedDB), not from here.

const VERSION = 'snowlog-v31';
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
  // No skipWaiting: a new version waits until every page on the old one is gone, then takes over on the next
  // navigation. This keeps a page on one generation for its whole life — the new worker never serves its (new)
  // modules to a page that already loaded the old HTML (which would mix a new index.html with old JS/CSS).
  ev.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)));
});

self.addEventListener('activate', (ev) => {
  // Deletes older generations, then controls open-but-uncontrolled pages. With no skipWaiting this runs only once
  // the old generation's pages have closed, so claim() can't switch a live page's generation.
  ev.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// A fetch really abandoned after `ms` (an AbortController, not an ignored timeout promise), so a slow or captive
// link doesn't hold a request open.
function fetchWithTimeout(req, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(req, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

// The VERSION cache is one immutable generation of the shell: it is filled only by install's addAll(SHELL) and is
// never written from fetch. Every request a worker serves — the page AND its modules — comes from that one
// generation, so a page always runs HTML and modules of the same release; the fetch handler can't blend a newer
// deploy's index.html with this generation's code. A new release ships a new VERSION whose install fills a new
// cache and, with no skipWaiting, waits until the old pages close before activating and serving the next navigation.
//   - navigations (the app's page) AND subresources: cache-first from this worker's generation (HTML and modules
//     match, and the local-first app opens at once offline or on a flaky link);
//   - anything not in the shell (or a navigation before install finished): the network, not written to the cache;
//   - GitHub and sign-in (cross-origin) and the portable files never go through here.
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

  // The app's own page is kept under one key ('index.html', with or without a query); any other page opened in the
  // tab (the portable file) keeps its own, so it never replaces the app offline.
  const scope = new URL(self.registration.scope).pathname;
  const isApp = req.mode === 'navigate' && (url.pathname === scope || url.pathname === `${scope}index.html`);
  const key = isApp ? 'index.html' : req;
  ev.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(key, { ignoreSearch: true });
    if (hit) return hit;
    return fetchWithTimeout(req, 5000);
  })());
});
