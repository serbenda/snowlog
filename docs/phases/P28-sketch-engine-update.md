# P28 — The drawing engine updated to bsketch's main

- **Stage:** S3
- **Status:** ⏳ in progress
- **Issue:** —
- **Dates:** 2026-12-10 → 
- **Owner approvals:** 2026-12-10 "Sí, empieza" (the plan below)

## Goal
Snowlog's copy of the bsketch drawing engine moves from commit 0990462 to bsketch's current `main`, which brings the
presentation pen and bsketch's P30 audit fixes, and Snowlog keeps its side of the engine's new contract: a drawing
past the format's limits is never written, and nothing is lost or crashes because of it.

## Scope
**In:**
- `node scripts/update-sketch.mjs` from a clean checkout of bsketch's `origin/main`; the file list, the service
  worker's cache list and version, and the portable and desktop builds checked.
- The engine's contract changes: `serializeScene` throws `Error('over_limits')` with `.limit`; `mergeScenes` returns
  mine alone with `conflict: true` and `limit` when the union would pass a limit. Every save, merge and import in
  Snowlog handles them: a save is a failed save that keeps the change, an import is refused with a notice, a merge
  keeps the other version as a conflict copy, and nothing escapes as an uncaught error.
- Any other change in the engine's API that Snowlog uses (`imagesReady`, `destroy()`, `insertImage`, editor
  options).
- Unit tests for a save, a merge and an import over the limits; an e2e walkthrough where a change past a limit shows
  the notice and keeps the drawing.
- Docs: this file, ROADMAP, STATE, RISKS, CHANGELOG, WORKLOG.

**Out:**
- Changing anything in bsketch itself.
- Translating the engine's own interface texts in Snowlog (Snowlog shows them in English, as before).

## Acceptance criteria
- [ ] Every `public/js/sketch-*.js`, `public/css/sketch.css` names bsketch's `main` commit in its header.
- [ ] A save of a drawing past the limits writes nothing, says so, and the drawing stays changed and dirty.
- [ ] A merge whose union passes a limit saves mine and keeps the other version as a conflict copy.
- [ ] A `.sketch` or `.excalidraw` file past the limits is refused with a notice, not attached cut.
- [ ] A change past a limit in the editor shows the notice and the drawing keeps what it had (e2e).
- [ ] `npm test`, `npm run test:e2e`, Semgrep `p/default`, `test-guard.sh`, `test-check-records.sh` and
      `test-githooks.sh` pass.

## Plan
1. Copy the engine from a clean worktree of bsketch's `origin/main` (removed afterwards); check the copied files'
   imports against the script's list, `public/sw.js` (list and version) and the builds.
2. Adapt Snowlog: the drawing bytes, merges and imports go through one small module (`public/js/drawing.js`) whose
   callers in `app.js` treat `over_limits` as a failed save or a refused import; a merge past the limits keeps mine
   and the other version as a copy, also when it is folded into the open drawing.
3. Tests: `tests/drawing.test.mjs`, `tests/vault.test.mjs` (a merge through the vault), `tests/app-robustness.test.mjs`
   (the wiring in `app.js`) and an e2e walkthrough.
4. Docs, then close the phase.

## Security impact
- The engine's picture header checks and limits now protect against hostile drawings in shared vaults: a member of
  a shared vault (or anyone who can write to the notes repository) can put a drawing there, and opening it now reads
  each picture's size from its header and refuses to decode pictures past 50 megapixels or a hard pixel ceiling;
  Excalidraw points and library items are cut before they are read; the undo history is bounded by size; an editor
  that closes forgets its pictures. Threat model: hostile content in a shared vault (denial of service through
  memory). No new entry point, dependency or network access; the CSP is unchanged.
- Snowlog never writes a drawing past the format's limits (which would be cut, losing part of it, the next time it
  opens), and an import past them is refused instead of silently cut.

## Risks and open questions
- A drawing past the limits can't be saved (by design). The editor never makes one (it undoes such a change), so
  Snowlog's handling is defensive; if it ever happens while locking, the drawing's latest change can't be kept on
  the device either (see Result).

---

## Result
<!-- Filled in with /close-phase. -->
- **What was done:**
- **How it was tested:**
- **What was left out and why:**
- **Lessons learned:**
- **PR:** #
