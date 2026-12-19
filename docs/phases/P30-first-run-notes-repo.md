# P30 — First run: create or pick the private notes repository

- **Stage:** S3
- **Status:** ✅ done
- **Issue:** —
- **Dates:** 2026-12-19 → 2026-12-19
- **Owner approvals:** 2026-12-19 the owner asked to keep working through the audit's deferred follow-ups; this is
  the first-run usability item ("First run assumes the private notes repo already exists", recorded in P29 Scope as
  "The first-run 'create & pick the notes repo' step").

## Goal
A brand-new user who signs in with a token but has no notes repository yet is guided, right after the token step, to
**create** a new private notes repository or **pick** an existing one — instead of the app assuming `…-notes` already
exists and dead-ending on a 404 ("… cannot be found").

## Scope
**In (Snowlog's own code: `public/js/app.js`, `public/js/github.js`, the 7 non-English dictionaries, tests):**
- Detect the missing/empty/unseeable notes repository at sign-in: when `check()` 404s (the repo does not exist, or
  the token cannot see it), route to the new step instead of the dead-end error. (The already-handled empty-repo
  case — the repo exists but has no `vault.json` — still flows to "Create your vault".)
- A resumable onboarding step (`showRepoSetup`) reached with the token already entered, offering:
  - (a) **Create** a new **private** repository via the GitHub API (default name = the typed `…-notes` convention;
    `private: true`, `auto_init: false` so no plaintext README/LICENSE is ever written — the vault's first commit
    initialises it through the existing `createFirstFile` path). Confirmed in-UI before anything is created.
  - (b) **Pick** an existing repository the token can see (`GET /user/repos`), filtered by the company policy's
    allowed owners.
  - A way back to the sign-in screen to type a different name, and a link to create the repository by hand on
    GitHub, then try again.
- The token must have the scope to create a repository; if it does not (**403**), explain clearly and let the user
  create it themselves or pick one — do **not** loop.
- Persist the chosen/created repository (`Auth.chooseRepo`) and continue the existing unlock/vault-init flow cleanly
  (first vault file, recovery code, keyring — exactly as the normal path expects).
- Localize every new string in all 8 dictionaries; keep the step accessible (lock-screen focus handling + P29's
  focus-trapped/inert confirm modal) and responsive (safe-area, scrollable), with save-state/error surfacing
  consistent with P29 (keep the credentials and offer Retry on a timeout).
- Reuse P29's bounded-timeout/retry GitHub client (`WRITE_TIMEOUT` for the create write).

**Out:**
- Full repository management (rename, delete, transfer, visibility change) — not built; the user manages the
  repository on GitHub.
- Any change to the P28/P29 engine contract or the copied engine files.
- Any new network destination, CSP change, dependency or stored-data shape (creating a repository is a write over
  the existing client with the existing token).

## Acceptance criteria
- [ ] Signing in with a token against a repository that does not exist reaches the create-or-pick step, not the
      "… cannot be found" dead-end.
- [ ] "Create" makes a **private** repository (no plaintext README), after an explicit in-UI confirmation, then
      continues to "Create your vault" and an unlocked vault.
- [ ] A token without repo-creation scope (403) shows a clear explanation and the pick / create-it-yourself paths,
      and does not loop.
- [ ] "Pick" lists the repositories the token can see (policy-filtered) and continues to unlock/create for the
      chosen one.
- [ ] The empty-repo case (repo exists, no vault) still flows to "Create your vault".
- [ ] Every new string is translated in all 8 dictionaries; the i18n tests stay green.
- [ ] `npm test`, `npm run test:e2e`, Semgrep `p/default`, `test-guard.sh`, `test-check-records.sh`,
      `test-githooks.sh`, both portable builds and a live CDP interface check at 375/768/1280 light+dark all pass.

## Plan
1. `docs: plan P30` (this file, ROADMAP row, STATE, WORKLOG).
2. `feat(github)`: `createRepo` and `listRepos` on the client (non-repo-scoped request path, P29 timeouts) and an
   `isMissingRepo` helper; unit tests incl. user vs org, the 403 no-scope case and the list.
3. `feat(onboarding)`: `showRepoSetup`, the 404 routing in `afterAuth`, persistence and continuation; strings in all
   8 dictionaries; unit test for the detection/empty-repo case and an e2e walkthrough of first-run reaching the step
   and continuing to an unlocked vault (fake-GitHub harness, incl. the 403 and empty-repo cases).
4. `npm test` + e2e + scanners + builds + CDP check at 375/768/1280 light+dark; then `/close-phase`.

## Security impact
Touches THREAT_MODEL's "GitHub API responses" entry point and the GitHub token asset. No new entry point, network
destination, CSP change or stored-data shape: creating a repository is a `POST /user/repos` (or `/orgs/{org}/repos`)
over the **existing** client and the user's **existing** token, to the already-allowed GitHub API origin. The repo is
created **private** with **no** `auto_init`, so no plaintext file is ever written to the notes repository (AGENTS.md
"never upload anything in plaintext"); the vault's first commit is the only initialiser. No new secret handling, the
token is never logged, and the step confirms in-UI before the only write it makes (creating the repository). A 403 is
surfaced, not retried silently. Nothing destructive is auto-accepted.

## Risks and open questions
- `GET /user/repos` with a fine-grained token returns the repositories the token is scoped to; a token scoped to a
  single not-yet-existing repo may list nothing — the create path and the "type a different name" path cover that.
- Creating in an organisation needs org permission; handled as a 403 like any other missing scope.

---

## Result
- **What was done (3 commits after the plan):**
  - `github.js`: `createRepo(name, { org })` (POST `/user/repos` or `/orgs/{org}/repos`, `private: true`,
    `auto_init: false`), `listRepos()` (GET `/user/repos`, mapped to `{ full_name, private }`), an `isMissingRepo`
    helper, and a `repoScoped` option on `request()` so account-level calls reach the API root with the same token,
    the P29 bounded timeout (`WRITE_TIMEOUT` on the write) and the 401-refresh. The fake GitHub grew `exists` /
    `canCreate` / `visibleRepos` options and the two account endpoints.
  - `app.js`: `afterAuth` routes a missing-repository 404 to a new `showRepoSetup` lock screen (token kept in
    memory) instead of the "… cannot be found" dead-end. The step offers **Create** `{owner/name}` as a private
    repository after an in-UI `confirmModal` (empty repo, initialised by the vault's first commit — no plaintext
    README), **Pick** an existing repository from `listRepos()` (policy-filtered), and links to type a different
    name, create it by hand on GitHub, and "try again". A 403 (no create scope) is explained without looping. A
    chosen/created repo is persisted with `Auth.chooseRepo`; the normal flow continues (`afterAuth` → "Create your
    vault" → unlock). The already-handled empty-repo case (repo exists, no `vault.json`) still flows to "Create
    your vault".
  - i18n: 16 new strings translated in all 7 non-English dictionaries (a scripted insert that first verifies each
    English key byte-matches an `app.js` literal and that the `{repo}` hole is preserved).
- **How it was tested:** `npm test` 349/349 (incl. 6 new github-client tests — missing-repo detection, create under
  user vs org asserting `private`/no-`auto_init`, the 403 no-scope case, the list — and the i18n same-keys/holes
  checks); `npm run test:e2e` 33/33 in Chrome, with two new first-run walkthroughs (missing repo → create → confirm
  → unlocked vault, asserting the repo was created and no plaintext README reached it; and the 403 case staying on
  the step without looping). Semgrep `p/default` over `public` + `tests`: 0 findings. `check-records`,
  `test-check-records.sh`, `test-githooks.sh` and `test-guard.sh` pass; both portable builds (47 modules, 1323 KB).
- **Interface check** (live CDP on the e2e harness + fake GitHub with the repo missing; 375×812 / 768×1024 /
  1280×800, light and dark): the setup step shows with no horizontal overflow at any size/theme, the card stays
  within the viewport, both Create and Pick are present, and the Create confirmation modal fits on screen with
  `#app` and `#lock` inert and focus trapped inside it. No console errors (only the deliberate 404/409 resource
  logs).
- **What was left out and why:** full repository management (rename/delete/transfer/visibility) — out of scope; the
  user manages the repository on GitHub. No `auto_init` (it would write a plaintext README/LICENSE, against
  AGENTS.md). No repository-search picker (would need a wider token scope).
- **Lessons learned:** the empty-repo case was already handled (it flows to "Create your vault"); the real
  dead-end was only the non-existent/unseeable repo (`check()` 404). Reusing the one hardened client for the new
  account-level calls (a `repoScoped` flag) kept the P29 timeout/retry guarantees instead of a second fetch path.
- **Cross-review fixes (2026-12-19, from the Codex adversarial pass; phase stays ✅):** two MEDIUM findings fixed,
  each with a regression test.
  - **Privacy invariant — the picker could select a PUBLIC repository.** `listRepos` keeps each repo's `private`
    flag, but the picker filter only checked owner policy and the click handler dropped visibility, so a public
    repo could be chosen and persisted, and Snowlog would then write ciphertext, vault metadata, history, sizes and
    timing to a world-readable repo. Fixed in two places: the picker now lists **only private** repositories, and
    `afterAuth` re-enforces visibility from `check()` (`info.private === false → repo_public`) **before any vault
    read or write**, for every path (typed, picked, created) and even if a repo became public since the device last
    opened it — surfaced as "Snowlog needs a private repository…", keeping the token. New e2e: the picker never
    offers a public repo (mixed public/private list) and a public repo is refused before any vault op (nothing
    written). (The empty-list message became "…any private repository…".)
  - **Routing — the 401-refresh retry dropped `repoScoped`.** `request()`'s recursive retry after a successful token
    refresh omitted `repoScoped`, so a refreshed `createRepo`/`listRepos` fell back to `…/repos/owner/repo/user/repos`
    (404), breaking the P29 refresh guarantee. Fixed by forwarding `repoScoped` in the retry. New unit test: a 401
    once, refresh succeeds, and both the retried list and create hit the API-root URL with the create body unchanged.
  - Nit: `docs/STATE.md` "Last updated" bumped to 2026-12-19.
  Re-verified: `npm test` 350/350; `npm run test:e2e` 35/35 (Chrome); Semgrep `p/default` 0 findings;
  check-records/guard/githook self-tests and both portable builds (47 modules, 1326 KB) pass.
- **Second cross-review fixes (2026-12-19, HIGH + MED; phase stays ✅):** the private-repo guard was only on
  first-run `afterAuth`, so returning devices bypassed it.
  - A single shared **fail-closed** `repoVisibility()` guard now backs every path: it returns `'private'` only for a
    strict boolean `private === true`, throws `repo_public` for any confirmed non-private answer (false, missing,
    null, non-boolean), and returns `'offline'` when `check()` can't run (no network). Wired into the
    returning-device unlock (`afterUnlock`, before any vault fetch/index load), the recovery writes (`showRecover`,
    `showRecoverShared`, before the push) and the sync/push (`trySync`, before `saveNow`/`sync`).
  - A repo made public since last session is refused at unlock (dek cleared, repo_public message, no read, index,
    recovery write or sync). A genuinely offline returning device still opens its cached vault but is forced
    `offline` so saves only queue; the guarded sync re-confirms private on reconnect and refuses to push to a
    now-public repo. `listRepos` maps `private` as `r.private === true`, and `afterAuth` requires a strict
    `private === true`, so a non-boolean never reads as private.
  - Tests: `listRepos` strict-boolean (missing/null/"false"/0/1/true/false); e2e — a returning device refuses a
    repo made public (asserting zero reads and zero writes via the fake's call counters) and a truly-offline
    returning device opens the cached vault but refuses to sync when the repo is public on reconnect (zero writes).
  Re-verified: `npm test` 351/351; `npm run test:e2e` 37/37 (Chrome); Semgrep `p/default` 0 findings;
  check-records/guard/githook self-tests and both portable builds (47 modules, ~1329 KB) pass.
- **Third cross-review fix (2026-12-19, MED; phase stays ✅):** an ordering bug introduced with the guard. Solo
  recovery (`showRecover`) persisted the new, higher epoch (`Auth.rememberEpoch`) BEFORE the private-repo guard and
  the vault.json write, so a recovery rejected (public) or reported offline left vault.json unwritten but the epoch
  bumped — and the unchanged cached vault was then refused as `rolled_back` on the next unlock, locking the user
  out. Fixed by moving `rememberEpoch` to run only after `writeVaultFile` succeeds. `showRecoverShared` already
  persisted the epoch after its write (and after the guard), so it needed no change. Tests: an offline recovery
  writes nothing, does not bump the epoch, and the cached vault still unlocks with the original passphrase (no
  lock-out); a recovery refused because the repo is public writes nothing and does not bump the epoch.
  Re-verified: `npm test` 351/351; `npm run test:e2e` 39/39 (Chrome); Semgrep `p/default` 0 findings;
  check-records/guard/githook self-tests and both portable builds (47 modules, ~1330 KB) pass.
- **Fourth cross-review fixes (2026-12-19, two MED; phase stays ✅):** hardened the recovery path against partial
  state and a readback-induced lock-out.
  - **A successful write could still strand the cached vault.** The local cache replacement went through
    `keepVaultFile`, which reads the remote back and swallows a failed readback — so a drop during readback left the
    old cache behind an already-advanced epoch, and the unchanged vault was rejected as `rolled_back`. Now the
    acknowledged `updated` vault.json is written to the local cache and CONFIRMED (`cachedVault()` deep-equals it)
    BEFORE `rememberEpoch`; the remote readback is reconciliation only. Applied the same cache-before-epoch + confirm
    ordering to `showRecoverShared`.
  - **A failed recovery left decrypted state live.** The credential, repo, DEK and Vault are now kept in LOCAL
    variables and published to `S.*` only after recovery fully succeeds (guard + write + confirmed cache + epoch +
    index load); any earlier failure (public, offline, write error) leaves `S.*` untouched, so nothing decrypted
    lingers behind the recovery screen and reconnect handling has no live vault to load. `repoVisibility(repo)` took
    an optional repo argument so the guard runs against the local repo without publishing it.
  - Tests: recovery whose remote readback fails after the write still leaves the cached vault unlockable with the
    new passphrase (no rolled_back); a failed (public) recovery leaves no live vault — a reconnect loads no
    index/outbox and pushes nothing, and the app is never entered.
  - Noted follow-up (not required here): the solo and shared recovery handlers could share one "open the recovered
    vault" helper; kept separate for now.
  Re-verified: `npm test` 351/351; `npm run test:e2e` 41/41 (Chrome); Semgrep `p/default` 0 findings;
  check-records/guard/githook self-tests and both portable builds (47 modules, ~1331 KB) pass.
- **Fifth cross-review fix (2026-12-19, MED; phase stays ✅):** shared recovery confirmed only the vault cache, not
  the new identity. `Auth.saveIdentity` swallows storage failures, so a vault-cache-OK / identity-write-FAILED case
  reported success while the cached vault referenced the new public key the device couldn't produce offline. Now
  `showRecoverShared` writes and read-back-confirms the new identity FIRST (before the vault cache, the epoch and
  publishing `S.*`); a failed identity write throws `offline_not_stored` (fail closed) — recovery reports failure,
  publishes nothing, doesn't bump the epoch, and leaves the prior state consistent. Test: shared recovery with the
  identity write forced to fail reports failure (app not entered, epoch unchanged); it would (incorrectly) enter the
  app without the confirm.
  Re-verified: `npm test` 351/351; `npm run test:e2e` 42/42 (Chrome); Semgrep `p/default` 0 findings;
  check-records/guard/githook self-tests and both portable builds (47 modules, ~1332 KB) pass.
- **PR:** —
