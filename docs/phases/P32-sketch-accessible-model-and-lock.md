# P32 — Re-copy the drawing engine for its accessible scene model and editor-wide lock

- **Stage:** S3
- **Status:** 🚧 in progress
- **Issue:** —
- **Dates:** 2026-12-21 → —
- **Owner approvals:** 2026-12-21 the owner asked to continue the backlog and bring the engine's accessibility and
  lock work to Snowlog (re-copy bsketch main with its P32 accessible scene model and P33 editor-wide lock
  enforcement).

> **Why re-copy now.** `public/js/sketch-*.js` and `public/css/sketch.css` are copies of the bsketch drawing engine
> (AGENTS.md and [ARCHITECTURE](../ARCHITECTURE.md) code conventions): they are changed in bsketch and re-copied with
> `scripts/update-sketch.mjs`, never edited here. Snowlog's engine is currently copied from bsketch 23bee57 (P29
> part B). Since then bsketch merged **P32** (an accessible off-screen scene listbox: a new exported `sceneModel`,
> `role="application"` moved from the editor root to the `.sk-stage` drawing surface, new i18n seam strings) and
> **P33** (a central `enforceLock` guard that makes the element lock a true editor-wide invariant — additive, no
> embedder change needed). bsketch `main` is at **9c7adaf** (the P33 merge). bsketch PR #63 (P34, exports `sceneFrom`
> for parse-once) is **not yet in `main`** (only on bsketch `development`), so parse-once is **deferred** this phase
> (see Plan step 6).

## Goal
Snowlog's copy of the bsketch drawing engine moves from 23bee57 to bsketch's current `main` (9c7adaf), bringing the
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
- `sceneFrom` parse-once in `loadDrawing`: adopted **only if** the re-copied `sketch-scene.js` exports `sceneFrom`
  (bsketch #63 in `main`). It is not in `main` at copy time, so it is deferred and recorded as a follow-up ("parse-once
  pending bsketch #63 in main"); the engine is **not** hand-edited to add it.
- Any change to the P28/P29 engine contract (`over_limits`, `mergeScenes` `conflict`/`limit`, `lostOnOpen`), the
  P30 first-run/private-repo guard, or the P31 cache; any new network destination, CSP change, dependency or
  stored-data shape.

## Acceptance criteria
- [ ] Every `public/js/sketch-*.js` and `public/css/sketch.css` names bsketch's `main` commit (9c7adaf) in its
      header; re-running the copier against a scratch worktree of that commit yields no diff.
- [ ] The accessible elements list and its options follow the session language (the i18n completeness tests pass for
      the re-copied engine's new seam strings, all 7 non-English dictionaries).
- [ ] `role="application"` is on the drawing surface (`.sk-stage`), not the editor root; the embedded editor still
      focuses, themes and lays out correctly in Snowlog's pane.
- [ ] The P28/P29/P30/P31 contracts hold: `drawing.js` `over_limits` save/merge/import, `lostOnOpen`, the read-only
      and conflict surfacing, the private-repo guard and the bounded cache all still work.
- [ ] `npm test`, `npm run test:e2e` (Chrome), Semgrep `p/default`, `scripts/check-records.sh`,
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
(to be filled on close)
- **PR:** —
