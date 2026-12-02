# Snowlog status

> **Single source of truth for status.** Claude reads it at the start of every session (`/status`) and updates it when closing a phase (`/close-phase`).
> At most **150 lines**: replace what is outdated instead of piling up, and **link** documents instead of copying them.

Last updated: 2026-12-02

## Where we are
- **Mode:** full
- **Current stage:** S3 — Release (see [ROADMAP](ROADMAP.md)); S5 and S6 started
- **Phase in progress:** [P04](RELEASING.md): `v1.0.0` (P02 done, 2026-12-02)
- **Environment:** https://snowlog.bendi.dev/ (GitHub Pages from `main`), two portable files, desktop builds as CI
  artifacts; notes in the private `serbenda/snowlog-notes` ([DEPLOYMENT.md](DEPLOYMENT.md)); access with a personal
  token only ([ADR 0011](decisions/0011-token-only-access.md))
- **Working branch:** `development`

## Current work
- `v1.0.0`: the version PR (`node scripts/set-version.mjs 1.0.0`); once merged, the owner releases with
  `~/workspace/claude/snowlog-release.sh 1.0.0`.

## Recently done (2026-12-01 → 12-02)
- P02 closed: the device checks D1–D8 pass (Firefox, Safari's engine and an emulated iPhone with Playwright, the
  macOS app, the work computer's browser); what they found was fixed (text left in English, the desktop app's
  folder message). Catalan removed; the languages are English, Spanish, French, Portuguese (German, Italian, Chinese
  and Japanese planned).
- Ready to release: SUPPORT.md, `scripts/set-version.mjs`, RELEASING.md, both portable files attested by CI.
- A second brain (S6): what assistants can read (P20), the assistant's tools and prompts (P19), seeing and undoing
  its changes (P21).
- Company use (S5): any GitHub and any repository (P07), the portable file for GitHub (P17).
- Access with a personal token only (ADR 0011); R-002 (older versions put back) mitigated.

## Next
1. P04: release `v1.0.0`.
2. After 1.0, one at a time: P24 German and Italian, P25 Chinese and Japanese, P22 related notes, P23 quick capture,
   then S4 (P08–P12) and S5 (P13–P16).

## Blocked / awaiting decision
- Owner's clean-up: delete the Cloudflare Worker `snowlog-auth` and the GitHub App `snowlog-serbenda`; dismiss
  Dependabot's glib alert as tolerable.

## Open risks
- None High. R-005 accepted (unsigned desktop apps); R-004 and R-009 mitigated (P02); R-007 mitigated (P20); R-003
  closed (ADR 0011). Details in [RISKS.md](RISKS.md).

## How to run it
See [SETUP.md](SETUP.md). To run and verify: see its *Daily use* and *Verify* sections.
