# Snowlog security white paper

> For a company's security team deciding whether Snowlog may hold its people's notes. Snowlog's code is all rights
> reserved ([LICENSE](../LICENSE)): a company needs the owner's written permission before using it.
> Version 1.2 · 2026-12-07. The details behind each claim are linked.

## In one paragraph
Snowlog is a notebook that runs entirely in the browser (or in the desktop app's web view). Notes are encrypted on
the device with AES-256-GCM before they leave it, and stored as random-named files in a private repository on the
company's own GitHub (github.com, Enterprise Cloud or Enterprise Server). There is no Snowlog server, account,
analytics or third party: the only network traffic is to the GitHub API, with a fine-grained personal token
limited to the notes repository. Whoever reads the repository, GitHub included, sees only ciphertext.

## What runs where
| Piece | Where | Talks to |
|---|---|---|
| The web app (`public/`) | A static site: GitHub Pages or the company's own web server | The GitHub API only (CSP `connect-src`) |
| The portable file for GitHub | One HTML file opened from disk | The GitHub API only |
| The portable file | One HTML file opened from disk | Nothing (CSP `connect-src 'none'`); notes stay on the computer |
| The desktop app | Windows, macOS, Linux (Tauri) | As the web app |
| The agent server (optional) | The person's own computer, started by their AI assistant | Their local clone of the notes repository; hands notes to that assistant |

The company decides which of these its copy offers ([company rules](SELF_HOSTING.md#company-rules)).

**Shared vaults.** A team can share one vault in an organization's repository. Each colleague has their own
passphrase, which unlocks their own P-256 key pair; the data key is wrapped to each member's public key. Joining is a
request holding only a public key, accepted by a member after comparing a short fingerprint with the person out of
band. Removing someone or renewing the creator's recovery code rotates the data key and re-encrypts everything for
the remaining identities; the old recovery identity is removed in that same commit. A shared vault has at most 100
member identities, including recovery. Names live only in the encrypted index
([ADR 0012](decisions/0012-shared-vaults.md), [format](FORMAT.md#shared-vaults-p14-adr-0012)).

## How data flows
```
 person ──types──▶ browser (Snowlog) ──encrypts (AES-256-GCM, key only in memory)──▶ GitHub API ──▶ private repository
                        ▲                                                                              │
                        └──────────────────── ciphertext, decrypted in memory ◀────────────────────────┘
 optional: person's AI assistant ◀── decrypted notes it may read ── agent server on their computer ◀── local clone
```
1. **Unlock:** the passphrase derives a key (PBKDF2-SHA256, 600,000 iterations) that unwraps the data key from
   `.snowlog/vault.json`. The passphrase is never stored or sent.
2. **Read:** the encrypted index and each note are fetched from the GitHub API and decrypted in memory.
3. **Write:** each save is encrypted in the browser and committed through the GitHub API. Offline, the encrypted
   note, index and outbox are stored in one IndexedDB transaction or the app says the change was not stored. An
   outbox that cannot yet be decrypted is retained for a later unlock; an unfinished drawing is retained encrypted
   across lock. The agent server, which has no durable cache, rejects and discards offline writes.
4. **On the device:** only encrypted data (the cache, the token encrypted with the data key) and the app's own
   files. Decrypted notes and the key live in memory and are wiped on lock (10 minutes unused by default; the
   company can set a shorter maximum).
5. **Backups:** an encrypted `.snowlog` file downloaded to the device; an unencrypted export only if the company's
   rules allow it.
6. **Assistants (optional):** only through the agent server on the person's computer, only the folders the person
   allows, never notes marked `ai: false`, and never the passwords and tokens inside the notes it does read (they
   reach it as `[secret hidden #N]` and are kept when it writes); secret-bearing paths are not shared, and every
   write rechecks the current scope after any concurrent commit. Every change is a commit they can undo. The company
   can switch it off.
7. **Shared from another app (Android):** the text goes from the share sheet to the page after `#` in the address,
   never to a server, and is not stored until the person saves it as a note.

Details: [ARCHITECTURE.md → Data flow](ARCHITECTURE.md#data-flow).

## Cryptography
| What | How |
|---|---|
| Cipher | AES-256-GCM (Web Crypto), a fresh random 12-byte IV per encryption, each file bound to its id as additional data |
| Data key | 32 random bytes, non-extractable in memory, wrapped by the passphrase key and by the recovery key |
| Passphrase key | PBKDF2-SHA256, 600,000 iterations (a changed `vault.json` can't lower it below that) |
| Recovery code | 125 random bits, shown once; renewing it rotates the data key and revokes the old code for later content |
| Key rotation | "Change the encryption key" re-encrypts everything; older keys kept encrypted to read the history; backup and rotation refuse more than 512 MB of attachments rather than exhausting the browser |
| File names | 24 random hex characters; titles and folders exist only inside the encrypted index |

The whole format is published so it can be checked: [FORMAT.md](FORMAT.md).

## Access
- **GitHub:** newly entered credentials must be a fine-grained personal token for the notes repository only,
  *Contents: read and write*; classic or unknown token kinds are refused. A credential already stored by an older
  version keeps working. It is kept encrypted with the data key. No OAuth app or sign-in service
  ([ADR 0011](decisions/0011-token-only-access.md)).
- **The company** controls who may create repositories, the fine-grained token policy, IP allow lists and audit
  logs on its GitHub; Snowlog adds nothing outside them.

## Protections in the page
- Content Security Policy: `default-src 'none'`, scripts only from the site itself, network only to the GitHub API,
  no forms, no base URL, no framing (the app refuses to start inside another page).
- Trusted Types: the page refuses HTML that has not gone through Snowlog's escaping renderer.
- No third-party code in the browser: Snowlog's own modules and the drawing engine from the same author
  ([SBOM](#supply-chain)).
- `no-referrer`; nothing in the address is sent anywhere.

## What it does not protect against
- A device already compromised (malware, a browser extension that reads pages) while the vault is unlocked.
- Someone who knows the passphrase or the recovery code.
- Changing a passphrase only re-wraps the same data key. An old repository revision can still be opened with the old
  passphrase; when it may be known, rotate the encryption key instead. Renewing recovery does rotate the key. In a
  shared vault a member keeps their key pair across passphrase changes and rotations, so an old copy of their identity
  plus the old passphrase keeps opening new keys: the remedy is a new identity (leave and rejoin).
- GitHub seeing that the repository exists, its size and when it changes (not what it holds).
- Notes kept in a local folder or the browser (portable mode) are plain Markdown files protected by the computer
  account, not encrypted. A company can switch this mode off.
- What a person chooses to show an AI assistant is sent to that assistant's provider.

The full list of threats and controls: [THREAT_MODEL.md](THREAT_MODEL.md).

## Supply chain
- Each release carries the executables, both portable files and (from the release after 1.2.0) an SBOM
  (`snowlog-sbom.cdx.json`, CycloneDX 1.6, made by `scripts/make-sbom.mjs`), each with signed build provenance made
  by GitHub Actions:
  `gh attestation verify <file> -R serbenda/snowlog`.
- The web app has no runtime dependencies; the desktop app's Rust crates are pinned with checksums
  (`Cargo.lock`) and scanned (OSV-Scanner).
- CI on every change: secret scanning (Gitleaks), static analysis (Semgrep, CodeQL), dependency scanning, unit,
  fuzz and end-to-end tests; actions pinned by commit; OpenSSF Scorecard.

## Reporting a vulnerability
Privately, through GitHub's *Security → Report a vulnerability* in `serbenda/snowlog` ([SECURITY.md](../SECURITY.md)).
