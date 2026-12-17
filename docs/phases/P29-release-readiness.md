# P29 — Release-readiness fixes: usability, accessibility, responsive/mobile and performance (part A: site-only)

- **Stage:** S3
- **Status:** 🚧 in progress (part A landing; part B pending bsketch PR #60)
- **Issue:** —
- **Dates:** 2026-12-17 → —
- **Owner approvals:** 2026-12-17 the owner asked to audit, fix and reach release-readiness for both projects
  (Snowlog and bsketch) across usability, accessibility, responsive/mobile and performance (answer to a scoping
  question).

> **Why part A and part B.** `public/js/sketch-*.js` and `public/css/sketch.css` are copies of the bsketch engine
> ([ADR 0003], AGENTS.md): they are changed in bsketch and re-copied with `scripts/update-sketch.mjs`, never edited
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

**Out (part B, after bsketch PR #60 + re-copy):**
- Everything `[ENGINE/bsketch]` in the audit: editor i18n (`createSketch` translator) so the drawing UI follows the
  session language; presentation-bar overflow at 375px; mobile drawing toolbar palette; a drawing a11y
  description/outline; image/undo cache budgets for mobile; the engine's sub-24px library-delete target.
- The first-run "create & pick the notes repo" step (separate usability item, not release-blocking here).

**Deferred to later phases (recorded, not implemented):**
- Moving the drawing parse/serialize to a Web Worker.
- Incremental/worker vault indexing + a persisted encrypted index.
- Viewport/incremental text highlighting; throttled layout for very large notes.
- IndexedDB quota/LRU cleanup for old cache scopes on repo switch.
- Dynamic-import of the active locale and optional feature code (drawing/graph/backup).

## Acceptance criteria (part A)
- [ ] A modal traps Tab, makes `#app` inert, and restores focus on close (unit + e2e).
- [ ] Closed mobile sidebars have no focusable controls in the tab order (unit/e2e).
- [ ] Dark danger button text is ≥ 4.5:1; form borders ≥ 3:1.
- [ ] The tree collapses with Left/Right, carries a single tabstop (roving); tabs/menus answer Home/End and arrows.
- [ ] The graph can be operated by keyboard, exposes a semantic list, settles (no idle RAF) and respects reduced
      motion.
- [ ] The property block's labels are localized; a new markdown.js test covers it.
- [ ] Every Delete label and the delete toasts are translated in all 8 dictionaries.
- [ ] The folder-delete dialog names each kind of deleted item.
- [ ] A stalled GitHub request times out and offers retry/cancel instead of a permanent busy state.
- [ ] A read-only or conflicted drawing shows a persistent indicator, not only a 3.5 s toast.
- [ ] Key rotation / member removal show numeric progress inside the modal.
- [ ] The recovery-code screen offers Copy and Download.
- [ ] Quick capture is in the mobile More-options menu.
- [ ] Long modals scroll internally with sticky actions and safe-area padding; 768px portrait is not the 4-column
      desktop layout; the status bar does not overlap drawing controls.
- [ ] The SW serves the versioned shell cache-first; the drawing save parses and serializes once per generation.
- [ ] `npm test`, `npm run test:e2e`, Semgrep `p/default`, `test-guard.sh`, `test-check-records.sh`,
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
- **What was done:** (part A in progress — filled in as commits land; see WORKLOG)
- **What is pending / part B:** engine re-copy after bsketch PR #60, then the engine-dependent accessibility and
  responsive work: editor i18n (the drawing UI follows the session language), presentation-bar 375px overflow,
  mobile drawing palette, a drawing a11y outline, image/undo cache budgets, and the engine's sub-24px target.
  The phase stays **open** until part B lands.
- **How it was tested:** (filled in at part A close)
- **Interface check:** (CDP at 375/768/1280, light+dark — recorded in WORKLOG)
- **PR:** —
