# P28 — Shared vaults: signed key slots, so nobody can swap the key

- **Stage:** S7
- **Status:** ⬜ planned (design first, like P14)
- **Issue:** —
- **Dates:** 2026-12-06 → —
- **Owner approvals:** 2026-12-06 "Arréglalo" (fix the audit findings); the design (ADR 0013) needs its own approval
  before code

## Goal
In a shared vault, a new data key is accepted only if a current member signed it. Someone who can write to the
repository but isn't a member (a removed member, a collaborator, GitHub, a stolen token) can no longer make members
encrypt under a key of their choosing.

## The problem (audit 2026-12-05, verified with a proof)
A member slot is an ECIES wrap with a throwaway key; nothing authenticates who made it. Members' public keys are in
plaintext in `vault.json`, so anyone with write access can wrap their own key to every member at a higher epoch and
upload an index that lists them as trusted. Devices accept it (`members.js:168-200`, `app.js:802`, `:848-869`); new
notes are encrypted under the attacker's key. The threat model covers adding a key without the data key, not
replacing it.

## Scope
**In:**
- ADR 0013, challenged before the owner sees it. The proposal to challenge:
  - Each identity gets an ECDSA P-256 signing key next to its ECDH key (both in the identity file, encrypted as today).
  - Every member slot and every key change (`epoch`, key fingerprint, member list) is signed by a member's signing key.
  - Each device keeps its own list of trusted member fingerprints: first use when it joins, then changed only by a
    signed add or remove from a member already on the list.
  - A slot, key change or member list without a valid signature from a trusted member is refused, with a clear message.
- Migration: existing shared vaults get signing keys the next time each member unlocks; until every member has one,
  the vault keeps working and shows "not yet protected".
- Tests: the forged-slot proof from the audit becomes a test that must fail to forge; old vaults open.

**Out:**
- Personal vaults (not affected). Hiding who is a member. Revoking a member's old copies (impossible by design).

## Acceptance criteria
- [ ] ADR 0013 accepted by the owner after the challenge.
- [ ] The audit's forged slot is refused; a member's legitimate rotation and add/remove still work.
- [ ] A vault shared before P28 opens and migrates; `vault-compat` and `shared` tests pass.
- [ ] THREAT_MODEL gains the "replace the key" row with its control.

## Plan
1. Draft ADR 0013 and challenge it; owner approves.
2. Tests first (forged slot, forged member list, migration).
3. `crypto.js`/`members.js`/`shared.js`/`app.js`: signing keys, signed slots and changes, the device's trust list.
4. Security review of the change, THREAT_MODEL, RISKS, WORKLOG.

## Security impact
- Changes the shared vault's key management: the most sensitive code in the project. Reviewed by the security
  reviewer and, ideally, by another model (Codex) before merge.

## Risks and open questions
- First use: a device that joins while an attacker already controls the member list trusts the wrong list. Mitigation
  to decide in the ADR (compare fingerprints out of band, as joining already asks).
- Until P28 ships: tell members of a shared vault to keep repository write access to members only.
