# P14 — Shared vaults

- **Stage:** S5
- **Status:** ⏳ design accepted 2026-12-05 ([ADR 0012](../decisions/0012-shared-vaults.md)); code next
- **Issue:** —
- **Dates:** 2026-12-04 →
- **Owner approvals:** 2026-12-02 "empieza con S4, S5" (the ROADMAP asks for the design to be reviewed before code);
  2026-12-05 "Yes, option C"; one approver; recovery code for the creator only

## Goal
Colleagues share one encrypted vault in their organization's repository, each with their own passphrase; removing
someone cuts them off from what is written next.

## Scope
**In:** key pairs per member, joining by request and fingerprint, removing with key
rotation, the members list, format and threat model updates, vault fixtures, unit and e2e tests.

**Out:** sharing single notes or folders; roles enforced by Snowlog (GitHub's permissions decide who writes); any
server.

## Acceptance criteria (proposed)
- [ ] Two members, each with their own passphrase, read and write the same vault; a third joins after a fingerprint
  check; one is removed and can no longer read anything written afterwards.
- [ ] A changed `vault.json` (an extra member slot, a lower epoch, a request with a swapped key) is refused or
  ignored, never trusted.
- [ ] Every earlier vault fixture still opens; a vault made with members opens for its creator.

## Security impact
New keys and a new way in: THREAT_MODEL gets rows for a malicious request, a removed member, a tampered member list
and an older app rewriting `vault.json`. See the ADR's limits.
