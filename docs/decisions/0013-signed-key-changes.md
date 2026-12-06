# 0013 — Shared vaults: key changes signed by a member, in a chain every device checks

- **Status:** proposed
- **Date:** 2026-12-06

## Context
The 2026-12-05 audit found, and proved with a test, that anyone who can write to a shared vault's repository can
replace its data key (DEK) for every member ([P28](../phases/P28-signed-member-slots.md)):

1. A member slot (ADR 0012) is the DEK wrapped to the member's public key with a throwaway (ephemeral) key. Nothing in
   it says **who** made it, so anyone holding the public keys can make valid slots.
2. The public keys are in plaintext in `vault.json`; the epoch seal is made with the same slot key, so it can be
   forged too.
3. The attacker also writes the new index (encrypted under the new DEK), so the member list inside it is theirs.

Members' devices then accept the new `vault.json` (higher epoch) and encrypt new notes under the attacker's key. The
same holds for the agent server. Who can do it: a removed member who kept repository access (the attacker the removal
was meant to stop), a collaborator who isn't a member, GitHub, or a stolen token. Personal vaults are not affected
(their slots need the passphrase).

What a fix must hold up against (from the challenge of the plan):
- a **downgrade**: stripping signatures so the vault looks "not migrated yet";
- a **fork**: a removed member signing a change that skips their own removal, served to a device that was offline
  when the removal happened;
- **first use**: a member's new device, a device that cleared its storage, the portable files and the agent all start
  with nothing remembered;
- **recovery**: the creator's new keys after a forgotten passphrase.

## Options
| Option | Pros | Cons |
|---|---|---|
| **A. Signed changes.** Each member also has an ECDSA P-256 signing key. Every key change (epoch, DEK commitment, member set, each slot) is a signed record that names the previous one; devices keep a trust state and check the chain | Stops non-members outright; a removed member can't sign after their removal is in a device's chain; standard Web Crypto | New format pieces; trust state per device; the most code of the three |
| B. Authenticated slots: wrap each slot with static-static ECDH (sender's member key + recipient's key), so a recipient knows a member made it | No new key type | Says nothing about the member set, the epoch or the order of changes: a removed member can still make slots; forks and downgrades stay open |
| C. Accept the risk: shared vaults need repository write access limited to members (branch rules), documented | No code | The attack stays for anyone with write access (GitHub, stolen tokens, a forgotten collaborator); against the vault's promise ([ADR 0003](0003-end-to-end-encryption-on-github.md)) |

## Recommendation: A, with these rules

**What a change record holds** (`.snowlog/changes/<epoch>.json`, signed; `vault.json` keeps the slots):
`{ v: 1, vault: <vault id>, epoch, prev: <hash of the previous record>, members: { <memberId>: { sign, enc } },
removed: [<memberId>…], commit: <HKDF(DEK, "snowlog-commit") >, slots: { <memberId>: <hash of that member's slot> },
by: <memberId>, at }` and `sig` (ECDSA P-256, SHA-256) over it with domain separation
(`"snowlog-change-v1\n" + canonical JSON`). The DEK commitment lets a member check, after unwrapping, that the DEK in
their slot is the one the signer meant; the slot hashes stop a valid signature from carrying swapped slots.

**Where a signing key is first trusted:** a member's signing public key is accepted only from a change record signed
by an already trusted member, or, for the very first record, from the creator's own identity on the device that
creates or migrates the vault. Never from plaintext alone.

**Trust state per device:** `{ vaultId, protected: true, epoch, head: <hash of the last record>, members }`, kept
next to the other per-device data (browser storage; the agent's state folder; for the portable files, the browser's
storage of that file). Once `protected`, unsigned changes are refused for good.

**Checking:** a new `vault.json` is used only if the chain of records from the device's `head` to the new epoch is
complete, each record signed by a member trusted at that point and not removed in an earlier record, and the DEK in
the device's slot matches the record's commitment. A gap, a branch that drops a removal the device already holds, or
a bad signature is refused with a message.

**Migration:** the vault becomes protected as soon as its creator migrates (their first unlock with this version
writes record 1, signing every current member's key as they appear in the encrypted index, which only members could
write). Members who haven't migrated can read and write notes but can't rotate the key or change members until they
unlock once (which adds their signing key in a record signed by the creator or another migrated member).

**New devices and cleared storage:** each identity file (already encrypted by the member's passphrase, AAD
`identity:<id>`) carries a copy of the trust state as of the member's last change, so a member's new device starts from
it instead of trusting the repository. A device with neither (a new member's first device) trusts the chain from the
record that added them, after the fingerprint comparison joining already asks for.

**Recovery:** the recovery identity gets its own signing key (encrypted under the recovery code); after recovery it
signs the creator's new keys. That makes the recovery code able to change members: it already opens the vault, so the
power it adds is small, but it is written down.

**Residual risk, accepted:** a repository that serves only a forked history to a device that has never seen the real
one (a brand-new device of a member whose identity file was also replaced) can't be told apart from the truth; it is
detected when that device later sees the real chain.

## Challenge
<!-- Filled in after the independent second opinion, before the owner decides. -->

## Decision
<!-- The owner's. -->

## Consequences
- **Gained:** nobody outside the members can make members use a key of their choosing; a removed member can't either,
  once a device has seen the removal.
- **Costs:** signing keys and change records (new optional format pieces: [FORMAT.md](../FORMAT.md) promise kept), a
  trust state per device, checks in the app, the portable files and the agent; tests for each attack (forged slot,
  forged member list, stripped signatures, a removed member's fork, swapped slot under a valid signature, recovery, a
  new device, migration, the agent). Roughly P14's size again.
- **Ruled out:** a server that vouches for keys; trusting the plaintext member list or epoch.
