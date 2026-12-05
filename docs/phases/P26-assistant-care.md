# P26 — What the assistant gets: secrets hidden, review dates, honest counts

- **Stage:** S6
- **Status:** ⬜ planned
- **Issue:** —
- **Dates:** 2026-12-05 →
- **Owner approvals:** 2026-12-05 "Sí, las tres primeras" (the first three ideas taken from a look at Omoikane, a local
  memory for coding agents: hide secrets from the assistant, review dates, searches that say what they left out)

## Goal
A note can hold a password or a token without it ever reaching the assistant or its provider; a note can carry a
date on which it should be looked at again, with the reason; and every list the assistant gets says how much it
left out, so it knows when to ask for more.

## Scope
**In:**
- **Secrets hidden from assistants** (`public/js/secrets.js`, new, shared by the agent and the app's tests):
  - What counts: well-known token shapes (GitHub `ghp_`/`github_pat_`/`gho_`, AWS `AKIA…`, Slack `xox…`, OpenAI and
    Anthropic `sk-…`, Google `AIza…`, JWTs, private key blocks `-----BEGIN … PRIVATE KEY-----`), the value of a line or
    property named like a secret (`password`, `passphrase`, `contraseña`, `token`, `api key`, `secret`, `pin`…), and
    anything the owner marks by hand with `%%secret …%%` (one line) or a fenced block ` ```secret `.
  - Every tool that returns note text (`read_note`, `search`, `query`, `list_tasks`, `daily_note`, `assistant_guide`,
    the answers of `create_note`/`append_note`) returns `[secret hidden #N]` in its place, `N` counting within the
    note, and says how many it hid (`secretsHidden`).
  - Writing back keeps them: in `write_note`, `edit_section`, `append_note` and `set_property`, a `[secret hidden #N]`
    that the note has is put back as it was; one the note doesn't have is refused (`bad_secret_ref`), so an assistant
    can neither lose a secret by rewriting a note nor make one up.
  - On by default; Settings → Assistants (AI) gets "Hide passwords and tokens from assistants" (stored in `ai`, like
    the scope; no tool writes it).
- **Review dates:** a note with `review: YYYY-MM-DD` (and optionally `review-reason: …`) is "due" from that day.
  - `vault_health` lists the due notes with their reason and how many days late; the app lists them under ⋯ / the
    palette → **Notes to review**, and the note's properties show the date.
  - Clearing the property or moving the date forward clears it. A value that isn't a date is shown as such in the
    properties editor and is not counted.
- **Honest counts:** `search`, `query`, `list_notes`, `list_tasks`, `recent_changes` and `vault_health` add
  `returned`, `total` and `omitted` (left out by `limit`) and an estimate of the answer's size in tokens (one per four
  characters), so the assistant knows whether to ask with a higher `limit`.
- The docs: AGENT_ACCESS (what assistants never see, review dates, the counts), THREAT_MODEL and RISKS (R-007),
  FORMAT if a new property is documented there, README, CHANGELOG, every language.

**Out:**
- Search by meaning (embeddings): models of 150–450 MB don't fit the PWA or the portable file, and vectors kept
  outside the vault would give its content away. Not now.
- Handing notes to the assistant without it asking (a recall hook on each prompt): what the assistant reads goes to
  its provider, so it reads only what it asks for.
- Hiding secrets in the app itself (the owner sees their own notes) or encrypting them a second time.
- Marking what an assistant wrote as "inferred" until the owner checks it (the fourth idea; a later phase if wanted).

## Acceptance criteria
- [ ] Each kind of secret above comes back hidden from every tool that returns text, with `secretsHidden` right;
  ordinary text that only looks a bit like one (a commit hash, a UUID, "the password policy says…") is left alone
  (tests with a table of both).
- [ ] `write_note` with the hidden text it was given leaves every secret in the note exactly as it was; a made-up
  `#N` is refused and nothing is written (tests).
- [ ] With the setting off, tools return the text as today (test); no tool can change the setting.
- [ ] A due note is listed by `vault_health` and in the app with its reason; a future date, no date or a bad date is
  not (tests, e2e).
- [ ] Every list tool returns `returned`, `total`, `omitted` and `tokens`, and they add up (tests).
- [ ] `npm test`, `npm run test:e2e` and Semgrep pass; every new string in every language.

## Plan
1. `public/js/secrets.js`: `hideSecrets(text) → { text, secrets: [...] }` and `restoreSecrets(newText, oldText)`,
   with unit tests (the table of secrets and look-alikes first).
2. `agent/ops.js`: one place where every returned text goes through `hideSecrets` (by the setting), and every write
   through `restoreSecrets`; the counts in the list tools.
3. Review dates: due notes in `vault_health`; **Notes to review** in the app (palette and ⋯), the setting in
   Settings → Assistants; strings in every language.
4. Tests (unit, agent, e2e), docs, then the reviewers and the PR.

## Security impact
- Lowers R-007 (an MCP client reads what the owner shares): passwords and tokens in shared notes no longer reach the
  assistant or its provider. Detection by pattern can miss a secret: AGENT_ACCESS says so, and points to
  `%%secret …%%` and `ai: false` for what must never leave.
- Writes: the restore step must never put a secret where the owner didn't have it, and never let an assistant read a
  secret by asking to write it somewhere (it only ever gets the `#N`, never the value): tested.
- No new dependency, no network, nothing new in the repository's format (the setting lives in the encrypted `ai`
  settings, the review date is an ordinary property).

## Risks and open questions
- False positives hide text the assistant needed; false negatives leak. The table of tests is the contract; the owner
  can mark by hand what patterns miss.
- Shared vaults (P14): the setting is per vault, like the scope; every member's agent applies it.

---

## Result
<!-- Filled in with /close-phase. -->
- **What was done:**
- **How it was tested:**
- **What was left out and why:**
- **Lessons learned:**
- **PR:** #
