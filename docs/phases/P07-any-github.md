# P07 — Any GitHub and any repository

- **Stage:** S5
- **Status:** ✅ done
- **Issue:** —
- **Dates:** 2026-12-01 → 2026-12-01
- **Owner approvals:** 2026-12-01 "continua para que snowlog sea mejor que obsidian y pueda usarse en un entorno empresarial"

## Goal
Snowlog stops being tied to one person: anyone types their own notes repository, and a company can run its own copy
against its own GitHub.

> Superseded in part by [ADR 0011](../decisions/0011-token-only-access.md): there is no Worker any more, and
> `configure-site.mjs` takes only `--github` and `--repo`.

## Scope
**In:**
- `config.github` (web, API and GraphQL addresses), used by `github.js`, the sign-in and the Worker (`GITHUB_WEB`).
- The repository field at sign-in, remembered on the device; switching forgets the previous vault's device state.
- `scripts/configure-site.mjs` (GitHub, Worker, client ID, proposed repository, and the CSP), [SELF_HOSTING.md](../SELF_HOSTING.md).

**Out:**
- Company rules (P13), shared vaults (P14). The portable file talking to GitHub (owner's note: next).

## Acceptance criteria
- [x] The API client, the sign-in and the Worker use the configured GitHub (tested for github.com, Enterprise Cloud and Server).
- [x] The CSP lists exactly the configured hosts (tested).
- [x] Another repository typed at sign-in is used and remembered; a bad name is refused (unit and e2e tests).
- [x] `npm test` and `npm run test:e2e` pass.

## Security impact
- The CSP stays strict: only `connect-src` changes, generated from the config and tested. The repository name is
  validated before it reaches a URL. Device state (epoch, sequence, credentials) is per vault, so it is cleared when
  the repository changes, rather than carried across (which would refuse the new vault or mix credentials).

---

## Result
- **What was done:** as in *In*.
- **How it was tested:** `tests/enterprise.test.mjs`, `tests/worker.test.mjs` (removed with the Worker), `tests/csp.test.mjs`, the e2e flow
  "another notes repository".
