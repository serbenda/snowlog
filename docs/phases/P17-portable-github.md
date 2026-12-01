# P17 — The portable file for GitHub

- **Stage:** S5
- **Status:** ✅ done
- **Issue:** —
- **Dates:** 2026-12-01 → 2026-12-01
- **Owner approvals:** 2026-12-01 "Portátil con GitHub" (after "no puedo instalar nada en el pc corporativo")

## Goal
On a computer where nothing can be installed, one HTML file opens the same encrypted vault as the online version.

## Scope
**In:**
- `scripts/build-portable.mjs --github` → `snowlog-portable-github.html`: CSP `connect-src` only the configured
  GitHub API; personal tokens; the repository field. The offline file is unchanged.
- The sign-in screen of the online version offers both files; the service worker doesn't cache either.
- [ADR 0010](../decisions/0010-portable-file-for-github.md), PORTABLE.md, the threat model.

**Out:**
- CI and Pages building the new file (`.github/`, the owner commits it). An encrypted local folder (P18).

## Acceptance criteria
- [x] From `file://`, a token opens or creates the vault; notes are encrypted on GitHub; only the GitHub API is contacted (e2e).
- [x] The offline file keeps `connect-src 'none'`; both files differ only in the switch, the CSP and the title (test).
- [x] The real GitHub API answers a page opened from disk (CORS `*`, checked with a preflight for REST and GraphQL).
- [x] `npm test` and `npm run test:e2e` pass.

## Security impact
- A new way in to the same vault, with the same encryption. The CSP allows one origin, GitHub's API. Device state in
  `file://` storage is documented in the threat model (only this device's rollback check can be weakened).

---

## Result
- **What was done:** as in *In*; CI and Pages build both portable files, and the Desktop workflow attests them.
- **How it was tested:** `tests/build.test.mjs`, the e2e flow from `file://` with a token, GitHub's CORS for origin
  `null` checked with preflights.
- **Lessons learned:** GitHub's API answers pages opened from disk; only its sign-in can't come back to a file.
- **PR:** #23.
