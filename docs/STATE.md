# Snowlog status

> **Single source of truth for status.** Claude reads it at the start of every session (`/status`) and updates it when closing a phase (`/close-phase`).
> At most **150 lines**: replace what is outdated instead of piling up, and **link** documents instead of copying them.

Last updated: 2026-12-01

## Where we are
- **Mode:** full
- **Current stage:** S3 — Release (see [ROADMAP](ROADMAP.md)); S5 and S6 started
- **Phase in progress:** [P02](phases/P02-security-review.md): the owner's checklist on real devices (D1–D8), then
  [P04](RELEASING.md): `v1.0.0`
- **Environment:** https://snowlog.bendi.dev/ (GitHub Pages from `main`), two portable files, desktop builds as CI
  artifacts; notes in the private `serbenda/snowlog-notes` ([DEPLOYMENT.md](DEPLOYMENT.md)); access with a personal
  token only ([ADR 0011](decisions/0011-token-only-access.md))
- **Working branch:** `development`

## Current work
- The owner checks P02's list on real devices. The version PR (1.0.0) waits for it; then the owner releases with
  `~/workspace/claude/snowlog-release.sh 1.0.0`.

## Recently done (2026-12-01)
- Ready to release: SUPPORT.md, `scripts/set-version.mjs`, RELEASING.md, both portable files attested by CI, a vault
  made by this version in the compatibility tests (PR #25).
- A second brain (S6): what assistants can read (P20), the assistant's tools and prompts (P19), seeing and undoing
  its changes (P21).
- Company use (S5): any GitHub and any repository (P07), the portable file for GitHub for computers where nothing
  can be installed (P17). P18 (an encrypted local folder) dropped.
- Access with a personal token only: the sign-in Worker removed (ADR 0011, R-003 closed).
- R-002: an older index, note or attachment put back in the repository is refused.
- Earlier: vault format (P05), fuzzing (P06), CodeQL and Scorecard, five languages, help, accessibility; details in
  the CHANGELOG.

## Next
1. P02: the owner's checklist (D1–D8); every ❌ fixed.
2. P04: `node scripts/set-version.mjs 1.0.0`, PR, release.
3. After 1.0, one at a time: P22 related notes, P23 quick capture, then S4 (P08–P12) and S5 (P13–P16).

## Blocked / awaiting decision
- R-005: sign the desktop apps or accept the risk (the agent recommends accepting: the portable file is the way on
  company computers).
- Owner's clean-up: delete the Cloudflare Worker `snowlog-auth` and the GitHub App `snowlog-serbenda`; dismiss
  Dependabot's glib alert as tolerable.

## Open risks
- R-004 untested browsers and devices, R-005 unsigned executables, R-009 `file://` storage in the portable file.
  R-007 mitigated (P20), R-003 closed (ADR 0011). Details in [RISKS.md](RISKS.md).

## How to run it
See [SETUP.md](SETUP.md). To run and verify: see its *Daily use* and *Verify* sections.
