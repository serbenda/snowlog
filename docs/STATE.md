# Snowlog status

> **Single source of truth for status.** Claude reads it at the start of every session (`/status`) and updates it when closing a phase (`/close-phase`).
> At most **150 lines**: replace what is outdated instead of piling up, and **link** documents instead of copying them.

Last updated: 2026-12-22

## Where we are
- **Mode:** full
- **Current stage:** S3 done (**v1.0.0**, **v1.1.0** and **v1.2.0** released, 2026-12-02); next S4–S6 (see [ROADMAP](ROADMAP.md))
- **Phase in progress:** none. Last closed: [P33](phases/P33-responsive-large-note-editing.md) — typing in a large
  note is bounded by the edit, not the note size: line-based incremental highlight (only changed lines repaint),
  plain-text degradation past `HL_PLAIN_CHARS` (100k), and a cheaper height measure on insertions; Snowlog-only
  (`editor.js`, `app.js`, tests), no engine/`markdown.js`/format/network change.
  Before it [P32](phases/P32-sketch-accessible-model-and-lock.md) — re-copied the
  drawing engine from bsketch main 9c7adaf for its accessible scene model (an off-screen listbox of the drawing's
  elements, `role="application"` moved to the `.sk-stage` surface) and editor-wide lock invariant (P33's central
  `enforceLock` guard); the new accessible-list seam strings translated into the session language, and (after
  bsketch #63 merged, engine re-copied from f99a8e7) a drawing is parsed once on open via the engine's `sceneFrom`.
  Before it [P31](phases/P31-bounded-offline-cache.md) — bound the offline IndexedDB
  cache so switching repositories over time can't grow the ciphertext mirror without limit (LRU of old inactive
  scopes; the active scope and any scope with unsynced work are never evicted); before it
  [P30](phases/P30-first-run-notes-repo.md) — first run guided to create or
  pick the private notes repository (no more 404 dead-end); before it [P29](phases/P29-release-readiness.md) — release-readiness (a11y,
  usability, responsive, performance): part A (Snowlog's own code) + part B (engine re-copied from bsketch main
  23bee57 and the drawing editor translated into the session language via the engine's i18n seam); on
  `development` for the next PR to `main`. Before it [P28](phases/P28-sketch-engine-update.md), the drawing engine updated
  to bsketch's main 76bb516 (bsketch PR #58 merged: main 1fb29a3 plus the decode-ceiling fix), merged in #46; before
  it [P27](phases/P27-audit-fixes.md), merged in #45. S4 done (P08–P12); S5: P13, P14 (shared vaults, ADR 0012) and P16 done, P15
  blocked (no signing); S6: [P26](phases/P26-assistant-care.md) done
- **Environment:** https://snowlog.bendi.dev/ (GitHub Pages from `main`), two portable files, desktop builds as CI
  artifacts; notes in the private `serbenda/snowlog-notes` ([DEPLOYMENT.md](DEPLOYMENT.md)); access with a personal
  token only ([ADR 0011](decisions/0011-token-only-access.md))
- **Working branch:** `development`

## Current work
- **P33 done** (2026-12-22), on `development` for the next PR: responsive editing in large notes, bounded by the edit
  on both CPU and DOM. `editor.js` tokenizes one line at a time; `highlightIncremental` re-tokenizes only from the
  first changed line and stops once the `{front,fence}` state reconverges (a mid-line edit re-tokenizes one line),
  with `highlight()` byte-identical as the full-document entry; `app.js` renders the highlight `<pre>` as one
  `hl-line` node per line and `paintHighlight` keeps the incremental cache and patches only the changed nodes
  (`diffLines`). Past `HL_PLAIN_CHARS` (100 000) a note shows plain escaped text while editing (reading mode renders
  fully). `autosize`'s insertion fast path is gated on the `beforeinput` `inputType` (`growOnly`), so replacements,
  IME commits and undo/redo re-measure in full. A Codex adversarial review corrected a first cut that was only
  DOM-incremental and an autosize path keyed on net length. Editor UX/perf only: no engine, `markdown.js`, crypto,
  format, stored-bytes, network or CSP change; P26 secret-hiding untouched.
- **P32 done** (2026-12-21), on `development` for the next PR: re-copied the drawing engine from bsketch main
  9c7adaf, bringing bsketch's P32 (accessible off-screen scene listbox; `role="application"` moved from the editor
  root to the `.sk-stage` surface, the root now a labelled `group`, the `<canvas>` `aria-hidden`) and P33 (central
  `enforceLock` editor-wide lock invariant, additive). `scene.js` byte-identical, so the P28 `over_limits`/
  `mergeScenes` contracts are unchanged. Translated the 7 new accessible-list seam strings into the 7 non-English
  dicts via the `sketchT`/`t` seam and hardened the i18n scan to catch the list's `aria-describedby` instruction;
  no `.sk-editor`-as-application assumption existed in Snowlog's own code (it uses the engine's `root`/`focus()`
  API), only the e2e test retargeted the `Drawing canvas` label from `.sk-canvas` to `.sk-stage`. Then (after
  bsketch #63/P34 merged to main, f99a8e7, exporting `sceneFrom`) the engine was re-copied from f99a8e7 and
  `loadDrawing` now parses a drawing once via `sceneFrom` (the only engine delta from 9c7adaf is that export).
  SW VERSION v31→v33. No CSP, network or stored-data change.
- **P31 done** (2026-12-19), on `development` for the next PR: bounded the offline IndexedDB cache. Each repository
  scope (`owner/repo`) gets a last-used stamp + schema marker; on every online vault open the app prunes the
  least-recently-used inactive scopes past a named bound (`MAX_CACHE_SCOPES = 5`, active + 4 MRU). The active scope and
  any scope that still holds unsynced work (offline outbox, retained unreadable outbox, pending drawing) are never
  evicted; cleanup is best-effort and never blocks unlock. Storage housekeeping only — no stored-data shape, crypto,
  format or network change; rotation/logout clearing unchanged.
- **P30 done** (2026-12-19), on `development` for the next PR: first-run create-or-pick notes repository. A sign-in
  whose repository 404s (it does not exist yet, or the token cannot see it) now reaches a create-or-pick step
  instead of the "… cannot be found" dead-end; Create makes a private repo (no plaintext README) after an in-UI
  confirm, Pick lists the repos the token can see, a 403 (no create scope) is explained without looping.
  Snowlog-only (`app.js`, `github.js`, the 7 non-English dicts, tests); no new network/CSP/stored-data.
- **Snowlog 1.2.0 is out** (Chinese and Japanese): https://github.com/serbenda/snowlog/releases/tag/v1.2.0 (tag on
  `46bed97`); 1.1.0 (German and Italian) on `31131c4`, 1.0.0 on `908b42b`. The web at https://snowlog.bendi.dev, the
  three executables and both portable files with signed provenance.
- **P29 done** (2026-12-19), on `development` for the next PR: release-readiness across usability, accessibility,
  responsive/mobile and performance from a four-dimension audit — modals trap focus and go inert, dark danger and
  form-border contrast raised, closed mobile sidebars leave the tab order, the note graph is keyboard-navigable
  and respects reduced motion, the Markdown property block and the last raw strings are localized, folder-delete
  counts every kind, GitHub calls time out, drawing read-only/conflict states are durable, long modals scroll,
  the service worker serves the shell cache-first; and (part B) the engine re-copied from bsketch main 23bee57 so
  the drawing editor follows the session language. Deferred: the drawing a11y scene model, device-aware cache
  budgets, worker offload, incremental indexing.
- **P27 done** (2026-12-08) and merged in #45: recovery renewal rotates the key, durable offline work and drawings,
  writes authorized and checked at commit time, honest key and assistant texts, bounded memory.
- **P28 done** (2026-12-10) and merged in #46: the drawing engine from bsketch's main 76bb516 (the
  presentation pen, bsketch's P30 audit fixes, the decode ceiling); a drawing past the format's limits is a failed
  save, a kept conflict copy, a refused import or opened read-only (`public/js/drawing.js`). After bsketch #58 merged, the
  copy's headers name main's merge commit 76bb516 (the engine files are identical to 00dba50).
- **Owner item:** add `if: github.ref == 'refs/heads/main'` to the deploy job in
  `.github/workflows/pages.yml`, then restrict the `github-pages` environment to `main`.

## Recently done (2026-12-01 → 12-02)
- S6 done: [P22](phases/P22-related-notes.md) related notes and suggested links (in the browser, no AI);
  [P23](phases/P23-quick-capture.md) quick capture to the inbox (Ctrl+Shift+Space, a button, share from Android).
- P02 closed: the device checks D1–D8 pass (Firefox, Safari's engine and an emulated iPhone with Playwright, the
  macOS app, the work computer's browser); what they found was fixed (text left in English, the desktop app's
  folder message). Catalan removed; the languages are English, Spanish, French, Portuguese (German, Italian, Chinese
  and Japanese planned).
- Ready to release: SUPPORT.md, `scripts/set-version.mjs`, RELEASING.md, both portable files attested by CI.
- A second brain (S6): what assistants can read (P20), the assistant's tools and prompts (P19), seeing and undoing
  its changes (P21).
- Company use (S5): any GitHub and any repository (P07), the portable file for GitHub (P17), company rules (P13), the security white paper, SBOM and accessibility report (P16).
- Access with a personal token only (ADR 0011); R-002 (older versions put back) mitigated.

## Next
1. Open the development → main PR with P28 (`/prepare-pr`); the owner merges. Owner: try the presentation pen in a
   drawing with a real stylus or phone (R-004).
2. Owner: apply the Pages deploy condition above and confirm the environment restriction.
3. Owner: merge the PR with P26 (PR #38, with P08–P14 and P16, is merged); try P26 with Claude on real notes, and its
   screens on a phone and in both themes.
4. Owner: try sharing to Snowlog from an Android phone with the app installed (P23).
5. Then S4 (P08–P12) and S5 (P13–P16), one at a time, or a 1.3.0 release with P22 and P23.

## Blocked / awaiting decision
- Owner's clean-up: delete the Cloudflare Worker `snowlog-auth` and the GitHub App `snowlog-serbenda`; dismiss
  Dependabot's glib alert as tolerable.

## Open risks
- None High. R-005 accepted (unsigned desktop apps); R-004 and R-009 mitigated (P02); R-007 mitigated (P20); R-003
  closed (ADR 0011); R-010 and R-011 mitigated (P27). Details in [RISKS.md](RISKS.md).

## How to run it
See [SETUP.md](SETUP.md). To run and verify: see its *Daily use* and *Verify* sections.
