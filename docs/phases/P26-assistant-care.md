# P26 — What the assistant gets: secrets hidden, review dates, honest counts

- **Stage:** S6
- **Status:** ✅ done
- **Issue:** —
- **Dates:** 2026-12-05 → 2026-12-05
- **Owner approvals:** 2026-12-05 "Sí, las tres primeras" (the first three ideas taken from a look at Omoikane, a local
  memory for coding agents: hide secrets from the assistant, review dates, searches that say what they left out);
  2026-12-05 "Sí, empieza" (the plan, and to start the code)

## Goal
A note can hold a password or a token without it ever reaching the assistant or its provider; a note can carry a
date on which it should be looked at again, with the reason; and every list the assistant gets says how much it
left out, so it knows when to ask for more.

## Scope
**In:**
- **Secrets hidden from assistants** (`public/js/secrets.js`, new; used by the agent server; in `public/js/` next to
  `aiscope.js`, as the app's other modules the agent reuses):
  - What counts: well-known token shapes (GitHub `ghp_`/`github_pat_`/`gho_`, AWS `AKIA…`, Slack `xox…`, OpenAI and
    Anthropic `sk-…`, Google `AIza…`, Stripe `sk_live_…`, JWTs, the password in a URL, private key blocks
    `-----BEGIN … PRIVATE KEY-----`), the value of a line or property named like a secret (`password`, `passphrase`,
    `contraseña`, `token`, `api key`, `secret`, `pin`…, also in the app's other languages), and
    anything the owner marks by hand with `%%secret …%%` (one line) or a fenced block ` ```secret `.
  - Every tool that returns note text (`read_note`, `search`, `query`, `list_tasks`, `daily_note`, `assistant_guide`,
    the answers of `create_note`/`append_note`) returns `[secret hidden #N]` in its place, `N` counting within the
    note; `read_note` also says how many it hid (`secretsHidden`).
  - Writing back keeps them: in `write_note`, `edit_section`, `append_note` and `set_property`, a `[secret hidden #N]`
    that the note has is put back as it was; one the note doesn't have is refused (`bad_secret_ref`), so an assistant
    can neither lose a secret by rewriting a note nor make one up. One put back where it would no longer be hidden
    (a password copied into an ordinary sentence) is refused too (`secret_moved`): otherwise the next read would
    show it.
  - On by default; Settings → Assistants (AI) gets "Hide passwords and tokens from assistants" (stored in `ai`, like
    the scope; no tool writes it).
- **Review dates:** a note with `review: YYYY-MM-DD` (and optionally `review-reason: …`) is "due" from that day.
  - `vault_health` lists the due notes with their reason and how many days late; the app lists them under ⋯ / the
    palette → **Notes to review** (`review` is an ordinary property, so the properties editor shows and edits it).
  - Clearing the property or moving the date forward clears it. A value that isn't a real date is not counted.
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
- [x] Each kind of secret above comes back hidden from every tool that returns text, with `secretsHidden` right;
  ordinary text that only looks a bit like one (a commit hash, a UUID, "the password policy says…") is left alone
  (tests with a table of both).
- [x] `write_note` with the hidden text it was given leaves every secret in the note exactly as it was; a made-up
  `#N` is refused and nothing is written (tests).
- [x] With the setting off, tools return the text as today (test); no tool can change the setting.
- [x] A due note is listed by `vault_health` and in the app with its reason; a future date, no date or a bad date is
  not (tests, e2e).
- [x] Every list tool returns `returned`, `total`, `omitted` and `tokens`, and they add up (tests).
- [x] `npm test`, `npm run test:e2e` and Semgrep pass; every new string in every language.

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
  secret by asking to write it somewhere (it only ever gets the `#N`, never the value; `secret_moved` refuses a
  secret put back where it would show, checked by position): tested.
- After the security review (2026-12-05: two High, two Medium): every change is made on the hidden text (a heading
  made of a secret can't be found by guessing it); where a secret may go depends only on the place and its kind,
  never its value; a move or template that would push a secret out of its place is refused before anything is
  saved; every repetition in the patterns is bounded (no slow lines); PGP keys, YAML block values, JSON keys and
  table cells are detected; a note's own `[secret hidden #N]` text is treated as a secret.
- No new dependency, no network, nothing new in the repository's format (the setting lives in the encrypted `ai`
  settings, the review date is an ordinary property).

## Risks and open questions
- False positives hide text the assistant needed; false negatives leak. The table of tests is the contract; the owner
  can mark by hand what patterns miss.
- Shared vaults (P14): the setting is per vault, like the scope; every member's agent applies it.

---

## Result
- **What was done:** as in *In*, and after the reviews: every change made on the hidden text; where a secret may go
  decided by its place and kind, never its value (mark and table-cell secrets go back to such places); moves and
  templates checked before anything is saved; patterns bounded; PGP, YAML, JSON and table detection; `query`'s
  counts see what LIMIT cut.
- **How it was tested:** `tests/secrets.test.mjs` (the table of secrets and look-alikes, round trips, refusals that
  give the same answer for any value, long lines and many secrets stay fast), `tests/review.test.mjs`,
  `tests/agent.test.mjs` (every tool hides, every write keeps, the security review's attacks through the tools,
  review dates, counts, the setting off), e2e (Notes to review; the setting kept). `npm test` 265, e2e 25, Semgrep.
- **What was left out and why:** a password column named only in a table's header row, a key written on one line
  with `\n`, and passwords in prose ("the wifi password is x") aren't detected: AGENT_ACCESS says so and points to
  the owner's marks. `secretsHidden` only in `read_note`. A whole-note write from an out-of-date read can give a
  secret's number to another secret (kept hidden, never shown): AGENT_ACCESS tells assistants to read again first.
  Checking the new screens on a phone and in both themes is the owner's (sign-in needs their token).
- **Lessons learned:** hiding on read isn't enough: every tool that acts on the hidden text (a heading, a move, a
  template, an error) can answer a question about a secret, so changes are made on the hidden text and refusals
  must depend only on what the assistant can see. The adversarial security review found it; worth asking for one
  on anything that keeps data from an AI.
- **PR:** the one after #38 (development → main)
