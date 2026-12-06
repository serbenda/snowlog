# P27 — After the audit, security now: key epochs, the agent, attachments

- **Stage:** S7
- **Status:** ⏳ in progress
- **Issue:** —
- **Dates:** 2026-12-06 → —
- **Owner approvals:** 2026-12-06 "Arréglalo" (fix what the audit of 2026-12-05 found); 2026-12-06 plan approved ("Empieza ya, Codex revisa después")

## Goal
The verified security findings of the 2026-12-05 audit that don't need a new design are fixed. The shared-vault key
swap is [P28](P28-signed-member-slots.md); robustness and interface fixes are [P29](P29-audit-robustness.md).

## Scope
**In:**
- **C2** The next key epoch comes only from authenticated values (the opened slot's sealed epoch and this device's
  highest epoch), never from the plaintext field; `wrapSlot` and `memberSlot` refuse an epoch over the limit; the
  plaintext epoch is never stored as "highest seen" (`crypto.js:119-123`, `:213`, `:250`; `members.js:196`;
  `app.js:3785-3789`). Two devices rotating at once are reported as a conflict, not as a rollback.
- **C3** The agent keeps the highest epoch and index sequence it has seen, outside the clone and outside any folder the
  A1 setup lets the assistant write; it refuses anything lower, and warns (does not silently start over) when the
  state is missing for a clone it has opened before (`agent/session.js:56-63`).
- **A1** `docs/AGENT_ACCESS.md` and R-007: the sharing settings don't stop an assistant that can run commands; the
  recommended setup starts the server with `node --disable-sigusr1` from a copy the assistant can't write, and keeps
  the agent's state there.
- **A2** The assistant guide is found only at its exact path; the agent's write tools refuse to change it; the app
  says when it changed (`agent/ops.js:542-547`, `resolveTarget`, `mcp.js:27-29`).
- **A3** `set_property`, `move_note` and `archive_note` marked `destructiveHint: true` (`mcp.js:133`, `:151`, `:157`).
- **W1** An attachment's type is worked out again from its extension on every read, against the allowlist; attachments
  open with `noopener` (`app.js:4352-4355`).

**Out:**
- C1, the shared-vault key swap: [P28](P28-signed-member-slots.md) (after this phase: it builds on C2).
- W2, W3, Q8, Q6, D1 and the engine copy: [P29](P29-audit-robustness.md).
- C4, C5, C7 and the metadata items (Low): noted in RISKS for a later phase.

## Acceptance criteria
- [ ] A `vault.json` with `epoch: 1000000000`: rotation, passphrase change and recovery all keep working (test that
  fails today); two concurrent rotations end in a conflict message, not a lockout (test).
- [ ] The agent refuses a `vault.json` or index older than one it has seen; a missing state file for a known clone
  warns (tests).
- [ ] A note named `Assistant` outside the root is not the guide; `write_note`/`edit_section` on the guide are refused.
- [ ] The three tools report `destructiveHint: true`.
- [ ] An index entry claiming `text/html` for a `.pdf` opens as a PDF, or not at all; the tab has no opener.
- [ ] Every existing vault test (`vault-compat`, `shared`) passes; `npm test`, `npm run test:e2e` and both portable
  builds pass.

## Plan
1. Tests first for each item (they fail on today's code).
2. `crypto.js`, `members.js`, `app.js`: authenticated epochs and the conflict case.
3. `agent/`: state file and its location, guide by path, tool hints; `docs/AGENT_ACCESS.md`.
4. `vault.js`/`app.js`: attachment types and `noopener`.
5. THREAT_MODEL, RISKS (R-007; new entries for C4, C5, C7), WORKLOG.

## Security impact
- Touches the threat model's rows on key slots, rollback, assistants and attachments: each gets stricter. The agent's
  state file holds two numbers per vault, no secrets. No network, no dependency, CSP unchanged.

## Risks and open questions
- A vault that already has an out-of-range epoch (none known) must still open: covered by a test.
- Challenge on the first draft changed: split into P27 (security) and P29 (robustness); the agent's state outside
  anything the assistant can write, with a warning when it is missing; the concurrent-rotation case.
- An independent review of the plan and of the patch by another model (Codex) is pending: the owner runs it.
