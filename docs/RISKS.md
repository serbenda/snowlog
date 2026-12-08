# Risk register

> The bar for release is not "everything is coded" but "no High risks open".
> States: `OPEN` → `MITIGATED` (fixed and covered by tests) → `CLOSED` (validated in the real world).

| ID | Risk | Impact | Probability | State | Mitigation | Phase |
|---|---|---|---|---|---|---|
| R-001 | The home-made encryption design has a flaw nobody outside has looked for | High | Low | MITIGATED | Internal review, then an independent review (P02, by an agent that hadn't seen the code): one High (a KDF downgrade through recovery) and one Medium (rollback of a key rotation) on `vault.json`, both fixed with tests ([P02](phases/P02-security-review.md)); a paid external audit stays the owner's option | P02 |
| R-002 | Someone with write access to the notes repository puts back an older encrypted version of a note or the index | Medium | Low | MITIGATED | An older `vault.json` is refused (sealed epochs, P02); an older index by the sequence each device remembers, and an older note or attachment by the fingerprint its index keeps, including ciphertext fetched during conflict handling (P27). Left: a device that never saw the newer index can't tell | P27 |
| R-003 | The GitHub sign-in uses `state` but not PKCE | Low | Low | CLOSED | The sign-in with GitHub and its Worker were removed: access is a personal token ([ADR 0011](decisions/0011-token-only-access.md)) | — |
| R-004 | The portable file is untested on real Firefox and Safari, and the app on real phones, macOS and Windows | Medium | Medium | MITIGATED | The device checks (P02, D1–D8): Firefox (Gecko), Safari's engine (WebKit) and an emulated iPhone pass with Playwright, the macOS app by hand, the work computer's browser with the owner's token; issues found were fixed. Real Safari and phones: whenever the owner uses them | P02 |
| R-005 | Unsigned desktop executables are blocked or flagged on company computers | Medium | High | ACCEPTED | The owner decided not to sign for now (2026-12-01): on company computers the portable HTML files are the way, and they need no signature | — |
| R-006 | A vault with the earlier Spanish folder names stops finding its daily notes after the English translation | Medium | Low | MITIGATED | `workspaceSettings` keeps the legacy names when the vault uses them; local folders still read `.snowlog/ajustes.json`; tests in `templates.test.mjs` and `localvault.test.mjs` | P01 |
| R-007 | While the MCP server is unlocked, its client (an AI agent) can read what the owner shares with it | Medium | Low | MITIGATED | The owner chooses the scope; `ai: false`, secret-bearing paths and out-of-scope workspace settings stay hidden. The agent rechecks scope on every commit attempt after a conflict, and no tool can widen it ([AGENT_ACCESS.md](AGENT_ACCESS.md)); the key is forgotten after 10 minutes unused; passwords and tokens inside shared notes are hidden (P26) | P20, P26, P27 |
| R-008 | Snowlog's copy of the drawing engine drifts from bsketch | Low | Medium | MITIGATED | `scripts/update-sketch.mjs` copies a given commit and names it in each file's header; updated to sketch's English file names | P01 |
| R-009 | In the portable file, "Store inside the browser" keeps the notes in the storage of `file://` pages, which some browsers share between every local HTML file: another downloaded `.html` opened in the same browser could read them | Medium | Low | MITIGATED | Warned in [PORTABLE.md](PORTABLE.md); checked in Firefox and WebKit (P02): notes stay in the browser's storage for local files; the portable file for GitHub keeps only ciphertext there | P02 |
| R-010 | A browser runs out of memory while importing, backing up or rotating a vault with many large files | Medium | Low | MITIGATED | Imports read files in batches of eight; backup and key rotation measure attachments first and refuse totals above 512 MB with a clear message | P27 |
| R-011 | IndexedDB failure or a key transition silently drops an offline edit | High | Low | MITIGATED | Offline note, index and outbox writes share one transaction and a failed transaction is reported as not stored; unreadable encrypted outboxes and pending drawings remain encrypted for later unlocks | P27 |

## How to use it
- Any phase that touches data, authentication, dependencies or deployment reviews this table.
- A `MITIGATED` risk needs a test or check that proves it, linked in *Mitigation*.
- Security risks are cross-checked with the `security-audit` skill (see [SECURITY_GUIDE.md](SECURITY_GUIDE.md)).
