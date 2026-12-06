# Snowlog status

> **Single source of truth for status.** Claude reads it at the start of every session (`/status`) and updates it when closing a phase (`/close-phase`).
> At most **150 lines**: replace what is outdated instead of piling up, and **link** documents instead of copying them.

Last updated: 2026-12-06

## Where we are
- **Mode:** full
- **Current stage:** S3 done (**v1.0.0**, **v1.1.0** and **v1.2.0** released, 2026-12-02); next S4–S6 (see [ROADMAP](ROADMAP.md))
- **Phase in progress:** S4 and S5, one phase at a time (owner, 2026-12-02: "empieza con S4, S5"); S4 done (P08–P12); S5: P13 and P16 done; P14 done (shared vaults, ADR 0012); P15 blocked (no signing); S6: [P26](phases/P26-assistant-care.md) done (secrets hidden from assistants, review dates, honest counts)
- **Environment:** https://snowlog.bendi.dev/ (GitHub Pages from `main`), two portable files, desktop builds as CI
  artifacts; notes in the private `serbenda/snowlog-notes` ([DEPLOYMENT.md](DEPLOYMENT.md)); access with a personal
  token only ([ADR 0011](decisions/0011-token-only-access.md))
- **Working branch:** `development`

## Current work
- **After the 2026-12-05 audit** (stage S7, branch `fix/audit-hardening`, PR to `development`):
  [P27](phases/P27-audit-hardening.md) done; [P29](phases/P29-audit-robustness.md) in progress (Markdown limits done;
  damaged index, drawing editor and the engine from bsketch P30 to go); [P28](phases/P28-signed-member-slots.md)
  waits for the owner's decision on [ADR 0013](decisions/0013-signed-key-changes.md). Until P28, keep write access to
  a shared vault's repository to its members only (R-012).
- **Snowlog 1.2.0 is out** (Chinese and Japanese): https://github.com/serbenda/snowlog/releases/tag/v1.2.0 (tag on
  `46bed97`); 1.1.0 (German and Italian) on `31131c4`, 1.0.0 on `908b42b`. The web at https://snowlog.bendi.dev, the
  three executables and both portable files with signed provenance.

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
0. Owner: review the `fix/audit-hardening` PR; decide ADR 0013 (ideally after Codex's review); then the rest of P29.
1. Owner: merge the PR with P26 (PR #38, with P08–P14 and P16, is merged); try P26 with Claude on real notes, and its screens on a phone and in
   both themes.
2. Owner: try sharing to Snowlog from an Android phone with the app installed (P23).
3. Then S4 (P08–P12) and S5 (P13–P16), one at a time, or a 1.3.0 release with P22 and P23.

## Blocked / awaiting decision
- Owner's clean-up: delete the Cloudflare Worker `snowlog-auth` and the GitHub App `snowlog-serbenda`; dismiss
  Dependabot's glib alert as tolerable.

## Open risks
- None High. R-005 accepted (unsigned desktop apps); R-004 and R-009 mitigated (P02); R-007 mitigated (P20); R-003
  closed (ADR 0011). Details in [RISKS.md](RISKS.md).

## How to run it
See [SETUP.md](SETUP.md). To run and verify: see its *Daily use* and *Verify* sections.
