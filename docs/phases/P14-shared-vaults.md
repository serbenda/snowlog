# P14 — Shared vaults

- **Stage:** S5
- **Status:** ✅ done 2026-12-05 ([ADR 0012](../decisions/0012-shared-vaults.md))
- **Issue:** —
- **Dates:** 2026-12-04 → 2026-12-05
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

## Acceptance criteria
- [x] Two members, each with their own passphrase, read and write the same vault; another joins after a fingerprint
  check; one is removed and can no longer read anything written afterwards (`shared.test.mjs`, e2e "shared vault").
- [x] A changed `vault.json` (an extra member slot, a lower epoch, a request with a swapped key) is refused or
  ignored, never trusted (`shared.test.mjs`; the epoch check is the one every vault has).
- [x] Every earlier vault fixture still opens (`vault-compat.test.mjs`); a vault made with members opens for its
  creator, on a new device and with the recovery code (`shared.test.mjs`).

## Security impact
New keys and a new way in: THREAT_MODEL gets rows for a malicious request, a removed member, a tampered member list
and an older app rewriting `vault.json`. See the ADR's limits.

## What was built
- `public/js/members.js`: identities (P-256 key pairs wrapped by a passphrase), member slots (ECDH + HKDF +
  AES-GCM with a seal), fingerprints, checks of requests and identities, the locked legacy slots.
- `public/js/shared.js`: share, ask to join, list and accept or refuse requests, list members, rotate (and remove),
  change a member's passphrase, renew the creator's recovery code, recover as the creator.
- `public/js/vault.js`: `rotateWith()` (the rotation with the new key made by the caller). `github.js` and
  `agent/gitdir.js`: `list()` of a folder; `whoami()` for the login a request carries.
- `app.js`: ⋯ → Shared vault (members, requests with their code, let in, refuse, remove, share), the join and
  waiting screens, opening as a member, the creator's recovery, and passphrase, recovery code and key changes for a
  shared vault. Backups of a shared vault carry the identities. The agent server opens a shared vault too.
- Decisions taken while building it are in the ADR's implementation notes.

## Tests
`tests/shared.test.mjs` (14), e2e "shared vault: share, a colleague asks to join…" in Chrome; `npm test` 249,
e2e 24, Semgrep clean.
