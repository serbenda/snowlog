# 0013 — Shared vaults: every key change authenticated with the key before it, in a chain every device checks

- **Status:** proposed (challenged once and rewritten; waiting for the owner and a second review by another model)
- **Date:** 2026-12-06

## Context
The 2026-12-05 audit found, and proved with a test, that anyone who can write to a shared vault's repository can
replace its data key (DEK) for every member ([P28](../phases/P28-signed-member-slots.md)):

1. A member slot (ADR 0012) is the DEK wrapped to the member's public key with a throwaway (ephemeral) key. Nothing in
   it says who made it, so anyone holding the public keys can make valid slots.
2. The public keys are in plaintext in `vault.json`, and the epoch seal is made with the same slot key, so it can be
   forged too.
3. The attacker also writes the new index (encrypted under the new DEK), so the member list inside it is theirs.

Members' devices then accept the new `vault.json` (higher epoch) and encrypt new notes under the attacker's key; so
does the agent server. Who can do it: a collaborator who isn't a member, GitHub, a stolen token, or a removed member
who kept repository access. Personal vaults are not affected (their slots need the passphrase).

One fact simplifies everything: **shared vaults are not in any release yet** (P14 merged after v1.2.0). No existing
vault has to keep working, so there is no migration window to defend.

## Options
| Option | Pros | Cons |
|---|---|---|
| A. ECDSA signing keys per member; every key change signed by a member; per-device trust state | Proves which member made a change | New key type to hand out and first-trust; a self-signed first record anyone can write first; migration and new devices reopen the hole; the proof of "who" adds nothing among equal members (ADR 0012) |
| **D. A chain authenticated with the previous key.** Every key change is a record authenticated with a MAC keyed by the DEK it replaces; devices check the chain from the key they already trust | Only someone who holds the current DEK can make the next key: non-members never can; no new key type, no first-trust step; the recovery code is already a member slot; new devices check the chain backwards with the old keys the index keeps | A removed member can fork the one change that removes them (as in A, see below); a MAC doesn't say which member made a change (the interface records it in the encrypted index) |
| C. Accept the risk: write access to the repository limited to members, documented | No code | The attack stays for anyone with write access (GitHub, stolen tokens, a forgotten collaborator) |

## Recommendation: D, with these rules

**The record.** Each key change writes `.snowlog/changes/<hash>.json`, named by the hash of its payload:
`payload = base64(JSON { v: 1, vault: <vault id>, epoch, prev: <hash of the previous payload>, commit:
HKDF(DEK_new, "snowlog-commit"), slots: { <memberId>: SHA-256(slot ciphertext) }, members: [<memberId>…],
removed: [<memberId>…] })` and `mac = HMAC-SHA-256(HKDF(DEK_old, "snowlog-change"), payload bytes)`. The MAC covers
the exact stored bytes; the payload is parsed only after it checks. `prev` hashes the payload only.

**Checking.** A device holds the DEK it trusts and its epoch. A new `vault.json` is used only if there is a chain of
records from that epoch to the new one, each with a valid MAC under the DEK before it (the device unwraps each next
DEK from its own slot, checks it against `commit`, and checks its slot's hash), and the last record names the slots in
the new `vault.json`. Anything else — no record, a gap, a bad MAC, a slot that isn't the one recorded — is refused with
a message, and the device keeps the key it trusts.

**New devices and cleared storage.** A device with nothing stored opens the newest `vault.json` and checks the chain
backwards: the index (under the current DEK) carries the keyring of every earlier DEK, so each record's MAC can be
checked down to the vault's first key. An attacker without those keys can't build that history. The vault's first
record is made by its creator when sharing, with the DEK they already had.

**No migration.** From this version on, a shared vault whose `vault.json` has no valid chain is refused. Shared vaults
made by development builds are re-shared by their creator. `vault.json` of a shared vault gets a field older apps
don't accept, as `lockedKeys` already does, so an older app can't open or rotate one.

**Writing.** A change is added only if its `prev` is the current head (the commit fails and is retried from the new
head otherwise), so two concurrent changes never both land. The agent follows the same rules and keeps its trusted
epoch in its records (P27).

**What it does not stop, written down.** A removed member knows the DEK they were removed from, so they can make a
competing change at that one step and serve it to a device that hasn't yet seen the real removal. Signatures (option
A) don't stop it either. It is detected afterwards: a device that sees two records for the same epoch shows "two
different key changes were made at the same time" and keeps its key. Removing someone's GitHub access stays a
required step, not a reminder.

## Challenge
First proposal: option A (ECDSA signing keys per member, a per-device trust state, migration of existing shared
vaults). An independent reviewer (cryptography and protocol lens, given only the proposal) recommended rethinking it:

| Objection | Agent's view | Changed |
|---|---|---|
| Migration signs whatever key and members the device sees, so a swap made before migration becomes trusted; anyone can write the self-signed first record first (High) | Agree | Migration removed: shared vaults aren't released |
| "Protected" is a per-device flag: older apps, fresh devices and stripped signatures still accept unsigned changes (High) | Agree | Shared vaults without a valid chain are refused; older apps are kept out by the format |
| The trust state copied into the identity file can be rolled back from git history and goes stale (High) | Agree | Dropped: new devices check the chain backwards with the old keys instead |
| A doesn't stop a removed member's fork at the removal step, though it claimed to (Medium) | Agree | Written down as detected afterwards; removing GitHub access is required |
| A MAC keyed by the previous DEK gives the same protection without signing keys (High) | Agree | Now the recommendation (D) |
| Canonical JSON, malleable signatures, concurrent writes, no way out of a refusal (Medium) | Agree | MAC over the stored bytes, records named by hash, `prev` must be the head; the way out is the creator re-sharing |

Still to do before the owner decides: a second review of D by another model (Codex), with the same brief.

## Decision
<!-- The owner's. -->

## Consequences
- **Gained:** nobody outside the members can make members use a key of their choosing; a device that has seen a
  removal can't be taken back past it; no new key type to manage.
- **Costs:** change records and their checks in the app, the portable files and the agent; tests for each attack
  (the audit's forged slot, a forged member list, a record with a bad MAC, a gap, a swapped slot, two changes at one
  epoch, a new device checking backwards, an older app kept out). Smaller than option A.
- **Ruled out:** a server that vouches for keys; trusting the plaintext member list or epoch; per-member signing keys
  (until roles between members exist).
