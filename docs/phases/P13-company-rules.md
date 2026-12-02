# P13 — Company rules

- **Stage:** S5
- **Status:** ✅ done
- **Issue:** —
- **Dates:** 2026-12-02 → 2026-12-02
- **Owner approvals:** 2026-12-02 "empieza con S4, S5"

## Goal
A company's copy of Snowlog says what it allows, in one place: whose repositories can hold notes, the longest lock,
whether notes can live outside GitHub, the portable files, backups, and the agent server for AI assistants.

## Scope
**In:**
- `config.js` → `policy`, read by `public/js/policy.js` (`policyOf`, `ownerAllowed`, `lockMinutes`,
  `policyProblems`). Left out or empty, everything is allowed, as before. A wrong owner name is an error, not a
  silent open door.
- `allowedOwners`: the sign-in refuses other owners' repositories; a repository remembered from before is dropped
  at start; the agent server checks its git remote's owner.
- `maxLockMinutes`: the lock in force is never longer, in the app and in the agent server; Settings only offers up
  to it.
- `localFolders: false`: no "Use notes on this computer"; a page already in local mode goes to the sign-in on lock.
- `portable: false`: no download links; `build-portable.mjs` builds nothing (and the one without GitHub is not built
  without `localFolders`).
- `backups`: `'all'`, `'encrypted'` (no unencrypted export) or `'none'` (no backups, no reminder). Importing a
  backup stays.
- `agentAccess: false`: the agent server refuses to start; Settings hides "Assistants (AI)".

**Out:**
- Rules that hold against someone running another copy: a web page cannot enforce that. The real limits stay on
  GitHub (who can create repositories, fine-grained token policies) and on the managed computers. Said plainly in
  [SELF_HOSTING.md](../SELF_HOSTING.md).
- Rules pushed from a server, or per person: the company's copy is the rule.

## Acceptance criteria
- [x] Defaults, wrong values, owners, lock, the shipped config keeping its own rules, the agent's checks
  (`policy.test.mjs`).
- [x] The app applies each rule where it offers that thing; the portable build reads the rule before writing.
- [x] In the browser, with test rules (`allowedOwners: ['acme']`, no local folders, no portable files): the links are
  gone and another owner's repository is refused with the message in Spanish.

## Security impact
- Narrows what a copy offers; nothing is opened up. `THREAT_MODEL.md` notes the rules are guidance for honest use,
  not a boundary against a person who controls their own browser.

---

## Result
- **What was done:** as in *In*.
- **How it was tested:** `npm test` (232), the e2e flows, and in the browser with the test rules.
- **What was left out and why:** as in *Out*.
- **Lessons learned:** the browser's HTTP cache kept the old `config.js` on localhost after the change; opening the
  same server as 127.0.0.1 (another origin) gave a clean check.
- **PR:** see the development → main PR.
