# P27 — After the audit: assistants, key epochs, damaged index and attachments

- **Stage:** S7
- **Status:** ⬜ planned
- **Issue:** —
- **Dates:** 2026-12-06 → —
- **Owner approvals:** 2026-12-06 "Arréglalo" (fix what the audit of 2026-12-05 found)

## Goal
The verified findings of the 2026-12-05 audit are fixed, except the shared-vault key swap, which needs a design of its
own ([P28](P28-signed-member-slots.md)).

## Scope
**In:**
- **C2** The next key epoch comes only from authenticated values (the opened slot's sealed epoch and this device's
  highest epoch), never from the plaintext field; `wrapSlot` and `memberSlot` refuse an epoch over the limit; an
  out-of-range plaintext epoch is ignored (`crypto.js:119-123`, `:213`, `:250`; `members.js:196`; `app.js:3785-3789`).
- **C3** The agent keeps the highest epoch and index sequence it has seen in a small state file next to the clone and
  refuses anything lower (`agent/session.js:56-63`).
- **A2** The assistant guide is found only at its exact path, the agent's write tools refuse to change it, and the app
  says when it changed (`agent/ops.js:542-547`, `resolveTarget`, `mcp.js:27-29`).
- **A3** `set_property`, `move_note` and `archive_note` marked `destructiveHint: true` (`mcp.js:133`, `:151`, `:157`).
- **A1** `docs/AGENT_ACCESS.md` and R-007: the sharing settings don't stop an assistant that can run commands; the
  recommended setup starts the server with `node --disable-sigusr1` from a copy the assistant can't write.
- **W1** An attachment's type is worked out again from its extension on every read, against the allowlist; attachments
  open with `noopener` (`app.js:4352-4355`).
- **W2/W3** Bounded patterns and a line-length cap in `markdown.js` and the editor highlighter; a nesting limit for
  quotes; a failed render shows the note as escaped text instead of breaking the view.
- **Q8** A damaged index is told apart from a wrong key, and the app offers the previous index from the git history
  or the local cache (`vault.js:153-158`).
- **Q6** The drawing editor is translated (`t: tr`, the editor's strings in every language), with a test that every
  `tr('…')` literal has a key and an e2e that opens a drawing.
- **D1** A test for a drawing whose file can't be read: it must never be saved over (`app.js:4154-4167`); fix it if the
  test fails.
- The engine copied again from sketch after its P30 (`scripts/update-sketch.mjs`, refusing a dirty tree).

**Out:**
- C1, the shared-vault key swap: [P28](P28-signed-member-slots.md).
- C4, C5, C7 and the metadata items (Low): noted in RISKS for a later phase.
- Splitting `app.js`, the performance test, an update check.

## Acceptance criteria
- [ ] A `vault.json` with `epoch: 1000000000`: rotation, passphrase change and recovery all keep working (test that
  fails today).
- [ ] The agent refuses a `vault.json` or index older than one it has seen (test).
- [ ] A note named `Assistant` outside the root is not the guide; `write_note`/`edit_section` on the guide are refused.
- [ ] An index entry claiming `text/html` for a `.pdf` opens as a PDF, or not at all; the tab has no opener.
- [ ] `'[['×50000` and `'>'×5000` render in under 200 ms and don't throw.
- [ ] A corrupted index shows "damaged" (not "key changed") and the previous index can be restored.
- [ ] The drawing editor shows no English in Spanish; the new i18n test and the drawing e2e pass.
- [ ] Every existing vault test (`vault-compat`) passes; `npm test`, `npm run test:e2e` and both portable builds pass.

## Plan
1. Tests first for each item (they fail on today's code).
2. `crypto.js`, `members.js`, `app.js`: authenticated epochs. `agent/`: state file, guide by path, tool hints.
3. `vault.js`, `app.js`: attachment types, damaged index and recovery. `markdown.js`, `editor.js`: bounded patterns.
4. Drawing editor translations; the drawing test; engine copy from sketch.
5. THREAT_MODEL, RISKS (R-007, new entries for C4, C5, C7), AGENT_ACCESS, WORKLOG.

## Security impact
- Touches the threat model's rows on key slots, rollback, assistants and attachments: each gets stricter. The new
  agent state file holds two numbers, no secrets. No network, no dependency, CSP unchanged.

## Risks and open questions
- A vault that already has an out-of-range epoch (none known) must still open: covered by a test.
- An independent review of the plan and of the patch by another model (Codex) is pending: the owner runs it.
