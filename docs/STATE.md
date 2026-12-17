# Snowlog status

> **Single source of truth for status.** Claude reads it at the start of every session (`/status`) and updates it when closing a phase (`/close-phase`).
> At most **150 lines**: replace what is outdated instead of piling up, and **link** documents instead of copying them.

Last updated: 2026-12-10

## Where we are
- **Mode:** full
- **Current stage:** S3 done (**v1.0.0**, **v1.1.0** and **v1.2.0** released, 2026-12-02); next S4–S6 (see [ROADMAP](ROADMAP.md))
- **Phase in progress:** [P29](phases/P29-release-readiness.md) — release-readiness fixes (usability, a11y,
  responsive, performance). **Part A** (Snowlog's own code) implemented on `development` and verified (npm test
  339, e2e 29, Semgrep clean, both portable builds, CDP at 375/768/1280 light+dark); phase stays open for
  **part B** (engine re-copy + editor i18n and engine-inherited fixes) after bsketch PR #60. Last closed:
  [P28](phases/P28-sketch-engine-update.md), the drawing engine updated
  to bsketch's main 76bb516 (bsketch PR #58 merged: main 1fb29a3 plus the decode-ceiling fix), merged in #46; before
  it [P27](phases/P27-audit-fixes.md), merged in #45. S4 done (P08–P12); S5: P13, P14 (shared vaults, ADR 0012) and P16 done, P15
  blocked (no signing); S6: [P26](phases/P26-assistant-care.md) done
- **Environment:** https://snowlog.bendi.dev/ (GitHub Pages from `main`), two portable files, desktop builds as CI
  artifacts; notes in the private `serbenda/snowlog-notes` ([DEPLOYMENT.md](DEPLOYMENT.md)); access with a personal
  token only ([ADR 0011](decisions/0011-token-only-access.md))
- **Working branch:** `development`

## Current work
- **Snowlog 1.2.0 is out** (Chinese and Japanese): https://github.com/serbenda/snowlog/releases/tag/v1.2.0 (tag on
  `46bed97`); 1.1.0 (German and Italian) on `31131c4`, 1.0.0 on `908b42b`. The web at https://snowlog.bendi.dev, the
  three executables and both portable files with signed provenance.
- **P27 done** (2026-12-08) and merged in #45: recovery renewal rotates the key, durable offline work and drawings,
  writes authorized and checked at commit time, honest key and assistant texts, bounded memory.
- **P28 done** (2026-12-10) and merged in #46: the drawing engine from bsketch's main 76bb516 (the
  presentation pen, bsketch's P30 audit fixes, the decode ceiling); a drawing past the format's limits is a failed
  save, a kept conflict copy, a refused import or opened read-only (`public/js/drawing.js`). After bsketch #58 merged, the
  copy's headers name main's merge commit 76bb516 (the engine files are identical to 00dba50).
- **Owner item:** add `if: github.ref == 'refs/heads/main'` to the deploy job in
  `.github/workflows/pages.yml`, then restrict the `github-pages` environment to `main`.

## Recently done (2026-12-01 → 12-02)
- S6 done: [P22](phases/P22-related-notes.md) related notes and suggested links (in the browser, no AI);
  [P23](phases/P23-quick-capture.md) quick capture to the inbox (Ctrl+Shift+Space, a button, share from Android).
- P02 closed: the device checks D1–D8 pass (Firefox, Safari's engine and an emulated iPhone with Playwright, the
  macOS app, the work computer's browser); what they found was fixed (text left in English, the desktop app's
  folder message). Catalan removed; the languages are English, Spanish, French, Portuguese (German, Italian, Chinese
  and Japanese planned).
- Ready to release: SUPPORT.md, `scripts/set-version.mjs`, RELEASING.md, both portable files attested by CI.
- A second brain (S6): what assistants can read (P20), the assistant's tools and prompts (P19), seeing and undoing
  its changes (P21).
- Company use (S5): any GitHub and any repository (P07), the portable file for GitHub (P17), company rules (P13), the security white paper, SBOM and accessibility report (P16).
- Access with a personal token only (ADR 0011); R-002 (older versions put back) mitigated.

## Next
1. Open the development → main PR with P28 (`/prepare-pr`); the owner merges. Owner: try the presentation pen in a
   drawing with a real stylus or phone (R-004).
2. Owner: apply the Pages deploy condition above and confirm the environment restriction.
3. Owner: merge the PR with P26 (PR #38, with P08–P14 and P16, is merged); try P26 with Claude on real notes, and its
   screens on a phone and in both themes.
4. Owner: try sharing to Snowlog from an Android phone with the app installed (P23).
5. Then S4 (P08–P12) and S5 (P13–P16), one at a time, or a 1.3.0 release with P22 and P23.

## Blocked / awaiting decision
- Owner's clean-up: delete the Cloudflare Worker `snowlog-auth` and the GitHub App `snowlog-serbenda`; dismiss
  Dependabot's glib alert as tolerable.

## Open risks
- None High. R-005 accepted (unsigned desktop apps); R-004 and R-009 mitigated (P02); R-007 mitigated (P20); R-003
  closed (ADR 0011); R-010 and R-011 mitigated (P27). Details in [RISKS.md](RISKS.md).

## How to run it
See [SETUP.md](SETUP.md). To run and verify: see its *Daily use* and *Verify* sections.
