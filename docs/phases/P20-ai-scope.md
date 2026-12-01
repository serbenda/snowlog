# P20 — What assistants can read

- **Stage:** S6
- **Status:** ✅ done
- **Issue:** —
- **Dates:** 2026-12-01 → 2026-12-01
- **Owner approvals:** 2026-12-01 "vale, pero quiero partes que pueda leer y parte que elija yo no leer" (Snowlog as a second brain with AI)

## Goal
The owner decides which notes an AI assistant can read and write; the rest doesn't exist for it.

## Scope
**In:**
- `public/js/aiscope.js`: the scope (`all` but some folders, `only` some folders, `none`) and `ai: false` in a note.
- `agent/ops.js`: every tool works only on shared notes; notes in hidden folders aren't decrypted; writes outside are refused.
- Settings → Assistants (AI) in the app, in five languages.
- Found on the way: locking right after saving the settings could show the old ones until the next reload (the lock
  didn't wait for that write); `Vault.settle()` now lets the lock wait for every write in flight.

**Out:**
- Marking a note "hidden from assistants" from its menu (the property does it); the assistant's new tools (P19).

## Acceptance criteria
- [x] With each mode, hidden notes are not listed, read, searched, counted as tags, shown as backlinks or link targets, used as templates or written (tests).
- [x] The status never names hidden folders; no tool changes the setting.
- [x] The setting is saved, survives locking and keeps the bookmarks (e2e).
- [x] `npm test` and `npm run test:e2e` pass.

## Security impact
- Reduces R-007: the MCP client sees only what is shared. The control lives in the agent server, which holds the
  key; the assistant only gets its answers. A note's own `ai: false` hides it even inside a shared folder.

---

## Result
- **What was done:** as in *In*.
- **How it was tested:** `tests/aiscope.test.mjs`, the agent test over the three modes and `ai: false`, the e2e
  flow for the setting.
- **Lessons learned:** the lock didn't wait for a settings write in flight; `Vault.settle()` fixed it for every write.
- **PR:** #23.
