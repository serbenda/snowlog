# P32 — Re-copy the drawing engine for its accessible scene model and editor-wide lock

- **Stage:** S3
- **Status:** ✅ done
- **Issue:** —
- **Dates:** 2026-12-21 → 2026-12-21
- **Owner approvals:** 2026-12-21 the owner asked to continue the backlog and bring the engine's accessibility and
  lock work to Snowlog (re-copy bsketch main with its P32 accessible scene model and P33 editor-wide lock
  enforcement).

> **Why re-copy now.** `public/js/sketch-*.js` and `public/css/sketch.css` are copies of the bsketch drawing engine
> (AGENTS.md and [ARCHITECTURE](../ARCHITECTURE.md) code conventions): they are changed in bsketch and re-copied with
> `scripts/update-sketch.mjs`, never edited here. Snowlog's engine is currently copied from bsketch 23bee57 (P29
> part B). Since then bsketch merged **P32** (an accessible off-screen scene listbox: a new exported `sceneModel`,
> `role="application"` moved from the editor root to the `.sk-stage` drawing surface, new i18n seam strings) and
> **P33** (a central `enforceLock` guard that makes the element lock a true editor-wide invariant — additive, no
> embedder change needed). bsketch `main` was at **9c7adaf** (the P33 merge) at the first copy; bsketch PR #63
> (P34, exports `sceneFrom` for parse-once) then merged to `main` (**f99a8e7**), so the engine was re-copied from
> f99a8e7 and parse-once was **adopted** in this phase (initially deferred — see Plan step 6 and the Result).

## Goal
Snowlog's copy of the bsketch drawing engine moves from 23bee57 to bsketch's `main` (f99a8e7; 9c7adaf's P32+P33 plus #63's `sceneFrom`), bringing the
accessible scene model (a screen-reader-navigable list of a drawing's elements, with `role="application"` scoped to
the drawing surface) and the editor-wide element-lock invariant; Snowlog adapts its own code to the move (the new
i18n seam strings translated into the session language; any `.sk-editor`-as-application assumption retargeted to
`.sk-stage`) while every P28/P29/P30/P31 behaviour and contract is unchanged.

## Scope
**In:**
- `node scripts/update-sketch.mjs` from a clean scratch worktree of bsketch's `origin/main` (9c7adaf), removed
  afterwards; a faithful copy (re-running the copier yields no diff). The script's file list, `public/sw.js` (cache
  list and version) and the portable and desktop builds checked.
- **Editor i18n (P32 seam strings).** The new engine strings P32 added — the accessible list's heading/instructions,
  the per-element option names (`{type}: {text}`, `in frame {name}`, `grouped`, `locked`), the overflow entry, the
  drawing-surface/group `aria-label`s and `aria-describedby` — translated into all 7 non-English dictionaries via the
  existing `sketchT`/`t` seam Snowlog passes into `createSketch`. The exact set is confirmed from the re-copied
  engine by the structural `tests/i18n.test.mjs` scan (direct + indirect seam extractors). Keep the existing P29
  `Bold`→stroke-width override. Inserted as text (the engine does that).
- **role rescoping (P32).** The engine moved `role="application"` and focus from the editor root (`.sk-editor`) to the
  `.sk-stage` surface (the root is now a labelled `group`). Check Snowlog's own CSS/JS for any selector assuming
  `.sk-editor` is the application/focusable element (`.sk-editor[role=application]`, `.sk-editor:focus`) and retarget
  to `.sk-stage`; recheck the `.sk-toolname`/embedded-editor layout in Snowlog's pane.
- **P33 lock.** Inherited transparently (additive `enforceLock` in the engine); confirm Snowlog's drawing flows
  (save, merge, read-only) still behave and the lock works in the embedded editor. No Snowlog change expected.

**Out:**
- Changing anything in bsketch itself; any hand-edit of the copied engine files.
- ~~`sceneFrom` parse-once in `loadDrawing`: adopted **only if** the re-copied `sketch-scene.js` exports
  `sceneFrom`.~~ **Done** after bsketch #63 merged to `main` (f99a8e7): the engine was re-copied and `loadDrawing`
  now parses once via `sceneFrom` (see Result). The engine was never hand-edited.
- Any change to the P28/P29 engine contract (`over_limits`, `mergeScenes` `conflict`/`limit`, `lostOnOpen`), the
  P30 first-run/private-repo guard, or the P31 cache; any new network destination, CSP change, dependency or
  stored-data shape.

## Acceptance criteria
- [x] Every `public/js/sketch-*.js` and `public/css/sketch.css` names bsketch's `main` commit in its header
      (9c7adaf at first, then f99a8e7 after #63 merged for the `sceneFrom` export); re-running the copier against a
      scratch worktree of that commit yields no diff.
- [x] The accessible elements list and its options follow the session language (the i18n completeness tests pass for
      the re-copied engine's new seam strings, all 7 non-English dictionaries).
- [x] `role="application"` is on the drawing surface (`.sk-stage`), not the editor root; the embedded editor still
      focuses, themes and lays out correctly in Snowlog's pane.
- [x] The P28/P29/P30/P31 contracts hold: `drawing.js` `over_limits` save/merge/import, `lostOnOpen`, the read-only
      and conflict surfacing, the private-repo guard and the bounded cache all still work.
- [x] `npm test`, `npm run test:e2e` (Chrome), Semgrep `p/default`, `scripts/check-records.sh`,
      `test-check-records.sh`, `test-guard.sh`, `test-githooks.sh`, both portable builds and a live CDP interface
      check (a drawing in Spanish at 375/768/1280 light+dark: the accessible list is in Spanish, the editor works,
      `role="application"` on the surface, no console errors) all pass.

## Plan
1. `docs: plan P32` (this file, ROADMAP row, STATE, WORKLOG).
2. `build:` re-copy the engine from a clean scratch worktree of bsketch `origin/main` (9c7adaf), removed afterwards;
   verify a faithful copy, the file list, `public/sw.js` and the builds.
3. `feat`/`fix` i18n: translate the new P32 seam strings (confirmed from the re-copied engine via the i18n test) into
   all 7 non-English dictionaries, keeping the `Bold` override.
4. role rescoping: retarget any `.sk-editor`-as-application assumption to `.sk-stage` (expected: none in Snowlog's own
   code — it uses the engine's `root`/`focus()` API and `.sk-editor` only as a CSS-variable carrier); recheck layout.
5. Confirm P33 lock inherited and the drawing flows behave; confirm parse-once deferred (`sceneFrom` not exported in
   `main`).
6. `npm test` + e2e + scanners + both builds + the CDP Spanish interface check; then `/close-phase`.

## Security impact
No new entry point, dependency, network destination, CSP change or stored-data shape. The accessible scene list is
built from the in-memory scene the editor already holds and inserts every string with `textContent` (the drawing's
own already-validated text, or English UI strings through the `t` seam), so it adds no untrusted-data or markup path;
it renders the same validated text in one more place (THREAT_MODEL's "Script injection through drawing text" row,
still as text). P33's `enforceLock` tightens an existing control (the element lock) and adds no entry point. The
`scene.js` `over_limits`/`mergeScenes` contracts Snowlog depends on are unchanged.

## Risks and open questions
- A real screen-reader pass (VoiceOver/NVDA) on the embedded editor is the owner's device check; the automated e2e
  asserts the AX tree and keyboard, not the lived experience (R-004).
- `sceneFrom` parse-once is deferred until bsketch #63 reaches `main`; the engine must not be hand-edited to add it.

---

## Result
- **What was done (3 commits after the plan):**
  - **Engine re-copy** (`aed61da`): `scripts/update-sketch.mjs` from a scratch worktree of bsketch `origin/main`
    at **9c7adaf** (removed afterwards). All six `public/js/sketch-*.js` and `public/css/sketch.css` now carry
    9c7adaf. `sketch-editor.js` +421 lines (the P32 off-screen listbox, the exported `sceneModel`,
    `role="application"` moved from the editor root to the `.sk-stage` surface with the root now a labelled
    `group` and the `<canvas>` `aria-hidden`, and the P33 `enforceLock` editor-wide invariant), `sketch.css` +16
    (`.sk-scene-list`, `.sk-stage:focus-visible`); `sketch-scene.js`, `-render`, `-stroke`, `-templates`,
    `-textdiagram` changed by the header line only — **`scene.js` is byte-identical**, so the `over_limits`,
    `mergeScenes` `conflict`/`limit`, `parseScene`/`serializeScene` contracts Snowlog depends on are unchanged.
    Faithful copy: re-running the copier yields no further diff; every engine import resolves to `./sketch-*.js`.
    Service worker `VERSION` bumped `snowlog-v31`→`snowlog-v32` (the shell file list is unchanged but the engine
    content changed, so the cache-first shell needs a new generation to deliver it — same convention as 6fcbfcf);
    `sw.test.mjs` assertion updated. Both portable builds OK (47 modules, ~1365 KB).
  - **Editor i18n** (`539e511`): the 7 new engine seam strings P32 added for the accessible list were translated
    into all 7 non-English dictionaries via the existing `sketchT`/`t` seam: `Drawing elements` (the listbox
    label), the list's sr-only instruction (`aria-describedby`: "A list of the elements in the drawing. Use the up
    and down arrows…"), `{type}: {text}` (element option name), `in frame {name}`, `grouped`, `locked`, and
    `{n} more elements; open the search to find one` (the overflow entry) — `{holes}` preserved. The P29
    `Bold`→stroke-width override and the `Drawing`/`Whiteboard`/`Drawing canvas` surface labels were already
    present and kept. `tests/i18n.test.mjs` was hardened so its engine-seam scan also catches a single
    string-literal prose child of `ui('tag', {…}, '…')` — `ui()` runs string children through `tr()`, so the
    list's instruction is a runtime seam string the old scan (which saw only `tr(…)`, `title`/`aria-label` and
    concatenations) missed; the scan now proves it (and the two pre-existing prose children) is translated in every
    language, re-copy-proof.
  - **role rescoping** (`<close commit>`): Snowlog's own code needed **no retarget** — it drives the editor only
    through the engine's public API (`createSketch`→`root`, `.focus()`, `.getScene()`, `.destroy()`) and uses
    `.sk-editor` only as a CSS-variable carrier (`.drawing .sk-editor` in `app.css`), which still works now that the
    root is a `group`; there was no `.sk-editor[role=application]` or `.sk-editor:focus` assumption anywhere. The
    one adaptation was in the e2e test: the `Drawing canvas` `aria-label` moved from `.sk-canvas` (now
    `aria-hidden`) to `.sk-stage`, so the P29 translated-editor flow now asserts the label and `role="application"`
    on `.sk-stage` and adds a `.sk-scene-list` Spanish-label assertion.
  - **P33 lock:** inherited transparently (the additive `enforceLock` guard in the engine); no Snowlog change. The
    interface check confirmed a locked element is shown `", bloqueado"` in the list and is never the editable
    selection.
  - **parse-once: done.** Initially deferred (bsketch #63/P34 was not yet in `main` at 9c7adaf). bsketch #63 then
    merged to `main` (**f99a8e7**, exporting `sceneFrom`), so the engine was **re-copied** from f99a8e7 (`build:`
    `86f269e`; the only content delta from 9c7adaf is `sketch-scene.js` exporting `sceneFrom` — body and every
    contract byte-identical) and `loadDrawing` now parses the file once: it imports the engine's `sceneFrom` and
    hands it the object it already `JSON.parse`d for `lostOnOpen` (`sceneFrom(data)`), instead of calling
    `parseScene(text)` which would re-parse. `parseScene` is exactly `JSON.parse` + `sceneFrom`, so a valid scene,
    an over-limit scene (still cut, never thrown here) and a non-JSON / non-drawing file (`bad_file`) behave
    identically; a regression test counts `JSON.parse` during one `loadDrawing` (exactly 1). The engine was never
    hand-edited. SW VERSION `snowlog-v32`→`v33` for the matched generation.
- **How it was tested:** `npm test` **364/364** (incl. the new parse-once regression); `npm run test:e2e` **45/45**
  in Chrome (incl. the P29
  translated-editor flow with the new `.sk-stage` `role="application"` + scene-list Spanish assertions, the
  over-limits save/merge/import, the read-failure, the P30 private-repo guard, the P31 real-IndexedDB prune).
  Semgrep `p/default` over `public` + `tests`: **0 findings**. `scripts/check-records.sh`, `test-check-records.sh`,
  `test-githooks.sh`, `test-guard.sh` all pass; both portable builds (47 modules, ~1365 KB). (`shellcheck` is not
  installed on this machine — CI runs it; no shell script changed.)
- **Interface check** (live CDP on the e2e harness + fake GitHub, two-device flow: device A creates the note +
  drawing and injects a structured scene in English, device B opens it in Spanish; 375×812 / 768×1024 / 1280×800,
  light and dark): the accessible list label is "Elementos del dibujo" and its options render in Spanish with real
  content — `rectángulo: Hola` (bound text folded into its shape, `{type}: {text}`), `marco: Plano`, `rombo, en el
  marco Plano`, `elipse, agrupado` (×2) and `línea, bloqueado` — with no English leaking in; `role="application"`
  is on `.sk-stage`, the editor root is a `group`, the `<canvas>` is `aria-hidden`; at every size and theme there
  is no horizontal overflow and the drawing surface takes focus (the editor works); no console errors.
- **P28/P29/P30/P31 contracts re-verified:** `drawing.js` still imports `parseScene`/`serializeScene`/`mergeScenes`/
  `overLimits`/`MAX_*` from the byte-identical `sketch-scene.js`; the over-limits save/merge/import handling,
  `lostOnOpen`, the durable read-only/conflict surfacing (P29), the first-run create-or-pick and fail-closed
  private-repo guard (P30) and the bounded offline cache (P31) all stay green in the suite.
- **What was left out and why:** a real screen-reader pass (VoiceOver/NVDA) on the embedded editor is the owner's device check
  (R-004) — the automated e2e + CDP assert the AX tree, labels and keyboard, not the lived experience.
- **PR:** —
