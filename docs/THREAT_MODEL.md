# Threat model

> What we protect, from whom, where the attacks come in and what stops them. It is written **before the first
> code** that handles user input, accounts, personal data, money or anything reachable from the network, and
> reviewed in every phase that touches one of those. `security-reviewer` checks each change against it.
> Keep it short and concrete: a threat without a control is a risk and also goes in [RISKS.md](RISKS.md).

Last reviewed: 2026-12-07 (first written on 2026-11-13; independent review done in P02, R-001 mitigated; updated for
P27 recovery revocation, durable offline work and retry-time agent authorisation)

## What we protect (assets)
| Asset | Why it matters | Sensitive? |
|---|---|---|
| Note content, titles, folder names, attachments and drawings | The owner's private notes | Yes |
| The data key (DEK) and the passphrase | Whoever has them reads everything | Yes |
| The recovery code | Can set a new passphrase | Yes |
| A shared vault's member identities (P14) | A member's private key opens the DEK | Yes (each encrypted with its member's passphrase) |
| The GitHub token (fine-grained, the notes repository only) | Write access to the notes repository | Yes (stored encrypted with the data key) |
| Integrity of the code that is served | Malicious code would see the decrypted notes | Yes |

## Who could attack (actors)
- Someone who can read the notes repository: a leak, a stolen token, GitHub itself.
- Someone with **write** access to the notes repository.
- Someone with the computer or the phone, without the passphrase.
- A malicious page that frames Snowlog, or a note with hostile content (imported, pasted, from a backup).
- A compromised dependency, CI or AI agent (prompt injection through notes, issues, web pages or files); the MCP
  server returns decrypted notes to its client while unlocked.

## Where attacks come in (entry points and trust boundaries)
| Entry point | Who can reach it | Data it receives | Authenticated? |
|---|---|---|---|
| Notes repository files (`vault.json`, `index.enc`, `n/`, `a/`, `keyring.enc`) | Anyone with access to the repository | Ciphertext and the wrapped keys | GitHub token; content authenticated by AES-GCM with the id as AAD |
| Note text and imports (folder import, `.snowlog`/`.zip` backups, `.excalidraw`/`.sketch`) | The owner, or whoever wrote the file | Markdown, JSON, images, PDFs | No (treated as untrusted) |
| GitHub API responses | GitHub | JSON | HTTPS |
| MCP server (stdio) | The local MCP client | Tool calls | Local process; the passphrase only through a system dialog |
| Share to Snowlog (manifest `share_target`, P23) | Any app on the device, through the system's share sheet | Title, text and link | No (treated as untrusted text the owner then saves) |

## Threats and controls
| Threat | Entry point | Control | How it is checked |
|---|---|---|---|
| Reading notes from the repository | Repository files | AES-256-GCM with a random DEK; random file names; paths and titles only inside the encrypted index | `vault.test.mjs` and `agent.test.mjs` ("nothing in plaintext"), e2e |
| Moving content from one file to another | Repository files | The file id is the AAD: a moved file does not decrypt | `crypto.test.mjs` |
| Brute-forcing the passphrase from `vault.json` | `vault.json` on the device or in the repository | PBKDF2-SHA256, 600,000 iterations; recovery code of 125 bits. A slot's iterations must be within 600,000–10,000,000 before anything is derived, so a changed `vault.json` can't make a new passphrase cheap (recovery never copies fewer) nor make unlocking hang (P02, F1) | `crypto.test.mjs` "vault.json can't make the PBKDF2 work cheaper or endless" |
| A stolen device reveals notes or tokens | Device storage | Everything stored is encrypted with the DEK; open folder names encrypted; the DEK only in memory; lock after 10 minutes | Review of what stays on the device (below) |
| XSS from note content | Note text, imports | `markdown.js` escapes before formatting; CSP without `unsafe-inline`/`unsafe-eval`; Trusted Types policy `snowlog`; only `http(s)`, `mailto` and anchors | `markdown.test.mjs`, `csp.test.mjs`, e2e "safe reading" |
| Executable attachments | Attachments | Only images and PDFs (no SVG or HTML); images as `data:`, PDFs as `blob:` with `application/pdf` | `vault.test.mjs` (`bad_type`) |
| Exfiltration after an XSS | CSP | `connect-src` only the GitHub API (no wildcards, no sign-in service); portable `connect-src 'none'`; the portable file for GitHub only the GitHub API. Limit: CSP can't restrict by path, so injected script could still write to the attacker's own repository or gist through `api.github.com`; what stops it is that no XSS reaches the page (escaping, Trusted Types; a 150,000-case fuzz of the renderer in P02 found none) | `csp.test.mjs`, `build.test.mjs` |
| A hostile or ordinary note freezes the reader | Note text, imports | Every line that starts a code fence is taken by the same rule; every turn of the renderer uses up at least one line (P02, F3) | `markdown.test.mjs` "fences … never hang" |
| A note's file deleted in the repository looks like an empty note | Repository files | A note the index lists without its file is an error (`missing_note`), not empty text (P02, F4) | `vault.test.mjs` |
| A stalled save keeps the key in memory after auto-lock, or loses a drawing | Network | Locking waits at most 15 s; notes remain encrypted in the atomic outbox, and drawing bytes pending or failed at lock remain encrypted locally and are offered after the next unlock (P02, F5; P27) | `vault.test.mjs`, e2e |
| An assistant (and its provider) reads a password or token inside a shared note | MCP server | `secrets.js`: every tool gets `[secret hidden #N]` instead, searching works on the hidden text, writes put them back and refuse made-up or moved ones (P26); the owner's own marks (` ```secret `, `%%secret%%`) for what patterns miss | `secrets.test.mjs`, `agent.test.mjs` |
| An assistant steered by a note (prompt injection) works a hidden secret out through the tools: a move or template title that pushes it out of its place, guessing it as a heading, or what a refusal says about it | MCP server | Every change is made on the hidden text and saved with the secrets put back (`onShown` in `agent/ops.js`); where a secret may go depends only on the place and its kind, never its value; moves and templates refused before anything is saved; every pattern's repetition bounded, so no note can make it slow (P26, after the security review) | `secrets.test.mjs` (same answer for any value, long lines), `agent.test.mjs` (the review's attacks) |
| An assistant reads notes or metadata the owner didn't share | MCP server | Settings → Assistants (all but some folders, only some, none), `ai: false`, and secret-bearing paths are enforced in every tool; hidden notes are not decrypted. Status returns workspace paths only inside the current scope and none in mode `none`; no tool changes the setting (P20, P27) | `aiscope.test.mjs`, `agent.test.mjs` |
| An agent steered by a note changes notes, including after a concurrent scope change | MCP server | Tool annotations make clients ask before writing; every commit attempt rechecks the freshly loaded scope, path and `ai: false`; every change is a commit the owner can undo; no delete tool; the vault locks 8 hours after unlocking however busy it stays (P02, F8; P21, P27) | `agent.test.mjs` |
| An agent write loses network access and a retry appends twice | MCP server | The agent has no durable offline cache: it discards the queued edit, clears the offline flag, marks the session stale and throws `offline`; the next attempt reloads the repository | `agent.test.mjs` "agent offline writes…" |
| Shared content leaks or runs | Share to Snowlog | The service worker turns the POST into a redirect to `./#share=…`: the fragment is never sent to a server and nothing is stored; the page cleans the address at once, keeps it only in memory (wiped on lock) and puts it in the capture dialog as plain text; the note it becomes is rendered by the same escaping renderer (P23) | `capture.test.mjs` |
| A company's rules (whose repositories, longest lock, local folders, portable files, backups, agent server) are bypassed | A company's copy (`config.js` → `policy`) | The copy only offers what its rules allow, and the agent server checks them before starting; they guide honest use and are not a boundary against someone who runs another copy or edits their own browser: GitHub's organization settings and the managed computers are the limits that hold (SELF_HOSTING.md, P13) | `policy.test.mjs` |
| Someone with write access to a shared vault's repository slips in their own key | `vault.json`, `.snowlog/requests/` | Wrapping the DEK needs the DEK: a key added by hand gets nothing. Only keys whose fingerprint the encrypted index holds receive a new DEK on rotation; the others are listed as unknown and left out. A request is only a public key, accepted after a member compares its fingerprint with the person out of band; a request whose key changed after the comparison is refused (P14, ADR 0012) | `shared.test.mjs` "a key nobody vouched for…", "a request whose key changed…" |
| A removed member keeps reading what is written next | Shared vault | Removing rotates the DEK, re-encrypts everything and wraps the new DEK for the remaining members only; the epoch goes up, so the removed member's devices refuse it. Limit: what they read before stays with them, and their GitHub access must be removed on GitHub (the app reminds) | `shared.test.mjs` "removing a member…", e2e "shared vault" |
| An old recovery code opens content written after renewal | Solo or shared vault | Renewal is a full data-key rotation. In a shared vault the new recovery identity, slots and encrypted index entry replace every old recovery reference in the same commit. Shared vaults allow at most 100 identities, recovery included | `vault.test.mjs`, `shared.test.mjs`, e2e |
| A member's old passphrase, known to someone, keeps opening new content | Shared vault | Limit: a member's passphrase change re-encrypts their identity but keeps the key pair, and every rotation wraps the new key for that same public key, so an old copy of the identity file in the history plus the old passphrase opens future keys too. The app says so: the remedy is a new identity (the member is removed, which rotates, and asks to join again; the creator recovers with the code, which gives a new key pair, and then rotates) | Documented; e2e "shared vault" |
| Clickjacking | Framing | Snowlog does not start inside an iframe (GitHub Pages cannot send `frame-ancestors`) | Code review (`boot()` in `app.js`) |
| A passphrase changed or key rotated elsewhere keeps the old one valid here | `vault.json` cached | On unlock the cached `vault.json` is compared with the repository's; rotation makes other devices ask again | `vault.test.mjs`, e2e "rotating the key" |
| An earlier `vault.json` put back in the repository (after a rotation or a passphrase change) | Repository files | Each key slot carries a seal: the vault's epoch encrypted with that slot's key, raised by every key or passphrase change. The device remembers the highest epoch it has opened and refuses a lower one (or the same one with another key); key changes refuse a `vault.json` that changed since this device opened it (P02, F2) | `crypto.test.mjs` "epochs: …" |
| An older index, note or attachment put back in the repository (replay) | Repository files | The index carries a sequence raised by every write; a device refuses a lower one than it has seen. Each note and attachment has its encrypted file's SHA-256 in the index for its current version; a file that doesn't match is refused (`note_replaced`, `file_replaced`) | `vault.test.mjs` "replays: …" |
| A known passphrase or key keeps opening new notes | Key compromise | "Change the encryption key" and recovery renewal re-encrypt everything with a new DEK. A passphrase change alone only re-wraps the same DEK; the UI warns that an old repository revision still opens with the old passphrase | `vault.test.mjs`, `shared.test.mjs`, e2e |
| A storage failure is reported as an offline save, or an unreadable outbox is silently lost | IndexedDB | The note, index and outbox are one transaction that completes or aborts together; failure is reported as not stored. An outbox no available key can open is retained under a separate key, noticed, and retried on later unlocks; a key rotation keeps it, and pending drawings, when it refills the cache. Other cache writes are best effort, so a cache failure never undoes a commit | `cache.test.mjs`, `vault.test.mjs` |
| Import, backup or key rotation exhausts browser memory | Imports and attachments | Imports read at most eight files at once; backup and rotation add up the recorded attachment sizes first, count attachments without one as they read them, and refuse more than 512 MB with a clear error. Limit: a vault above it can't be backed up or rotated from the app ([R-010](RISKS.md)) | `import.test.mjs`, `backup.test.mjs`, `vault.test.mjs` |
| A hostile drawing exhausts the browser's memory or freezes the tab (another member of a shared vault, anyone who can write to the notes repository, or an imported file) | Repository files, imports (`.sketch`/`.excalidraw`) | The drawing engine (bsketch, P28): files over 100 MB aren't read; a drawing is cut to 20,000 elements, 5,000 points per line and 10,000 characters per text before anything is built from it; pictures are kept only as `data:` URLs of PNG, JPEG, GIF or WebP up to ~7.5 MB each, 500 and 60 MB per drawing; a picture's size is read from its header (a JPEG's as libjpeg reads it) and none is decoded whose header gives no size, more than 2 × 2^27 pixels or a side over 32,768 (a grey box); decodes stay within that pixel ceiling, one picture over 50 megapixels at a time; exports decode one picture at a time; the undo history is bounded by size; a closed editor forgets its pictures; hachure and elbow routing have budgets. Snowlog: a drawing cut on opening opens read-only (saving would make the cut permanent), an import past the limits is refused, nothing past the limits is ever written. Residual: one picture up to the ceiling (about 1 GB decoded) can still be heavy on a phone; a drawing within every limit can still be slow to draw | bsketch `tests/audit.test.mjs` (with "pictures: a size past the ceiling or the side limit is never decoded…") and its e2e; here `drawing.test.mjs`, `app-robustness.test.mjs` ("opening a drawing: … read-only"), e2e "a drawing change past the format's limits…" |
| Leaked secrets | Code, history | No secrets in the code (there is no client secret: access is each person's token) | Gitleaks pre-commit and CI |
| Vulnerable dependency | Supply chain | No runtime dependencies; actions pinned to a SHA; Dependabot with cooldown | Dependencies job (OSV), Dependabot |
| The MCP client learns the passphrase | MCP server | The passphrase only via a system dialog (or `SNOWLOG_ASKPASS`), never in arguments, environment, files or errors | `agent.test.mjs` |

## What stays on the device
| Where | What | In plaintext? |
| --- | --- | --- |
| `localStorage` | `vault.json` (wrapped keys, salts), in a shared vault this person's identity (private key encrypted with their passphrase), encrypted GitHub credentials, last note id, encrypted open folders, last backup date, open panels | Only non-sensitive data; folder names and tokens are encrypted |
| IndexedDB `snowlog-cache` | Notes, attachments, index, pending changes, retained unreadable outboxes and drawings pending since a lock | No: all encrypted with the DEK (or an earlier one, kept in the keyring) |
| Service worker cache | The web app itself (HTML, CSS, JS, icon) | Yes, but no data |
| Memory | DEK, decrypted notes | Wiped on lock |

On lock (by hand or after 10 minutes) the editor, reading view, highlighting, tree, outline, backlinks, related notes, suggested links, search,
tags, notices, open dialogs, breadcrumbs, the tab title and the attachments' `blob:` URLs are emptied.

## Findings of the internal review (2026-11-13)
| # | Finding | Severity | State |
| --- | --- | --- | --- |
| 1 | `connect-src` allowed any `*.workers.dev`: an XSS could send data to another Worker | Medium | Fixed: only the configured Worker (tested); since ADR 0011, only the GitHub API |
| 2 | No protection against iframes | Medium | Fixed: it does not start inside an iframe |
| 3 | On lock, the note name stayed in the tab title and breadcrumbs, and open dialogs stayed | Medium | Fixed: emptied on lock |
| 4 | Open folder names were stored in plaintext in `localStorage` | Low | Fixed: encrypted with the DEK (in plaintext locally, like the files) |
| 5 | No Trusted Types: a careless new `innerHTML` could open an XSS | Low | Fixed: CSP with Trusted Types and a test |
| 6 | Notices could show note names after locking | Low | Fixed: emptied on lock |
| 7 | After a passphrase change on another device, the old one still worked here | Medium | Fixed: compared with the repository on unlock |
| 8 | No way to make a possibly known key useless | Medium | Fixed: DEK rotation from the app |

## Out of scope
- **Replaying to a device that never saw the newer index:** a device remembers the highest index sequence it has
  seen; a brand-new device (or one whose storage was cleared) can't tell an older index from the latest
  ([R-002](RISKS.md)). The agent (MCP server) doesn't keep one between sessions.
- **Old versions after a key rotation:** they stay in git history encrypted with the old key; whoever has the old
  passphrase or recovery code and repository access could read those (not new ones). A passphrase change without
  rotation also leaves old history openable with the old passphrase. Removing history means rewriting the
  repository, outside the app.
- **A token pasted by hand:** it lives in the browser encrypted with the data key; a newly entered classic or
  unknown token is refused (credentials already stored keep working), but GitHub doesn't tell the browser a
  fine-grained token's scope or expiry, so the owner's choices on GitHub's form count
  ([ADR 0011](decisions/0011-token-only-access.md)).
- **Metadata visible on GitHub:** number of files, approximate sizes and commit times.
- **A compromised browser or extensions with access to the page:** they can read what is on screen.
- **The portable and local versions do not encrypt:** notes are plain `.md` files protected by the computer account,
  by design (see [PORTABLE.md](PORTABLE.md)).
- **The portable file for GitHub keeps its device state in `file://` storage**, which some browsers share between
  every local HTML file: the public `vault.json`, credentials encrypted with the data key, ciphertext, and the
  highest epoch and sequence seen. Another local file opened in the same browser could read ciphertext (useless
  without the passphrase) or delete or lower those numbers, which weakens only that device's check against an older
  vault put back (R-002). The notes stay encrypted ([ADR 0010](decisions/0010-portable-file-for-github.md)).
