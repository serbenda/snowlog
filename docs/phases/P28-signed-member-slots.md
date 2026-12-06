# P28 — Shared vaults: signed key changes, so nobody can swap the key

- **Stage:** S7
- **Status:** ⬜ planned (design first, like P14)
- **Issue:** —
- **Dates:** 2026-12-06 → —
- **Owner approvals:** 2026-12-06 "Arréglalo" (fix the audit findings); the design (ADR 0013) needs its own approval
  before code

## Goal
In a shared vault, a new data key, member slot or member change is accepted only if a current member signed it, in an
unbroken chain from what this device last saw. Someone who can write to the repository but isn't a member (a removed
member, a collaborator, GitHub, a stolen token) can no longer make members encrypt under a key of their choosing.

## The problem (audit 2026-12-05, verified with a proof)
A member slot is an ECIES wrap with a throwaway key; nothing authenticates who made it. Members' public keys are in
plaintext in `vault.json`, so anyone with write access can wrap their own key to every member at a higher epoch and
upload an index that lists them as trusted. Devices accept it (`members.js:168-200`, `app.js:802`, `:848-869`), and so
does the agent (`agent/session.js:56-58`); new notes are encrypted under the attacker's key.

## Scope
**Design:** [ADR 0013](../decisions/0013-signed-key-changes.md), rewritten after its challenge: every key change is
authenticated with the key it replaces (a MAC chain, option D) instead of per-member signing keys, and shared vaults
without a valid chain are refused (they were never released, so there is no migration). The list below was the
first draft's checklist; the ADR says how each point is met or why it was dropped.

**In:** ADR 0013, challenged before the owner sees it, that settles each of these (the challenge of this plan found
that without them the fix stays optional for an attacker):
1. **What is signed:** domain separation and the vault id; the epoch; the hash of the previous change; the full member
   set; per slot the member id, the recipient's public key and the hash of the slot's ciphertext; a key commitment
   derived from the DEK with HKDF (not the DEK's hash). A swapped slot ciphertext under a valid signature is refused.
2. **Where a signing key is first trusted:** only from an index that opens with the DEK the device already trusts, at
   the current epoch; never from a new epoch or from plaintext.
3. **No downgrade:** each device keeps a "protected" flag per vault; once set, unsigned changes are refused for good.
   The vault switches to protected as soon as its creator migrates; members who haven't migrated can still read and
   write notes but can't rotate the key or change members until they do.
4. **A chain, not the latest file:** each signed change includes the hash of the previous one; a device checks the
   chain from the last change it saw, so a removed member can't fork the history past an offline device. A full fork
   served only by GitHub is detected afterwards, not prevented: written down as residual risk.
5. **Recovery and new devices:** the recovery identity gets its own signing key, encrypted under the recovery code, to
   sign the creator's new keys; each identity file carries the member's trusted-key list (it is already protected by
   the passphrase), so a member's new device inherits it instead of trusting the repository.
6. **The agent:** the same checks, with its trust state kept where the assistant can't write (P27's location).

Then: tests first (the audit's forged slot, a forged member list, a stripped-signature downgrade, a removed member's
fork against an offline device, a swapped slot ciphertext, recovery, a new device, migration, the agent), the code in
`crypto.js`, `members.js`, `shared.js`, `app.js` and `agent/`, and THREAT_MODEL's new "replace the key" row.

**Out:**
- Personal vaults (not affected). Hiding who is a member. Revoking a member's old copies (impossible by design).

## Acceptance criteria
- [ ] ADR 0013 accepted by the owner after the challenge.
- [ ] Each attack in the test list above is refused, in the app and in the agent.
- [ ] A member's legitimate rotation, add and remove still work; two concurrent legitimate changes are reported.
- [ ] A vault shared before P28 opens and migrates; `vault-compat` and `shared` tests pass.
- [ ] THREAT_MODEL gains the "replace the key" row with its controls and the residual fork risk.

## Plan
1. Draft ADR 0013 and challenge it (ideally also by another model, Codex); the owner approves.
2. Tests first, then the code, then a security review of the change.

## Security impact
- Changes the shared vault's key management: the most sensitive code in the project. Reviewed by the security
  reviewer and, ideally, by Codex before merge.

## Risks and open questions
- Until P28 ships: members of a shared vault should keep write access to the notes repository to members only (and,
  where possible, a branch rule), because write access is what the attack needs.
- The recovery code gains signing authority: it becomes a single point of compromise for the creator. To weigh in
  the ADR.
- Where the trust list and the "protected" flag live in the portable builds, and what happens when a browser clears
  them: to settle in the ADR.
