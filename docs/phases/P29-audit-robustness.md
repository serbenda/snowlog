# P29 — After the audit, robustness: Markdown limits, damaged index, drawings

- **Stage:** S7
- **Status:** ⏳ in progress
- **Issue:** —
- **Dates:** 2026-12-06 → —
- **Owner approvals:** 2026-12-06 "Arréglalo" (fix what the audit of 2026-12-05 found); 2026-12-06 plan approved ("Empieza ya, Codex revisa después")

## Goal
A crafted note can't freeze or break the reading view, a damaged index can be recovered without losing newer notes,
and the drawing editor is translated and can't overwrite a drawing it failed to read.

## Scope
**In:**
- **W2** Bounded patterns and a line-length cap in `markdown.js` (`:63`, `:68`, `:155`) and the editor highlighter
  (`editor.js:193-194`); highlighting skipped on very long notes.
- **W3** A nesting limit for quotes in `markdown.js` (`:220`); a failed render shows the note as escaped text instead
  of breaking the view (`app.js:2063`).
- **Q8** A damaged index is told apart from a wrong key: the current key is tried on the keyring and on one note first.
  Recovery offers the local cache's index or the newest version in git history that opens, always merges in the
  note files that exist now (`n/*.enc`), never drops them, and shows what would change before confirming
  (`vault.js:153-158`).
- **Q6** The drawing editor is translated (`t: tr`, the editor's strings in every language), with a test that every
  `tr('…')` literal has a key and an e2e that opens a drawing (`app.js:4163-4169`).
- **D1** A drawing whose file can't be read or parsed opens read-only and is never saved over (`app.js:4154-4167`),
  using the engine's read-only state from bsketch P30.
- The engine copied again from bsketch after its P30 (`scripts/update-sketch.mjs`, refusing a dirty tree and labelling
  the copy with the commit it really came from), after P30's engine criteria pass.

**Out:**
- Splitting `app.js`, the performance test, an update check.

## Acceptance criteria
- [ ] `'[['×50000`, `'[a]('×25000` and `'>'×5000` render within a generous budget (a step count, not a tight time) and
  don't throw.
- [ ] A corrupted index shows "damaged" (not "key changed"); after restoring, notes created after that index are still
  listed (test that corrupts an index after new notes were added).
- [ ] The drawing editor shows no English in Spanish; the new i18n test and the drawing e2e pass.
- [ ] A drawing file that fails to decrypt or parse is byte-identical after opening and editing attempts (test).
- [ ] The merge, embed preview and search of drawings still work with the new engine (existing tests + P30's engine
  criteria).
- [ ] `npm test`, `npm run test:e2e` and both portable builds pass.

## Plan
1. Tests first for each item.
2. `markdown.js`, `editor.js`: limits. `vault.js`, `app.js`: index recovery. `app.js`: translations, read-only drawings.
3. Engine copy from bsketch; `update-sketch.mjs` hardening.
4. THREAT_MODEL (Markdown limits), WORKLOG.

## Security impact
- Inputs: note text and drawings. Limits get stricter; index recovery only uses files the current key opens and never
  drops notes. No network, no dependency, CSP unchanged.

## Risks and open questions
- Depends on bsketch P30 for the engine's read-only state.
- The project instructions name the engine's source both `sketch` and `bsketch`; the repository is `serbenda/bsketch`.
  The owner fixes the instructions (owner-only file).
