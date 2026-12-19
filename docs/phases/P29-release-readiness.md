# P29 — Release-readiness fixes: usability, accessibility, responsive/mobile and performance

- **Stage:** S3
- **Status:** ✅ done (part A: Snowlog's own code; part B: engine re-copied from bsketch main 23bee57 + editor i18n)
- **Issue:** —
- **Dates:** 2026-12-17 → 2026-12-19
- **Owner approvals:** 2026-12-17 the owner asked to audit, fix and reach release-readiness for both projects
  (Snowlog and bsketch) across usability, accessibility, responsive/mobile and performance (answer to a scoping
  question).

> **Why part A and part B.** `public/js/sketch-*.js` and `public/css/sketch.css` are copies of the bsketch engine
> (AGENTS.md and [ARCHITECTURE](../ARCHITECTURE.md) code conventions): they are changed in bsketch and re-copied with `scripts/update-sketch.mjs`, never edited
> here. This phase (part A) fixes only Snowlog's own code. The engine-owned findings and the engine-dependent work
> (editor i18n seam, presentation-bar overflow, mobile drawing palette, drawing a11y outline, image/undo cache
> budgets, sub-24px engine targets) wait for **part B**, after bsketch PR #60 merges and the engine is re-copied.

## Goal
Snowlog's own web code (not the copied engine) reaches release readiness: modals and off-canvas panels are sound
for keyboard and screen-reader users, contrast meets WCAG AA/1.4.11, the tree/tabs/menus/graph have real keyboard
models, the property block and the last raw English strings are localized, destructive confirmations count what
they delete, GitHub calls can't hang the UI forever, drawing read-only/conflict states are durable, long modals fit
small screens, and the service worker and drawing save path stop doing avoidable work.

## Scope
**In (site-only; `public/js/app.js`, `public/js/markdown.js`, `public/js/github.js`, `public/css/app.css`,
`public/index.html`, `public/sw.js`, `public/js/drawing.js`, the 7 non-English dictionaries, tests):**

Accessibility
- Modal focus trap + inert/`aria-hidden` on `#app` while a modal is open (`modal()`), keeping the existing Escape
  and focus-restore.
- Dark-theme destructive button text contrast ≥ 4.5:1 (`--danger`).
- Closed mobile sidebars made `inert`/hidden so they leave the tab order and the a11y tree; `aria-expanded` and
  focus managed on open/close.
- Note graph: a keyboard-navigable, semantic list alternative; the RAF loop stops when the layout settles; honours
  `prefers-reduced-motion` (settled/static, no animation).
- Footer `aria-live` scoped to the sync-status span only; the word/char counters are not live.
- Form-control border non-text contrast ≥ 3:1 (WCAG 1.4.11).
- Keyboard models: roving `tabindex` and Left/Right collapse on the tree; Home/End + arrows on tabs and menus;
  strong `:focus-visible` in menus.
- Lock-screen/recovery transitions focus the new screen's heading.
- `markdown.js` property block: localize empty/yes/no and the (hardcoded Spanish) `aria-label`, via a `labels`
  option passed from app.js. (New markdown.js test, per AGENTS.md.)
- Wrap the raw Delete labels and the "Note deleted"/"Folder deleted" toasts in the translator; keys in all 8 dicts.

Usability
- Folder-delete confirmation counts and names notes, drawings, images/PDFs and subfolders separately.
- GitHub client: bounded timeout (mirrors the SW's 5 s AbortController) with a retry/cancel error state.
- Drawings: a persistent read-only banner and a durable, clickable conflict entry (Snowlog's surfacing; the engine
  read-only mechanism is part B).
- Key rotation / member removal: phase + numeric progress shown inside the modal.
- Recovery-code screen: Copy and Download affordances plus the existing "I saved it" gate.
- Quick capture reachable from the More-options menu (mobile).

Responsive
- Generic modals: `max-height: 100dvh`, internal scroll, sticky actions, safe-area padding.
- Safe-area insets via shared layout vars (`viewport-fit=cover`).
- Tablet breakpoint so 768px portrait does not get the 4-column desktop layout.
- Global status bar hidden/relocated while drawing so it doesn't overlap the engine's bottom-right controls.

Performance
- Service worker: cache-first for the versioned shell, network-first only for navigations, AbortController on
  timeout; SW VERSION bumped if the cached file list changes.
- Drawing save path: parse/validate once and serialize once per save generation (`loadDrawing`, `saveDrawing`),
  staying on the main thread.

**Part B — engine re-copy + engine-dependent (done 2026-12-19; see Result):**
- Done via the re-copy of bsketch main 23bee57 (bsketch P31): editor i18n (the engine's `t` seam) so the drawing
  UI follows the session language; presentation-bar overflow at 375px; mobile drawing toolbar targets (~40px +
  overflow affordance); roving toolbar; control-border contrast; the unified picture-cache ceiling.
- Still deferred (now bsketch follow-ups, recorded): a drawing accessible scene model/outline for screen readers
  (owner-accepted P25 gap); device-aware image/undo cache budgets; the engine's sub-24px library-delete target.
- The first-run "create & pick the notes repo" step (separate usability item, not release-blocking here).

**Deferred to later phases (recorded, not implemented):**
- Moving the drawing parse/serialize to a Web Worker.
- Incremental/worker vault indexing + a persisted encrypted index.
- Viewport/incremental text highlighting; throttled layout for very large notes.
- IndexedDB quota/LRU cleanup for old cache scopes on repo switch.
- Dynamic-import of the active locale and optional feature code (drawing/graph/backup).

## Acceptance criteria (part A)
- [x] A modal traps Tab, makes `#app` inert, and restores focus on close (unit + e2e).
- [x] Closed mobile sidebars have no focusable controls in the tab order (unit/e2e).
- [x] Dark danger button text is ≥ 4.5:1; form borders ≥ 3:1.
- [x] The tree collapses with Left/Right, carries a single tabstop (roving); tabs/menus answer Home/End and arrows.
- [x] The graph can be operated by keyboard, exposes a semantic list, settles (no idle RAF) and respects reduced
      motion.
- [x] The property block's labels are localized; a new markdown.js test covers it.
- [x] Every Delete label and the delete toasts are translated in all 8 dictionaries.
- [x] The folder-delete dialog names each kind of deleted item.
- [x] A stalled GitHub request times out and offers retry/cancel instead of a permanent busy state.
- [x] A read-only or conflicted drawing shows a persistent indicator, not only a 3.5 s toast.
- [x] Key rotation / member removal show numeric progress inside the modal.
- [x] The recovery-code screen offers Copy and Download.
- [x] Quick capture is in the mobile More-options menu.
- [x] Long modals scroll internally with sticky actions and safe-area padding; 768px portrait is not the 4-column
      desktop layout; the status bar does not overlap drawing controls.
- [x] The SW serves the versioned shell cache-first; the drawing save parses and serializes once per generation.
- [x] `npm test`, `npm run test:e2e`, Semgrep `p/default`, `test-guard.sh`, `test-check-records.sh`,
      `test-githooks.sh`, both portable builds and a live CDP interface check at 375/768/1280 light+dark all pass.

## Security impact
No new entry point, dependency, network, CSP change or stored-data change. The GitHub-client timeout is a client
abort only; cache-first in the SW still never stores GitHub or sign-in responses (same `SHELL`-only rule); inert and
focus handling are DOM-only. `markdown.js` still escapes before formatting and the new `labels` are app-provided UI
strings (not note content), kept out of any URL. Changes to `markdown.js` ship with a new test, per AGENTS.md.

## Plan
1. `docs: plan P29` (this file, ROADMAP row, STATE, WORKLOG).
2. Accessibility commits (modal trap/inert; inert sidebars; contrast; keyboard models; graph; localization).
3. Usability commits (folder-delete count; GitHub timeout; drawing read-only/conflict surfacing; rotation progress;
   recovery affordances; mobile quick capture).
4. Responsive commit (modal layout, safe-area, tablet, drawing status bar).
5. Performance commits (SW cache-first; drawing parse/serialize once).
6. `npm test` + e2e + scanners + builds + CDP check; then leave the phase open with the part B note.

## Risks and open questions
- `inert` needs no polyfill on the supported browsers (Chrome/Edge, Safari 15.5+, Firefox 112+); a fallback uses
  `aria-hidden` + focus containment.
- The drawing editor UI staying English until part B is a known, recorded gap (P28 Result already notes it).

---

## Result
- **What was done (part A, site-only; 16 commits):**
  - Accessibility: modal focus trap + `inert`/`aria-hidden` on the background; closed mobile sidebars made `inert`
    with `aria-expanded`/focus managed; dark danger-button and form-border contrast raised and the menu focus ring
    restored; roving-tabindex keyboard models for the tree (incl. Left/Right collapse), tabs and menus; a
    keyboard list + reduced-motion + idle-RAF-stop note graph; the Markdown property block localized; the raw
    Delete labels and delete toasts translated; the footer live region scoped to sync status; lock screens focus
    their heading.
  - Usability: folder-delete confirmation counts notes/drawings/images/PDFs/subfolders separately; GitHub requests
    bounded with a timeout and a Retry on a stalled connect; durable read-only banner + clickable kept-copy conflict
    notices for drawings; key-rotation/member-removal progress shown inside the modal; Copy/Download for the
    recovery code; Quick capture in the mobile More-options menu.
  - Responsive: scrollable modals with sticky actions and safe-area padding; shared `--safe-*` insets on notices,
    status bar, backdrop and mobile chrome; a tablet (761–1024px) range that narrows the panes; the global status
    bar hidden while drawing.
  - Performance: service worker serves the versioned shell cache-first (navigations network-first; SW v29→v30);
    a drawing is serialized once per save generation (fail-fast via `drawingLimit`, no double serialize).
- **What was done (part B, 2026-12-19):** the engine was re-copied from bsketch main 23bee57 (bsketch PR #60,
  merged) with `scripts/update-sketch.mjs` — verified a faithful copy (re-running the copier against a scratch
  worktree of 23bee57 yields no diff). This brings P31's presentation-bar 375px fix, ~40px mobile tool targets
  with an overflow affordance, the roving toolbar, the control-border token and the unified picture-cache
  ceiling. The drawing editor's UI now follows the session language: Snowlog passes its translator into
  `createSketch` via the engine's additive `t` seam; 142 engine strings were collected and the 135 not already
  present were translated into all 7 non-English dictionaries (the engine inserts them as text, never HTML), with
  a per-language override so the stroke-width option "Bold" (a thick line) does not collide with Snowlog's
  Markdown "Bold". The P28 engine contract is unchanged: save still catches `over_limits`, merges handle
  `conflict`/`limit`, and `drawing.js`/`lostOnOpen` and the part-A read-only/conflict surfacing still work.
- **Still deferred (bsketch follow-ups or later phases):** a drawing accessible scene model for screen readers
  (owner-accepted P25 gap); device-aware image/undo cache budgets; the engine's sub-24px library-delete target;
  and `loadDrawing`'s double JSON parse (removable once bsketch exports an object-accepting `sceneFrom`).
- **How it was tested:** part A — `npm test` 339/339, `npm run test:e2e` 29/29 (Chrome). After part B — `npm test`
  338/338 (one agent run reported a single failure that was the host sleeping mid-suite; the test passes in 7.7 s
  run alone and the full suite is green with the host kept awake); Semgrep `p/default` 0 findings; `check-records`,
  `test-check-records`, `test-guard` (1316 ok), `test-githooks` all pass; the engine re-copy verified a faithful
  copy of 23bee57. `npm run test:e2e` 31/31 (Chrome), incl. the new Spanish-editor flow; the translated-editor CDP
  interface check at 375/768/1280 light+dark passed (editor in Spanish, no presentation-bar overflow at 375, no
  console errors). shellcheck is not installed locally (CI runs it).
- **Interface check** (CDP on the e2e harness + fake GitHub, 2026-12-17; 375×812 / 768×1024 / 1280×800, light and
  dark): no horizontal overflow at any size/theme; dark danger button 5.44:1 and light 6.57:1 (≥4.5); form-control
  borders 3.71:1 dark / 3.84:1 light (≥3); a modal sets `inert`+`aria-hidden` on `#app` and releases both on close;
  the graph canvas is `aria-hidden` with a keyboard node list (first node the tab stop); on mobile the closed left
  sidebar is `inert` and becomes reachable when opened; Quick capture is in the ⋯ menu; the recovery screen shows
  Copy and Download. Only benign fake-GitHub 409 network logs, no JS errors.
- **Part-B cross-review fixes (2026-12-19, from the Codex adversarial pass; phase stays ✅):** four findings fixed,
  each with a regression test.
  - Modals are now a real stack over the one `#modal-root`: a modal opened over another no longer orphans it, and
    `close()` settles each modal once and releases the background `inert`/`aria-hidden` only at depth 0. The
    lock/sign-out wipe calls `closeAllModals()`, so auto-lock with a modal open can no longer leave the UI
    permanently inert (new e2e drives auto-lock with the command palette open and asserts the lock screen is
    usable).
  - The GitHub client's timeout now covers the response body: the abort timer is cleared only after the body is
    read, and an abort during the fetch *or* the body decode maps to the retryable `TimeoutError` — a link that
    sends headers then stalls the body no longer hangs reads/saves (new unit test with a stalled body).
  - The service worker serves navigations cache-first from one immutable generation (no `skipWaiting`), like
    bsketch 23bee57, so an old worker can't mix a new deployment's `index.html` with its old modules (SW v30→v31;
    new unit test).
  - Four runtime engine seam strings reached through template interpolations / a concatenated child ("Insert",
    "Item", "Selected:" and the keyboard-help `aria-describedby`) were missing from the dictionaries; added in all
    7 languages, and the i18n test now extracts every seam string (tr-args, translated `title`/`aria-label`,
    concatenations) and requires each to be translated.
  - Doc: the phase's "engine is a copy, never edited in place" rule now cites AGENTS.md and ARCHITECTURE (not the
    wrong, undefined `[ADR 0003]`).
  Re-verified after these fixes: `npm test` 341/341; Semgrep `p/default` 0 findings; the record/guard/githook
  self-tests and both portable builds (47 modules, 1303 KB) pass.
- **Confirmation-pass fixes (2026-12-19, two MEDIUM gaps in the above):**
  - GitHub timeout, the last abort path: a stalled **non-2xx** error body was caught and thrown as `GitHubError`,
    which the outer catch excluded from the timeout conversion — so a 503 whose body never arrives returned a 503
    instead of the retryable `TimeoutError`. Now the error-body read rethrows when the controller has aborted, so
    every abort path (fetch, ok body, non-ok body, decode) yields `TimeoutError`. A prompt non-ok body still throws
    the real `GitHubError`. Two new unit tests.
  - i18n completeness test, indirect seams: the source scan only sees literal `tr('…')`/`title`/`aria-label`/
    concatenations, so strings reaching `tr` indirectly (TOOLS tool names via `tr(label)`, element names via
    `tr(NAMES[type])`, the `Grid on`/`Grid off` conditional, `seg()` group/option labels and bare `ui()`
    style-panel labels) could be dropped from the dictionaries undetected. The test now extracts the COMPLETE
    indirect seam set structurally from the engine's own `TOOLS`/`NAMES`/`seg()`/`sk-label` constructs (so it
    can't go stale on a re-copy) and asserts each is translated in all 7 languages — the only deliberate
    exception being the language-neutral text-size abbreviations S/M/L/XL (shown as-is, as upstream bsketch does),
    guarded so the exception can only cover a real size option. Proven by mutation: removing `drawing` (a NAMES
    value) or `Align` (a style label) from the dictionaries makes the test fail.
  Re-verified: `npm test` 344/344; Semgrep `p/default` 0; record/guard/githook self-tests and both portable builds
  (47 modules, 1304 KB) pass.
- **PR:** —
