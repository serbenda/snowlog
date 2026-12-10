# P28 — The drawing engine updated to bsketch's main

- **Stage:** S3
- **Status:** ✅ done
- **Issue:** —
- **Dates:** 2026-12-10 → 2026-12-10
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
- [x] Every `public/js/sketch-*.js`, `public/css/sketch.css` names bsketch's `main` commit in its header.
- [x] A save of a drawing past the limits writes nothing, says so, and the drawing stays changed and dirty.
- [x] A merge whose union passes a limit saves mine and keeps the other version as a conflict copy.
- [x] A `.sketch` or `.excalidraw` file past the limits is refused with a notice, not attached cut.
- [x] A change past a limit in the editor shows the notice and the drawing keeps what it had (e2e).
- [x] `npm test`, `npm run test:e2e`, Semgrep `p/default`, `test-guard.sh`, `test-check-records.sh` and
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
- **What was done:**
  - The engine copied from bsketch's `main`, 1fb29a3, from a clean worktree removed afterwards; after the review,
    copied again from bsketch's `development`, 00dba50 (main plus the decode-ceiling fix for review finding M1),
    also from a scratch worktree: **pending that bsketch PR to main**, after which Snowlog should copy main's merge
    commit (same engine files). The script's file
    list needed no change (the new engine imports only stroke, scene, render, textdiagram and templates; the undo
    history is back in `editor.js`). Service worker cache `snowlog-v29`, with `js/drawing.js`; the portable builds
    bundle it (47 modules); the desktop app loads `public/` as is.
  - Contract changes found, and how Snowlog handles them:
    - `serializeScene` throws `Error('over_limits')` with `.limit`: all serialization goes through `drawing.js`
      (`drawingBytes`). The save's first serialization (run from a timer) is caught as a failed save (notice,
      `D.dirty` kept, nothing written); the one in the save chain falls into its catch (same); locking and closing
      catch it and go on; a new drawing (empty) can't hit it.
    - `mergeScenes` returns mine with `conflict: true` and `limit` when the union would pass a limit:
      `mergeDrawing` returns my bytes untouched (no serialization) with `conflict`, so both vaults keep the other
      version as a copy, with its own notice. When the merge is folded into the open drawing (drawn on while
      saving), the editor keeps its drawing and the merged version is stored as a copy beside it.
    - Opening a file cuts it to the limits without a word, so `loadDrawing` compares the parsed scene with the file
      (`lostOnOpen`: elements cut at 20,000 before deleted ones are skipped, points, texts with Excalidraw's
      `originalText`, every used picture the scene lacks) after refusing a file over 100 MB: an import that would
      lose anything is refused with a notice, and a stored drawing that would lose anything opens read-only.
    - `imagesReady` was removed: Snowlog never used it. `destroy()` now forgets the editor's pictures and its
      full-screen listener: Snowlog destroys the editor on close and lock, which is what it wants. `insertImage`
      returns false when refused: Snowlog doesn't call it. Editor options are unchanged (`scene`, `onChange`,
      `library`, `onNotice` as before); the engine's new notices reach Snowlog's notices through `onNotice`.
  - Five new strings in the seven languages.
- **Review round** (security-reviewer, dod-reviewer and architecture-reviewer; the security review's verdict was
  "approve with fixes"): in bsketch, no picture is decoded past the decode ceiling or a side over 32,768 (M1, its
  P30 follow-up, 00dba50, copied here from its `development`, pending its PR); the import check compares instead of
  predicting; a stored over-limit drawing opens read-only; a drawing whose read fails opens no editor (a
  pre-existing bug: the first stroke saved an empty scene over it); the pending retry's and the double copy's
  notices; `conflict.limit` per vault attempt; `rebaseFile` when a fold's copy can't be stored; THREAT_MODEL's row
  for hostile drawings; the e2e test counts the elements kept.
- **How it was tested:** `npm test` 316/316 (`drawing.test.mjs`: a save, a merge, an import and an opening over the
  limits, deleted elements, unused pictures, a long `originalText`, a used picture over 10 MB, the 100 MB check;
  `vault.test.mjs` and `localvault.test.mjs`: a merge over the limits with `conflict.limit`, `rebaseFile`;
  `app-robustness.test.mjs`: the wiring in `app.js`); e2e 27/27 in Google Chrome (three pasted texts kept, exactly,
  after 20,000 boxes are refused with the notice; a `.sketch` file past the limits is refused); Semgrep `p/default`
  0 findings; `test-guard.sh`, `test-check-records.sh` and `test-githooks.sh` pass. bsketch: `npm test` 96/96, e2e
  46/46.
- **Interface check** (2026-12-10, a scratch script on the e2e harness, Chrome): desktop 1280×800 and an emulated
  phone 375×812, light and dark themes, a drawing open: the editor follows the theme, the presentation bar shows
  the laser, pen (pressed) and clear buttons, a pen stroke with real mouse input draws, the over-limits notice is
  on screen and readable in both themes, the status stays "Saved", and no console errors or exceptions. Found: on
  the phone the presentation bar, now 7 buttons, is 380 px wide and overflows the 375 px screen by 2.5 px on each
  side (its rounded border is clipped; every button is visible and usable): a bsketch CSS follow-up, not fixed here.
- **What was left out and why:** translating the engine's own interface (its buttons and notices, the pen's
  included, stay in English in Snowlog, as before: Snowlog doesn't pass `t` to the editor; a phase of its own). A
  drawing past the limits at lock time can't be stored on the device either (it has no bytes the engine will write);
  the editor never makes one, so this is defensive only. The presentation bar's 2.5 px overflow on a 375 px phone
  (bsketch's CSS).
- **Lessons learned:** keeping every call into the engine's format in one module makes a contract change one file
  and unit-testable outside the browser.
- **PR:** —
