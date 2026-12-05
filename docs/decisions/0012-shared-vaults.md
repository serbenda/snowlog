# 0012 — Shared vaults: one key pair per colleague, the data key wrapped for each

- **Status:** accepted (2026-12-05, by the owner: option C, one approver, recovery code for the creator only)
- **Date:** 2026-12-04

## Context
P14: colleagues share one vault, each with their own passphrase, and removing someone must cut them off from what
is written afterwards. Today a vault has one data key (DEK) wrapped twice in `vault.json`: by the passphrase and by
the recovery code ([FORMAT.md](../FORMAT.md)). Three facts shape the design:

1. **Removing someone needs a new DEK** (they had the old one), and the new DEK must reach every remaining colleague
   **without knowing their passphrases**.
2. **GitHub decides who can read and write the repository.** Fine-grained tokens only reach repositories owned by
   the token's own account or by an organization: a colleague can't use one on another person's personal
   repository. So a shared vault lives in an **organization's** repository (any company GitHub has one).
3. Anyone with write access to the repository can change any file, `vault.json` included. Snowlog can't stop that;
   it must notice it and never trust a key nobody vouched for.

## Options
| Option | Pros | Cons |
|---|---|---|
| A. One shared passphrase | Nothing new in the format | Removing someone means a new passphrase for everyone; no one is accountable on their own; passphrases get passed around |
| B. An invitation code per colleague (a slot like the recovery code; they then set their own passphrase) | Reuses today's slots | Rotation is impossible: a new DEK can't be wrapped for colleagues whose passphrase-derived key nobody else has |
| **C. A key pair per colleague** (ECDH P-256, Web Crypto); the private key wrapped by their own passphrase; the DEK wrapped to each colleague's public key | Rotation wraps the new DEK for every remaining public key, no passphrases needed; joining sends no secret | New format pieces; a fingerprint must be compared once when someone joins |

## Decision
Option C.

### Format (only optional fields, so version 1 stays readable: [the promise](../FORMAT.md#the-compatibility-promise))
- `vault.json` → `members`: `{ "<memberId>": { "pub": <public key, JWK>, "wrapped": <DEK wrapped to pub>,
  "seal": <epoch, same key>, "added": <date> } }`. `<memberId>` is random; **names are not here** (they are in the
  encrypted index, below), so the repository still says nothing about who is in it.
- Each colleague's **identity** (their private key wrapped by a key derived from their passphrase, PBKDF2 as today)
  is kept on their devices and in `.snowlog/id/<memberId>.json` in the repository, so a new device only needs the
  passphrase.
- Wrapping to a public key: ECDH P-256 with a fresh ephemeral key, HKDF-SHA-256 (info `snowlog-dek`, the member id
  and the epoch), AES-256-GCM, AAD `dek`. P-256 because every browser and the desktop web views support it.
- The encrypted index gets `members`: `{ "<memberId>": { "name", "github", "fingerprint", "addedBy", "added" } }`.
  Only members read it.
- The creator's passphrase and recovery slots stay as they are: the vault is still a normal vault for them, and the
  recovery code still recovers it.

### Joining
1. The colleague opens the repository in Snowlog → "Join this shared vault": it makes their key pair, asks for their
   passphrase, and writes a **request** (`.snowlog/requests/<id>.json`: public key, the name they give, their GitHub
   login as the token reports it). Their **fingerprint** (a short code from the public key) is shown.
2. A member sees "1 request", **compares the fingerprint with the colleague** (in person, by phone, in the company
   chat), and accepts: the DEK is wrapped to that public key, the member is added to the index, the request removed.
3. Refusing removes the request. A request is only ever a public key: writing one gives nothing.

### Removing
"Remove from the vault" takes their slot out, **makes a new DEK and re-encrypts everything** (the key rotation that
exists today), and wraps the new DEK for each remaining member. The epoch goes up, so their devices refuse an older
`vault.json`. Snowlog then reminds the person removing them to **take away their GitHub access** too: without the
new DEK they can't read what is written next, but with write access they could still delete or spoil files.

### Equal members
Everyone in the vault holds the same DEK, so at the cryptographic level all members can do everything (read, write,
add, remove). Roles in the interface would be decoration; who may write is decided on GitHub (repository
permissions, branch rules). The interface shows who added whom and when.

## Consequences
- **Gained:** each person their own passphrase; removal without telling anyone a new secret; joining with no secret
  sent anywhere; the repository still reveals no names.
- **Costs:** new code in `crypto.js` (key pairs, wrapping to a public key), `vault.js` (members, requests,
  rotation for many) and the interface (join, requests with fingerprints, members, remove); vault fixtures and tests
  for every step; THREAT_MODEL and FORMAT updated. Roughly the size of P02's work.
- **Accepted limits:**
  - A removed colleague keeps whatever they read or copied before, and the old DEK opens the old history (as with any
    shared notebook).
  - An **older app** that rotates the key or changes the passphrase of a shared vault would write `vault.json`
    without `members` and lock colleagues out (the data stays safe; a member re-adds them). Shared vaults would ask
    everyone to use the version that brings them; the release notes say so.
  - Fingerprints must really be compared; Snowlog can only ask.
- **Ruled out:** a server that holds keys or brokers invitations; sharing single notes or folders (a vault is the
  unit; a folder for others is a second vault).

## Implementation notes (2026-12-05)
What the code settled that the design left open; the format is in [FORMAT.md](../FORMAT.md#shared-vaults-p14-adr-0012).
- **The recovery code is one more member** (an identity wrapped by the code, `recovery: true`): a rotation by any
  member wraps the new DEK to it, so the code keeps working without anyone knowing it.
- **The old key slots open nothing once shared.** A rotation by a colleague can't rewrap the creator's passphrase
  slot, so `keys` gets slots of the same shape holding random bytes. An older app can't open a shared vault at all,
  which is safer than opening a stale key and writing `vault.json` without `members`.
- **The creator can't be removed**: their recovery code would still open the vault. A member can't remove themself.
- **HKDF info** is `snowlog-dek|<memberId>`; the epoch is in the `seal`, as for the passphrase slot (a fresh
  ephemeral key makes every wrap's key different anyway).
- **Opening on a new device** tries the identities in `.snowlog/id/` with the passphrase (one PBKDF2 each; the device
  then remembers its own). A passphrase that opens an identity with no slot shows "waiting for a member".
- **The creator recovering** gets a new key pair under the same member id; the index's fingerprint is updated.
- **Backups of a shared vault** carry the identities, so they open with a member's passphrase or the recovery code.
- **Who can share:** only the creator (it needs the vault's passphrase slot). Snowlog warns if the repository belongs
  to a personal account.

## Questions for the owner (answered)
1. ~~Option C, or something simpler first?~~ **Answered 2026-12-05: option C.**
2. ~~One approver or two?~~ **Answered 2026-12-05: one member is enough, after the fingerprint comparison.**
3. ~~Recovery code per member?~~ **Answered 2026-12-05: the creator's only; a member who forgets their passphrase asks to join again.**
