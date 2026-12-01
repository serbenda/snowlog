# P21 — See and undo what an assistant changed

- **Stage:** S6
- **Status:** ✅ done
- **Issue:** —
- **Dates:** 2026-12-01 → 2026-12-01
- **Owner approvals:** 2026-12-01 "Sí, sigue con P21"

## Goal
The owner can trust an assistant with the vault because every change it makes is visible and can be undone from the
app.

## Scope
**In:**
- The agent server's commits are marked `Snowlog (assistant): …` (`Vault` option `author`).
- `Vault.assistantChanges()` (commits, changed files, the index before and after) and `undoAssistantChange()`
  (texts back, moves back, created notes deleted; asks when a note changed since).
- `GitHubRepo.commits()` / `commitFiles()` and the same in `GitDirRepo`.
- ⋯ / palette → Changes by assistants…, in five languages.

**Out:**
- Undoing changes older than the last 100 commits; a diff view per change (the version history shows it).

## Acceptance criteria
- [x] Assistant commits are marked; the app's aren't (test).
- [x] Edits, a created note and a move are listed and undone; a later edit is protected unless the owner insists (tests).
- [x] The list and undo work in the app (e2e).
- [x] `npm test` and `npm run test:e2e` pass.

## Security impact
- Commit messages still say only the kind of change. Undo uses the owner's key on the device; nothing new is stored.
  A crafted commit message can at most make a commit appear in the list; undoing it is the owner's choice and
  reversible from the history.

---

## Result
- **What was done:** as in *In*.
- **How it was tested:** agent tests (marked messages; edits, a new note, a move listed and undone; a later edit
  protected) and the e2e flow "changes by assistants".
- **Lessons learned:** undoing per note (text, place, creation) is safer than reverting whole commits.
- **PR:** #24.
