# Worklog

> The **context** of each change: what, why, what was rejected, commits, how it was tested and what is pending.
> Maintained by the agent with the `record-changes` skill. New entries **on top**.
> In full mode, user-visible changes go once per phase in [CHANGELOG.md](../CHANGELOG.md); the current status is in [STATE.md](STATE.md).

<!--
## YYYY-MM-DD — Short title of the change
- **Phase / issue:** P03 · #12 (or "—")
- **What:**
- **Why:**
- **Rejected:**
- **Files:**
- **Commits:**
- **Tested:**
- **Pending:**
-->

## 2026-12-22 — P33: responsive editing in large notes (incremental highlight)
- **Phase / issue:** [P33](phases/P33-responsive-large-note-editing.md)
- **What:** Made per-keystroke editor work bounded by the edit, not the note size, on BOTH axes — CPU
  (tokenization) and DOM. `editor.js`: split the per-line highlight body into `hlOther`/`hlLine` with an explicit
  `{ front, fence }` cross-line state; `tokenizeAll` records each line's markup and the state entering it;
  `highlightLines(text)` is the full-document entry and `highlight(text) = highlightLines(text).join('\n')` stays
  byte-identical. `highlightIncremental(prev, text)` re-tokenizes only from the first changed line and STOPS once the
  source line and the entering `{ front, fence }` state reconverge with the cache (a fence/frontmatter toggle
  cascades only until the state matches again); it returns `tokenized` for tests and its `markup` equals
  `highlightLines` exactly. Added `HL_PLAIN_CHARS = 100000` degradation, `diffLines` (changed run as prefix/suffix),
  and `growOnly(inputType, collapsed, isComposing)`. `app.js`: the highlight `<pre>` is one `<span class="hl-line">`
  per line (each ending in its newline); `paintHighlight` calls `highlightIncremental` with a cache (`hlCache`) and
  diffs the markup for the DOM, rebuilding only the changed line nodes (full-rebuild fallback if the cache drifts
  from the live DOM); `resetHighlight` clears it on lock. `autosize` always reset-and-measures (no height fast path)
  and preserves `#view`'s scroll across the reset so editing mid-note doesn't jump the scroll.
- **Why:** The 2026-12-07 audit flagged that large notes do full-document work per keystroke (full re-highlight +
  height measure), so typing in a long note janks. Three Codex adversarial passes refined it: (1) a first cut was
  only DOM-incremental (still `highlightLines(fullText)` = O(note) tokenize/escape per keystroke); (2) an autosize
  fast path keyed on net length left a too-tall box for a net-longer edit that needs less height; (3) even keying it
  on a collapsed insertion was wrong — inserting a space can split a too-wide word and REDUCE the wrapped height
  without removing anything. Settled design: the incremental tokenization is the real win, and the autosize reflow
  (one cheap layout, the pre-P33 behaviour) is always done — no fast path to get wrong.
- **Rejected:** Debouncing the highlight (the textarea text is transparent — the colours ARE the visible text, so a
  debounce would make typed characters lag); an autosize fast path keyed on net length, then on a collapsed insertion
  (both proved wrong above — dropped for always-remeasure, which is correct and what the app did pre-P33); viewport
  virtualization / a CodeMirror rewrite / a highlight Web Worker (out of scope; the incremental lexer suffices).
- **Files:** public/js/editor.js, public/js/app.js, tests/editor.test.mjs, tests/e2e/flows.e2e.mjs, docs/phases/P33-responsive-large-note-editing.md, docs/STATE.md, docs/ROADMAP.md, CHANGELOG.md, docs/WORKLOG.md
- **Commits:** cc771bf (first cut) + 34dd131 (incremental tokenization + inputType autosize) + this one (drop the
  autosize fast path for always-remeasure + preserve scroll, from the confirmation review).
- **Tested:** `npm test` (371, incl. `highlightIncremental` byte-identity + a 400-edit random fuzz, `tokenized===1`
  for a mid-line edit of a 1,000-line note, the fence cascade staying bounded, the plain-text threshold crossing,
  `diffLines`); `npm run test:e2e` (47, the large-note MutationObserver flow with caret/scroll + threshold, and a
  "text box re-measures correctly…" flow covering a replacement, an IME commit, undo AND a mid-line space that
  reduces a wrapped 3-line value to 2, plus the node-based highlight flow for normal notes); Semgrep `p/default` (no
  finding in the changed production code; one pre-existing test-helper finding at editor.test.mjs:14 unrelated);
  `check-records.sh`, `test-check-records.sh`, `test-guard.sh`, `test-githooks.sh`; both portable builds.
- **Pending:** —

## 2026-12-21 — P32: name the final engine commit (f99a8e7) in the summary lines
- **Phase / issue:** [P32](phases/P32-sketch-accessible-model-and-lock.md)
- **What:** The ROADMAP P32 row and the phase Goal named only the first-copy commit 9c7adaf; updated them to the
  landed commit f99a8e7 (9c7adaf's P32+P33 plus #63's sceneFrom for parse-once). The detailed narrative already
  documented the 9c7adaf→f99a8e7 journey.
- **Why:** A review nit: the two summary lines were stale after the parse-once re-copy from f99a8e7.
- **Rejected:** Rewriting the historical narrative lines (they correctly describe both copies).
- **Files:** docs/ROADMAP.md, docs/phases/P32-sketch-accessible-model-and-lock.md, docs/WORKLOG.md
- **Commits:** this one.
- **Tested:** docs only; `scripts/check-records.sh`.
- **Pending:** —

## 2026-12-21 — P32: parse a drawing once on open via the engine's sceneFrom (#63)
- **Phase / issue:** [P32](phases/P32-sketch-accessible-model-and-lock.md)
- **What:** Adopted parse-once in `public/js/drawing.js` `loadDrawing`. It already `JSON.parse`s the file once (for
  the `lostOnOpen` compare) and then called `parseScene(text)`, which parsed the JSON a second time. Now it imports
  the engine's newly exported `sceneFrom` and hands it the already-parsed object (`sceneFrom(data)`) instead of
  re-parsing the text. `parseScene(text)` is exactly `JSON.parse(text)` followed by `sceneFrom`, so validation and
  errors are identical: a valid scene returns the same within-limit scene; an over-limit scene is still cut to the
  limits (never thrown — only `serializeScene` throws `over_limits`); a non-JSON file still throws `bad_file` at the
  one `JSON.parse`; a valid-JSON non-drawing still throws `bad_file` via `sceneFrom`. `loadDrawing`'s return and
  throws are unchanged. `readDrawing`/`mergeDrawing` still use `parseScene` (bytes-only paths).
- **Why:** The P32 deferral ("parse-once pending bsketch #63 in main") is resolved: bsketch #63/P34 merged to main
  (f99a8e7) exporting `sceneFrom`, so the double parse on every drawing open can go without hand-editing the engine.
- **Rejected:** Keeping the second parse (now needless work on every open); hand-editing the copied engine (the
  export came from the re-copy instead).
- **Files:** public/js/drawing.js, tests/drawing.test.mjs
- **Commits:** this one.
- **Tested:** `node --test tests/drawing.test.mjs` 8/8 incl. a new regression that counts `JSON.parse` during one
  `loadDrawing` (exactly 1) and asserts identical valid / over-limit (cut) / non-JSON+non-drawing (`bad_file`)
  behaviour; full `npm test`/e2e below.
- **Pending:** —

## 2026-12-21 — P32: re-copy the engine from bsketch main (sceneFrom export, #63)
- **Phase / issue:** [P32](phases/P32-sketch-accessible-model-and-lock.md)
- **What:** Re-copied the engine with `scripts/update-sketch.mjs` from a fresh scratch worktree of bsketch
  `origin/main` at **f99a8e7** (bsketch #63/P34 merged), removed afterwards. The only content delta from the
  previous copy (9c7adaf) is `sketch-scene.js`: the internal `sceneFrom` is now `export function sceneFrom(data)`
  (plus an expanded doc comment) — its body, `parseScene` (still `JSON.parse` + `sceneFrom`), the `over_limits` and
  `mergeScenes` `conflict`/`limit` contracts, and every other engine file are otherwise byte-identical (the other
  six files changed only by the header commit line). Faithful copy: re-running the copier yields no further diff.
  Service worker `VERSION` bumped `snowlog-v32`→`snowlog-v33` so the cache-first shell delivers the matched new
  generation (the new engine export plus the `drawing.js` that consumes it); `sw.test.mjs` updated.
- **Why:** To pick up the exported `sceneFrom` so Snowlog can parse a drawing once on open (the P32 deferral),
  refreshing the engine copy per the copy rule rather than hand-editing it.
- **Rejected:** Cherry-picking just the export into the copied file (forbidden hand-edit — re-copy the whole engine).
- **Files:** public/js/sketch-*.js, public/css/sketch.css, public/sw.js, tests/sw.test.mjs
- **Commits:** this one.
- **Tested:** `git diff` confirms the only engine content change is the `sceneFrom` export; idempotent re-copy; both
  portable builds (47 modules); full `npm test`/e2e below.
- **Pending:** adopt the parse-once in `drawing.js` (next commit).

## 2026-12-21 — P32: close the drawing-engine accessible-model + lock re-copy
- **Phase / issue:** [P32](phases/P32-sketch-accessible-model-and-lock.md)
- **What:** Closed P32. P33's lock is inherited transparently (additive `enforceLock`), no Snowlog change;
  `sceneFrom` parse-once deferred (not exported in bsketch main 9c7adaf). Filled the phase Result, flipped ROADMAP
  to ✅, updated STATE, CHANGELOG (the screen-reader-navigable drawing list; the lock invariant) and RISKS R-008.
- **Why:** Close out the re-copy per `/close-phase`: the engine is current with bsketch's accessibility + lock work
  and Snowlog follows the session language and the retargeted role, with every prior contract intact.
- **Rejected:** Hand-editing the engine for `sceneFrom` (forbidden; deferred instead).
- **Files:** docs/phases/P32-sketch-accessible-model-and-lock.md, docs/ROADMAP.md, docs/STATE.md, CHANGELOG.md,
  docs/RISKS.md, docs/WORKLOG.md
- **Commits:** this one.
- **Tested:** whole-phase re-verification (see below): `npm test` 363/363; `npm run test:e2e` 45/45 (Chrome);
  Semgrep `p/default` 0 findings; check-records, test-check-records, test-githooks, test-guard all pass; both
  portable builds (47 modules, ~1365 KB); live CDP interface check (two-device: device A injects a structured scene
  in English, device B opens it in Spanish) at 375/768/1280 light+dark — the accessible list and every option are in
  Spanish ("Elementos del dibujo"; "rectángulo: Hola", "elipse, agrupado" ×2, "marco: Plano", "línea, bloqueado",
  "rombo, en el marco Plano"), `role="application"` on `.sk-stage`, no overflow, no console errors. (`shellcheck` not
  installed locally — CI runs it; no shell script changed.)
- **Pending:** `sceneFrom` parse-once in `loadDrawing` once bsketch #63/P34 reaches main; a real VoiceOver/NVDA pass
  on the embedded editor (owner device check, R-004).

## 2026-12-21 — P32: retarget the drawing accessibility e2e assertions to the .sk-stage surface
- **Phase / issue:** [P32](phases/P32-sketch-accessible-model-and-lock.md)
- **What:** Role-rescoping adaptation. bsketch P32 moved `role="application"` and the `Drawing canvas` `aria-label`
  from the editor root (`.sk-editor`, now a labelled `group`) to the `.sk-stage` drawing surface, and made the
  `<canvas>` `aria-hidden`. Snowlog's own code needed no change — it drives the editor only through the public API
  (`createSketch`→`root`/`.focus()`/`.getScene()`/`.destroy()`) and uses `.sk-editor` only as a CSS-variable
  carrier (`.drawing .sk-editor` in `app.css`, which still cascades to the stage). The one adaptation was in the e2e
  translated-editor flow: the `Drawing canvas` label assertion moved from `.sk-canvas` to `.sk-stage`, plus new
  assertions that `role="application"` is on `.sk-stage` and the accessible list's label is Spanish
  ("Elementos del dibujo").
- **Why:** The old e2e read the translated `aria-label` off `.sk-canvas`, which after P32 is `aria-hidden` with no
  label; the label is now on the focusable application surface. The retarget keeps the test green and strengthens
  it to assert the role rescoping and the accessible-list language.
- **Rejected:** Retargeting `.drawing .sk-editor` in `app.css` (it themes via CSS variables that cascade to the
  stage — no change needed).
- **Files:** tests/e2e/flows.e2e.mjs
- **Commits:** this one.
- **Tested:** `npm run test:e2e` 45/45 in Chrome (the retargeted translated-editor flow passes).
- **Pending:** —

## 2026-12-21 — P32: translate the accessible scene-model strings into the editor's session language
- **Phase / issue:** [P32](phases/P32-sketch-accessible-model-and-lock.md)
- **What:** Translated the 7 new engine seam strings bsketch P32 added for the accessible elements list into all 7
  non-English dictionaries (`i18n-{es,fr,pt,de,it,zh,ja}.js`), so the off-screen screen-reader list follows the
  session language via the existing `sketchT`/`t` seam Snowlog passes into `createSketch`: `Drawing elements` (the
  listbox label), the list's sr-only instruction / `aria-describedby`, `{type}: {text}` (element option name),
  `in frame {name}`, `grouped`, `locked`, and `{n} more elements; open the search to find one` (the overflow entry),
  with `{holes}` preserved. The pre-existing P29 `Bold`→stroke-width override and the `Drawing`/`Whiteboard`/
  `Drawing canvas` surface labels were already present and kept. Also hardened `tests/i18n.test.mjs`: the engine-seam
  extractor now also catches a single string-literal prose child of `ui('tag', {…}, '…')` — `ui()` runs string
  children through `tr()`, so the list's `aria-describedby` instruction is a runtime seam string the old scan
  (which saw only `tr(…)`, `title`/`aria-label` and concatenations) missed; the scan now proves it (and any future
  bare-child prose string on re-copy) is translated in all languages.
- **Why:** P29 part B made the drawing editor follow the session language through the `t` seam; the accessible list
  P32 adds is new editor UI with new strings, which must follow it too (the acceptance criterion). The extractor
  gap is the same class P29/P30 hardened the test against ("so it can't go stale on a re-copy").
- **Rejected:** Hand-listing the new strings in the test (would go stale on the next re-copy — extract structurally
  instead); leaving the list instruction English (it is shown to screen-reader users, who read the session language).
- **Files:** public/js/i18n-es.js, i18n-fr.js, i18n-pt.js, i18n-de.js, i18n-it.js, i18n-zh.js, i18n-ja.js,
  tests/i18n.test.mjs
- **Commits:** this one.
- **Tested:** `node --test tests/i18n.test.mjs` 5/5 (the direct + indirect seam scans require every new string in all
  7 dicts; the hardened scan now extracts the list instruction and the two pre-existing prose children too); full
  `npm test`/e2e after the verification step.
- **Pending:** re-verify the P28/P29/P30/P31 contracts; the Spanish CDP interface check and close.

## 2026-12-21 — P32: re-copy the drawing engine from bsketch main (accessible model + editor-wide lock)
- **Phase / issue:** [P32](phases/P32-sketch-accessible-model-and-lock.md)
- **What:** Re-copied the drawing engine with `scripts/update-sketch.mjs` from a clean scratch worktree of bsketch
  `origin/main` at **9c7adaf** (removed afterwards): `public/js/sketch-*.js` and `public/css/sketch.css` now carry
  9c7adaf. Brings bsketch's P32 (an off-screen accessible scene listbox, the exported `sceneModel`,
  `role="application"` moved from the editor root to the `.sk-stage` surface, new i18n seam strings, a
  `.sk-scene-list`/`.sk-stage:focus-visible` CSS block) and P33 (the central `enforceLock` editor-wide lock
  invariant). `sketch-editor.js` +421 / `sketch.css` +16; `sketch-scene.js` (and render/stroke/templates/textdiagram)
  changed by the header line only — the `scene.js` `over_limits`/`mergeScenes` contracts Snowlog depends on are
  byte-identical. Bumped the service worker `VERSION` `snowlog-v31`→`snowlog-v32` so returning users' cache-first
  shell picks up the new engine generation (same convention as the earlier engine-copy commits); updated the
  `sw.test.mjs` assertion to match.
- **Why:** The engine is a copy from bsketch (AGENTS.md / ARCHITECTURE), refreshed only with the copier; bsketch
  merged P32/P33 to main since Snowlog's last copy (23bee57). The shell file-name list is unchanged, but the engine
  content changed, so the SW generation is bumped (as in 6fcbfcf) to deliver it.
- **Rejected:** Hand-editing the copied engine (forbidden); skipping the SW version bump (returning users would keep
  the old engine behind the cache-first shell).
- **Files:** public/js/sketch-*.js, public/css/sketch.css, public/sw.js, tests/sw.test.mjs
- **Commits:** this one.
- **Tested:** idempotent re-copy (a second run yields no further diff); imports resolve to `./sketch-*.js` only; both
  portable builds (47 modules, ~1365 KB); `npm test`/e2e run after the i18n + verification commits.
- **Pending:** translate the new P32 seam strings into the 7 non-English dicts (next commit); re-verify the
  P28/P29/P30/P31 contracts; the Spanish CDP interface check and close.

## 2026-12-21 — P32: plan the drawing-engine re-copy for its accessible model and editor-wide lock
- **Phase / issue:** [P32](phases/P32-sketch-accessible-model-and-lock.md)
- **What:** Opened phase P32: re-copy the drawing engine from bsketch main 9c7adaf to pick up bsketch's P32 (an
  accessible off-screen scene listbox; `role="application"` moved from the editor root to the `.sk-stage` surface;
  new i18n seam strings) and P33 (a central `enforceLock` editor-wide lock invariant, additive — no embedder change).
  Snowlog adapts by translating the new accessible-list seam strings into the 7 non-English dicts via the existing
  `sketchT`/`t` seam and retargeting any `.sk-editor`-as-application assumption to `.sk-stage`. Phase file, ROADMAP
  row, STATE, this entry.
- **Why:** The owner asked (2026-12-21) to continue the backlog and bring the engine's accessibility + lock work to
  Snowlog. The engine is a copy from bsketch (AGENTS.md / ARCHITECTURE), refreshed only with
  `scripts/update-sketch.mjs`; bsketch merged P32/P33 to main since Snowlog's last copy (23bee57, P29 part B).
- **Rejected:** Hand-editing the copied engine to add features (forbidden by the copy rule); adopting `sceneFrom`
  parse-once now (bsketch #63/P34 is on bsketch `development`, not in `main` at copy time — deferred, no hand-edit).
- **Files:** docs/phases/P32-sketch-accessible-model-and-lock.md, docs/ROADMAP.md, docs/STATE.md, docs/WORKLOG.md
- **Commits:** this one.
- **Tested:** docs only; `scripts/check-records.sh`.
- **Pending:** the re-copy and i18n commits, the contract re-verification, the Spanish CDP interface check and close.

## 2026-12-21 — P31: record the residual cross-tab activation prune race as accepted
- **Phase / issue:** [P31](phases/P31-bounded-offline-cache.md)
- **What:** Documented (phase Result "Known limitation") that the recency guard reduces but does not fully exclude a
  cross-tab prune of a just-activating scope when another tab's prune transaction is already in flight; softened the
  earlier "never pruned" wording to match.
- **Why:** A final Codex pass showed the stamp-before-read is not an exclusion barrier against an already-started
  prune. It is not a durability bug — unsynced work is still protected by the atomic pending recheck, and the cache is
  a reconstructible GitHub mirror (the activating tab just can't open that repo offline once, until reconnect). Fully
  closing it needs the cross-tab lease that was removed this phase for being bug-prone on a low-value feature.
- **Rejected:** Reintroducing the cross-tab Web Lock/lease (it caused the lifecycle bugs this phase removed); claiming
  the race is closed when it is not.
- **Files:** docs/phases/P31-bounded-offline-cache.md, docs/WORKLOG.md
- **Commits:** this one.
- **Tested:** docs only; `scripts/check-records.sh`.
- **Pending:** a cross-tab lease to close the residual race, only if it proves to matter.

## 2026-12-21 — P31: make the recency guard atomic and stamp the scope before activation reads (cross-review MED)
- **Phase / issue:** [P31](phases/P31-bounded-offline-cache.md)
- **What:** Closed two gaps in the recency design. (1) `pruneScopeIfIdle` now re-reads the scope's meta record
  (`lastUsed`) in the SAME readwrite transaction as the pending keys and the delete, and skips the delete when
  `lastUsed` is within `windowMs` — `pruneCache` passes `now`/`windowMs` in. So another tab's heartbeat `touch()` that
  commits after candidate selection but before the delete is seen by the recheck (IDB serialises the transactions) and
  saves the whole scope; the recency guard is now atomic, not just advisory from the enumeration snapshot. The pending
  recheck is unchanged. (2) Every activation path now awaits an initial `stampActiveScope()` (a best-effort `touch`)
  BEFORE the first cache read — in `afterUnlock` before `loadIndex`, in solo recovery before `loadIndex`, and in
  shared recovery before `Share.recoverShared` — so an activating scope is within the window before any other tab can
  prune it; the 5-minute heartbeat keeps it fresh afterwards.
- **Why:** Without the atomic recency recheck, a heartbeat `touch` landing between enumeration and the delete was
  wiped by the range delete (scope lost). Without the pre-read stamp, an activating tab read its cache (loadIndex)
  before the heartbeat started, so a concurrent prune in another tab could delete its cached index/notes and break
  offline activation. Both are cache-mirror losses (no unsynced work, which the pending recheck still protects), but
  they defeat the "an open or recently-open scope is never pruned" guarantee.
- **Rejected:** Re-snapshotting lastUsed in a separate transaction before the delete (still a window — the check must
  be in the delete's transaction); starting the heartbeat earlier instead of an explicit pre-read stamp (the heartbeat
  starts in enterApp, after loadIndex — a one-off awaited stamp before each read is simpler and exact).
- **Files:** public/js/cache.js, public/js/app.js, tests/cache.test.mjs, tests/e2e/flows.e2e.mjs,
  docs/phases/P31-bounded-offline-cache.md, docs/WORKLOG.md.
- **Commits:** `fix(cache): recheck recency atomically at delete and stamp the scope before activation reads`.
- **Tested:** `npm test` (new: a heartbeat touch committed between enumeration and the delete leaves the scope and its
  cache intact; the atomic pending test kept). `npm run test:e2e` in Chrome (new: a scope stamped in use — as
  activation does before loadIndex — survives a concurrent prune; the pending real-IDB test kept). Semgrep `p/default`,
  both portable builds, and the guard/records/githook self-tests. Counts in the Result.
- **Pending:** —

## 2026-12-21 — P31: replace cross-tab cache locking with a recency window + heartbeat
- **Phase / issue:** [P31](phases/P31-bounded-offline-cache.md)
- **What:** Removed the cross-tab Web Lock machinery (holdActiveScope/holdCacheScope/claimScope/cacheLock and the
  acquire-before-loadIndex awaits). The prune now never evicts a scope used within `CACHE_ACTIVE_WINDOW_MS` (1 day);
  while a vault is open its scope's `lastUsed` is stamped on a 5-minute heartbeat (started in `maintainCache`, stopped
  in `wipe`). The atomic pending recheck+delete (`pruneScopeIfIdle`) is kept unchanged as the durability backstop.
- **Why:** The live cross-tab lock kept producing subtle lifecycle bugs (queued-lock-as-held re-entrancy, release not
  tied to the owning activation) across three adversarial passes, for a low-value storage-bounding feature. The cache
  is a reconstructible mirror of GitHub; the only hard requirement is never losing UNSYNCED work, which the atomic
  recheck already guarantees without any lock. A recency window + heartbeat gives the same "a scope open (or recently
  open) in any tab is never pruned by another tab" with no lock handshake to go wrong.
- **Rejected:** Continuing to patch the Web Lock lifecycle (fragile, kept regressing); a per-save remote check
  (too costly). A scope kept at most ~1 day longer than strictly needed is irrelevant for bounding storage.
- **Files:** public/js/cache.js, public/js/app.js, tests/cache.test.mjs, tests/e2e/flows.e2e.mjs, docs/WORKLOG.md,
  docs/phases/P31-bounded-offline-cache.md
- **Commits:** this one.
- **Tested:** `npm test` 362/362; Semgrep `p/default` 0; `check-records.sh`, `test-check-records.sh`,
  `test-githooks.sh` pass. Full Chrome e2e confirmed by CI on the PR (no Chrome locally).
- **Pending:** —

## 2026-12-19 — P31: hold the active-scope lock before reading its cache (cross-review MED)
- **Phase / issue:** [P31](phases/P31-bounded-offline-cache.md)
- **What:** The active-scope shared Web Lock was acquired too late. `enterApp` exposed the vault and fired
  `maintainCache()` (which called `holdActiveScope`) WITHOUT awaiting, and only AFTER `loadIndex` had already read the
  scope's cache. If another tab held the exclusive prune claim at that moment, the shared request stayed queued while
  that tab deleted the scope — the atomic recheck still saved pending writes, but the activating tab could still lose
  its cached encrypted index and uncached notes (cached-but-not-pending data), breaking later offline reads. Fixed by
  acquiring and HOLDING the shared lock (`snowlog-cache-active:<scope>`) BEFORE any cache read: a new
  `holdCacheScope(scope)` is awaited right before `loadIndex` in the returning-device unlock (`afterUnlock`) and both
  recovery handlers (`showRecover`, and before `Share.recoverShared` in `showRecoverShared`), so a prune can't delete
  a scope this tab is activating or using. The lock is tied to a generation token (the lock object's identity: a newer
  activation supersedes an older queued one), and a still-queued acquisition is made abortable via an `AbortSignal` so
  `wipe()` (lock/logout) removes it from the Web Lock queue with no leak (`releaseCacheLock`). `holdActiveScope` now
  takes `{ signal }`. Recovery failures release the lock; `enterApp` still fires `maintainCache` (idempotent
  acquire + touch + prune) so a freshly created vault also takes it. `holdCacheScope` is a no-op without Web Locks.
- **Why:** "An open active scope is never evicted" must hold for a scope being activated too, not only one already
  marked active; otherwise an exclusive-first prune in another tab could delete an activating scope's cache.
- **Rejected:** Keeping the post-`loadIndex`, non-awaited acquisition (the whole bug); acquiring inside `cache.js`/
  `vault.js` (app lifecycle belongs in app.js); a numeric generation counter (the lock object's identity already is
  the generation token, and the `AbortController` cancels the queued request — simpler and leak-free).
- **Files:** public/js/cache.js, public/js/app.js, tests/cache.test.mjs, docs/phases/P31-bounded-offline-cache.md,
  docs/WORKLOG.md.
- **Commits:** `fix(cache): hold the active-scope lock before reading its cache`.
- **Tested:** `npm test` 366/366 (2 new cache tests: exclusive-first — a shared acquisition waits while an exclusive
  prune claim is held, then holds the scope and thereafter refuses an exclusive claim; and an aborted acquisition
  leaves the Web Lock queue so no shared holder lingers). `npm run test:e2e` 44/44 in Chrome (the unlock/recovery
  flows now take the lock before `loadIndex`; no regression/deadlock). Semgrep `p/default` 0 findings; both portable
  builds (47 modules, 1346 KB); guard/records/githook self-tests pass.
- **Pending:** —

## 2026-12-19 — P31: close a prune TOCTOU race that could lose a pending write (cross-review HIGH)
- **Phase / issue:** [P31](phases/P31-bounded-offline-cache.md)
- **What:** The Codex adversarial pass found a TOCTOU race in `pruneCache`: `hasPending` was captured from the
  initial `getAllKeys()` snapshot, but each eviction deleted the scope's key range in a SEPARATE later transaction. In
  Snowlog's multi-tab setup another tab could commit a strict `putMany` with `outbox`/`outbox-unreadable`/
  `pending-drawing` to a candidate scope AFTER enumeration but BEFORE deletion — the prune still saw it idle and
  range-deleted it, losing work whose write had already succeeded. Fixed two ways: (1) **atomic recheck+delete** —
  `pruneScopeIfIdle(database, scope)` re-reads the scope's `PENDING_KEYS` and issues the range delete in ONE readwrite
  transaction, so a racing pending commit either lands before the recheck (seen pending → not deleted) or after the
  delete (survives); IndexedDB serialises overlapping readwrite transactions within and across tabs, so there is no
  window. (2) **cross-tab gate** — an open vault now holds a SHARED Web Lock `snowlog-cache-active:<scope>`
  (`holdActiveScope`, acquired in `maintainCache`, released in `wipe`); `pruneCache` claims each candidate EXCLUSIVELY
  with `ifAvailable` before deleting, so a scope another tab has active (or Web Locks being unavailable) is skipped
  rather than deleted. Both stay best-effort: any error still returns `[]` and never blocks unlock. `pruneCache` now
  returns the scopes actually deleted and takes an injectable `claim` (default = the Web Lock gate).
- **Why:** Silent loss of already-committed offline work is a data-loss HIGH; deleting a scope another tab is actively
  using would also break that tab's offline session.
- **Rejected:** Making writers hold a lock around `putMany` (would change the strict outbox path's semantics and risk
  its atomicity guarantee); a single global prune lock (doesn't stop deleting a scope active elsewhere, and the atomic
  recheck is still needed for the same-tab/started-elsewhere window); re-snapshotting pending before the delete in a
  separate transaction (still leaves a window — the delete must be in the same transaction as the recheck).
- **Files:** public/js/cache.js, public/js/app.js, tests/cache.test.mjs, tests/e2e/flows.e2e.mjs,
  docs/phases/P31-bounded-offline-cache.md, docs/WORKLOG.md.
- **Commits:** `fix(cache): recheck pending work atomically at delete and gate prune across tabs`.
- **Tested:** `npm test` 364/364 (4 new cache tests: a pending write landing via the claim seam between enumeration
  and the delete → scope survives with its outbox; a scope another tab holds active via the stub gate → skipped; the
  Web-Locks-unavailable fallback → nothing pruned; and a REAL shared Web Lock held by `holdActiveScope` → the default
  gate skips that scope). `npm run test:e2e` 44/44 in Chrome (new: a real-IndexedDB race where the claim seam commits
  an outbox just before the atomic recheck+delete and the scope keeps its queued work). Semgrep `p/default` 0
  findings; both portable builds (47 modules, 1343 KB); guard/records/githook self-tests pass.
- **Pending:** —

## 2026-12-19 — P31: bound the offline IndexedDB cache across repository scopes
- **Phase / issue:** [P31](phases/P31-bounded-offline-cache.md)
- **What:** `cache.js` now tracks each repository scope with a reserved meta record (`__scope__` → `{ v, lastUsed }`,
  `CACHE_SCHEMA`) and a best-effort `openCache(scope).touch()`. A pure `scopesToEvict(scopes, { activeScope, keep,
  now, maxAgeMs })` decides, LRU, which scopes to drop so at most `MAX_CACHE_SCOPES` (5) stay; a DB-level
  `pruneCache(activeScope)` enumerates the shared store (`getAllKeys`), reads each scope's stamp and pending flag, and
  deletes the evicted scopes — best-effort, swallowing any error and returning `[]`. The active scope and any scope
  holding unsynced work (a record in `PENDING_KEYS` = `['outbox','outbox-unreadable','pending-drawing']`) are never
  evicted, whatever their age. `vault.js` exports `PENDING_CACHE_KEYS` (the authoritative list) and a test asserts the
  two stay in step. `app.js` fires a fail-safe `maintainCache()` (touch + prune) on every online vault open
  (`enterApp`, `!S.local`).
- **Why:** The 2026-12-07 audit found the cache keeps one ciphertext mirror per `owner/repo` scope in a single shared
  IndexedDB store; rotation/logout clear only the active scope, so switching repositories over time left prior scopes
  cached forever (unbounded growth). Pruning by LRU bounds it without ever discarding the active mirror or offline
  work not yet uploaded.
- **Rejected:** Clearing the old scope on every repo switch (throws away a useful offline mirror and, worse, any
  unsynced work in it); importing vault.js into cache.js for the pending-key names (circular dependency — a
  cross-checked exported constant instead); awaiting `maintainCache` in the unlock path (it must never block or delay
  entering the app); a per-scope separate IndexedDB database (the shared store with scoped keys is the existing
  design — kept).
- **Files:** public/js/cache.js, public/js/vault.js, public/js/app.js, tests/cache.test.mjs, tests/e2e/flows.e2e.mjs,
  docs/phases/P31-bounded-offline-cache.md, docs/WORKLOG.md.
- **Commits:** `feat(cache): bound the offline cache across repository scopes (LRU)`; close in `docs: close P31`.
- **Tested:** `npm test` 360/360 (9 new cache tests: policy — active never evicted, pending never evicted even past
  the bound, LRU up to the bound, max-age; `touch` stamp; DB-level prune keeping active + pending and dropping the
  oldest; a pre-P31 scope with no meta pruned first; best-effort swallow with no IndexedDB and with a failing
  enumeration; and the cache↔vault pending-key sync check). `npm run test:e2e` 43/43 in Chrome (new: a real-IndexedDB
  prune to a bound of 3 keeping the active scope and a scope with an outbox, dropping the three oldest). Semgrep
  `p/default` 0 findings; both portable builds (47 modules, 1339 KB); `check-records.sh`, `test-check-records.sh`,
  `test-guard.sh` and `test-githooks.sh` pass. (`shellcheck` not installed here; no shell scripts changed.)
- **Pending:** —

## 2026-12-19 — P31: plan — bound the offline IndexedDB cache
- **Phase / issue:** [P31](phases/P31-bounded-offline-cache.md)
- **What:** Opened phase P31 (phase file, ROADMAP row under S3, STATE current-work + phase-in-progress). Plans to
  bound the offline cache (`cache.js`, IndexedDB `snowlog-cache`) across repository scopes: a per-scope last-used
  stamp + schema marker, LRU eviction of old inactive scopes past a named bound on unlock, never evicting the active
  scope or any scope with unsynced work, all best-effort so cleanup can't block unlock.
- **Why:** The 2026-12-07 audit found the cache keeps one ciphertext mirror per `owner/repo` scope; rotation and
  logout clear the active scope, but switching repositories leaves prior scopes cached indefinitely, so the mirror
  grows without bound over time. It is housekeeping, not a leak (ciphertext only), but it needs a ceiling.
- **Rejected:** Clearing the old scope on every repo switch (would throw away a still-useful offline mirror and any
  unsynced work in it); a user-facing cache manager (out of scope here); browser quota negotiation / a quota UI
  (deferred); worker offload and incremental indexing (separate deferred phases).
- **Files:** docs/phases/P31-bounded-offline-cache.md, docs/ROADMAP.md, docs/STATE.md, docs/WORKLOG.md.
- **Commits:** `docs: plan P31`.
- **Tested:** Docs only; no code yet. `npm test` stays green (unchanged).
- **Pending:** Implement `cache.js` (scope meta + `touch`, `MAX_CACHE_SCOPES`, `scopesToEvict`, `pruneCache`), wire
  into `enterApp`, unit + e2e tests; then run the full Verify suite and close.

## 2026-12-19 — P30: parse URLs in the account-routing test (CodeQL)
- **Phase / issue:** [P30](phases/P30-first-run-notes-repo.md)
- **What:** The account-level routing test asserted on URLs with `String.includes`/`Array.includes` of a URL literal; rewrote it to parse each URL and compare host + pathname.
- **Why:** CodeQL flagged `js/incomplete-url-substring-sanitization` (high) on the test assertion; parsing the URL is the rule's recommended form and makes the check exact.
- **Rejected:** Dismissing the alert or adding a scanner suppression (owner-only; and parsing is the correct fix); the assertion's meaning is unchanged.
- **Files:** tests/github.test.mjs, docs/WORKLOG.md
- **Commits:** this one.
- **Tested:** `node --test tests/github.test.mjs` 13/13; the assertion still proves account calls hit the API root and the create POST uses `/user/repos`.
- **Pending:** —

## 2026-12-19 — P30: shared recovery confirms the new identity is stored before reporting success
- **Phase / issue:** [P30](phases/P30-first-run-notes-repo.md)
- **What:** mirror of the vault-cache confirm, for the shared path. `showRecoverShared` persisted the new identity
  with `Auth.saveIdentity`, which swallows storage failures, and confirmed only the vault.json cache — so if the
  vault cache stuck but the identity write failed (e.g. localStorage quota), recovery still reported success; after
  lock/reload the cached vault referenced the new public key while the device had the old/no identity, and the new
  passphrase could not unlock offline (only a reconnect + refetch would fix it). Now the new identity is written and
  read-back-CONFIRMED (`Auth.identity()` deep-equals `res.identity`) FIRST — before the vault cache, the epoch and
  publishing `S.*` — and a failed identity write throws `offline_not_stored` (fail closed), so recovery reports
  failure, publishes nothing, does not bump the epoch, and leaves the vault cache untouched.
- **Why:** reporting success while the identity wasn't durably stored strands a shared-vault device: its cached
  vault wants the new key but the device can't produce it offline.
- **Rejected:** keeping `rememberIdentity` (it can't signal a storage failure); confirming identity AFTER the vault
  cache (would leave the new vault.json cached when identity failed — identity-first keeps the prior state fully
  consistent on failure).
- **Files:** public/js/app.js, tests/e2e/flows.e2e.mjs, docs/phases/P30-first-run-notes-repo.md.
- **Tested:** `npm test` 351/351; `npm run test:e2e` in Chrome (new: shared recovery where the identity write is
  forced to fail reports failure — the app is not entered and the epoch is not bumped; without the confirm the app
  would be entered). Semgrep `p/default` 0; record/guard/githook self-tests and both portable builds (47 modules,
  ~1332 KB). (Counts in the Result.)
- **Pending:** owner pushes and opens the `development → main` PR (no more review rounds expected).

## 2026-12-19 — P30: recovery leaves no partial state and can't lock out the cached vault
- **Phase / issue:** [P30](phases/P30-first-run-notes-repo.md)
- **What:** closed two more recovery-path MEDIUMs. (1) A successful write could still strand the cached vault:
  solo recovery advanced `knownEpoch` while the local cache replacement went through `keepVaultFile`, which reads
  the remote back and SWALLOWS a failed readback — so a connectivity drop during readback left the old cache behind
  a higher epoch and `showUnlock` rejected the unchanged vault as `rolled_back`. Now, after the acknowledged write,
  the authoritative `updated` vault.json is written to the LOCAL cache and that is CONFIRMED (`cachedVault()` deep
  equals `updated`) BEFORE `rememberEpoch`; the remote readback (`keepVaultFile`) is reconciliation only and never
  gates the epoch. Same cache-before-epoch + confirm ordering applied to `showRecoverShared`. (2) A failed recovery
  left decrypted state live: `S.cred`/`S.repo` were set and a DEK-bearing `S.vault` built before the guard/write, so
  a public/offline/write failure retained the decrypted credential and a live vault that reconnect handling could
  load behind the screen. Now the credential, repo, DEK and Vault are kept in LOCAL variables and published to `S.*`
  only after recovery FULLY succeeds (guard + write + confirmed cache + epoch + index load); any earlier failure
  leaves `S.*` exactly as it was — nothing decrypted lingers. `repoVisibility(repo)` gained an optional repo
  argument so the guard can run against the local repo without publishing it.
- **Why:** the epoch/cache ordering reintroduced the rolled_back lock-out on a readback failure; the eager `S.*`
  writes broke the no-partial-decrypted-state invariant on any recovery failure.
- **Rejected:** a full recovery state-machine rework (solo and shared could share one "open the recovered vault"
  helper) — noted as a possible follow-up, not needed to fix these two; keeping `S.*` snapshot/restore in the catch
  (unnecessary once nothing is published before success).
- **Files:** public/js/app.js, tests/e2e/flows.e2e.mjs, docs/phases/P30-first-run-notes-repo.md.
- **Tested:** `npm test` 351/351; `npm run test:e2e` in Chrome (new: recovery whose remote readback fails after the
  write still leaves the cached vault unlockable with the new passphrase — no rolled_back; a failed (public)
  recovery leaves no live vault — a reconnect loads no index/outbox and pushes nothing, app never entered). Semgrep
  `p/default` 0; record/guard/githook self-tests and both portable builds (47 modules, ~1331 KB). (Counts in the
  Result.)
- **Pending:** open the `development → main` PR (owner merges); possible follow-up to unify the solo/shared recovery
  open path.

## 2026-12-19 — P30: don't bump the epoch when recovery is rejected before the write
- **Phase / issue:** [P30](phases/P30-first-run-notes-repo.md)
- **What:** solo recovery (`showRecover`) called `Auth.rememberEpoch(epoch)` right after the local
  `C.recoverVault`, BEFORE the new private-repo guard and the `writeVaultFile`. If the guard then rejected (public)
  or reported offline, vault.json was never written but the higher epoch was already stored, so the unchanged
  cached vault (older epoch) was wrongly rejected as `rolled_back` on the next unlock — locking the user out until
  they redid recovery or forgot+re-authed the device. Moved `rememberEpoch(epoch)` to run only AFTER
  `writeVaultFile(updated)` succeeds. Checked `showRecoverShared`: it already persists the epoch after
  `Share.recoverShared` (which performs the write) and after the guard, so no reorder was needed there.
- **Why:** persisting the rollback-protection epoch before the write is observable, not idempotent, and strands the
  user's own unchanged vault on any pre-write failure (public, offline, HTTP error).
- **Rejected:** persisting the epoch and rolling it back on failure (fragile — a crash between would still strand
  the vault); the simple fix is to persist only after the write lands.
- **Files:** public/js/app.js, tests/e2e/flows.e2e.mjs, docs/phases/P30-first-run-notes-repo.md.
- **Tested:** `npm test` 351/351; `npm run test:e2e` 39/39 in Chrome (new: an offline recovery writes nothing,
  does not bump the epoch, and the cached vault still unlocks with the original passphrase afterward — no
  rolled_back lock-out; a recovery refused because the repo is public writes nothing and does not bump the epoch).
  Semgrep `p/default` 0; record/guard/githook self-tests and both portable builds (47 modules, ~1330 KB).
- **Pending:** open the `development → main` PR (owner merges).

## 2026-12-19 — P30: close two more private-repo invariant bypasses (HIGH + MED)
- **Phase / issue:** [P30](phases/P30-first-run-notes-repo.md)
- **What:** a second Codex pass found the private-repo guard was only on first-run `afterAuth`. Added a single
  shared, fail-closed `repoVisibility()` guard (reads `check()`): returns `'private'` only for a strict boolean
  `private === true`, throws `repo_public` for any confirmed non-private answer (false, missing, null or a
  non-boolean such as the string "false"), and returns `'offline'` when `check()` can't run for lack of network.
  Wired it into every path that reads, writes or syncs the notes repo — not just first run:
  (1) returning-device unlock (`afterUnlock`, before any vault fetch/index load): a repo made public since last
  session is refused (dek cleared, repo_public message, no read/index/sync); genuinely offline, the cached vault
  still opens but is forced `offline` so saves only queue and no direct push lands until a guarded sync re-confirms
  private; (2) recovery writes (`showRecover` and `showRecoverShared`, before `writeVaultFile`/`recoverShared`);
  (3) sync/push (`trySync`, before `saveNow`/`sync`): public → surfaced, offline → deferred. Also hardened the
  strict-boolean check in `afterAuth` and made `listRepos` map `private` as `r.private === true` so the picker can
  never treat a non-boolean as private.
- **Why:** HIGH — a returning device (and the cached-vault recovery path) opened the vault and could receive queued
  sync WITHOUT any visibility check, so a repo made public between sessions would get its ciphertext, metadata,
  history, sizes and timing pushed to a world-readable repo. MED — the guard accepted null/missing/non-boolean
  `private` and `listRepos` coerced with `!!`, both failing OPEN. The invariant must hold on every path and fail
  closed, while still allowing legitimate offline use of a cached vault.
- **Rejected:** checking visibility inside every `vault.commit` (an extra GET per save; unnecessary once the session
  is forced offline-until-confirmed, so only the guarded sync pushes); re-checking on every cached unlock when
  offline (can't — no network; we force offline and re-check at sync instead); trusting `navigator.onLine`.
- **Files:** public/js/app.js, public/js/github.js, tests/github.test.mjs, tests/fake-github.mjs,
  tests/e2e/flows.e2e.mjs, docs/phases/P30-first-run-notes-repo.md.
- **Tested:** `npm test` (new: `listRepos` strict-boolean for private=missing/null/"false"/0/1/true/false);
  `npm run test:e2e` in Chrome (new: a returning device refuses a repo made public — no read/index/write/sync and
  the message shows; a truly-offline returning device opens the cached vault but refuses to sync when the repo is
  public on reconnect — nothing pushed). Semgrep `p/default` 0; record/guard/githook self-tests and both portable
  builds. (Counts recorded in the Result.)
- **Pending:** open the `development → main` PR (owner merges).

## 2026-12-19 — P30: cross-review fixes (two MEDIUM)
- **Phase / issue:** [P30](phases/P30-first-run-notes-repo.md)
- **What:** fixed the two MEDIUM findings from the Codex adversarial pass. (1) Privacy invariant: the create-or-pick
  picker could select a PUBLIC repository (the `private` flag from `listRepos` was ignored), which would publish
  ciphertext, vault metadata, history, sizes and timing. The picker now lists only private repositories, and
  `afterAuth` re-enforces visibility from `check()` (`info.private === false` → `repo_public`) before any vault read
  or write — for typed, picked and created repos, and even if one became public since the device last opened it —
  surfaced as "Snowlog needs a private repository…" while keeping the token. (2) Routing: `request()`'s 401-refresh
  retry omitted `repoScoped`, so a refreshed `createRepo`/`listRepos` fell back to `…/repos/owner/repo/user/repos`
  (404); the retry now forwards `repoScoped`. Also bumped STATE's "Last updated" to 2026-12-19 (architecture
  reviewer nit).
- **Why:** a public notes repository breaks Snowlog's core end-to-end-privacy promise (THREAT_MODEL); the refresh
  routing bug silently broke the P29 token-refresh guarantee for both account-level calls.
- **Rejected:** filtering public repos in the UI only (not enough — a typed name or a repo gone public would still
  reach a vault op, so the `check()` re-enforcement is the real guard); re-checking visibility on every cached
  unlock (an extra request each unlock — the sign-in `afterAuth` chokepoint covers init and unlock for fresh auth).
- **Files:** public/js/app.js, public/js/github.js, public/js/i18n-{es,fr,pt,de,it,zh,ja}.js, tests/github.test.mjs,
  tests/fake-github.mjs, tests/e2e/flows.e2e.mjs, docs/STATE.md, docs/phases/P30-first-run-notes-repo.md.
- **Tested:** `npm test` 350/350 (new 401-refresh-keeps-repoScoped unit test); `npm run test:e2e` 35/35 in Chrome
  (new: the picker never offers a public repo; a public repo is refused before any vault op with nothing written);
  Semgrep `p/default` over `public` + `tests` 0 findings; check-records/guard/githook self-tests and both portable
  builds (47 modules, 1326 KB) pass.
- **Pending:** open the `development → main` PR (owner merges).

## 2026-12-19 — P30: close the phase
- **Phase / issue:** [P30](phases/P30-first-run-notes-repo.md)
- **What:** closed P30 — filled the phase Result and the interface-check note, set ROADMAP to ✅, updated STATE
  (phase done, on `development` for the next PR) and added the CHANGELOG [Unreleased] entry.
- **Why:** the first-run create-or-pick notes repository work is complete and verified; this records the outcome
  as the single source of truth for the next session and the PR.
- **Rejected:** —
- **Files:** docs/phases/P30-first-run-notes-repo.md, docs/ROADMAP.md, docs/STATE.md, CHANGELOG.md.
- **Commits:** this one.
- **Tested:** docs only; `scripts/check-records.sh` (STATE within 150 lines). The code/test gates ran green in the
  earlier P30 commits: `npm test` 349/349, `npm run test:e2e` 33/33, Semgrep `p/default` 0, the record/guard/githook
  self-tests and both portable builds; the live CDP interface check at 375/768/1280 light+dark passed.
- **Pending:** open the `development → main` PR (owner merges). The owner's pre-existing items in STATE still stand.

## 2026-12-19 — P30: first-run step to create or pick the notes repository
- **Phase / issue:** [P30](phases/P30-first-run-notes-repo.md)
- **What:** `afterAuth` now routes a missing-repository 404 (via `isMissingRepo`) to a new `showRepoSetup` lock
  screen instead of the "… cannot be found" dead-end, keeping the token in memory. The step offers: (a) **Create**
  `{owner/name}` as a **private** repository (an in-UI `confirmModal` first, then `createRepo`; the empty repo is
  initialised by the vault's first commit, so no plaintext README), and (b) **Pick** an existing repository from
  `listRepos()` (policy-filtered), plus links to type a different name, create it by hand on GitHub, and "I have
  created it — try again". A 403 (no create scope) shows a clear explanation and leaves the create-it-yourself /
  pick paths without looping. A chosen repo is persisted with `Auth.chooseRepo` and the normal flow continues
  (`afterAuth` → "Create your vault" → unlock). All 16 new strings translated in the 7 non-English dictionaries;
  the pick list is laid out via CSSOM (CSP forbids inline `style=`). The already-handled empty-repo case (repo
  exists, no `vault.json`) still flows to "Create your vault".
- **Why:** a brand-new user who signs in with a valid token but has no notes repository yet could not get past the
  404 — the app assumed `…-notes` already existed. This is the deferred first-run usability item from P29.
- **Rejected:** auto-creating silently (always confirm first); `auto_init: true` (plaintext README/LICENSE, against
  AGENTS.md); a repository-search picker (extra token scope); inline `style=` on the list (CSP `style-src 'self'`);
  building rename/delete/transfer management (out of scope).
- **Files:** public/js/app.js, public/js/i18n-{es,fr,pt,de,it,zh,ja}.js, tests/e2e/flows.e2e.mjs.
- **Tested:** `npm test` 349/349 (incl. the i18n same-keys/holes and the github client tests); `npm run test:e2e`
  33/33 in Chrome, incl. the two new first-run walkthroughs (create→unlock with no plaintext README; the 403
  no-scope case stays on the step without looping); Semgrep `p/default` over `public` + `tests` 0 findings;
  check-records and githook self-tests pass; both portable builds (47 modules, 1323 KB).
- **Pending:** the live CDP interface check at 375/768/1280 light+dark, then `/close-phase`.

## 2026-12-19 — P30: create/list the notes repository over the existing client
- **Phase / issue:** [P30](phases/P30-first-run-notes-repo.md)
- **What:** added to the GitHub client (`public/js/github.js`) the account-level calls the first-run step needs:
  `createRepo(name, { org })` (POST `/user/repos` or `/orgs/{org}/repos`, `private: true`, `auto_init: false`),
  `listRepos()` (GET `/user/repos`, newest first, mapped to `{ full_name, private }`), and an `isMissingRepo(e)`
  helper (a 404 from `check()`). `request()` grew a `repoScoped` option (default true) so these account-level calls
  hit the API root instead of `…/repos/owner/repo` while keeping the same token, the P29 bounded timeout
  (`WRITE_TIMEOUT` for the create write) and the 401-refresh. Extended the fake GitHub (`tests/fake-github.mjs`)
  with `exists`/`canCreate`/`visibleRepos` options and the two account endpoints, exposing `createdRepos()` and
  `repoExists()`.
- **Why:** so the onboarding step can detect a missing repository, create a private one or list the repositories the
  token can see, reusing the one hardened client rather than a second fetch path with its own (missing) timeout and
  refresh. `auto_init: false` keeps the notes repository free of any plaintext file (AGENTS.md).
- **Rejected:** `auto_init: true` (writes a plaintext README/LICENSE); a separate bare-`fetch` helper (would bypass
  the P29 timeout/retry work); a search API for the pick list (an extra scope and more surface than listing the
  token's own repositories).
- **Files:** public/js/github.js, tests/github.test.mjs, tests/fake-github.mjs.
- **Commits:** this one.
- **Tested:** `node --test tests/github.test.mjs` — 11/11, incl. missing-repo detection, create under user vs org
  (asserting `private`/no-`auto_init`), the 403 no-scope case (nothing created) and the list; the fake-GitHub
  consumers (`vault`, `cache`, `shared`) stay green (68/68).
- **Pending:** the onboarding step (`showRepoSetup`), the 404 routing, i18n and the e2e walkthrough.

## 2026-12-19 — P30: plan the first-run create-or-pick notes repository
- **Phase / issue:** [P30](phases/P30-first-run-notes-repo.md)
- **What:** opened P30 — the deferred first-run usability item from P29. Wrote the phase file (goal, In/Out, the
  acceptance criteria, the plan and the security impact), added the ROADMAP row under S3 and a Current-work note in
  STATE. No code yet.
- **Why:** a brand-new user who signs in with a token but has no notes repository yet hits a 404
  ("… cannot be found") with no way forward, because the app assumes the `…-notes` repository already exists. The
  plan records that the fix is Snowlog-only (the copied engine is untouched), adds no new network/CSP/stored-data,
  creates the repository private with no plaintext README, and confirms in-UI before the one write it makes.
- **Rejected:** building full repository management (rename/delete/transfer) — out of scope, recorded as such;
  auto-creating the repo silently (never create without an in-UI confirm); `auto_init: true` (it would write a
  plaintext README/LICENSE into the notes repo, against AGENTS.md).
- **Files:** docs/phases/P30-first-run-notes-repo.md, docs/ROADMAP.md, docs/STATE.md.
- **Commits:** this one.
- **Tested:** docs only; `scripts/check-records.sh` (STATE 81/150 lines).
- **Pending:** the github.js client additions, the onboarding step, i18n and tests.

## 2026-12-19 — P29 part B: i18n seam test made exhaustive (test-only)
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** replaced the hand-maintained indirect-seam list in `tests/i18n.test.mjs` with a structural extractor
  that reads the drawing engine's own constructs — the `TOOLS` tool labels, the `NAMES` element labels, the
  `Grid on`/`Grid off` conditional, and every `seg()` group/option label and bare `ui('div',{class:'sk-label'},…)`
  panel label — and asserts each is translated in all 7 non-English dictionaries. The only exception is the
  language-neutral text-size abbreviations S/M/L/XL (shown as-is in every locale, as upstream bsketch does),
  guarded so the exception can only ever cover a real size option. No user-facing change (all strings are already
  translated); this stops a future engine re-copy from shipping an English fallback for an indirect label with a
  green test.
- **Why:** the previous list omitted indirect seams (e.g. the `NAMES` value `drawing`, style labels like `Align`,
  `seg()` options), so deleting them from the dictionaries still passed — a real blind spot for the next re-copy.
- **Rejected:** a longer hand list (goes stale on a re-copy); runtime seam capture in a headless DOM (heavier, and
  only covers exercised paths). Structural extraction from the source constructs is complete and self-updating.
- **Files:** tests/i18n.test.mjs, docs/phases/P29-release-readiness.md
- **Commits:** this one.
- **Tested:** `npm test` 344/344; proven by mutation — removing `drawing` (a `NAMES` value) and `Align` (a style
  label) from all 7 dicts makes the indirect-seam test fail; restored, it is green again. `npm run test:e2e`
  (Chrome), Semgrep `p/default` 0, record/guard/githook self-tests and both portable builds pass.
- **Pending:** the deferred bsketch follow-ups already recorded.

## 2026-12-19 — P29 part B: confirmation-pass fixes (two MEDIUM gaps)
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** closed two gaps the confirmation review found in the earlier part-B fixes. (1) `github.js`: a stalled
  **non-2xx** error body was swallowed and thrown as `GitHubError`, which the outer catch excluded from the
  timeout conversion — so a 503 whose `json()` never resolves returned a 503 instead of the retryable
  `TimeoutError` (no retry UI, could force credential re-entry). The error-body read now rethrows when the
  controller has aborted, so every abort path (fetch, ok body, non-ok body, decode) becomes `TimeoutError`; a
  prompt non-ok body still throws the real `GitHubError`. (2) `tests/i18n.test.mjs`: the seam-completeness scan
  only saw literal `tr('…')`/`title`/`aria-label`/concatenations, so indirect seams (TOOLS tool names via
  `tr(label)`, element names via `tr(NAMES[type])`, the `Grid on`/`Grid off` conditional, bare `ui()` style
  labels) could be removed from the dicts undetected; added an explicit representative list asserted translated in
  all 7 languages, guarded to stay in step with the engine source.
- **Why:** the first leaves GitHub reads/saves reported as a hard 503 on a degraded link instead of offering
  Retry; the second let a future engine re-copy ship English fallbacks for tool/element/style labels with a green
  test.
- **Rejected:** converting every `GitHubError` to a timeout (would hide real 5xx/4xx); a full runtime seam capture
  in the test (needs a DOM; an explicit representative list plus the source scan is enough to catch regressions).
- **Files:** public/js/github.js, tests/github.test.mjs, tests/i18n.test.mjs, docs/phases/P29-release-readiness.md
- **Commits:** this one.
- **Tested:** `npm test` 344/344; `npm run test:e2e` (Chrome) green; Semgrep `p/default` 0; `check-records`,
  `test-check-records`, `test-guard`, `test-githooks` pass; both portable builds (47 modules, 1304 KB). New unit
  tests: a 503 with a stalled body → `TimeoutError` within the bound; a 503 with a prompt body → `GitHubError`.
- **Pending:** the deferred bsketch follow-ups already recorded.

## 2026-12-19 — P29 part B: cross-review (Codex) fixes
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** fixed the four findings of the adversarial review pass, each with a regression test. (1) Modals now
  form a real stack over the single `#modal-root`: a modal opened over another is kept and restored instead of
  orphaned, `close()` settles once and releases the background `inert`/`aria-hidden` only at depth 0, and the
  lock/sign-out `wipe()` calls a new `closeAllModals()` — so auto-lock with a modal open can't leave the UI
  permanently inert. (2) `github.js` keeps its abort timer armed until the response body is read and maps an abort
  during fetch *or* body decode to the retryable `TimeoutError`, so a link that sends headers then stalls the body
  no longer hangs. (3) `sw.js` serves navigations cache-first from one immutable generation and drops
  `skipWaiting` (SW v30→v31), so an old worker can't mix a new `index.html` with its old modules. (4) Four engine
  seam strings reached through template interpolations / a concatenated child ("Insert", "Item", "Selected:", the
  keyboard-help text) were added to all 7 dictionaries, and the i18n test now checks every seam string has a
  translation. Also fixed a wrong `[ADR 0003]` citation in the phase file.
- **Why:** two were HIGH (a stuck-inert unusable screen; GitHub reads/saves hanging forever with no retry UI); the
  SW one could serve a new page with old code after a deploy; the i18n gap left those labels English for non-English
  users.
- **Rejected:** serialized single-modal ownership (would drop the modal beneath instead of restoring it); clearing
  the GitHub timer right after headers (the body-stall bug); keeping navigations network-first (the generation mix).
- **Files:** public/js/app.js, public/js/github.js, public/sw.js, public/js/i18n-{es,fr,pt,de,it,zh,ja}.js,
  tests/app-robustness.test.mjs, tests/github.test.mjs, tests/sw.test.mjs, tests/i18n.test.mjs,
  tests/e2e/flows.e2e.mjs, docs/phases/P29-release-readiness.md
- **Commits:** this one.
- **Tested:** `npm test` 341/341; `npm run test:e2e` (Chrome) incl. a new auto-lock-with-open-modal flow and the
  Spanish-editor flow; Semgrep `p/default` 0; `check-records`, `test-check-records`, `test-guard` (1316 ok),
  `test-githooks` pass; both portable builds (47 modules, 1303 KB). CDP at 375/768/1280 light+dark: editor
  translated, no presentation-bar overflow at 375, no console errors.
- **Pending:** the deferred bsketch follow-ups already recorded (accessible scene model, cache budgets, sub-24px
  library-delete target, parse-once once `sceneFrom` is exported).

## 2026-12-19 — P29 closed: part B recorded and verified
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** Added WORKLOG entries for the part-B commits, closed P29 (Status ✅, Result covers part A + B), and
  updated STATE, ROADMAP, RISKS R-008 and the CHANGELOG for the engine re-copy and the translated drawing editor.
- **Why:** Part B was committed but its records and the phase close were left undone when the host slept / dropped
  the connection mid-run; the phase and docs must match what shipped.
- **Rejected:** Leaving the phase open (part B is complete); claiming the Chrome e2e / CDP check as locally run
  (they are confirmed in the cross-review and CI, so the Result says so honestly).
- **Files:** docs/phases/P29-release-readiness.md, docs/STATE.md, docs/ROADMAP.md, docs/RISKS.md, CHANGELOG.md,
  docs/WORKLOG.md
- **Commits:** this one.
- **Tested:** `npm test` 338/338; Semgrep `p/default` 0; `check-records.sh`, `test-check-records.sh`,
  `test-guard.sh` (1316 ok), `test-githooks.sh`; engine re-copy is a faithful copy of 23bee57 (no diff).
- **Pending:** the cross-review + CI (full Chrome e2e and the Spanish-editor interface check), then the PR.

## 2026-12-17 — P29 part B: the drawing editor UI follows the session language
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** Snowlog passes its translator into `createSketch`/`createEditor` through the engine's additive `t` seam,
  so the embedded editor's tool names, style controls, help, status and screen-reader labels appear in the session
  language for es/fr/pt/de/it/zh/ja. Collected the engine's 142 user-facing strings and translated the 135 not
  already present into all 7 non-English dictionaries (holes preserved; en keeps the English source). A per-language
  override maps the stroke-width option "Bold" (a thick line) so it does not collide with Snowlog's Markdown "Bold".
- **Why:** The drawing editor was English for all non-English users — the audit's headline usability finding; the
  engine now exposes an i18n seam (bsketch P31) Snowlog can feed.
- **Rejected:** Forking the engine strings into Snowlog (they must stay a faithful copy); translating "Bold" the
  same as Markdown bold (wrong meaning in the drawing context).
- **Files:** public/js/app.js, public/js/i18n-{es,fr,pt,de,it,zh,ja}.js, tests/i18n.test.mjs, tests/e2e/flows.e2e.mjs
- **Commits:** 677b0f0.
- **Tested:** the i18n orphan test now scans the engine source too; new e2e opens a drawing in Spanish and asserts a
  translated editor; `npm test` green.
- **Pending:** —

## 2026-12-17 — P29 part B: the drawing engine re-copied from bsketch main
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** Re-copied the engine (`public/js/sketch-*.js`, `public/css/sketch.css`) from bsketch main 23bee57 with
  `scripts/update-sketch.mjs`, bringing bsketch P31's release-readiness: the i18n `t` seam, presentation-bar 375px
  overflow fix, ~40px mobile tool targets with an overflow affordance, roving toolbar, control-border token and the
  unified cache+export picture-decode ceiling.
- **Why:** bsketch PR #60 (P31) merged; Snowlog's engine copy must track it so the engine-dependent audit findings
  are fixed and the i18n seam is available.
- **Rejected:** Editing the engine copy in place (forbidden — it is a faithful copy; changes belong in bsketch).
- **Files:** public/js/sketch-editor.js, public/js/sketch-render.js, public/js/sketch-scene.js, public/js/sketch-stroke.js,
  public/js/sketch-templates.js, public/js/sketch-textdiagram.js, public/css/sketch.css
- **Commits:** 56dc191.
- **Tested:** re-running the copier against a scratch worktree of 23bee57 yields no diff (faithful copy); the P28
  contract (`over_limits`, `mergeScenes` `conflict`/`limit`, `drawing.js`/`lostOnOpen`) still holds; `npm test` green.
- **Pending:** —

## 2026-12-17 — P29 part A: verification, e2e and the interface check
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** added a `setViewport` helper to the e2e CDP harness and a P29 e2e flow (a modal makes `#app`
  inert/`aria-hidden` and releases it on close; the graph exposes a keyboard node list with the canvas
  `aria-hidden`). Ran the full verify set and a live CDP interface check at 375/768/1280 in light and dark; wrote
  the results into the phase Result and ticked its acceptance criteria. The phase stays **open** for part B.
- **Why:** part A must be proven before the PR, and the owner asked for release-readiness; the CDP check confirms
  the contrast, inert, keyboard and responsive fixes on the real app.
- **Rejected:** closing the phase now (part B — engine re-copy + editor i18n — is still pending bsketch PR #60).
- **Files:** tests/e2e/cdp.mjs, tests/e2e/flows.e2e.mjs, docs/phases/P29-release-readiness.md, docs/STATE.md,
  docs/WORKLOG.md
- **Commits:** this one.
- **Tested:** `npm test` 339/339; `npm run test:e2e` 29/29 (Chrome); Semgrep `p/default` 0; `test-guard.sh`,
  `test-check-records.sh`, `test-githooks.sh` pass; both portable builds (47 modules). CDP: no overflow at any
  size/theme; dark danger 5.44:1 / light 6.57:1; borders 3.71–3.84:1; modal inert on open and released on close;
  graph canvas `aria-hidden` with a keyboard list; mobile closed sidebar `inert`; Quick capture in the ⋯ menu;
  recovery Copy/Download shown. shellcheck not installed locally (CI runs it).
- **Pending:** part B (engine re-copy + editor i18n + engine-inherited fixes) after bsketch PR #60; then close P29.

## 2026-12-17 — P29: serialize a drawing once per save generation
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** `saveDrawing` no longer serializes the scene twice (once synchronously for the queued bytes, once again
  in the save chain). It now validates the limits synchronously with `drawingLimit(scene)` (new drawing.js export
  wrapping the engine's `overLimits`, which does not JSON-serialize), then serializes the scene exactly once when
  the save's turn comes. The chain still re-reads the scene at run time (a prior save may have folded a merge, and
  `setScene` does not bump the generation), so correctness is unchanged. Stays on the main thread.
- **Why:** the audit found large drawings serialized twice per queued save (`app.js` `saveDrawing`), a big main-
  thread cost and memory spike near the 60 MB limit.
- **Rejected:** caching bytes by generation and skipping the re-read (unsafe: `setScene` folds a merge without
  bumping the generation, so a stale re-use would clobber a merge); moving the work to a worker (deferred).
- **Deferred to part B:** `loadDrawing`'s double JSON parse cannot be removed in Snowlog-only code — the engine's
  `parseScene` re-parses internally and the object-accepting `sceneFrom` is not exported; the bsketch re-copy
  (part B) can export it. (Not changing the engine here, per scope.)
- **Files:** public/js/app.js, public/js/drawing.js, tests/app-robustness.test.mjs
- **Commits:** this one.
- **Tested:** `node --test tests/app-robustness.test.mjs tests/drawing.test.mjs` (fail-fast without serialize; one
  serialization per generation; merge-fold still re-read).
- **Pending:** the full verify run and the CDP interface check; the phase stays open for part B.

## 2026-12-17 — P29: serve the versioned shell cache-first
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** the service worker now serves the versioned shell (CSS/JS/fonts/icons) cache-first — a cached asset is
  returned with no network round trip — while navigations stay network-first (5 s AbortController, cached
  index.html fallback) so a new deployment's page still wins. The cache generation is bumped v29 → v30 (behaviour
  change plus the many shell files changed this phase), so clients install the fresh worker and re-cache.
- **Why:** the audit found an offline-first app waiting up to 5 s on the network before using the cached shell on a
  flaky connection; the versioned, immutable-per-generation cache should be used at once.
- **Rejected:** stale-while-revalidate for the shell (needless background fetches when the cache is immutable per
  VERSION); not bumping VERSION (cache-first would otherwise pin old clients to this phase's pre-change files).
- **Files:** public/sw.js, tests/sw.test.mjs
- **Commits:** this one.
- **Tested:** `node --test tests/sw.test.mjs`; live CDP reload-offline check at phase close.
- **Pending:** the drawing parse/serialize perf change; then the full verify run.

## 2026-12-17 — P29: responsive modals, safe-area insets, tablet panes and the drawing status bar
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** generic modals now cap at `100dvh`, scroll their body and keep a sticky action row, and the backdrop
  carries safe-area padding; shared `--safe-*` inset vars are applied to the notices, the status bar, the modal
  backdrop and the mobile sidebars/header. A tablet range (761–1024px) narrows the side panes so a 768px portrait
  layout isn't the cramped 4-column desktop one (both panes stay toggleable). While a drawing is open the global
  status bar is hidden (`:has`) so it no longer overlaps the engine's bottom-right undo/redo.
- **Why:** the audit found long dialogs could push their buttons off-screen on short/landscape viewports, broad
  `viewport-fit=cover` without safe-area handling, a ~224px workspace at 768px portrait, and the status bar
  colliding with the engine controls while drawing.
- **Rejected:** raising the global mobile breakpoint (couples the CSS breakpoint to the JS `isMobile`, risky);
  hiding a tablet pane outright (would make the outline/backlinks unreachable there).
- **Files:** public/css/app.css, tests/app-robustness.test.mjs
- **Commits:** this one.
- **Tested:** `node --test tests/app-robustness.test.mjs`; live CDP check at 375/768/1280 at phase close.
- **Pending:** the rest of P29 part A; the presentation-bar 375px overflow and the mobile drawing palette are part B
  (engine CSS).

## 2026-12-17 — P29: reach Quick capture from the mobile menu
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** added "Quick capture" to the More-options (⋯) menu, so it is reachable on mobile where the ribbon
  button is hidden and `Ctrl+Shift+Space` isn't available.
- **Why:** the audit found quick capture had no mobile entry point.
- **Rejected:** a floating action button (one more always-on control on a small screen; the ⋯ menu already groups
  these actions).
- **Files:** public/js/app.js, tests/app-robustness.test.mjs
- **Commits:** this one.
- **Tested:** `node --test tests/app-robustness.test.mjs`; live CDP check at 375px at phase close.
- **Pending:** the rest of P29 part A.

## 2026-12-17 — P29: Copy and Download the recovery code
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** both recovery-code screens (first-run lock screen and the renew/rotate modal) now offer a Copy button
  (writes the code to the clipboard, with a "Copied" confirmation and a hand-copy fallback notice) and a Download
  button (saves `snowlog-recovery-code.txt`), keeping the existing "I have kept it somewhere safe" gate. New keys
  Copy / Copied / Download / the copy-failed notice in all 8 dicts.
- **Why:** the audit found the single most important one-time string had no Copy/Download affordance and relied on
  error-prone manual selection, especially on touch.
- **Rejected:** a Print button (Download to a file is more reliable offline and on mobile); auto-copying on show
  (the person must choose to export their own recovery code).
- **Files:** public/js/app.js, public/css/app.css, public/js/i18n-*.js (7), tests/app-robustness.test.mjs
- **Commits:** this one.
- **Tested:** `node --test tests/app-robustness.test.mjs tests/i18n.test.mjs`; live CDP check at phase close.
- **Pending:** the rest of P29 part A.

## 2026-12-17 — P29: show key-rotation and member-removal progress inside the modal
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** `keyChangeForm` now holds a `role=status` progress line and passes a `setProgress` setter to its
  `onSubmit`. Change-key, shared re-key, remove-member and renew-recovery report "Re-encrypting d/t…" and
  "Uploading…" through it, inside the dialog, instead of writing to the global status bar (`#st-sync`) that the
  modal covers.
- **Why:** the audit found rotation/removal showed only "Encrypting…" on the button while the real phase and
  numeric progress went to the obscured status bar behind the modal.
- **Rejected:** a separate progress modal (the dialog is already open); keeping `$('st-sync')` and making the modal
  translucent (fragile, still hidden on small screens).
- **Files:** public/js/app.js, public/css/app.css, tests/app-robustness.test.mjs
- **Commits:** this one.
- **Tested:** `node --test tests/app-robustness.test.mjs`; live CDP check of a rotation at phase close.
- **Pending:** the rest of P29 part A.

## 2026-12-17 — P29: durable read-only and conflict surfacing for drawings
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** a read-only drawing now shows a persistent banner in the pane ("Read-only" + the reason) for as long as
  it is open, instead of a 3.5 s toast. A kept conflict copy is reported with a persistent, dismissible notice
  (`persistentNotice`) carrying an "Open the kept copy" link (`keptCopyLink`/`openKeptCopy`) that jumps to the copy
  in the tree. New keys Read-only / Dismiss / "Open the kept copy" in all 8 dicts. The engine's own read-only
  mechanism is unchanged (that is part B); this is Snowlog's surfacing of it.
- **Why:** the audit found the read-only warning and the conflict-copy location shown only as transient toasts, so
  the editor then just looked inert and the copy was hard to find.
- **Rejected:** rewording the conflict sentences to embed the link (would mean new split strings in 8 languages);
  a banner inside the engine root (that is engine-owned, part B) — Snowlog's own overlay keeps it site-only.
- **Files:** public/js/app.js, public/css/app.css, public/js/i18n-*.js (7), tests/app-robustness.test.mjs
- **Commits:** this one.
- **Tested:** `node --test tests/app-robustness.test.mjs tests/drawing.test.mjs tests/i18n.test.mjs`; live CDP check
  of the banner and the conflict link at phase close.
- **Pending:** the rest of P29 part A.

## 2026-12-17 — P29: bound GitHub requests and offer retry on a stalled connect
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** `GitHubRepo.request` now wraps every `fetch` in an `AbortController` (20 s reads, 60 s for commit
  blobs/trees/commits) and throws a `timeout` error on abort; `whoami` is bounded too. `afterAuth` tells a timeout
  or dropped connection apart from a bad token/repo: it keeps the credentials and shows a Retry link instead of
  sending the person back to the start. New errText `timeout` message and `Retry` key in all 8 dicts.
- **Why:** the audit found the app's GitHub client (unlike the service worker) had no timeout, so a stalled
  connection could leave "Connecting…" or a disabled control with no recovery.
- **Rejected:** a single global 5 s cap (would abort legitimate large commits/rotations); using the service worker
  to proxy API calls (the SW deliberately never touches GitHub).
- **Files:** public/js/github.js, public/js/app.js, public/js/i18n-*.js (7), tests/github.test.mjs,
  tests/app-robustness.test.mjs
- **Commits:** this one.
- **Tested:** `node --test tests/github.test.mjs tests/app-robustness.test.mjs tests/i18n.test.mjs` (timeout
  aborts and reports `timeout`; a TypeError stays offline; a prompt answer clears the timer).
- **Pending:** the rest of P29 part A.

## 2026-12-17 — P29: the folder-delete confirmation counts every kind of item
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** `deleteFolder` now counts notes, drawings, images, PDFs and subfolders under the folder and names each
  non-empty category in the confirmation (joined with `Intl.ListFormat` in the session language); a folder is
  "empty" only when all of those are zero. New count keys and the new message added to all 8 dicts; the two old
  notes-only messages removed.
- **Why:** the audit found the dialog counted only notes, so a folder holding drawings, images or PDFs could be
  called "empty" and deleted without warning what was lost.
- **Rejected:** a single lump "N items" count (hides what kinds are deleted); adding a `vault` method (the counts
  come from the index already in memory, no vault change needed).
- **Files:** public/js/app.js, public/js/i18n-*.js (7), tests/app-robustness.test.mjs
- **Commits:** this one.
- **Tested:** `node --test tests/app-robustness.test.mjs tests/i18n.test.mjs`; live CDP check at phase close.
- **Pending:** the rest of P29 part A.

## 2026-12-17 — P29: a keyboard and reduced-motion note graph
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** the graph dialog now shows a list beside the canvas — one button per note with its link count, with
  arrow-key roving — as the keyboard and screen-reader equivalent; the canvas is `aria-hidden`. The force-layout
  RAF loop reschedules only while there is energy or a node is being dragged, so a settled graph no longer redraws
  at frame rate (interactions call `kick()` to resume; hover/pan/zoom redraw once on demand). Under
  `prefers-reduced-motion` the layout is settled synchronously and drawn still, with no animation. New keys
  "Notes in the graph" and "{name}, {links}" in all 8 dicts; the now-unused "Note graph" label removed.
- **Why:** the audit found the graph pointer-only (no keyboard reach, nothing semantic for AT), animating against
  reduced motion, and scheduling frames forever after settling.
- **Rejected:** a full adjacency table (too large for big vaults; the audit allows keyboard + reduced-motion +
  stop-idle-RAF now with the rest deferred — each node's full neighbour list is deferred).
- **Files:** public/js/app.js, public/css/app.css, public/js/i18n-*.js (7), tests/app-robustness.test.mjs
- **Commits:** this one.
- **Tested:** `node --test tests/app-robustness.test.mjs tests/i18n.test.mjs tests/graph.test.mjs`; live CDP
  keyboard + reduced-motion check at phase close.
- **Pending:** a full per-node adjacency model (deferred); the rest of P29 part A.

## 2026-12-17 — P29: translate delete labels/toasts, scope the footer live region, focus lock screens
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** the raw "Delete" menu labels (attachment/note/folder/column) and the "Note deleted"/"Folder deleted"
  toasts now go through `tr()`; new keys "Note deleted"/"Folder deleted" added to all 8 dictionaries (the rest were
  already keys). The status footer no longer wraps everything in `aria-live`; only `#st-sync` is live, so word/char
  counts are not announced while typing. `lockScreen()` focuses the heading when a screen has no input (recovery
  code, waiting), so screen-reader focus lands on the new screen.
- **Why:** the audit found those strings English in every language, the running counters announced on every
  keystroke mixed with real save/sync feedback, and transitions to input-less lock screens dropped focus.
- **Rejected:** an `aria-live` wrapper with `aria-atomic` tricks (simpler to scope the live region to the one span
  that carries save/sync feedback).
- **Files:** public/js/app.js, public/index.html, public/js/i18n-*.js (7), tests/app-robustness.test.mjs
- **Commits:** this one.
- **Tested:** `node --test tests/app-robustness.test.mjs tests/i18n.test.mjs`; live CDP SR check at phase close.
- **Pending:** the rest of P29 part A.

## 2026-12-17 — P29: localize the Markdown property block
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** `renderProperties` now takes a `labels` option (threaded through `render`/`renderBlocks`), so the
  property list's `aria-label` and the empty/yes/no texts come from the caller. markdown.js keeps English defaults
  and escapes the labels. app.js passes `mdLabels` (the session language) to every frontmatter render; the hardcoded
  Spanish `aria-label="Propiedades"` is gone. New keys empty/yes/no added to all 8 dictionaries.
- **Why:** the audit found the property list announced "Propiedades" in every language (English included) and
  empty/yes/no were English everywhere; AGENTS requires a new test for any markdown.js change.
- **Rejected:** importing i18n into markdown.js (it is bundled and kept dependency-light; labels-in is simpler and
  keeps the renderer free of app state).
- **Files:** public/js/markdown.js, public/js/app.js, public/js/i18n-*.js (7), tests/markdown.test.mjs
- **Commits:** this one.
- **Tested:** `node --test tests/markdown.test.mjs` (localized + escaped labels, English default), `tests/i18n.test.mjs`.
- **Pending:** the rest of P29 part A.

## 2026-12-17 — P29: complete keyboard models for the tree, tabs and menus
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** the file tree now uses a roving `tabindex` (one tab stop, the active row or the first), with
  ArrowUp/Down to move, Home/End to the ends, ArrowRight to expand a closed folder (or step into it), ArrowLeft to
  collapse an open folder (or step to its parent). The open-notes tab bar answers Left/Right/Home/End with a roving
  tabstop, and the context menu cycles its items with the arrows and Home/End. Focus stays on the folder after an
  expand/collapse re-render.
- **Why:** the audit found the tree only handled Up/Down/Enter/F2 with every row `tabindex=0` (a wall of tab stops,
  no collapse key), and the tabs/menus had no arrow navigation.
- **Rejected:** a separate tree widget library (no runtime deps allowed); leaving every row tabbable (fails the
  single-tabstop expectation for trees).
- **Files:** public/js/app.js, tests/app-robustness.test.mjs
- **Commits:** this one.
- **Tested:** `node --test tests/app-robustness.test.mjs`; live CDP keyboard check at phase close.
- **Pending:** the rest of P29 part A.

## 2026-12-17 — P29: raise contrast of danger buttons, form borders and menu focus
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** new `--danger-strong` (dark `#c0392b`, white text 5.4:1) backs filled Delete/Remove buttons so they
  pass 4.5:1 in dark theme; new `--field-border` (dark `#727680`, light `#7c838a`) gives inputs and buttons a
  ≥3:1 boundary (WCAG 1.4.11); the menu's suppressed outline is replaced with a real `:focus-visible` ring. Light
  theme keeps its existing dark-red danger (already ≥4.5:1).
- **Why:** the audit measured the dark danger button at ≈2.3:1 and form borders at ≈1.1–1.3:1, and the context
  menu hid its focus outline, so keyboard focus was invisible there.
- **Rejected:** recolouring `--danger` itself (it is also error text/borders, where the salmon reads well on dark);
  dark text on the salmon button (passes, but a red danger button with white text is the expected affordance).
- **Files:** public/css/app.css, tests/app-robustness.test.mjs
- **Commits:** this one.
- **Tested:** `node --test tests/app-robustness.test.mjs`; contrast ratios computed (white/#c0392b 5.44:1,
  #727680/#1c1d20 3.71:1); live CDP contrast check at phase close.
- **Pending:** the rest of P29 part A.

## 2026-12-17 — P29: keep closed sidebars out of the tab order
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** `syncPanels()` marks a closed sidebar `inert` + `aria-hidden` (mobile off-canvas or desktop collapsed)
  and sets `aria-expanded` on its toggle; it runs on open/close, at start and when the mobile breakpoint is
  crossed. Opening a drawer on the phone moves focus into it. The toggle buttons gained `aria-controls` and
  `aria-expanded` in index.html.
- **Why:** the mobile drawers used `visibility: visible !important` with an off-screen transform, so their controls
  stayed keyboard- and screen-reader-reachable while closed.
- **Rejected:** hiding the drawer with `display:none`/`visibility:hidden` (breaks the slide-in transition); CSS
  alone (can't set `aria-expanded` or move focus).
- **Files:** public/js/app.js, public/index.html, tests/app-robustness.test.mjs
- **Commits:** this one.
- **Tested:** `node --test tests/app-robustness.test.mjs`; live CDP check at phase close.
- **Pending:** the rest of P29 part A.

## 2026-12-17 — P29: trap focus in modals and make the background inert
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** `modal()` now sets `inert` + `aria-hidden` on `#app`/`#lock` while any modal is open, cycles Tab at the
  first/last control and pulls stray focus back in. A depth counter releases the inert and the trap only when the
  last modal closes. Escape and focus-restore are unchanged.
- **Why:** the audit found that in Settings (and other dialogs) Tab walked past the last control into the obscured
  ribbon buttons behind the dialog, so keyboard and screen-reader users could operate hidden controls.
- **Rejected:** rewriting every dialog as a native `<dialog>` (far larger change, same outcome); relying on
  `aria-hidden` alone (does not stop Tab, so the trap is still needed).
- **Files:** public/js/app.js, tests/app-robustness.test.mjs
- **Commits:** this one.
- **Tested:** `node --test tests/app-robustness.test.mjs` (new focus-trap assertions); live CDP check at phase close.
- **Pending:** the rest of P29 part A.

## 2026-12-17 — P29 plan: release-readiness fixes (part A, site-only)
- **Phase / issue:** [P29](phases/P29-release-readiness.md)
- **What:** created the P29 phase file, added its ROADMAP row (S3) and set STATE's phase in progress. Part A fixes
  Snowlog's own web code across usability, accessibility, responsive/mobile and performance; part B (engine re-copy
  plus editor i18n and the engine-inherited fixes) waits for bsketch PR #60. The owner approved the goal on
  2026-12-17 (audit, fix and reach release-readiness for both projects across those four areas).
- **Why:** the work needs an approved plan before code, and a written scope that keeps the copied bsketch engine out
  of this phase and names what is deferred to part B and to later phases.
- **Rejected:** doing the engine-owned and engine-dependent fixes here (they belong in bsketch and the re-copy);
  the first-run repo-creation step (not release-blocking in part A).
- **Files:** docs/phases/P29-release-readiness.md, docs/ROADMAP.md, docs/STATE.md, docs/WORKLOG.md
- **Commits:** this one.
- **Tested:** `scripts/check-records.sh` (STATE size); plan only, no code yet.
- **Pending:** the part-A commits below; then the full verify run and the CDP interface check; leave the phase open
  for part B.

## 2026-12-10 — The drawing engine's copy names bsketch's main merge commit
- **Phase / issue:** P28 follow-up (after bsketch PR #58 and Snowlog PR #46 merged)
- **What:** `scripts/update-sketch.mjs` run against bsketch main 76bb516: only the header lines of the seven copied
  files change (00dba50 → 76bb516). STATE, RISKS R-008 and ROADMAP say the copy is from main and that #46 merged.
- **Why:** P28's deviation said that once bsketch #58 merged, the copy would name main's merge commit, so the
  engine Snowlog runs can be traced to bsketch's main.
- **Rejected:** Leaving 00dba50 in the headers (same code, but it points at a development commit).
- **Files:** public/js/sketch-*.js, public/css/sketch.css, docs/STATE.md, docs/RISKS.md, docs/ROADMAP.md,
  docs/WORKLOG.md
- **Commits:** this one.
- **Tested:** `git diff 00dba50 76bb516 -- js css` in bsketch is empty; `npm test`; `scripts/check-records.sh`.
- **Pending:** —

## 2026-12-10 — P28: the owner approved the copy from bsketch development
- **Phase / issue:** P28 · PR #46
- **What:** P28's *Owner approvals* and its deviation note record that the owner approved copying the engine from
  bsketch `development` 00dba50 (bsketch PR #58) instead of `main`.
- **Why:** The deviation went to the owner for approval, and the phase must show the approval came from the owner.
- **Rejected:** Waiting for bsketch #58 to merge before opening PR #46 (the owner approved going ahead).
- **Files:** docs/phases/P28-sketch-engine-update.md, docs/WORKLOG.md
- **Commits:** this one.
- **Tested:** `scripts/check-records.sh`.
- **Pending:** after bsketch #58 merges, the copied engine files' headers name main's merge commit.

## 2026-12-10 — P28 second review: the deviation from "bsketch main" on record, and the new states checked
- **Phase / issue:** [P28](phases/P28-sketch-engine-update.md), second review round
- **What:**
  - The phase's title, Goal, In, the engine-header acceptance box and ROADMAP's P28 row are amended explicitly:
    the engine is copied from bsketch `development` 00dba50, in **bsketch PR #58**; once #58 merges, the copied
    files' headers get main's merge commit (identical engine files). Written as a deviation the review asked for:
    the owner approved P28 as "bsketch main", and the deviation goes to the owner on the PR. STATE, RISKS R-008 and
    CHANGELOG name #58 and the second round's fixes; the P28 Result has the second round and the new counts.
  - **Interface check of the new states** (a scratch script on the e2e harness, Chrome; desktop 1280×800 and an
    emulated phone 375×812, light and dark; the stored drawing simulated in the page, as the vault is encrypted):
    the read-error panel and its notice with no editor, then a note opened in its place (pane hidden, no panel, no
    active drawing row); the read-only opening past the limits and with an SVG picture, each notice on screen and
    readable, status "Saved". No console errors or exceptions. Seen and left: "Save failed" in the status bar after
    a failed read, as for a note that can't be read.
- **Why:** the reviewers found the scope still said bsketch's main, which the owner approved, while the copy is
  from bsketch's development; the owner must see that on the PR. The new states had not been looked at in a browser.
- **Rejected:** silently rewording the approved plan (an approval is quoted as given; the change is a deviation);
  changing the read-failure status text only for drawings (notes say the same; one change for both, if any).
- **Files:** `docs/phases/P28-sketch-engine-update.md`, `docs/ROADMAP.md`, `docs/STATE.md`, `docs/RISKS.md`,
  `CHANGELOG.md`, `docs/WORKLOG.md`.
- **Commits:** `docs: P28 second review, the deviation to bsketch development (PR #58) and the new states checked`
- **Tested:** `npm test` 319/319, e2e 28/28, Semgrep `p/default` 0 findings (214 rules, 61 files), `test-guard.sh`,
  `test-check-records.sh`, `test-githooks.sh` and `check-records.sh` pass.
- **Pending:** after bsketch #58 merges, copy main's merge commit into Snowlog.

## 2026-12-10 — P28 second review: an unread drawing lets go, rebaseFile survives reads, frame texts and picture types
- **Phase / issue:** [P28](phases/P28-sketch-engine-update.md), second review round
- **What:**
  - **D1:** `closeDrawing` with no editor (a drawing whose read failed, or still loading) now resets `D.id`, empties
    and hides `#drawing` and redraws the tree (no active row). Before, the error panel stayed over the next note and
    over `showEmpty`'s view, and the drawing's row stayed active.
  - **S1:** `Vault.rebaseFile` keeps the rebase in its own `fileRebase` map (as LocalVault does), used as the base of
    the next `saveFile` and cleared only after a successful write. Before, it was written into `fileBase`, which
    `readFile` (search indexer, embeds, attachments, backup) and `loadIndex` (a 409 retry, a sync) reset, so the next
    save wrote over the version kept apart. `storePendingDrawing` stores the rebase too.
  - **S2:** `lostOnOpen` counts a frame's speaker notes past `MAX_NOTES` (2,000) and a name past 100 characters as
    cut text, measured as the engine keeps them (trimmed, spaces collapsed in names).
  - **S3:** a used picture that isn't a PNG, JPEG, GIF or WebP data URL (an SVG, say) or is damaged is now
    `picture_type`, not `pictures`: an import is refused with `bad_picture` ("…is damaged: it would be lost") and a
    stored drawing opens read-only with its own notice. A picture past the limits in the same file still reports the
    limits. Two new strings, in all 7 languages.
- **Why:** the second review found a stuck error panel (DoD), a data loss path in the fold copy's fallback, and two
  gaps and a misleading message in the import check; all fixed before the PR.
- **Rejected:** clearing the rebase on `readFile`/`loadIndex` paths one by one (any new reader would bring the bug
  back); a separate notice per picture type (one honest sentence covers SVG and damaged data).
- **Files:** `public/js/app.js`, `public/js/vault.js`, `public/js/drawing.js`, `public/js/i18n-*.js`,
  `tests/vault.test.mjs`, `tests/drawing.test.mjs`, `tests/app-robustness.test.mjs`, `tests/e2e/flows.e2e.mjs`.
- **Commits:** `fix: an unread drawing lets go on close, rebaseFile survives reads, frame texts and picture types`
- **Tested:** new tests: rebaseFile then `readFile` and `loadIndex` then a save that still keeps the copy (fails on
  the old code); frame notes and names; SVG and damaged pictures; the e2e walkthrough "a drawing that cannot be read
  shows an error and no editor; opening a note afterwards shows the note" (fails on the old `closeDrawing`).
  `npm test` 319/319.
- **Pending:** —

## 2026-12-10 — P28 review: the security review on record, THREAT_MODEL, STATE and the interface check
- **Phase / issue:** [P28](phases/P28-sketch-engine-update.md), review round
- **What:**
  - **Security review (guidance mode)** before the PR: the security-reviewer's verdict was **"approve with fixes"**,
    with M1 (a picture whose header claims a huge size crashed the tab on every open and export) and the import
    check not matching what the engine cuts; the dod-reviewer and architecture-reviewer added the read-only opening
    of stored over-limit drawings, the unread drawing opened as an empty one, the stale `limit`, the pending
    retry's notice, the double copy, THREAT_MODEL, STATE and the e2e element count. **Decision:** fix all of them
    in P28 (M1 in bsketch as its P30 follow-up, 00dba50, copied from its `development` pending its PR), none
    accepted as a risk; done in the two entries below.
  - THREAT_MODEL: a row for hostile drawings exhausting memory (another member of a shared vault, anyone who can
    write to the repository, an import), with the engine's controls, Snowlog's, the residual risk (one picture up to
    the ceiling, about 1 GB decoded, can still be heavy on a phone) and the tests that check it.
  - STATE: P27 merged in #45; the next PR carries P28 only; copy bsketch main's merge commit once its PR is merged.
  - CHANGELOG (an over-limit drawing opens read-only; an unread drawing shows an error), ARCHITECTURE (the Drawings
    row) and P28's Result (the review round, the counts, the interface check).
  - **Interface check** in Chrome with a scratch script on the e2e harness (fake GitHub, a second DevTools session
    for the size, colour scheme, screenshots and real mouse input): desktop 1280×800 and phone 375×812, light and
    dark, a drawing open; the editor follows the theme, the presentation bar shows laser, pen (pressed) and clear,
    a pen stroke draws, the over-limits notice is on screen and readable, the status stays "Saved", no console
    errors. Found: on the phone the 7-button presentation bar is 380 px wide, 2.5 px past each side of the screen
    (border clipped, every button usable): a bsketch CSS follow-up, left out.
- **Why:** The review round has to be recorded with its verdict and decision, and the documents must match what
  P28 now does, including the threat it mitigates.
- **Rejected:** Treating the presentation bar's overflow here (bsketch's CSS, outside the review's list); synthetic
  pointer events for the pen check (they have no active pointer, so `setPointerCapture` throws: an artefact of the
  test, not the app, which real DevTools mouse input confirmed).
- **Files:** CHANGELOG.md, docs/ARCHITECTURE.md, docs/STATE.md, docs/THREAT_MODEL.md,
  docs/phases/P28-sketch-engine-update.md, docs/WORKLOG.md
- **Tested:** `npm test` 316/316, e2e 27/27 in Google Chrome, Semgrep `p/default` 0 findings, `test-guard.sh`,
  `test-check-records.sh` and `test-githooks.sh` pass; the interface check above (no console errors).
- **Pending:** bsketch's PR (00dba50), then Snowlog copies main's merge commit; the presentation bar's width on a
  375 px phone, in bsketch.

## 2026-12-10 — P28 review fixes: what opening cuts, read-only and unread drawings, honest merge notices
- **Phase / issue:** [P28](phases/P28-sketch-engine-update.md), review round
- **What:**
  - `drawing.js`: `fileOverLimits` (a prediction) replaced by `lostOnOpen`, which compares the parsed scene with
    the file: the element list cut at 20,000 before deleted ones are skipped, `.sketch` elements counted whatever
    their `isDeleted`, Excalidraw text as `originalText ?? text`, points, and every picture a kept element uses
    that the scene lacks (unused entries pushing it out, or over ~7.5 MB). `loadDrawing` refuses a file over the
    engine's 100 MB first and returns `{ scene, lost }`; `importDrawing` refuses when `lost`.
  - `openDrawing`: a drawing whose read fails (offline, damaged) opens no editor, only an error in its place, so no
    stroke can be saved over the real one; a stored drawing past the limits (cut on opening) opens read-only with
    a notice, so no save makes the cut permanent.
  - The vaults return `conflict.limit` from the attempt that made the copy (`Vault.saveFile`, `LocalVault.saveFile`),
    so `saveDrawing` no longer keeps a `limit` variable across `vault.apply` attempts; `offerPendingDrawing` shows
    the over-limits notice too.
  - A fold past the limits while a clash copy was also made names both copies; if its own copy can't be stored
    (two tries), `rebaseFile` (new in both vaults) makes the next save keep the stored version as a copy instead of
    writing over it.
  - The e2e test pastes three texts and checks the note's preview shows exactly those three and no box.
  - Three new strings in the seven languages; `.drawing-error` style.
- **Why:** The three reviewers reproduced imports cut without a word (the prediction didn't match what the engine
  cuts), a stored over-limit drawing cut for good by its first save, an unread drawing replaced by an empty one, a
  stale `limit` across attempts and a pending retry announced as "combined".
- **Rejected:** Asking before the first save of an over-limit drawing (read-only is simpler and loses nothing);
  storing the merged version with `storePendingDrawing` when its copy fails (one record per drawing: the editor's
  own pending copy would replace it); parsing a file once (the engine only takes text).
- **Files:** public/js/drawing.js, public/js/app.js, public/js/vault.js, public/js/localvault.js, public/css/app.css,
  public/js/i18n-*.js, tests/drawing.test.mjs, tests/vault.test.mjs, tests/localvault.test.mjs,
  tests/app-robustness.test.mjs, tests/e2e/flows.e2e.mjs, docs/WORKLOG.md
- **Tested:** `npm test` 316/316 (new: deleted elements, unused pictures, a long `originalText`, a used picture
  over 10 MB, the 100 MB check, opening an over-limit drawing, `conflict.limit` and `rebaseFile` in both vaults,
  the wiring of `openDrawing`, the fold and the pending retry); e2e 27/27 in Google Chrome; Semgrep `p/default` 0
  findings; both portable builds.
- **Pending:** the review's documentation items (next entry).

## 2026-12-10 — The drawing engine copied again, from bsketch 00dba50 (development)
- **Phase / issue:** [P28](phases/P28-sketch-engine-update.md), review round
- **What:** `node scripts/update-sketch.mjs` from a scratch worktree of bsketch 00dba50 (removed afterwards): only
  `sketch-render.js` changes (`decodable`: no picture is decoded, on screen or in an export, whose header claims
  more than the decode ceiling or a side over 32,768); the other copies only change their header's commit. P28's
  Result, R-008, STATE and CHANGELOG name the commit and say it is bsketch's `development`, pending its PR to main.
- **Why:** The security review's finding M1: a hostile drawing in a shared vault, with a small PNG claiming 30000 ×
  30000, crashed the tab on every open and every export. Fixed in bsketch (its P30 follow-up) and copied here.
- **Rejected:** Patching `sketch-render.js` here (the copies are never edited in Snowlog); waiting for bsketch's PR
  (the coordinator pushes it; Snowlog copies main's merge commit afterwards, with the same engine files).
- **Files:** public/js/sketch-*.js, public/css/sketch.css, CHANGELOG.md, docs/RISKS.md, docs/STATE.md,
  docs/phases/P28-sketch-engine-update.md, docs/WORKLOG.md
- **Tested:** bsketch `npm test` 96/96 and e2e 46/46 on 00dba50; here `npm test` and e2e with the review's fixes
  (next entry). The service worker stays `snowlog-v29`: it hasn't been deployed since the last bump.
- **Pending:** copy bsketch main's merge commit once its PR is merged.

## 2026-12-10 — Close P28
- **Phase / issue:** [P28](phases/P28-sketch-engine-update.md)
- **What:** P28's Result (every contract change found and how Snowlog handles it) and acceptance criteria, STATE
  (P28 done, next the PR with P27 and P28), ROADMAP and the phases list ✅, CHANGELOG (the presentation pen, nothing
  cut past the limits, the engine's memory bounds under Security), RISKS (R-008 names P28 and the contract; R-004
  notes the pen is untested with a real stylus) and ARCHITECTURE (the `drawing.js` row; the engine's commit is in
  each copied file's header).
- **Why:** The engine update and Snowlog's side of its contract are done and verified, so the phase must be recorded
  as closed.
- **Rejected:** Naming the engine's commit in ARCHITECTURE (it would drift; each copied file's header names it).
- **Files:** CHANGELOG.md, docs/ARCHITECTURE.md, docs/RISKS.md, docs/ROADMAP.md, docs/STATE.md,
  docs/phases/P28-sketch-engine-update.md, docs/phases/README.md, docs/WORKLOG.md
- **Tested:** `npm test` 311/311, e2e 27/27 in Google Chrome, Semgrep `p/default` 0 findings, `test-guard.sh`,
  `test-check-records.sh` and `test-githooks.sh` pass; `shellcheck` is not installed here (CI runs it).
  `test-scripts.sh` (setup-repo and sync-from-template, not in SETUP's Verify) reports 12 failures here; P28 changes
  no script.
- **Pending:** the development → main PR (`/prepare-pr`); the owner tries the pen with a real stylus.

## 2026-12-10 — Drawings past the format's limits: a failed save, a kept conflict, a refused import
- **Phase / issue:** [P28](phases/P28-sketch-engine-update.md)
- **What:** Snowlog's side of the new engine's contract. A new module, `public/js/drawing.js`, holds the drawing
  bytes (`drawingBytes`, `readDrawing`), the merge (`mergeDrawing`, moved from `app.js`) and the import
  (`importDrawing`); `app.js` no longer calls the engine's `serializeScene` or `mergeScenes` itself.
  - A save whose drawing passes the limits (`serializeScene` throws `over_limits`) is a failed save: the first
    serialization (run from a timer) is caught, says "The drawing could not be saved: It goes past what a drawing
    can hold…", writes nothing and keeps `D.dirty`; the one in the save chain lands in the chain's catch, which
    does the same. Locking and closing keep what they can and go on, without an uncaught error.
  - A merge whose union would pass a limit (`mergeScenes` → `limit`) saves my bytes untouched, with `conflict`, so
    the vault keeps the other version as a copy; the notice says so. When the merge is folded into the open drawing
    (drawn on while saving) and that would pass a limit, the editor keeps its drawing and the merged version is
    stored as a copy beside it, so the next save drops nothing.
  - A `.sketch` or `.excalidraw` file past the limits is refused with a notice ("could not be attached: It goes past
    what a drawing can hold…") instead of attached cut (opening a file cuts it to the limits).
  - Two new strings in all seven languages; `drawing.js` in the service worker's list.
- **Why:** The new engine throws for a drawing past the limits and refuses to merge past them; uncaught, a save
  from a timer would have thrown, and a merge folded into the editor would have dropped the other device's changes.
- **Rejected:** Catching `over_limits` at each call in `app.js` with no module (the merge and import couldn't be
  unit-tested outside the browser); serializing mine again in a merge past the limits (its bytes are already
  what would be written); cutting an import to the limits silently, as before.
- **Files:** public/js/drawing.js, public/js/app.js, public/js/i18n-*.js, public/sw.js, tests/drawing.test.mjs,
  tests/vault.test.mjs, tests/app-robustness.test.mjs, tests/e2e/flows.e2e.mjs, docs/WORKLOG.md
- **Tested:** `npm test` 311/311 (new: a save, a merge and an import over the limits in `drawing.test.mjs`, a merge
  over the limits through the vault, the wiring in `app.js`); e2e 27/27 in Google Chrome (new: 20,000 elements
  pasted on a drawing show the notice and the drawing keeps its box; a `.sketch` file past the limits is refused);
  Semgrep `p/default` 0 findings; both portable builds.
- **Pending:** closing the phase.

## 2026-12-10 — The drawing engine copied from bsketch 1fb29a3 (main)
- **Phase / issue:** [P28](phases/P28-sketch-engine-update.md)
- **What:** `node scripts/update-sketch.mjs` from a clean worktree of bsketch's `origin/main` (1fb29a3, removed
  afterwards): `public/js/sketch-{editor,render,scene}.js` change (the presentation pen, the format's limits,
  picture header checks, the bounded undo history in the editor, `forgetPictures`), the other copies only change
  their header's commit. The service worker's cache goes to `snowlog-v29` so browsers fetch the new engine.
- **Why:** Snowlog's copy (0990462) lacked the presentation pen and bsketch's P30 audit fixes, which protect against
  hostile drawings in shared vaults.
- **Rejected:** Copying from the local sketch checkout (it may be on another branch with work in progress); adding
  files to the script's list (the new engine imports only stroke, scene, render, textdiagram and templates, and the
  undo history was folded back into `editor.js`).
- **Files:** public/js/sketch-*.js, public/css/sketch.css, public/sw.js, docs/WORKLOG.md
- **Tested:** `npm test` 304/304 with the new engine before Snowlog's changes; the imports of the copied files
  checked against the script's list; both portable builds bundle it. The desktop app loads `public/` as is (no file
  list of its own).
- **Pending:** Snowlog's side of the new contract (`over_limits`, merges past the limits), in the next commit.

## 2026-12-10 — Plan P28: the drawing engine updated to bsketch's main
- **Phase / issue:** [P28](phases/P28-sketch-engine-update.md)
- **What:** the phase file for P28 (goal, scope, acceptance criteria, plan, security impact), its ROADMAP and phases
  list rows (⏳) and STATE's phase in progress.
- **Why:** Snowlog's engine copy (bsketch 0990462) lacks the presentation pen and bsketch's P30 audit fixes, and the
  owner approved the update plan on 2026-12-10.
- **Rejected:** Putting the phase in S4 or S5 (it is maintenance and security fixes, like P27, so it sits in S3).
- **Files:** docs/phases/P28-sketch-engine-update.md, docs/phases/README.md, docs/ROADMAP.md, docs/STATE.md,
  docs/WORKLOG.md
- **Tested:** documentation only; `test-check-records.sh` passes.
- **Pending:** the engine copy, Snowlog's side of the new contract, tests, and closing the phase.

## 2026-12-08 — Close P27
- **Phase / issue:** [P27](phases/P27-audit-fixes.md)
- **What:** P27's Result and acceptance criteria, STATE (P27 done, next the PR), ROADMAP and the phases list ✅,
  and the phase's user-visible fixes in CHANGELOG once.
- **Why:** Every finding and review item is fixed and verified, so the phase must be recorded as closed.
- **Rejected:** Reopening S3 for an audit inside it (P27 is a phase of S3, which stays done).
- **Files:** CHANGELOG.md, docs/phases/P27-audit-fixes.md, docs/phases/README.md, docs/ROADMAP.md, docs/STATE.md,
  docs/WORKLOG.md
- **Tested:** `npm test` 304/304, e2e 26/26 in Google Chrome, `test-guard.sh`, `test-check-records.sh` and
  `test-githooks.sh` pass, Semgrep `p/default` 0 findings; `shellcheck` is not installed here (CI runs it).
- **Pending:** the owner's Pages deploy condition, and the development → main PR.

## 2026-12-08 — serde_json 1.0.157 in the desktop build
- **Phase / issue:** — (dependency advisories RUSTSEC-2026-0649 and RUSTSEC-2026-0650)
- **What:** the desktop app's `Cargo.lock` moves `serde_json` from 1.0.154 to 1.0.157 (version and checksum
  only; its dependencies are the same).
- **Why:** Two new advisories affect serde_json 1.0.154, which the Tauri desktop build pulls in through its
  dependencies.
- **Rejected:** Waiting for Dependabot (its cooldown would leave the advisories open); a wider `cargo update`
  (more change than the fix needs).
- **Files:** desktop/src-tauri/Cargo.lock
- **Tested:** the lock entry checked by hand (same dependency list); the desktop build runs in CI with the PR.
- **Pending:** the CI desktop build and the Dependencies (OSV) job confirm it.

## 2026-12-08 — Review fixes: the records say what P27 actually does
- **Phase / issue:** [P27](phases/P27-audit-fixes.md)
- **What:** after three reviews of P27, ADR 0003 is amended (renewing the recovery code rotates the key);
  ARCHITECTURE says rotation shares the mutation queue, that only an agent's move is one commit, and that the cache
  is best effort except the offline transaction; THREAT_MODEL documents the shared-vault member limit (a passphrase
  change keeps the key pair, the remedy is a new identity) and that a rotation keeps local-only records; RISKS adds
  the 512 MB ceiling's residual risk; AGENT_ACCESS and SECURITY_WHITEPAPER follow. The code fixes from the same
  reviews (best-effort cache, rotation keeping local records, lazy keyring, pending drawings per id and against
  their version, one drawing save per state, saving before renewal, `busy` after a 409 on `vault.json` with the
  head fetched, field patches for AI access, scoped secret paths, template folder first, clear deleted-note
  errors, move refused when a linker changed, the lock warning) are in the three commits before this one.
- **Why:** The reviewers found documents promising more than the code did, and decision 1 asked for the member
  limit in THREAT_MODEL.
- **Rejected:** Making the web app's rename use the agent's single-commit move: it also moves bookmarks and folders
  and works offline and on local folders, so the text is scoped instead.
- **Files:** docs/decisions/0003-end-to-end-encryption-on-github.md, docs/ARCHITECTURE.md, docs/THREAT_MODEL.md,
  docs/RISKS.md, docs/AGENT_ACCESS.md, docs/SECURITY_WHITEPAPER.md, docs/WORKLOG.md
- **Tested:** read against the code and tests of the previous three commits; `scripts/check-records.sh` passes.
- **Pending:** the serde_json bump and closing P27.

## 2026-12-08 — Interface: honest key copy, durable drawings and safe locking
- **Phase / issue:** [P27](phases/P27-audit-fixes.md)
- **What:** "Generate a new recovery code" rotates the key (solo and shared), after uploading what is being
  written; the passphrase copy says an old copy in Git history still opens with the old passphrase, and in a shared
  vault that the remedy is a new identity (a member leaves and rejoins, the creator recovers and rotates).
  Drawings: one save per state, the scene read when the save runs, a merge folded into an editor drawn on
  meanwhile; at lock or close an unsaved drawing is kept encrypted and offered after unlocking, each one retried
  against the version it was drawn on. Locking asks before wiping a note that could be neither saved nor stored
  (and locks anyway after a minute); signing out wipes even if the cache can't be cleared. The settings form
  patches only the fields it changed, the assistants' access field by field. Newly entered tokens must be
  fine-grained; offline storage failures, unreadable outboxes and oversized vaults get clear messages, in all seven
  languages. `C.renewRecoveryCode` is gone (nothing used it).
- **Why:** The previous copy promised revocation a passphrase change can't give, and duplicate or stale drawing
  saves could undo merged work from another device.
- **Rejected:** Keeping the note open with the key in memory until someone answers (an unattended auto-lock never
  would); saving the AI settings as a whole object (a stale form could widen access again).
- **Files:** public/js/app.js, crypto.js, i18n-{es,fr,pt,de,it,zh,ja}.js; tests/app-robustness, crypto, e2e/flows
- **Tested:** `npm test` 304/304 (the app-robustness checks fail on the code before this change); e2e 26/26
  with Google Chrome, including recovery renewal, settings and token entry.
- **Pending:** the review's documentation fixes and closing P27.

## 2026-12-08 — Agent: authorized at commit time, unambiguous and honest about its scope
- **Phase / issue:** [P27](phases/P27-audit-fixes.md)
- **What:** every agent write passes a guard that rechecks the scope, the path and `ai: false` on the index each
  attempt commits; a note deleted on another device meanwhile is a clear `not_found`. Note lookup: an exact path
  wins, a basename shared by several notes is `ambiguous` with the visible candidates, and templates are looked up
  in the templates folder first. With secret hiding on, secret-bearing paths and folders are not shared and status
  only names home, daily and templates when they are in scope; with it off, such paths are ordinary. A move and its
  link rewrites are one commit, refused with `busy` if a linking note changed meanwhile. Offline writes are
  discarded (no memory-only outbox) and the session reloads before the next try. The parsed-note cache follows the
  full version (`verOf`).
- **Why:** An assistant could keep writing after the owner narrowed its access, write the wrong note with a
  repeated name, or append the same text twice after a network failure.
- **Rejected:** Refusing secret-looking paths when the owner turned hiding off (it hid ordinary notes for nothing);
  an in-memory outbox for the agent (it has no durable cache, so a retry duplicated).
- **Files:** agent/ops.js, agent/session.js, tests/agent.test.mjs
- **Tested:** `node --test tests/agent.test.mjs` 32/32: a 409 before each write tool's commit revokes access, plus
  the new cases (hiding off, template folder first, note deleted meanwhile, move whose linker changed); each fails
  without its fix.
- **Pending:** the interface, in the next commit.

## 2026-12-08 — Vault, cache and service worker: the audit fixes
- **Phase / issue:** [P27](phases/P27-audit-fixes.md)
- **What:** `vault.js`: mutations and key rotation run one at a time in the same queue; every attempt after a 409
  reruns its guard and checks path uniqueness on the reloaded index; conflict paths check the replay fingerprint
  before decrypting; a refused `vault.json` (409) fetches the head and throws `busy` without committing again;
  settings are patched field by field (`ai.mode`, `ai.folders`, `ai.hideSecrets`); a move and its link rewrites
  are one commit, refused with `busy` if a linking note changed meanwhile. Offline: note, index and outbox in one
  transaction (`putMany`), unreadable outboxes kept aside and retried, the keyring read only when a record does not
  open with the current key. Pending drawings: one encrypted record per drawing with the version and bytes it was
  drawn on, retried through merge, cleared if the stalled save landed. The cache is best effort everywhere except
  `putMany`; a cache write after a commit (or a rotation) that landed never undoes it, and a rotation keeps the
  records only this device holds. Rotation, backup and import are bounded (512 MB of attachments, counted as read
  when no size is recorded; eight files read at once). Shared recovery renewal is a rotation with a new recovery
  identity. The service worker aborts a timed-out request.
- **Why:** The audit showed revoked credentials still opening new data, edits reported saved that weren't, and
  cache or concurrency failures undoing or overwriting work that had landed.
- **Rejected:** Making every cache write strict (it broke unlocking without IndexedDB or with a full disk);
  `store.clear()` on rotation without keeping the local-only records; recomputing link rewrites inside the retry
  (refusing with `busy` is simpler and loses nothing); a single pending-drawing slot.
- **Files:** public/js/vault.js, cache.js, shared.js, backup.js, import.js, public/sw.js; tests/vault, cache,
  shared, backup, import, sw
- **Tested:** `npm test` 304/304 on the finished P27 tree; the new vault tests fail without their fix (checked by
  hand for the rotation queue); e2e 26/26.
- **Pending:** the agent and the interface, in the next commits.

## 2026-12-07 — Plan the audit fixes
- **Phase / issue:** [P27](phases/P27-audit-fixes.md)
- **What:** P27 records the approved scope, acceptance criteria, implementation order and owner-only Pages guard;
  ROADMAP and STATE now show the phase in progress.
- **Why:** The owner approved fixing every security and robustness finding, so the repository needs the required
  full-mode plan and an explicit record of the one protected file the owner must change.
- **Rejected:** Editing `.github/workflows/pages.yml` here (owner-only); re-auditing or changing the already approved
  remedies instead of implementing them.
- **Files:** docs/phases/P27-audit-fixes.md, docs/ROADMAP.md, docs/STATE.md, docs/WORKLOG.md
- **Tested:** documentation reviewed against all 18 findings and `docs/phases/_template.md`; code is not changed.
- **Pending:** the implementation, in the next commits of P27.

## 2026-12-05 — A test that failed by chance
- **Phase / issue:** — (CI on PR #39)
- **What:** the import test checked that no encrypted file contains the word "milk"; it now checks "[ ] milk".
- **Why:** a random ciphertext in base64 can contain "milk" by chance (it did once in CI); brackets and spaces never
  appear in base64, so the new check can only fail on real plaintext.
- **Rejected:** re-running the job until it passed (the flake would come back).
- **Files:** tests/vault.test.mjs, docs/WORKLOG.md
- **Commits:** test: a plaintext check that can't fail by chance
- **Tested:** `npm test` 265.
- **Pending:** —

## 2026-12-05 — What the assistant gets: secrets hidden, review dates, honest counts
- **Phase / issue:** [P26](phases/P26-assistant-care.md)
- **What:** `public/js/secrets.js` finds passwords and tokens (token shapes, the password in a URL, private key blocks
  and fenced blocks marked `secret`, labelled values in eight languages, `%%secret …%%`) and hides them as `[secret hidden #N]`; the
  agent server gives every tool the hidden text (search and queries included) and, on every write, puts them back
  from the note as it was, refusing made-up numbers and secrets moved where they would show. Setting in Settings →
  Assistants, on by default. `public/js/review.js`: `review:` and `review-reason:`, due notes in `vault_health` and
  in ⋯ → Notes to review. Every list tool returns `returned`, `total`, `omitted` and `tokens`. MCP instructions and
  tool descriptions say so.
- **Why:** the owner chose these three from a look at Omoikane, a local memory for coding agents (2026-12-05): what an
  assistant reads goes to its provider, and a vault is where people keep passwords.
- **Rejected:** search by meaning (embeddings of 150–450 MB; vectors outside the vault would give it away); handing
  notes over without being asked; marking what an assistant wrote as "inferred" (a later phase if wanted). For the
  write check, comparing the secrets as a list: it let a copy of a password through while the original stayed
  hidden, so the check is by position (each secret put back must sit inside a hidden range).
- **Files:** public/js/secrets.js, public/js/review.js, public/js/aiscope.js, agent/ops.js, agent/mcp.js,
  public/js/app.js, public/css/app.css, public/sw.js, public/js/i18n-*.js, tests (secrets, review, aiscope, agent,
  e2e), docs (AGENT_ACCESS, THREAT_MODEL, RISKS, phase P26, ROADMAP, STATE), CHANGELOG
- **Commits:** feat: secrets hidden from assistants, review dates and honest counts (P26)
- **Tested:** `npm test` 263; e2e 25 in Chrome (new: notes to review; the setting kept after locking); Semgrep clean.
- **Security review (2026-12-05):** two High (a move whose new name pushes a password out of its label;
  guessing a secret through `append_note`'s heading), two Medium (refusals that told a secret's length; patterns that
  a long line made slow), Lows (PGP, YAML, JSON, tables, templates, a note's own placeholder text). All fixed: changes
  are made on the hidden text (`onShown`), where a secret may go depends only on the place and its kind
  (`allowedAt`, tested with different values giving the same answer), moves and templates go through the same check
  before anything is saved, every repetition is bounded, and the detection covers those places.
- **Architecture review:** `query`'s counts now see what LIMIT cut (`matched` in query.js); tokens measured as sent;
  ARCHITECTURE, SECURITY_WHITEPAPER, the phase's approvals and scope brought up to date.
- **Pending:** the owner tries it with Claude on real notes when they want (not done here: no MCP against real notes
  without asking), and the new screens on a phone and in both themes.

## 2026-12-05 — CodeQL findings on the shared vaults code
- **Phase / issue:** P14
- **What:** a passphrase that opens a request still waiting now comes back as `{ waiting }` from `openShared`
  (`allowWaiting`), not as an error carrying the identity; `changeMemberPassphrase` is `rewrapMemberKey`; the e2e
  test compares the member code in Node instead of building browser code with it.
- **Why:** CodeQL on PR #38 flagged js/clear-text-storage-of-sensitive-data (the stored identity came from an Error
  and from a function named after the passphrase; what is stored is the identity with its private key already
  encrypted) and js/bad-code-sanitization in the e2e test. The PR's CodeQL check blocked the merge.
- **Rejected:** dismissing or suppressing the alerts (only the owner does that).
- **Files:** public/js/shared.js, public/js/app.js, tests/shared.test.mjs, tests/e2e/flows.e2e.mjs, docs/WORKLOG.md
- **Commits:** fix: CodeQL findings on the shared vaults code
- **Tested:** `npm test` 250, e2e "shared vault" in Chrome, Semgrep clean. CodeQL itself only runs in CI.
- **Pending:** confirm the alerts close in CI.

## 2026-12-05 — Vault fixture of the shared vaults version
- **Phase / issue:** P14
- **What:** `tests/fixtures/vaults/2026-12-05-pr38.json`, a vault made by 14e8fb5, and its line in
  `scripts/make-vault-fixtures.mjs`.
- **Why:** the format's promise (FORMAT.md, rule 5): every change to the vault code adds a vault made by it.
- **Rejected:** —
- **Files:** scripts/make-vault-fixtures.mjs, tests/fixtures/vaults/2026-12-05-pr38.json, docs/WORKLOG.md
- **Commits:** test: vault fixture of the shared vaults version
- **Tested:** `vault-compat.test.mjs` 11 pass.
- **Pending:** —

## 2026-12-05 — Shared vaults (P14)
- **Phase / issue:** P14
- **What:** shared vaults as ADR 0012 accepted them (option C, one approver, recovery code for the creator only).
  Member identities and slots (`members.js`), the operations (`shared.js`), `Vault.rotateWith`, folder listing and
  the token's login in `github.js`/`gitdir.js`, the interface (⋯ → Shared vault, join and waiting screens, member
  unlock, the creator's recovery), backups and the agent server for shared vaults, 68 strings in 7 languages.
  FORMAT, THREAT_MODEL, the white paper, the ADR's implementation notes, the P14 file, ROADMAP, STATE, CHANGELOG.
- **Why:** the owner accepted the design ("Yes, option C") and said to start ("Sí, empieza").
- **Rejected:** keeping the old key slots valid (a colleague's rotation can't rewrap the creator's passphrase slot;
  stale slots would let an old passphrase or code open the current key): they open nothing once shared. Removing the
  creator (their recovery code would still open the vault). An epoch in the HKDF info (the seal carries it).
- **Files:** public/js/members.js, public/js/shared.js, public/js/vault.js, public/js/crypto.js, public/js/github.js,
  public/js/auth.js, public/js/backup.js, public/js/app.js, public/js/i18n-*.js, public/css/app.css, public/sw.js,
  agent/gitdir.js, agent/session.js, tests/shared.test.mjs, tests/fake-github.mjs, tests/e2e/flows.e2e.mjs, docs
- **Commits:** feat: shared vaults (P14)
- **Tested:** `npm test` 249 pass (14 new); e2e 24 pass in Chrome (new: share, ask to join, let in after the code,
  remove; no names in plaintext files); Semgrep `p/default` clean.
- **Pending:** the owner tries it with a colleague in an organization's repository.

## 2026-12-05 — SBOM: CodeQL finding on the npm purl
- **Phase / issue:** P16
- **What:** `scripts/make-sbom.mjs` writes the leading `@` of a scoped npm package as `%40` explicitly (only the
  first character), instead of `replace('@', …)`. Same output.
- **Why:** CodeQL (js/incomplete-sanitization, high) flagged the replace of only the first `@` on PR #38, and the
  CodeQL check blocked the PR. The intent was right; the code now says it.
- **Rejected:** suppressing the alert (only the owner dismisses alerts).
- **Files:** scripts/make-sbom.mjs, docs/WORKLOG.md
- **Commits:** fix: purl of scoped npm packages in the SBOM
- **Tested:** `npm test` (sbom tests); the generated SBOM is unchanged (`pkg:npm/%40tauri-apps/…`).
- **Pending:** —

## 2026-12-05 — Shared vaults: design accepted (P14)
- **Phase / issue:** P14
- **What:** ADR 0012 marked accepted with the owner's three answers: option C (a key pair per member), one member
  approves a request after the fingerprint comparison, and only the creator has a recovery code. ROADMAP, STATE,
  the P14 file and the indexes updated.
- **Why:** the owner answered the ADR's questions ("Yes, option C"; one approver; creator's recovery code only).
- **Rejected:** two approvers (a two-person team could not add anyone while one is away); a recovery code per member
  (a member who forgets their passphrase simply asks to join again).
- **Files:** docs/decisions/0012-shared-vaults.md, docs/decisions/README.md, docs/phases/P14-shared-vaults.md,
  docs/phases/README.md, docs/ROADMAP.md, docs/STATE.md, docs/WORKLOG.md
- **Commits:** docs: accept the shared vaults design (P14)
- **Tested:** documents only.
- **Pending:** P14 code.

## 2026-12-04 — Shared vaults: the design for review (P14)
- **Phase / issue:** P14
- **What:** ADR 0012 (proposed): a key pair per colleague (ECDH P-256), the data key wrapped to each public key,
  joining by a request whose fingerprint a member compares, removing by key rotation; optional format fields only;
  names only in the encrypted index. P14 file with the scope and the questions for the owner. P15 marked blocked
  (no signing, R-005).
- **Why:** the ROADMAP asks for P14's design to be reviewed before any code.
- **Rejected:** a shared passphrase, and invitation codes (rotation can't reach colleagues whose passphrase-derived
  key nobody else has).
- **Files:** docs/decisions/0012-shared-vaults.md, docs/decisions/README.md, docs/phases/P14-shared-vaults.md,
  docs/phases/README.md, docs/ROADMAP.md, docs/STATE.md
- **Commits:** docs: shared vaults design for review (P14)
- **Tested:** documentation only; the claims about fine-grained tokens and Web Crypto checked against what the app
  already relies on.
- **Pending:** the owner's answers to the ADR's three questions.

## 2026-12-04 — SAST green again: query table headers
- **Phase / issue:** P10 (follow-up)
- **What:** Semgrep's `raw-html-format` rule flagged the query table built in `renderResult` since P10 passed it
  translated labels; every header and cell was already escaped. The header is now built by one `th()` helper and
  the table is joined from its escaped parts (no suppression). A test checks labels and headers are escaped.
- **Why:** CI's SAST job failed on every push since P10 (ac13979); I had only watched Tests and Records.
- **Rejected:** dropping the translated labels (they fixed English-only words).
- **Files:** public/js/query.js, tests/query.test.mjs
- **Commits:** fix: query table headers for the SAST check
- **Tested:** Semgrep `p/default` locally (no findings); `npm test`.
- **Pending:** watch the whole CI run, not only some jobs.

## 2026-12-02 — Security white paper, SBOM and accessibility report (P16)
- **Phase / issue:** P16
- **What:** docs/SECURITY_WHITEPAPER.md (data flows, crypto, access, limits, supply chain), scripts/make-sbom.mjs
  (CycloneDX 1.6, reproducible) with tests, docs/ACCESSIBILITY.md (WCAG 2.2 A/AA, self-assessed). Fixes from the
  accessibility check: Esc then Tab leaves the editor (it kept the focus), Esc closes a link preview, reduced motion.
  `snowlog-release.sh` (outside the repo) attaches the SBOM when the Desktop workflow makes it.
- **Why:** S5 (the owner's "empieza con S4, S5").
- **Rejected:** claiming a third-party audit or screen-reader results; changing desktop.yml myself (guardrail: the
  change is in the P16 file for the owner).
- **Files:** docs (white paper, accessibility, P16, SELF_HOSTING, RELEASING, ROADMAP, phases, STATE),
  scripts/make-sbom.mjs, tests/sbom.test.mjs, public/js/app.js, public/js/i18n-*.js, public/css/app.css, CHANGELOG
- **Commits:** feat: security white paper, SBOM and accessibility report (P16)
- **Tested:** `npm test`; e2e; in the browser (names, labels, contrast in both themes, Esc then Tab).
- **Pending:** owner: add the SBOM step to desktop.yml (in the P16 file). Next: P14's design.

## 2026-12-02 — Company rules (P13)
- **Phase / issue:** P13
- **What:** `config.js` → `policy` (policy.js): allowed repository owners (sign-in, start, agent server's remote),
  the longest lock (app and agent), local folders, portable files (links and build), backups (all, encrypted, none)
  and the agent server on or off. SELF_HOSTING "Company rules", THREAT_MODEL row, P13 file.
- **Why:** S5, after S4 (the owner's "empieza con S4, S5").
- **Rejected:** rules fetched from a server or per person (the copy is the rule); presenting them as enforcement
  against someone running another copy (a web page can't; GitHub and the managed computers are the limits).
- **Files:** public/js/policy.js, public/js/app.js, public/js/config.js, public/js/i18n-*.js, public/sw.js,
  agent/mcp.js, agent/gitdir.js, scripts/build-portable.mjs, tests/policy.test.mjs, docs, CHANGELOG
- **Commits:** feat: company rules (P13)
- **Tested:** `npm test` 232; in the browser with test rules (links gone, another owner refused).
- **Pending:** P16, then P14's design.

## 2026-12-02 — Tabs and a second pane (P09)
- **Phase / issue:** P09
- **What:** a tab bar of the notes opened lately; a reading pane beside the editor (Ctrl+click on a link or tab),
  following saves and anchors; palette commands; cleared on lock. ROADMAP's S4 row fixed (P09 was still open).
- **Why:** the owner's "empieza con S4, S5"; S4 done.
- **Rejected:** two editors at once (saving, merging and conflicts per pane); dragging tabs.
- **Files:** public/js/app.js, public/index.html, public/css/app.css, public/js/i18n-*.js, docs (P09, ROADMAP,
  phases, STATE), CHANGELOG
- **Commits:** feat: tabs and a second pane (P09)
- **Tested:** in the browser; `npm test` 225, e2e 23 pass.
- **Pending:** nothing.

## 2026-12-02 — The phone: Markdown toolbar and swipes (P12)
- **Phase / issue:** P12
- **What:** a toolbar on touch screens while editing (above the keyboard), swipes from the edges for the panels,
  `cycleHeading`, `toggleBullet` and `surround` in `editor.js`.
- **Why:** the owner's "empieza con S4, S5".
- **Rejected:** the toolbar on desktop (shortcuts cover it).
- **Files:** public/js/editor.js, public/js/app.js, public/index.html, public/css/app.css, public/js/i18n-*.js,
  tests/editor.test.mjs, docs (P12, ROADMAP, phases, STATE), CHANGELOG
- **Commits:** feat: the phone's Markdown toolbar and swipes (P12)
- **Tested:** `npm test`; in the browser with the phone preset.
- **Pending:** nothing.

## 2026-12-02 — Diagrams from text inside notes (P11)
- **Phase / issue:** P11
- **What:** reading view draws ` ```diagram ` blocks and ` ```mermaid ` flowcharts with the sketch engine's
  `textToElements`, as SVG with an accessible label; the source under "Source". CHANGELOG tidied.
- **Why:** the owner's "empieza con S4, S5".
- **Rejected:** sequence diagrams written only in Snowlog (the engine is bsketch's; it goes there first); a Mermaid
  library (no runtime dependencies).
- **Files:** public/js/app.js, public/css/app.css, public/js/i18n-*.js, docs (P11, ROADMAP, phases, STATE), CHANGELOG
- **Commits:** feat: diagrams from text inside notes (P11)
- **Tested:** in the browser; `npm test` 224 pass.
- **Pending:** sequence diagrams in bsketch's engine (a bsketch phase), then here.

## 2026-12-02 — Properties editor and sortable tables (P10)
- **Phase / issue:** P10
- **What:** `properties.js` (the YAML writer moved from `agent/ops.js`, plus kinds, values and `applyProperties`),
  a properties form in the app, sortable tables in reading, query words translated.
- **Why:** the owner's "empieza con S4, S5".
- **Rejected:** rewriting every property on save (changes lines the owner did not touch); inline editing in reading.
- **Files:** public/js/properties.js, agent/ops.js, public/js/query.js, public/js/app.js, public/css/app.css,
  public/sw.js, public/js/i18n-*.js, tests/properties.test.mjs, docs (P10, ROADMAP, phases, STATE), CHANGELOG
- **Commits:** feat: properties editor and sortable tables (P10)
- **Tested:** `npm test` 224 pass, e2e 23 pass; in the browser with the examples.
- **Pending:** nothing.

## 2026-12-02 — Footnotes and block references (P08)
- **Phase / issue:** P08
- **What:** `markdown.js`: footnotes (gathered by the outermost `render`), `^id` anchors, `![[Note#^id]]`
  placeholders, `blockText`. `app.js`: links with `#Heading` or `#^id` open the note there, footnote jumps,
  embedded blocks filled in (three levels at most), panels refreshed after each save.
- **Why:** the owner's "empieza con S4, S5"; P08 is the first phase of S4.
- **Rejected:** `id` attributes for footnotes (they would clash between notes shown together and change the address);
  embedding whole notes (not asked).
- **Files:** public/js/markdown.js, public/js/app.js, public/css/app.css, public/js/i18n-*.js,
  tests/markdown.test.mjs, docs (P08, ROADMAP, phases, STATE), CHANGELOG
- **Commits:** feat(markdown): footnotes and block references (P08)
- **Tested:** `npm test` 221 pass; in the browser: an embedded block, a link to a heading, a footnote jump.
- **Pending:** nothing.

## 2026-12-02 — Related notes: titles found without a RegExp (Semgrep)
- **Phase / issue:** P22
- **What:** `related.js` finds a title in a line with a plain, accent-folding text search and checks the letters
  around it, instead of a regular expression built from the title.
- **Why:** Semgrep's ReDoS rule (a RegExp built from a variable) failed the SAST check of PR #37.
- **Rejected:** escaping the title and keeping the RegExp (the rule still flags it).
- **Files:** public/js/related.js, docs/WORKLOG.md
- **Commits:** fix(related): find titles with a text search, not a RegExp built from them (Semgrep)
- **Tested:** `npm test` 219 pass; the e2e flow "quick capture … suggests linking".
- **Pending:** nothing.

## 2026-12-02 — Related notes and quick capture (P22, P23)
- **Phase / issue:** P22, P23
- **What:** `related.js` (related notes by tags, links and rare words; suggested links for titles mentioned without
  a link; "Add link") and two sections in the right panel. `capture.js` and a quick capture dialog
  (Ctrl+Shift+Space, ribbon, palette) that makes a note in the inbox; share to Snowlog through the manifest's
  `share_target`, handed by the service worker to the page after `#`. 13 strings in the 7 languages.
- **Why:** the owner's "continua" after the list of what was left (P22 and P23 first).
- **Rejected:** embeddings or AI in the page (VISION); keeping shared content in the service worker's cache (the
  `#` redirect stores nothing); a note per day for captures (one note per capture is what `process_inbox` expects); a regular expression built from a
  title (Semgrep's ReDoS rule): titles are found with a plain, accent-folding text search.
- **Files:** public/js/related.js, public/js/capture.js, public/js/app.js, public/index.html, public/css/app.css,
  public/sw.js, public/manifest.webmanifest, public/js/i18n-*.js, tests/related.test.mjs, tests/capture.test.mjs,
  tests/e2e/flows.e2e.mjs, tests/e2e/cdp.mjs, docs (P22, P23, ROADMAP, STATE, THREAT_MODEL, AGENT_ACCESS), README,
  CHANGELOG
- **Commits:** see the PR.
- **Tested:** `npm test` 219 pass; e2e 23 pass; in the browser (local mode): related notes on the examples, a typed
  capture and a shared one became notes in `Inbox/`, no console errors.
- **Pending:** the owner tries the share sheet on Android.

## 2026-12-02 — Snowlog 1.2.0 released
- **Phase / issue:** P25
- **What:** `snowlog-release.sh 1.2.0`: tag `v1.2.0` on `46bed97`, the release with the five files and their
  provenance (all three builds passed the first time).
- **Why:** Chinese and Japanese for everyone.
- **Rejected:** nothing.
- **Tested:** the three builds; provenance verified by the release script.
- **Pending:** P22, P23.
- **Files:** docs (STATE, WORKLOG)

## 2026-12-02 — Snowlog 1.2.0
- **Phase / issue:** P25 released
- **What:** `node scripts/set-version.mjs 1.2.0 --date 2026-12-02` (package.json, the desktop app, the MCP server,
  CHANGELOG's `[1.2.0]`: Chinese and Japanese). The vault code hasn't changed since 1.0.0: no new fixture.
- **Why:** the owner's plan: 1.2 with Chinese and Japanese.
- **Rejected:** nothing.
- **Tested:** `npm test`.
- **Pending:** after the merge, the owner runs `~/workspace/claude/snowlog-release.sh 1.2.0`.
- **Files:** package.json, desktop/src-tauri/{tauri.conf.json,Cargo.toml,Cargo.lock}, agent/mcp.js, CHANGELOG.md, docs/WORKLOG.md

## 2026-12-02 — Chinese and Japanese (P25)
- **Phase / issue:** P25
- **What:** `i18n-zh.js` and `i18n-ja.js` (518 strings each), `LANGS` and `LANG_NAMES` (简体中文, 日本語), the welcome
  notes, the service worker's list (cache `snowlog-v23`); `markdown.js` → `wordCount` counts each Chinese or Japanese
  character as a word; tests that search finds their words without spaces, by tag and by folder; the drawing engine
  from bsketch 0990462 (wrapping between characters, fonts with their characters, templates).
- **Why:** the owner's languages: English, Spanish, French, Portuguese, German, Italian, Chinese and Japanese.
- **Rejected:** a word segmenter for search (search already matches inside the text, so words without spaces are found).
- **Tested:** `npm test` 208 pass, `npm run test:e2e` 22 pass (the language walkthroughs in Chinese and Japanese).
- **Pending:** a native speaker's read; version 1.2.0 when the owner wants it.
- **Files:** public/js/{i18n,i18n-zh,i18n-ja,welcome,markdown,sketch-*}.js, public/css/sketch.css, public/sw.js,
  tests/{i18n,markdown,search}.test.mjs, tests/e2e/flows.e2e.mjs, CHANGELOG.md, docs (ROADMAP, STATE, WORKLOG)

## 2026-12-02 — Snowlog 1.1.0 released
- **Phase / issue:** P24
- **What:** `snowlog-release.sh 1.1.0`: tag `v1.1.0` on `31131c4`, the release with the five files and their provenance.
  The macOS build failed once on npm's optional-dependency bug (the Tauri CLI's darwin binary not installed) and
  passed when rerun; the lockfile hasn't changed.
- **Why:** German and Italian for everyone.
- **Rejected:** changing the lockfile (it has the darwin packages; the same build passed on development minutes
  before).
- **Tested:** the three builds; provenance verified by the release script.
- **Pending:** P25 (Chinese and Japanese).
- **Files:** docs (STATE, WORKLOG)

## 2026-12-02 — Snowlog 1.1.0
- **Phase / issue:** P24 released
- **What:** `node scripts/set-version.mjs 1.1.0 --date 2026-12-02` (package.json, the desktop app, the MCP server,
  CHANGELOG's `[1.1.0]`: German and Italian). The vault code hasn't changed since 1.0.0: no new fixture.
- **Why:** the owner's plan: 1.1 with German and Italian.
- **Rejected:** nothing.
- **Tested:** `npm test`.
- **Pending:** after the merge, the owner runs `~/workspace/claude/snowlog-release.sh 1.1.0`.
- **Files:** package.json, desktop/src-tauri/{tauri.conf.json,Cargo.toml,Cargo.lock}, agent/mcp.js, CHANGELOG.md, docs/WORKLOG.md

## 2026-12-02 — German and Italian (P24)
- **Phase / issue:** P24
- **What:** `i18n-de.js` and `i18n-it.js` (518 strings each), `LANGS` and `LANG_NAMES` (Deutsch, Italiano), the welcome
  notes, the service worker's list (cache `snowlog-v22`), the drawing engine from bsketch 3e2ef65 (its templates in
  both); tests: the language choice, the e2e language walkthroughs in German and Italian (the scan accepts the
  loanword "Backup" there, and the new-note button's "Strg+N").
- **Why:** the owner's languages: English, Spanish, French, Portuguese, German, Italian (Chinese and Japanese next).
- **Rejected:** nothing.
- **Tested:** `npm test` 207 pass, `npm run test:e2e` 20 pass.
- **Pending:** a native speaker's read; P25 (Chinese and Japanese); version 1.1.0 when the owner wants it.
- **Files:** public/js/{i18n,i18n-de,i18n-it,welcome,sketch-*}.js, public/css/sketch.css, public/sw.js,
  tests/{i18n.test.mjs,e2e/flows.e2e.mjs}, CHANGELOG.md, docs (ROADMAP, STATE, WORKLOG)

## 2026-12-02 — Snowlog 1.0.0 released
- **Phase / issue:** P04 done; S3 done
- **What:** the owner ran `~/workspace/claude/snowlog-release.sh 1.0.0`: the Desktop workflow on main (`908b42b`),
  the tag `v1.0.0`, and the release with snowlog-windows.exe, snowlog-macos.zip, snowlog-linux.AppImage,
  snowlog-portable.html and snowlog-portable-github.html, each with its `.intoto.jsonl` (one checked again from the
  release with `gh attestation verify`). The release script now uses `origin/main` detached (main is checked out in
  another worktree, ~/workspace/github/snowlog). ROADMAP and STATE up to date.
- **Why:** the first release, after the device checks.
- **Rejected:** checking out the main branch in this worktree (git refuses: it is in use elsewhere).
- **Tested:** the workflow's three builds passed; provenance verified by the script and again from the release.
- **Pending:** the next phases (P24 German and Italian first).
- **Files:** docs (ROADMAP, STATE, WORKLOG)

## 2026-12-02 — Snowlog 1.0.0
- **Phase / issue:** P04 (first release); P02 closed
- **What:** `node scripts/set-version.mjs 1.0.0 --date 2026-12-02`: package.json, the desktop app (tauri.conf.json,
  Cargo.toml, Cargo.lock), the MCP server and CHANGELOG's `[1.0.0]` (sections in Keep a Changelog's order). P02 done;
  RISKS: R-004 and R-009 mitigated by the device checks, R-005 accepted (the owner chose not to sign); ROADMAP, STATE
  and the phases index up to date. The vault code hasn't changed since the 2026-12-01-pr24 fixture, so no new one.
- **Why:** the owner said "Sí, sube a 1.0.0" after the device checks passed.
- **Rejected:** a new vault fixture (no vault code changed since PR #24).
- **Tested:** `npm test`, `npm run test:e2e`.
- **Pending:** after the merge, the owner runs `~/workspace/claude/snowlog-release.sh 1.0.0`.
- **Files:** package.json, desktop/src-tauri/{tauri.conf.json,Cargo.toml,Cargo.lock}, agent/mcp.js, CHANGELOG.md,
  tests/set-version.test.mjs (it no longer needs unreleased lines in the real changelog),
  docs (RISKS, ROADMAP, STATE, phases/README.md, phases/P02-security-review.md, WORKLOG)

## 2026-12-02 — Device check D3 in Firefox
- **Phase / issue:** P02
- **What:** Firefox 132 from Playwright's Docker image (Linux, OrbStack), the same script as D4 and D5: the web flow
  and the offline portable file pass; P02's D3 is ✅.
- **Why:** Firefox doesn't start on the Mac from the agent's environment; in a container it does, with the same
  Gecko engine.
- **Rejected:** leaving D3 to the owner (he asked the agent to run it).
- **Tested:** the script is outside the repository; no code changed.
- **Pending:** D1 seen from home (the owner); then 1.0.0.
- **Files:** docs (phases/P02-security-review.md, WORKLOG.md)

## 2026-12-02 — Device checks D4 and D5 in WebKit
- **Phase / issue:** P02
- **What:** with Playwright's WebKit (Safari's engine) and an emulated iPhone, against a local fake GitHub (the app
  served with its API address pointed at it): the web flow and the offline portable file pass; results in P02.
  Firefox doesn't start in the agent's environment (its process sandbox is refused), so D3 stays with the owner.
- **Why:** the owner asked the agent to run the device checks it can.
- **Rejected:** intercepting requests to api.github.com (in WebKit one slipped through to the real API with the made-up
  token); a waitForFunction poll (it needs eval, which the CSP rightly refuses).
- **Tested:** the script is outside the repository (the agent's scratch folder); no code changed.
- **Pending:** D3 (Firefox) and D1 seen from home: the owner.
- **Files:** docs (phases/P02-security-review.md, WORKLOG.md)

## 2026-12-01 — Drawing engine from bsketch ff02d30 (templates without stray spaces)
- **Phase / issue:** — (R-008)
- **What:** `node scripts/update-sketch.mjs ../sketch`: the templates no longer have the five lines with only spaces
  that removing Catalan left.
- **Why:** keep Snowlog's copy of the engine the same as bsketch's, and the formatting check clean.
- **Rejected:** nothing.
- **Tested:** `npm test`.
- **Pending:** nothing.
- **Files:** public/js/sketch-*.js, public/css/sketch.css, docs/WORKLOG.md

## 2026-12-01 — Catalan removed; German, Italian, Chinese and Japanese planned
- **Phase / issue:** P24, P25 (planned)
- **What:** `i18n-ca.js` deleted; `ca` out of `LANGS`, `LANG_NAMES`, the dictionaries and the welcome notes; the
  service worker's list; tests (a stored "ca" or a Catalan browser gets the next language) and the e2e language loop;
  the drawing engine copied again from bsketch 4329523 (its templates without Catalan); ROADMAP: P24 German and
  Italian, P25 Chinese and Japanese (replacing the Galician and Basque plan); CHANGELOG; cache `snowlog-v21`.
- **Why:** the owner chose the languages: English, Spanish, French, Portuguese, German, Italian, Chinese and Japanese.
- **Rejected:** keeping Catalan, Galician and Basque (the owner's call; Galician and Basque translations kept aside).
- **Tested:** `npm test` 207 pass, `npm run test:e2e` 18 pass.
- **Pending:** P24, P25 after 1.0.0.
- **Files:** public/js/{i18n,welcome,sketch-*}.js, public/js/i18n-ca.js (deleted), public/css/sketch.css, public/sw.js,
  tests/{i18n.test.mjs,e2e/flows.e2e.mjs}, CHANGELOG.md, docs (ROADMAP, WORKLOG)

## 2026-12-01 — "Català / Valencià"; Galician and Basque planned
- **Phase / issue:** P24 (planned)
- **What:** the language list shows Catalan as "Català / Valencià"; a test that a browser in Valencian
  (`ca-ES-valencia`) gets Catalan; ROADMAP: P24, Galician and Basque after 1.0.0, also in bsketch.
- **Why:** the owner wants every language of Spain; Valencian is the same language as Catalan, so one dictionary
  serves both, named for both.
- **Rejected:** a separate Valencian dictionary (almost 500 nearly identical strings to keep in step); removing
  Catalan.
- **Tested:** `tests/i18n.test.mjs`.
- **Pending:** P24.
- **Files:** public/js/i18n.js, tests/i18n.test.mjs, docs (ROADMAP, WORKLOG)

## 2026-12-01 — Device checks D6–D8, and the desktop app's messages
- **Phase / issue:** P02 (the owner's device checklist)
- **What:** D6 (the macOS app from CI, provenance verified: opens in Spanish, notes inside the app survive quitting),
  D7 (the MCP server as a process over a test vault: hidden folder and `ai: false` note not seen, read, searched or
  written; Claude's change listed and undone) and D8 (covered by the e2e) pass; results in P02. Fixed: the ribbon's
  lock and sign-out labels were English (`tr()`); in the desktop app, where folders can't be opened (WebKit), the
  message no longer says "use Chrome or Edge" (`inDesktop()`); README's desktop row; the e2e language scan also looks
  for Lock, Sign out and Forget.
- **Why:** the owner asked the agent to run the device checks it can.
- **Rejected:** a native folder picker for the desktop app (needs Tauri commands exposed to the page: a separate
  decision); typing into the app in the background (macOS's web view doesn't take it; not needed for the check).
- **Tested:** `npm test` 207 pass; e2e language tests 4 pass.
- **Pending:** D1 seen from another device, D3–D5 (the owner).
- **Files:** public/js/{app,i18n-*}.js, tests/e2e/flows.e2e.mjs, README.md, CHANGELOG.md, docs (P02, WORKLOG)

## 2026-12-01 — Device checks D1–D2 and what was left in English
- **Phase / issue:** P02 (the owner's device checklist)
- **What:** D2 (the token's link filled in; a classic token refused) and D1 (the portable file for GitHub from the
  owner's browser: a new vault, a note saved, only random names and ciphertext in the repository, only
  `api.github.com` contacted) pass. Found and fixed: a new note's default name, the calendar's month and weekday
  initials and day labels, the history's dates, the sorting, the edit button's label, and the names "Recovered",
  "Board" and new drawings' were English (`app.js`: `tr()`, `Intl` with `LANG`); five languages; cache `snowlog-v20`.
  The e2e language test now also checks the calendar's month, a new note's name and more English words.
- **Why:** the interface must be entirely in the chosen language; the e2e scan only looked for a few English words
  and missed text made after unlocking.
- **Rejected:** translating `formatDate` (it formats templates' `{{date}}` as the user wrote it; `Intl` is right for
  the interface).
- **Tested:** `npm test` 207 pass; e2e "the interface in es/ca/fr/pt" 4 pass, and fail when the month or the name is
  put back in English (checked).
- **Pending:** D3–D8.
- **Files:** public/js/{app,i18n-*}.js, public/sw.js, tests/e2e/flows.e2e.mjs, CHANGELOG.md, docs/WORKLOG.md

## 2026-12-01 — AGENTS.md and CLAUDE.md up to date
- **Phase / issue:** — (documentation audit)
- **What:** CLAUDE.md: `.claude/launch.json` already defines the local server, and the template's "P03" example is
  gone; AGENTS.md: no `README.es.md` exception (the file doesn't exist); both portable builds and their CSPs.
  Committed by the owner: guardrail files.
- **Why:** an audit of the documentation against the code found these lines still as the template left them.
- **Rejected:** keeping the template's wording (it describes a project with no code yet).
- **Tested:** documentation only.
- **Pending:** nothing.
- **Files:** AGENTS.md, CLAUDE.md, docs/WORKLOG.md

## 2026-12-01 — Documentation brought up to date after an audit
- **Phase / issue:** — (before 1.0.0)
- **What:** an independent read of every document against the code: CHANGELOG's [Unreleased] with one heading of
  each kind and no Worker left as current; README's ways to use it (both portable files, MCP, a company's copy);
  phases index, Results for P17, P19–P21, P07 marked as superseded in part; ROADMAP order; ADRs 0009–0011 in the index
  (0011 supersedes 0009's Worker); THREAT_MODEL (assistants' scope, no sessionStorage, reviewed date); ARCHITECTURE
  (three versions, token, assistants); AGENT_ACCESS; SETUP (scripts, CodeQL, Node 22 in `engines`); SELF_HOSTING
  (the portable file); PORTABLE (the GitHub file compared); DoD; FORMAT (what stays on the device); SECURITY_GUIDE
  (the notes token's year); RISKS R-008. Code: the in-app help mentions the token and the assistants, the expired
  device message asks for the token, `auth.js`'s header, `.gitignore` without the Worker's files, and
  `set-version.mjs` also sets the MCP server's version; cache `snowlog-v19`.
- **Why:** the owner asked to check that both projects are documented and up to date before 1.0.0.
- **Rejected:** rewriting history (the WORKLOG, past CHANGELOG versions and ADR bodies keep what was true then).
- **Tested:** `npm test` 207 pass, `npm run test:e2e` 19 pass; the i18n test (help strings in five languages).
- **Pending:** AGENTS.md and CLAUDE.md (owner's files): the diffs are left for the owner.
- **Files:** CHANGELOG.md, README.md, package.json, .gitignore, public/js/{app,auth,i18n-*}.js, public/sw.js,
  scripts/set-version.mjs, tests/set-version.test.mjs, docs (many)

## 2026-12-01 — Before 1.0.0: the owner's device checklist, P18 dropped, STATE
- **Phase / issue:** P02, P04
- **What:** P02 gets the owner's checklist on real devices (D1–D8, including the portable file for GitHub, the token
  and the assistants' scope); P18 (an encrypted local folder) dropped in the ROADMAP; STATE rewritten for where the
  project stands after 2026-12-01.
- **Why:** the owner asked what is left to close 1.0 and dropped P18 ("no quiero añadir cifrado": the portable file
  for GitHub already covers the work computer, encrypted).
- **Rejected:** setting the version to 1.0.0 now (a fix found by the device checks would land after it in the
  changelog); it is one command once the checks pass.
- **Tested:** documentation only.
- **Pending:** the owner's checks (D1–D8), then `node scripts/set-version.mjs 1.0.0` and the release.
- **Files:** docs (phases/P02-security-review.md, ROADMAP.md, STATE.md, WORKLOG.md)

## 2026-12-01 — set-version without a pattern built from the version
- **Phase / issue:** P04
- **What:** `scripts/set-version.mjs` checks whether CHANGELOG already has the version by comparing lines as text,
  instead of building a `RegExp` from it.
- **Why:** Semgrep (SAST) and CodeQL (incomplete escaping) block a pattern made from a value; the version was already
  validated, but text comparison needs no escaping at all.
- **Rejected:** escaping every special character (still a pattern from a value).
- **Tested:** `tests/set-version.test.mjs` (including a version already in the changelog), 2 pass.
- **Pending:** nothing.
- **Files:** scripts/set-version.mjs, docs/WORKLOG.md

## 2026-12-01 — The Desktop workflow also builds and attests both portable files
- **Phase / issue:** P04 (first release)
- **What:** `.github/workflows/desktop.yml`: the Linux job builds `snowlog-portable.html` and
  `snowlog-portable-github.html` into `out/` before the provenance step, so they are attested and uploaded with the
  executables; the workflow also runs when `scripts/build-portable.mjs` changes (committed by the owner: guardrail).
- **Why:** the release attaches both portable files, and each file must have signed provenance.
- **Rejected:** a separate workflow for them (one run per release is simpler for the release script).
- **Tested:** the next Desktop run on development (the files appear in the Linux artifact and in the attestations).
- **Pending:** nothing.
- **Files:** .github/workflows/desktop.yml, docs/WORKLOG.md

## 2026-12-01 — P04: ready to release
- **Phase / issue:** P04 (first release), R-002's vault fixture
- **What:** `tests/fixtures/vaults/2026-12-01-pr24.json` (a vault made by PR #24's merge: the index's sequence and
  file fingerprints) and its line in `scripts/make-vault-fixtures.mjs`; `scripts/set-version.mjs` with
  `tests/set-version.test.mjs`; `SUPPORT.md`; `docs/RELEASING.md`; the owner's `~/workspace/claude/snowlog-release.sh`
  (outside the repository, like bsketch's).
- **Why:** the owner asked for the release preparation; the format promise needs a vault from every version that
  changed the vault code (R-002 did).
- **Rejected:** bumping the version now (main would say 1.0.0 before the device checks); building the portable
  files on the owner's computer for the release (no provenance: CI builds and attests them instead).
- **Tested:** `tests/vault-compat.test.mjs` with the new vault, `tests/set-version.test.mjs`; the release script
  checked with `bash -n` (it runs once, by the owner).
- **Pending:** the owner's device checks (P02), then `node scripts/set-version.mjs 1.0.0`, the PR, and the release.
- **Files:** scripts/{make-vault-fixtures,set-version}.mjs, tests/{set-version.test.mjs,fixtures/vaults/2026-12-01-pr24.json},
  SUPPORT.md, docs (RELEASING, ROADMAP, STATE), CHANGELOG.md

## 2026-12-01 — P21: see and undo what an assistant changed
- **Phase / issue:** [P21](phases/P21-assistant-undo.md)
- **What:** `vault.js`: option `author` and `commit()` (messages `Snowlog (assistant): …`), `indexAt()`,
  `assistantChanges()`, `undoAssistantChange()`; `github.js` and `agent/gitdir.js`: `commits()`, `commitFiles()`;
  `agent/session.js` opens the vault as the assistant; `app.js`: Changes by assistants… (menu and palette), undo with
  confirmations and links rewritten after a move back; styles; five languages; the fake GitHub keeps messages and
  answers `/commits` and `/commits/{sha}`; cache `snowlog-v18`.
- **Why:** Snowlog as a second brain: the owner must be able to see and revert what an assistant did, from the app.
- **Rejected:** a separate log file in the repository (git already has every change); marking with a commit trailer
  (the subject line is what the list shows, and it stays free of titles); undoing by reverting whole commits (it
  would also revert the index's other fields; per note is safer).
- **Tested:** agent tests (marked messages; edits, a new note, a move listed and undone; a later edit protected),
  e2e "changes by assistants"; `npm test` 204 pass, e2e 19 pass.
- **Pending:** P22, P23.
- **Files:** public/js/{vault,github,app,i18n-*}.js, public/css/app.css, public/sw.js, agent/{gitdir,session}.js,
  tests/{agent.test.mjs,fake-github.mjs,e2e/flows.e2e.mjs}, docs (AGENT_ACCESS, ROADMAP, P21), CHANGELOG.md

## 2026-12-01 — AGENTS.md: no client secret any more
- **Phase / issue:** [ADR 0011](decisions/0011-token-only-access.md)
- **What:** `AGENTS.md`'s rule on secrets no longer mentions the Worker's client secret: access to GitHub is each
  person's own token, stored encrypted on their device (committed by the owner: it is a guardrail file).
- **Why:** the Worker and the GitHub App were removed; the rule pointed at something that no longer exists.
- **Rejected:** deleting the rule (no secrets in the code still applies).
- **Tested:** documentation only; `npm test` unchanged.
- **Pending:** nothing.
- **Files:** AGENTS.md, docs/WORKLOG.md

## 2026-12-01 — Access with a personal token only (the Worker removed)
- **Phase / issue:** [ADR 0011](decisions/0011-token-only-access.md); closes R-003
- **What:** `auth.js` without OAuth (`tokenUrl`, `tokenKind`, `patCred` with an expiry date, `daysLeft`,
  `credExpired`); `app.js`: one sign-in screen (repository, the link to GitHub's form filled in, the token, its
  date), `changeToken()` (menu, palette, and when GitHub answers 401 while the vault is open; the new token is checked
  against the repository first), `tokenReminder()`; `worker/` and `tests/worker.test.mjs` deleted; `config.js` without
  `githubClientId`/`authWorker`; CSP `connect-src` only the GitHub API; `configure-site.mjs` without `--worker` and
  `--client-id`; docs (DEPLOYMENT, SETUP, ARCHITECTURE, THREAT_MODEL, SELF_HOSTING, VISION, AGENTS, RISKS).
- **Why:** the owner wants no dependency besides GitHub; the Worker was a Cloudflare service with a secret, and
  `workers.dev` is blocked on some company networks.
- **Rejected:** keeping the Worker on the owner's domain with PKCE (still a dependency); the device flow (GitHub's
  endpoints don't allow calls from a page; maybe later for the desktop app).
- **Tested:** unit tests for the link, the kinds of token, the days left and old sessions; e2e "the token" (link
  follows the owner, classic refused, reminder, renewing from the palette); `npm test` 203 pass, e2e 18 pass.
- **Pending:** the owner deletes the Worker in Cloudflare and the GitHub App.
- **Files:** public/js/{auth,app,config,i18n-*}.js, public/index.html, scripts/configure-site.mjs, worker/ (deleted),
  tests/{enterprise,csp,build}.test.mjs, tests/worker.test.mjs (deleted), tests/e2e/flows.e2e.mjs, docs, CHANGELOG.md

## 2026-12-01 — set_property without a RegExp built from the key
- **Phase / issue:** [P19](phases/P19-assistant-tools.md)
- **What:** `agent/ops.js` → `setProperty()` finds the `key:` line by comparing text instead of building a `RegExp`
  from the property name.
- **Why:** Semgrep (SAST in CI) blocks a RegExp made from a value (possible ReDoS). The key was already validated
  by `PROP_KEY_RE`, so there was no real risk, but comparing text is simpler and needs no escaping.
- **Rejected:** a `nosemgrep` comment (the rule is right in general; the text comparison removes the need).
- **Tested:** `tests/agent.test.mjs` (the property cases, including keys with spaces and other cases), 21 pass.
- **Pending:** nothing.
- **Files:** agent/ops.js, docs/WORKLOG.md

## 2026-12-01 — P19: the assistant as the vault's helper
- **Phase / issue:** [P19](phases/P19-assistant-tools.md) (stage S6; replaces P03)
- **What:** new tools in `agent/ops.js` and `agent/mcp.js` (`assistant_guide`, `edit_section`, `set_property`,
  `list_tasks`, `toggle_task`, `move_note`, `archive_note`, `query`, `vault_health`, `recent_changes`); section and
  property helpers (`replaceSection`, `setProperty`); MCP prompts; server instructions; settings `inboxFolder`,
  `archiveFolder`, `assistantNote`; `Session.hold()` so the idle lock waits for an operation in progress.
- **Why:** Snowlog as the owner's second brain: the assistant has to garden the vault, not only read and append.
- **Rejected:** a delete tool (archive keeps everything); leaving links in hidden notes broken when moving (the
  server rewrites them without showing them); a CLI (any MCP client or `agent/ops.js` does it).
- **Tested:** `tests/agent.test.mjs` (sections and properties in place, tasks, move with links in hidden notes,
  archive, queries, health, recent changes, the guide, prompts); the idle-lock race found by the lock test.
- **Pending:** P21 (see and undo an assistant's changes), P22, P23.
- **Files:** agent/{ops,mcp,session}.js, public/js/config.js, tests/agent.test.mjs, docs (AGENT_ACCESS, ROADMAP, P19),
  CHANGELOG.md

## 2026-12-01 — P20: what assistants can read
- **Phase / issue:** [P20](phases/P20-ai-scope.md), new stage S6 (a second brain)
- **What:** `public/js/aiscope.js` (`all` / `only` / `none` plus folders, and `ai: false` in a note);
  `agent/ops.js` → `shared()` used by every tool, `not_shared` for writes outside, `vault_status` → `access`;
  `agent/session.js` → `allNotes(keep)` doesn't decrypt notes in hidden folders; Settings → Assistants (AI) in
  `app.js` with five languages; saving the settings keeps keys the form doesn't show; `Vault.apply()` tracks writes in
  flight and `settle()` lets the lock wait for them; cache `snowlog-v16`.
- **Why:** the owner wants Snowlog as a second brain with AI, choosing which parts an assistant may read.
- **Rejected:** enforcing it in the MCP client (the assistant side can't be trusted); a separate key per shared
  folder (much more cryptography for the same result, since the agent server already holds the key); in-app AI.
- **Tested:** `tests/aiscope.test.mjs`, a new agent test across the three modes and `ai: false`, an e2e flow for the
  setting (saved, survives locking, keeps bookmarks); `npm test` 206 pass, e2e 17 pass.
- **Pending:** P19 (the assistant's new tools), P21–P23.
- **Files:** public/js/{aiscope,app,vault,i18n-*}.js, public/sw.js, agent/{ops,session}.js, tests/{aiscope,agent}.test.mjs,
  tests/e2e/flows.e2e.mjs, docs (AGENT_ACCESS, RISKS, STATE, ROADMAP, P20), CHANGELOG.md

## 2026-12-01 — P17: the portable file for GitHub
- **Phase / issue:** [P17](phases/P17-portable-github.md), [ADR 0010](decisions/0010-portable-file-for-github.md)
- **What:** `scripts/build-portable.mjs --github` builds `snowlog-portable-github.html` (`CONFIG.portableGithub`,
  CSP `connect-src` only the GitHub API); `app.js` → `offlineOnly()` / `portable()`: the token form and the repository
  field from disk, no "Sign in with GitHub"; `auth.oauthAvailable()` false in portable files; the online sign-in links
  both files; `sw.js` leaves both alone. PORTABLE.md, threat model, VISION's CSP rule.
- **Why:** the owner can't install anything on the company computer; the portable file kept notes in plaintext on
  that computer and apart from the vault on GitHub.
- **Rejected:** letting the offline file connect (breaks its promise); an encrypted local folder first (doesn't keep
  home and work in step; planned as P18).
- **Tested:** `tests/build.test.mjs` (CSP, identical apart from the switch), an e2e flow from `file://` with a token;
  the real API's CORS for origin `null` checked with preflights (REST and GraphQL answer `*`).
- **Pending:** `.github/workflows/ci.yml` and `pages.yml` must build the new file (owner commits them).
- **Files:** scripts/build-portable.mjs, public/js/{app,auth,i18n-*}.js, public/sw.js, tests/build.test.mjs,
  tests/e2e/flows.e2e.mjs, docs (PORTABLE, THREAT_MODEL, VISION, ROADMAP, ADR 0010, P17), CHANGELOG.md

## 2026-12-01 — P07: any GitHub and any repository
- **Phase / issue:** [P07](phases/P07-any-github.md), stages S4 and S5 ([ADR 0009](decisions/0009-company-use-and-desktop-parity.md))
- **What:** `config.github` (web, API, GraphQL addresses) used by `github.js`, the sign-in and the Worker
  (`GITHUB_WEB`); the notes repository typed at sign-in (`auth.js` → `parseRepo`, `chosenRepo`, `chooseRepo`, which
  forgets the previous vault's device state); `scripts/configure-site.mjs` writes the addresses and the CSP's
  `connect-src` together; [SELF_HOSTING.md](SELF_HOSTING.md); cache `snowlog-v14`.
- **Why:** the owner wants Snowlog usable inside a company: until now the repository, GitHub's address and the
  Worker were fixed for one person, so nobody else (and no GitHub Enterprise) could use it.
- **Rejected:** a hosted service with accounts (breaks "no backend"); deriving the addresses at run time from one
  setting (the CSP must list them anyway, so a script writes both and a test checks they match).
- **Tested:** `tests/enterprise.test.mjs`, the Worker and CSP tests, a new e2e flow with another repository;
  `npm test` 201 pass, `npm run test:e2e` 15 pass.
- **Pending:** the owner said company computers can't install anything: the portable file with GitHub comes next.
- **Files:** public/js/{app,auth,config,github,i18n-*}.js, public/sw.js, worker/src/index.js,
  scripts/configure-site.mjs, tests/{enterprise,worker,csp}.test.mjs, tests/e2e/flows.e2e.mjs, docs (ROADMAP,
  VISION, SELF_HOSTING, ADR 0009, P07), CHANGELOG.md

## 2026-11-30 — R-002: an older index, note or attachment put back is noticed
- **Phase / issue:** — (R-002)
- **What:** `public/js/vault.js`: the index carries `seq` (raised by `stamp()` on every write, in `apply()` and in the
  key rotation) and each note and attachment `sha: { rev, h }` (the SHA-256 of its encrypted file for that version);
  `checkSeq()` refuses an index lower than the device has seen (`knownSeq`/`onSeq` options; the app keeps it in
  `localStorage` `snowlog.seq`); `read()`, `prefetch()` and `readFile()` refuse a file that doesn't match
  (`note_replaced`, `file_replaced`), fetching it again first if the mismatch came from the local cache. Messages in
  the five languages; FORMAT.md, threat model, R-002 → MITIGATED, CHANGELOG; cache `snowlog-v13`.
- **Why:** the last open security risk: someone with write access to the notes repository could put back an older
  encrypted note or index unnoticed.
- **Rejected:** binding the version into each file's AAD (older app versions couldn't read new files); a MAC over
  the index with its own key (the index is already authenticated by AES-GCM; what was missing was freshness).
- **Files:** public/js/vault.js, public/js/auth.js, public/js/app.js, public/js/i18n-*.js, public/sw.js,
  tests/vault.test.mjs, docs/FORMAT.md, docs/THREAT_MODEL.md, docs/RISKS.md, CHANGELOG.md, docs/WORKLOG.md
- **Commits:** this one.
- **Tested:** `npm test` 195 pass (removing either check fails the new test); `npm run test:e2e` 14 pass.
- **Pending:** a fixture made by this version, once it is on `main`.

## 2026-11-27 — mcp-builder skill: `mcp>=1.30.0` (as in project-template)
- **Phase / issue:** —
- **What:** `.claude/skills/mcp-builder/scripts/requirements.txt` asks for `mcp>=1.30.0` instead of `mcp>=1.1.0`.
- **Why:** Scorecard's Vulnerabilities alert lists PYSEC-2026-1616, -1617, -1618, -3482 and -3483 for `mcp`; fixed in
  project-template (PR #25) and bsketch already; Snowlog hadn't synced it.
- **Rejected:** —
- **Files:** .claude/skills/mcp-builder/scripts/requirements.txt, docs/WORKLOG.md
- **Commits:** this one (a guardrail file: committed by the owner with `GUARDRAILS_OWNER_CHANGE=1`).
- **Tested:** OSV has no advisory for `mcp` 1.30.0.
- **Pending:** —

## 2026-11-27 — The in-memory vault.json is GitHub's copy too
- **Phase / issue:** — (PR #17)
- **What:** `keepVaultFile()` sets `S.vaultFile` to the copy read back from GitHub (not the object written), and
  leaves it unchanged when that copy can't be read or differs.
- **Why:** the written object, kept in `S.vaultFile`, still reached the cache through the unlock path, so CodeQL kept
  one "clear-text storage" alert open (`auth.js:93`).
- **Rejected:** —
- **Files:** public/js/app.js, docs/WORKLOG.md
- **Commits:** `e4e7627` and this one.
- **Tested:** `npm test` 193 pass; `npm run test:e2e` 14 pass.
- **Pending:** —

## 2026-11-27 — After a key change, this device keeps GitHub's copy of vault.json; the 2,000-note e2e fills the switcher
- **Phase / issue:** — (PR #17)
- **What:** `keepVaultFile()`: after changing the passphrase, the recovery code or the key (or recovering), the app
  reads back the `vault.json` it just wrote and keeps that copy and its epoch, only if its key slots are the ones it
  wrote. The 2,000-note e2e fills the switcher's field instead of typing into the focused element.
- **Why:** CodeQL still saw the cached vault file as "sensitive data returned by changePassphrase" (`auth.js:93`,
  `:108`); the copy is the same, but now it is what the repository holds. On CI, the page doesn't always get the
  focus, so typing into the switcher timed out.
- **Rejected:** moving the cache to IndexedDB (every unlock path would turn asynchronous, for a false positive).
- **Files:** public/js/app.js, tests/e2e/flows.e2e.mjs, docs/WORKLOG.md
- **Commits:** this one.
- **Tested:** `npm test` 193 pass; `npm run test:e2e` 14 pass; the 2,000-note test three times in a row.
- **Pending:** confirm the two CodeQL alerts close. (Follow-up: `S.vaultFile` takes GitHub's copy too; the object
  written stayed there and reached the cache through the unlock path, keeping one alert open.)

## 2026-11-27 — CodeQL's first findings: the editor's highlight and caret built from nodes
- **Phase / issue:** — (PR #17)
- **What:** the editor's highlight layer is built from `highlight()`'s output with `spansToNodes()` (its `<span
  class>` tags become elements, the escaped text becomes text nodes) and the caret mirror from a text node and a
  span: no `innerHTML` with text from the editor. `secretForm()` renamed `keyChangeForm()` (it returns the new
  `vault.json`, which is public). e2e: HTML typed in a note stays text in the highlight. Cache `snowlog-v12`.
- **Why:** CodeQL's first run on Snowlog flagged 4 alerts: XSS through DOM (`app.js:85`, `:1649`) and clear-text
  storage (`auth.js:93`, `:108`). The text was already escaped and the stored data isn't secret, but building nodes
  removes the HTML parser from the path, and the name was what made CodeQL take the vault file for a secret.
- **Rejected:** dismissing the alerts (not allowed to the agent; fixing the code is better where it is cheap).
- **Files:** public/js/app.js, public/sw.js, tests/e2e/flows.e2e.mjs, docs/WORKLOG.md
- **Commits:** this one.
- **Tested:** `npm test` 193 pass; `npm run test:e2e` 14 pass.
- **Pending:** confirm on the PR that CodeQL closes the 4 alerts.

## 2026-11-27 — e2e: the 2,000-note test types once the switcher has the focus
- **Phase / issue:** —
- **What:** the test waits for the switcher's field to have the focus before typing, and gives the result 30 s.
- **Why:** on CI it typed before the field was focused and timed out (it passed locally and on the PR's other run).
- **Rejected:** —
- **Files:** tests/e2e/flows.e2e.mjs, docs/WORKLOG.md
- **Commits:** this one.
- **Tested:** the test three times in a row.
- **Pending:** —

## 2026-11-27 — The interface in five languages
- **Phase / issue:** — (the review of Snowlog after bsketch's; bsketch's P20)
- **What:** `public/js/i18n.js` (`pickLang`, `translator`, `fill`) and one dictionary per language
  (`i18n-es.js`, `i18n-ca.js`, `i18n-fr.js`, `i18n-pt.js`, 465 strings each); every interface string in `app.js`
  goes through `tr()`, `trf()` (holes) or `trn()` (singular and plural): 344 wrapped with an AST script (acorn, run
  locally, not a dependency) and 69 template literals by hand; error texts, save statuses, the help and the settings
  labels too; `index.html`'s own text translated at start; a Language choice in Settings (this device); the welcome
  note of a new vault in the chosen language (`welcome.js`). The suffix imports add stays the literal "(imported)" in
  every language (a vault is shared by devices in different languages). The e2e Chrome starts in English. Cache
  `snowlog-v11`.
- **Why:** bsketch speaks five languages; Snowlog only English, though it began in Spanish.
- **Rejected:** translating at render time inside `h()` (a note titled like an interface word would be translated
  too); translating the example notes (2,000 words of content, not interface).
- **Files:** public/js/i18n*.js, public/js/welcome.js, public/js/app.js, public/js/vault.js, public/sw.js,
  tests/i18n.test.mjs, tests/e2e/flows.e2e.mjs, tests/e2e/cdp.mjs, CHANGELOG.md, docs/WORKLOG.md
- **Commits:** this one.
- **Tested:** `npm test` 193 pass (every dictionary has the same strings with the same {holes}, and only strings the
  code shows); `npm run test:e2e` 13 pass, among them one per language that unlocks, opens the palette, settings,
  the switcher and help and finds no English left.
- **Pending:** the example notes stay in English; query error messages (from the query parser) are English.

## 2026-11-27 — Help inside the app
- **Phase / issue:** — (the review of Snowlog after bsketch's; bsketch's P26)
- **What:** `helpModal()` in `public/js/app.js`: a short guide and every keyboard shortcut, in tables; from the
  command palette ("Help and keyboard shortcuts") or with "?" outside text fields; styles in `app.css`; e2e test;
  cache `snowlog-v10`.
- **Why:** the shortcuts were only listed in the palette, and nothing explained the recovery code or offline use
  inside the app.
- **Rejected:** —
- **Files:** public/js/app.js, public/css/app.css, public/sw.js, tests/e2e/flows.e2e.mjs, CHANGELOG.md,
  docs/WORKLOG.md
- **Commits:** this one.
- **Tested:** `npm test` 190 pass; `npm run test:e2e` 9 pass.
- **Pending:** the interface in other languages.

## 2026-11-27 — Desktop: Cargo.lock committed; known Tauri advisories recorded
- **Phase / issue:** — (the review of Snowlog after bsketch's)
- **What:** `desktop/src-tauri/Cargo.lock` from the Desktop run on `640f634` (the `cargo-lock` artifact: 432 crates,
  all from crates.io); from now on the build is `--locked`. `desktop/src-tauri/osv-scanner.toml` as bsketch's: glib
  0.18 (RUSTSEC-2024-0429), proc-macro-error (RUSTSEC-2024-0370) and chrono (RUSTSEC-2026-0543) come with Tauri 2,
  each with its reason and an expiry date.
- **Why:** the desktop build resolved crate versions on the day; with a lockfile it builds what was reviewed, and
  OSV-Scanner now reads it.
- **Rejected:** —
- **Files:** desktop/src-tauri/Cargo.lock, desktop/src-tauri/osv-scanner.toml, docs/WORKLOG.md
- **Commits:** this one (`osv-scanner.toml` is a guardrail file: committed by the owner with `GUARDRAILS_OWNER_CHANGE=1`).
- **Tested:** an OSV query of every locked crate leaves only those three.
- **Pending:** —

## 2026-11-27 — Three more e2e flows; accessibility of the unlocked app
- **Phase / issue:** — (the review of Snowlog after bsketch's)
- **What:** e2e: recovering with the code on another device (and the first device then asking for the new
  passphrase); a `vault.json` from before a rotation, put back in the repository, refused in the interface; a
  2,000-note vault (unlocked and shown in about 0.1 s, the switcher finds a note in 3 ms). axe-core on 8 states of the
  unlocked app found 5 issues, all fixed: the calendar's role (`group` with the month as its name), names for the
  switcher and palette lists, `role=dialog` moved from the forms to the modal layer, `--text-faint` raised to 4.5:1,
  a hidden level-one heading in `main`. Cache `snowlog-v9`.
- **Why:** the e2e covered 5 flows; accessibility had only been checked on the sign-in screens.
- **Rejected:** —
- **Files:** tests/e2e/flows.e2e.mjs, public/js/app.js, public/css/app.css, public/index.html, public/sw.js,
  CHANGELOG.md, docs/WORKLOG.md
- **Commits:** this one.
- **Tested:** `npm test` 190 pass; `npm run test:e2e` 8 pass; axe-core: 0 violations in 8 states.
- **Pending:** —

## 2026-11-27 — Desktop build pinned and attested; CodeQL and Scorecard
- **Phase / issue:** — (the review of Snowlog after bsketch's)
- **What:** `desktop/package.json` and `package-lock.json` pin the Tauri CLI (2.12.6), installed with `npm ci` instead
  of `npx --yes`; `desktop/src-tauri/Cargo.lock` no longer ignored: the Desktop workflow builds `--locked` when it is
  committed and, the first time, leaves the one it resolved as the `cargo-lock` artifact to commit; signed provenance
  for each executable (`attest-build-provenance`); Dependabot for `/desktop`; `codeql.yml` and `scorecard.yml` as
  bsketch's.
- **Why:** the desktop app was built with whatever crate versions were newest that day, and the CLI was fetched
  unpinned; Snowlog had no code scanning or Scorecard.
- **Rejected:** generating `Cargo.lock` on this Mac (no Rust toolchain here).
- **Files:** desktop/package.json, desktop/package-lock.json, .gitignore, .github/workflows/desktop.yml,
  .github/workflows/codeql.yml, .github/workflows/scorecard.yml, .github/dependabot.yml, docs/WORKLOG.md
- **Commits:** this one (guardrail files: committed by the owner with `GUARDRAILS_OWNER_CHANGE=1`).
- **Tested:** the workflows run on the push; the Desktop run makes the first `Cargo.lock`.
- **Pending:** commit the `cargo-lock` artifact as `desktop/src-tauri/Cargo.lock`.

## 2026-11-27 — P06: fuzzing and a big vault
- **Phase / issue:** P06
- **What:** `tests/fuzz.test.mjs` (7 properties over the renderer, queries, search, Kanban, zips, merging, links,
  notes, templates, backups and the graph) and `tests/perf.test.mjs` (5,000 notes); the Kanban parser takes a column
  heading with the same test that ends the text before it (`s` flag) and never pushes to a missing column.
- **Why:** bsketch's audits applied to Snowlog.
- **Rejected:** —
- **Files:** public/js/kanban.js, tests/fuzz.test.mjs, tests/perf.test.mjs, tests/kanban.test.mjs,
  docs/phases/P06-fuzz-and-performance.md, docs/ROADMAP.md, docs/STATE.md, CHANGELOG.md
- **Commits:** this one.
- **Tested:** `npm test` 189+ pass; fuzz 12 seeds × 5,000 runs; the perf times above.
- **Pending:** the interface with a big vault (with the e2e work).

## 2026-11-26 — P05: the vault format written down and tested
- **Phase / issue:** P05
- **What:** `docs/FORMAT.md`; `scripts/make-vault-fixtures.mjs` makes `tests/fixtures/vaults/<version>.json` with
  each version's own code (temporary worktrees of PRs #1, #4, #5, #6, #7, #9, #16); `tests/vault-compat.test.mjs`
  opens, reads, writes and recovers each, and checks FORMAT.md documents every field; `seed()` in the fake GitHub;
  ADR 0008.
- **Why:** bsketch's format freeze (its P27) applied to Snowlog, where losing access to notes is worse.
- **Rejected:** hand-made fixtures (not what each version wrote); a version 2 format before the first release.
- **Files:** docs/FORMAT.md, scripts/make-vault-fixtures.mjs, tests/vault-compat.test.mjs, tests/fixtures/vaults/*,
  tests/fake-github.mjs, docs/phases/P05-vault-format.md, docs/decisions/*, docs/ROADMAP.md, docs/STATE.md,
  CHANGELOG.md
- **Commits:** this one.
- **Tested:** `npm test` passes.
- **Pending:** —

## 2026-11-26 — P02: independent security review, findings fixed (agent part)
- **Phase / issue:** P02
- **What:** an independent review (a read-only sub-agent) found 1 High, 2 Medium, 4 Low and 2 Info; fixed: PBKDF2
  iteration limits and sealed epochs in `public/js/crypto.js` (`KDF_LIMITS`, `openVault`, `epochHint`, slot `seal`),
  the device's highest epoch (`auth.js`), rollback checks and `currentVaultFile()` in `app.js`; the fence loop in
  `markdown.js`; `missing_note` in `vault.js`; a bounded wait in `lock()`; MCP annotations and a maximum unlocked
  time (`agent/`); the offline shell limited to the app page (`sw.js`, `snowlog-v8`); the sign-in card as `main`.
  Threat model, R-001 (MITIGATED), R-002, new R-009, PORTABLE.md, CHANGELOG.
- **Why:** S3's exit criterion (no High findings open) before the first release.
- **Rejected:** a MAC over `vault.json` with a key from the DEK (an attacker holding an old DEK could forge it; the
  seal under each slot's own key can't be forged without the secret); prefixing AADs by type (a format change for no
  practical gain: ids are random).
- **Files:** public/js/crypto.js, public/js/auth.js, public/js/app.js, public/js/markdown.js, public/js/vault.js,
  public/sw.js, public/index.html, agent/mcp.js, agent/session.js, tests/*.mjs, docs/*, CHANGELOG.md
- **Commits:** this one.
- **Tested:** `npm test` 172 pass (twice); `npm run test:e2e` 5 pass; the reviewer's scripts; axe-core.
- **Pending:** the owner's tests on real devices (R-004, R-009).

## 2026-11-26 — License: all rights reserved, no use by AI; P01 closed in the docs
- **Phase / issue:** P01 (closed), ADR 0007
- **What:** `LICENSE` (bsketch's proprietary license adapted to Snowlog); the notice with the marker
  `snowlog-b50d2624` at the top of 62 source files (JS, CSS, Rust; after the shebang where there is one; not the
  editor copied from bsketch, which keeps bsketch's); `noai, noimageai` robots meta and a notice in
  `public/index.html`; `"license": "UNLICENSED"`, `license-file` in `Cargo.toml` and the copyright in
  `tauri.conf.json`; README, CHANGELOG. P01 marked done (PR #6 merged on 2026-11-17) and STATE brought up to date.
- **Why:** the owner's decision for bsketch (its ADR 0006) applied to Snowlog, which embeds its editor; STATE still
  said "waiting for PR #6".
- **Rejected:** a private repository (Actions and Pages would cost money).
- **Files:** LICENSE, README.md, CHANGELOG.md, package.json, desktop/src-tauri/Cargo.toml,
  desktop/src-tauri/tauri.conf.json, public/index.html, public/js/*.js, public/css/*.css, public/sw.js, worker/src/*,
  agent/*, scripts/*.mjs, tests/*, desktop/*, docs/*
- **Commits:** this one.
- **Tested:** `npm test` 166 pass; `npm run test:e2e` pass; the portable build carries the notices.
- **Pending:** the owner: `./scripts/setup-repo.sh` (no ruleset on `main` yet).

## 2026-11-26 — Pages: build and deploy in separate jobs
- **Phase / issue:** —
- **What:** `.github/workflows/pages.yml` has a `build` job (checkout, the site, the portable file, the Pages artifact)
  and a `publish` job (`needs: build`) that only deploys; the `github-pages` environment is on the deploy job only.
- **Why:** "Publish to GitHub Pages" failed on `main` with "No artifacts named github-pages": in one job the deploy
  listed the run's artifacts about 0.1 s after the upload and found none (eventual consistency); reruns failed the
  same way. Two jobs is GitHub's own pattern and gives the artifact time to be listed.
- **Rejected:** a `sleep` before the deploy (still a race, only less likely).
- **Files:** .github/workflows/pages.yml, docs/WORKLOG.md
- **Commits:** this one (a guardrail file: committed by the owner with `GUARDRAILS_OWNER_CHANGE=1`).
- **Tested:** actionlint-style review of the YAML; the next push to `main` runs it.
- **Pending:** —

## 2026-11-26 — Dev container: Claude Code pinned by a lockfile
- **Phase / issue:** —
- **What:** `.devcontainer/claude-code/package.json` and `package-lock.json` (Claude Code 2.1.319 and its platform
  packages, each with its integrity hash); the Dockerfile installs them with `npm ci` into `/opt/claude-code` and
  links `claude` into `/usr/local/bin`, instead of `npm install -g` by version; Dependabot gets an npm entry for that
  folder (weekly, 7-day cooldown); SECURITY_GUIDE updated.
- **Why:** Scorecard's Pinned-Dependencies flagged the `npm install -g` (only the top package's version was fixed;
  nothing checked what was downloaded).
- **Rejected:** Claude Code's native installer (a script from the network, harder to pin); leaving the alert.
- **Files:** .devcontainer/Dockerfile, .devcontainer/claude-code/package.json, .devcontainer/claude-code/package-lock.json,
  .github/dependabot.yml, docs/SECURITY_GUIDE.md, docs/WORKLOG.md
- **Commits:** this one (guardrail files: committed by the owner with `GUARDRAILS_OWNER_CHANGE=1`).
- **Tested:** the lockfile resolves 2.1.319 with glibc and musl variants told apart (`libc`), so `npm ci` on Ubuntu
  installs the glibc one; OSV has no advisory for 2.1.319. The image is built by the `Devcontainer` workflow on the PR.
- **Pending:** —

## 2026-11-24 — bsketch's engine after its pre-2.0 audits
- **Phase / issue:** — (bsketch P25)
- **What:** `scripts/update-sketch.mjs` copied bsketch `main` (`0a573ca`: 1.5.0 plus P25's fixes) into
  `public/js/sketch-*.js` and `public/css/sketch.css`; cache `snowlog-v7`.
- **Why:** P25 fixed denial-of-service issues with hostile drawings (a hachure budget, elbow routing with a budget, a
  slide cap, libraries sharing pictures, linear-time text to diagram) and malformed SVG exports; Snowlog opens
  drawings from vaults, so it needs the same fixes.
- **Rejected:** waiting for bsketch 2.0.0 (the fixes are already on bsketch's `main` and released to its site).
- **Files:** public/js/sketch-*.js, public/css/sketch.css, public/sw.js, CHANGELOG.md, docs/WORKLOG.md
- **Commits:** this one.
- **Tested:** `npm test` 166 pass; `npm run test:e2e` 5 pass (Chrome). The editor's API is unchanged since 1.3.
- **Pending:** —

## 2026-11-20 — The drawing library and templates
- **Phase / issue:** — (bsketch P18)
- **What:** `readLibrary`/`saveLibrary` in both vaults: in a GitHub vault an encrypted `.snowlog/library.enc` (AAD
  `library`), flagged in the index as `hasLibrary` so a vault without one asks for nothing, and encrypted again by
  `rotate`; in a folder a plain `.snowlog/library.bsketchlib`. The editor gets them as its `library` (and `onNotice`).
  `templates.js` copied from bsketch; the command palette lists "New drawing from a template: …" for each; cache
  `snowlog-v6`.
- **Why:** bsketch's S6 (P18): the editor's library and templates were hidden in Snowlog for lack of a place to keep
  them.
- **Rejected:** keeping the library in the index's settings (it can hold pictures: megabytes in every index read);
  a visible attachment (it would show in the file tree and search).
- **Files:** public/js/vault.js, public/js/localvault.js, public/js/app.js, public/js/sketch-templates.js,
  scripts/update-sketch.mjs, public/sw.js, tests/vault.test.mjs, tests/localvault.test.mjs, CHANGELOG.md
- **Commits:** this one.
- **Tested:** `npm test` 166 pass (encrypted in the repository, read from another device, survives key rotation, the
  folder's plain file); `npm run test:e2e` 5 pass; the portable build; in Chrome a template drawing, a piece kept in
  the library, and the library read back after locking and unlocking (`library.enc` holds no plaintext).
- **Pending:** —

## 2026-11-20 — bsketch 1.3's engine; saves in the same millisecond no longer clash
- **Phase / issue:** — (bsketch P17)
- **What:** the drawing engine copied from bsketch `v1.3.0` (`fe1613f`): frame clipping, presentation mode, arrows
  bent by hand; the e2e driver starts Chrome like bsketch's (`--disable-dev-shm-usage`, 45 s, three tries, nothing
  left running); the service worker's cache `snowlog-v5`. **Fix:** notes and attachments are versioned by
  `verOf` = date + a random `rev` set on every save, instead of the date alone.
- **Why:** the engine update was planned (bsketch's S6). The fix came from "drawings: changes from two devices…",
  which started failing on a fast machine: two saves in the same millisecond had the same version, so the second
  device didn't notice the first one's change and overwrote it.
- **Rejected:** a counter (two devices can't agree on the next number without the server); `rev` alone (the MCP
  server or older versions that only set the date would go unnoticed).
- **Files:** public/js/sketch-*.js, public/css/sketch.css, public/sw.js, public/js/vault.js, tests/e2e/cdp.mjs,
  tests/vault.test.mjs, CHANGELOG.md
- **Commits:** this one.
- **Tested:** `npm test` 164 pass (a new test pins the clock so every save shares one millisecond: it fails without
  the fix); `npm run test:e2e` 5 pass; the portable build; a drawing pasted from Mermaid saves encrypted and opens again.
- **Pending:** —

## 2026-11-20 — The drawing engine from bsketch, with text to diagram
- **Phase / issue:** —
- **What:** `scripts/update-sketch.mjs` also copies `textdiagram.js` (the editor imports it now); the engine copy
  refreshed from bsketch `59f9453` (pictures, frames, text to diagram, Ctrl+arrow chaining, animated arrows,
  clipboard between tabs); `sketch-textdiagram.js` added to the service worker's files and its cache bumped to
  `snowlog-v4`.
- **Why:** bsketch's 1.2.0 work, inside Snowlog's encrypted notes.
- **Rejected:** bsketch's library and templates (they need a place to keep them that Snowlog doesn't give the editor
  yet; the editor hides them without one).
- **Files:** scripts/update-sketch.mjs, public/js/sketch-*.js, public/css/sketch.css, public/sw.js, CHANGELOG.md
- **Commits:** this one.
- **Tested:** `npm test` 163 pass; `npm run test:e2e` 5 pass; the portable build; a Mermaid diagram pasted on a
  drawing in Chrome is drawn, saved encrypted and opens again after locking and unlocking.
- **Pending:** —

## 2026-11-19 — The drawing engine from bsketch
- **Phase / issue:** —
- **What:** `scripts/update-sketch.mjs` and the docs point at `serbenda/bsketch` (the sketch repository was renamed);
  the engine copy (`public/js/sketch-*.js`, `public/css/sketch.css`) refreshed from bsketch `3ec8fd5`; the service
  worker's cache bumped to `snowlog-v3` so installed copies get the new engine.
- **Why:** the copy was several bsketch releases behind and the script named the old repository.
- **Rejected:** copying bsketch's `drawings.js` and `i18n.js` (Snowlog keeps its own drawings in the vault and its
  interface is in English, so the editor's default text fits).
- **Files:** scripts/update-sketch.mjs, public/js/sketch-*.js, public/css/sketch.css, public/sw.js, public/js/app.js,
  public/js/vault.js, README.md, AGENTS.md, docs/ARCHITECTURE.md, CHANGELOG.md
- **Commits:** this one.
- **Tested:** `npm test` 163 pass; `npm run test:e2e` 5 pass.
- **Pending:** drawings inside Snowlog not checked by eye with the new engine.

## 2026-11-17 — Adopt project-template 1.0.0; everything in English
- **Phase / issue:** P01 · PR #6
- **What:**
  - The interface, error messages, comments, tests, the starter space, templates, the example project, the MCP
    server's tool descriptions, the Worker, the desktop app and the build scripts translated to English. New vaults get
    `Home`, `Daily`, `Templates`, `Attachments` and `Drawings`; template dates are written in English; sorting uses
    the English collation.
  - Existing data keeps working: `workspaceSettings` (templates.js) keeps the earlier Spanish folder names when the
    vault already uses them and Settings has not chosen others; local folders write `.snowlog/settings.json` and still
    read `.snowlog/ajustes.json`; queries still accept `date(hoy|mañana|ayer)`.
  - The drawing engine copied again from sketch `d868eaa` with its English file names (`sketch-stroke`,
    `sketch-scene`, `sketch-render`); `scripts/update-sketch.mjs` updated; the service worker cache version raised so
    installed copies pick up the renamed files. `desktop/prueba.mjs` is now `desktop/smoke-test.mjs`.
  - The template's docs filled in from the old ones: VISION, STATE, ROADMAP (S0–S2 done, S3 in progress),
    ARCHITECTURE (from CONTEXT), THREAT_MODEL (from SEGURIDAD), RISKS, SETUP and DEPLOYMENT (from PUESTA-EN-MARCHA),
    DEFINITION_OF_DONE (template plus Snowlog's own block), AGENT_ACCESS (from AGENTES), PORTABLE (from PORTATIL),
    ADRs 0002–0006 and phase P01. README, CHANGELOG and SECURITY in English; `.gitignore` from the template plus the
    Worker's and the desktop build's files; `.claude/launch.json` for the local server.
  - `agent/gitdir.js`: writing to git's stdin no longer crashes the process with EPIPE when git exits before reading
    it (the agent tests failed now and then).
  - The guardrails prepared as one patch and rehearsed on a copy: the template's owned files (sync `--apply`),
    settings (template plus `npm test`, `npm run test:e2e`, `npm run build:portable` allowed and `.dev.vars` denied),
    `ci.yml` (template jobs plus a Tests job with the unit tests, the e2e and the portable artifact; the old
    `test.yml` and its authorship check removed), Dependabot with `cargo`, `AGENTS.md` (template plus Snowlog's
    security rules), `CLAUDE.md`, `setup-repo.sh`, CODEOWNERS, `.github/OWNER`, the dev container, the template's
    skills, and `pages.yml` and `desktop.yml` in English with actions pinned to a SHA. The old Spanish commands removed.
  - First CI run: every job green except SAST. Semgrep flags the plain-HTTP `fetch` to `tauri-driver` on
    `127.0.0.1:4444` in `desktop/smoke-test.mjs` (`react-insecure-request`); it shows up now because SAST had never
    run on this code. Both requests now go through one `driver()` function, so a single line is left to suppress;
    the `nosemgrep` with its reason was committed by the agent with `GUARDRAILS_OWNER_CHANGE=1` at the owner's
    explicit request in chat (`3ae6626`); CI is green on every job. Also translated a few strings and comments the first
    pass missed (`mcp.js`, `session.js`, `kvdir.js`, `backup.js`, `markdown.js`, `links.js`, `cdp.mjs`) and the
    remaining Spanish test data (`editor.test.mjs`, `import.test.mjs`).
- **Why:** the owner asked for both projects to use the template and for everything to be in English
  ([ADR 0006](decisions/0006-adopt-project-template-in-english.md)).
- **Rejected:** renaming the folders inside existing vaults (it would rewrite the owner's notes and links; the legacy
  names are data, kept by detection instead); a one-time migration of `ajustes.json` (reading both is simpler and
  loses nothing); keeping Spanish with an ADR (the template's records, commands and PR template are English).
- **Files:** public/*, agent/*, worker/*, desktop/*, scripts/build-portable.mjs, scripts/update-sketch.mjs, tests/*,
  package.json, README.md, CHANGELOG.md, SECURITY.md, .gitignore, .claude/launch.json, docs/*
- **Commits:** 0146141 (EPIPE fix), 307a62d (code, interface and tests), f37566d and 2921d80 (docs), 014aacd
  (guardrails, applied, committed and pushed by the agent with `GUARDRAILS_OWNER_CHANGE=1` at the owner's explicit
  request in chat for this patch), the smoke-test and translation fix, and this record's updates.
- **Tested:** `npm test` 163 pass (new: legacy names, legacy settings file, Spanish query words); `npm run test:e2e`
  5 pass in Chrome; the portable build opened in Chrome with the starter space and the examples loaded, checking that
  the tree, the note menu and the command palette show no Spanish text and the console has no errors. On the
  rehearsal copy with the guardrails: shellcheck, `test-guard.sh`, `test-check-records.sh`, `test-githooks.sh`,
  actionlint, `check-records.sh origin/main HEAD` and `npm test` pass (`test-scripts.sh` is skipped in projects, as
  in CI). Smoke test: run against a fake WebDriver server on 127.0.0.1:4444 (session, script and
  delete calls answered).
- **Pending:** the owner's review of the guardrail files on PR #6; `setup-repo.sh` for the rules of `main`;
  PR #6's title and description in English.

## 2026-11-13 — Recorded afterwards: the work before the template (S0–S2)
- **Phase / issue:** — (PRs #1 to #6)
- **What:** the encrypted core and the sign-in, the day-to-day features (daily note, templates, queries, calendar,
  backlinks), the editor, search, attachments, conflict merging, history, backups, offline use, settings, palette,
  Kanban, graph, drawings, the portable file, the desktop builds and agent access. Details in the CHANGELOG.
- **Why:** to keep the worklog's history continuous from the day the project adopted the template.
- **Rejected:** writing phase files after the fact (they would be invented history).
- **Files:** see the PRs.
- **Commits:** see the PRs.
- **Tested:** unit tests and Chrome walkthroughs in CI on every PR; desktop builds with a WebDriver smoke test on Linux.
- **Pending:** —
