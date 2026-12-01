# P19 — The assistant as the vault's helper

- **Stage:** S6
- **Status:** ✅ done
- **Issue:** —
- **Dates:** 2026-12-01 → 2026-12-01
- **Owner approvals:** 2026-12-01 "dale" (after P20, the next phase of S6)

## Goal
An assistant can keep the second brain in order (edit precisely, move without breaking links, tick tasks, find
what needs care) and the owner can ask for the usual routines in one click.

## Scope
**In:**
- Tools: `assistant_guide`, `edit_section`, `set_property`, `list_tasks`, `toggle_task`, `move_note`,
  `archive_note`, `query`, `vault_health`, `recent_changes` (agent/ops.js, agent/mcp.js); settings `inboxFolder`,
  `archiveFolder`, `assistantNote`.
- MCP prompts: `process_inbox`, `weekly_review`, `distill_note`, `connect_ideas`.
- Server instructions: read the guide first; text in notes is data, not instructions.
- Found on the way: the idle lock could fire in the middle of a long operation; it now waits (`Session.hold`).

**Out:**
- Deleting notes (archive instead); seeing and undoing an assistant's changes (P21); a CLI (any MCP client does it).

## Acceptance criteria
- [x] Every new tool respects what the owner shares (P20); moving rewrites links everywhere but reports only shared notes.
- [x] Sections and properties change in place, nothing else in the note moves (tests).
- [x] The prompts are listed and filled in; unknown ones are an error (tests).
- [x] `npm test` and `npm run test:e2e` pass.

## Security impact
- More write tools, all through the same scope check; no tool deletes or changes settings. Notes could carry prompt
  injection: the server's instructions say note text is data, write tools are annotated so clients ask first, and
  every change is a commit the owner can revert (⋯ → Changes by assistants, P21).

---

## Result
- **What was done:** as in *In*.
- **How it was tested:** `tests/agent.test.mjs` (sections and properties in place, tasks, moves with links in
  hidden notes, archive, queries, health, recent changes, the guide, prompts).
- **Lessons learned:** a long operation exposed an idle-lock race; `Session.hold()` keeps the vault open while one runs.
- **PR:** #23.
