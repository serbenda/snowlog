# Roadmap

> **A single numbering system:** stages `S0, S1, S2…` and, within each, phases `P01, P02…` (global numbering, never reset).
> A stage ends when its **exit criterion** is met, which must be checkable, not a feeling.
> If the plan changes, edit this file and explain it in a [decision](decisions/).

| Stage | Goal | Exit criterion | Status |
|---|---|---|---|
| S0 | Define | VISION written, stack and encryption decided (ADRs), local environment running and verifiable (`docs/SETUP.md`) | ✅ |
| S1 | Secure core | Sign-in, encrypted vault, notes and folders, nothing in plaintext in the repository (tested), automatic lock | ✅ |
| S2 | Day to day | Daily note, templates, queries, calendar, backlinks, editor, search, attachments, conflict merging, history, backups, offline use, settings, palette, Kanban, graph, portable file, desktop builds, agent access, e2e in CI | ✅ |
| S3 | Release | Independent security review with no open High findings; portable file tested on real Firefox and Safari; the repo on the template's guardrails; no High risks open | ✅ |
| S4 | Day to day, better than desktop notes apps | Footnotes, block references, panes side by side and tabs, a properties editor and table views, diagrams from text in notes; all in every language, tested | ✅ |
| S5 | Company use | A company runs its own copy against its own GitHub (Enterprise Cloud or Server) with its own rules; colleagues share a vault without anyone else reading it; signed installers for managed computers; the documents a security team asks for | ⏳ |
| S6 | A second brain | An assistant (through the agent server on the owner's computer) captures, organizes, distills and answers from the notes, reading only what the owner shares, with every change it makes visible and reversible | ✅ |

Legend: ⬜ not started · ⏳ in progress · ✅ done

S0–S2 were done before the project adopted the template (2026-11-09 to 2026-11-17). They followed an earlier
plan in three phases (Essential, Trust, Polish), all done; their history is in [CHANGELOG.md](../CHANGELOG.md),
the PRs (#1–#6) and the worklog's first entry, not in phase files.

## S3 — Release

| Phase | What | Status |
|---|---|---|
| P01 | [Adopt project-template 1.0.0, everything in English](phases/P01-adopt-project-template.md) | ✅ |
| P02 | [Independent security review and fixes; tests on real Firefox, Safari, phones, macOS and Windows](phases/P02-security-review.md) | ✅ |
| P03 | Agent access, phase 2: moved to [S6](#s6--a-second-brain) as P19 | ⛔ |
| P04 | First release: [`v1.0.0`](https://github.com/serbenda/snowlog/releases/tag/v1.0.0), 2026-12-02, with the three executables and both portable files, each with signed provenance | ✅ |
| P05 | [The vault format written down and tested with a vault from each version](phases/P05-vault-format.md) | ✅ |
| P06 | [Fuzzing and a big vault (5,000 notes)](phases/P06-fuzz-and-performance.md) | ✅ |
| P27 | [Fix every finding from the 2026-12-07 security and robustness audit](phases/P27-audit-fixes.md) | ✅ |
| P28 | [The drawing engine updated to bsketch's main](phases/P28-sketch-engine-update.md), as amended by the review: copied from bsketch development 00dba50 (bsketch PR #58), then main's merge commit 76bb516 once it merged; the presentation pen and bsketch's audit fixes; nothing past the format's limits is written | ✅ |
| P29 | [Release-readiness fixes: usability, accessibility, responsive/mobile and performance](phases/P29-release-readiness.md) — part A (Snowlog's own code) + part B (engine re-copied from bsketch main 23bee57; the drawing editor follows the session language) | ✅ |
| P30 | [First run: create or pick the private notes repository](phases/P30-first-run-notes-repo.md) so a brand-new user with a token but no `…-notes` repo is guided to create or choose one instead of dead-ending on a 404 | ✅ |
| P31 | [Bound the offline IndexedDB cache](phases/P31-bounded-offline-cache.md) so switching repositories over time can't grow the ciphertext mirror without limit (LRU eviction of old inactive scopes; the active scope and any scope with unsynced work are never evicted) | ✅ |
| P32 | [Re-copy the drawing engine for its accessible scene model and editor-wide lock](phases/P32-sketch-accessible-model-and-lock.md): engine re-copied from bsketch main f99a8e7 (bsketch P32 accessible scene listbox with `role="application"` on the drawing surface + P33 `enforceLock` invariant, + P34 `sceneFrom` for parse-once); the new accessible-list seam strings translated into the session language, and drawings parsed once on open | ✅ |
| P33 | [Responsive editing in large notes](phases/P33-responsive-large-note-editing.md): typing no longer re-highlights and re-measures the whole note per keystroke — line-based incremental highlight (only the edited lines repaint), plain-text degradation past a size threshold, and a cheaper height measure on insertions | ✅ |

## S4 — Day to day, better than desktop notes apps

Why: [ADR 0009](decisions/0009-company-use-and-desktop-parity.md). Each phase keeps VISION's rules (no runtime
dependencies, nothing in plaintext, strict CSP).

| Phase | What | Status |
|---|---|---|
| P08 | [Footnotes, highlights (`==text==`), block references](phases/P08-footnotes-blocks.md) (`^id`, `[[Note#^id]]` and embedding one block) | ✅ |
| P09 | [Panes side by side and tabs](phases/P09-tabs-panes.md); open a link in a new pane (the second pane is for reading) | ✅ |
| P10 | [A properties editor for the front matter, and queries shown as sortable tables](phases/P10-properties-tables.md) | ✅ |
| P11 | [Diagrams from text inside notes](phases/P11-text-diagrams.md) (flowcharts, drawn by the sketch engine, offline; sequences wait for the engine) | ✅ |
| P24 | German and Italian (the languages: English, Spanish, French, Portuguese, German, Italian, Chinese and Japanese; Catalan removed on 2026-12-01); the same in bsketch | ✅ |
| P25 | Chinese (simplified) and Japanese: search without spaces between words, and the drawing engine's font (bsketch P29) | ✅ |
| P12 | [The phone](phases/P12-phone.md): a toolbar for Markdown, swipe for the sidebar, share to Snowlog (P23) | ✅ |

## S5 — Company use

| Phase | What | Status |
|---|---|---|
| P07 | [Any GitHub and any repository: GitHub Enterprise Cloud and Server, the repository chosen at sign-in, a guide for a company running its own copy](phases/P07-any-github.md) | ✅ |
| P17 | [The portable file for GitHub: one HTML file, nothing installed, the encrypted vault on GitHub with a personal token](phases/P17-portable-github.md) | ✅ |
| P13 | Company rules (a policy file in its copy): allowed repository owners, the longest lock time, local folders, the portable file, backups and agent access on or off | ✅ |
| P14 | Shared vaults: each colleague's own key slot, add and remove people (removing rotates the key), designed and reviewed before code ([P14](phases/P14-shared-vaults.md), [ADR 0012](decisions/0012-shared-vaults.md)) | ✅ 2026-12-05 |
| P15 | Signed installers for managed computers (MSI, pkg) with silent install; depends on signing ([R-005](RISKS.md)); after P17, only for companies that want them | ⛔ blocked: the owner decided not to sign for now (R-005, 2026-12-01) |
| P18 | An encrypted local folder: the vault's format on disk (OneDrive, a USB stick), for computers with no GitHub at all | ⛔ dropped by the owner (2026-12-01): the portable file for GitHub covers the work computer |
| P16 | The documents a security team asks for: a security white paper, an SBOM and provenance per release, an accessibility conformance report, how data flows | ✅ |

## S6 — A second brain

Snowlog as the owner's second brain: notes that link to each other, and an AI assistant that works on them (Claude
Code, Claude Desktop or any MCP client), through the agent server on the owner's computer. The owner decides what it
can read. In-app AI (a chat inside Snowlog with the owner's own API key) is not planned: it would need a decision
of its own, since VISION rules out third parties in the page.

| Phase | What | Status |
|---|---|---|
| P20 | [What assistants can read](phases/P20-ai-scope.md): all but some folders, only some folders, or nothing; a note hides itself with `ai: false`; enforced by the agent server | ✅ |
| P19 | [The assistant as the vault's helper](phases/P19-assistant-tools.md): edit by section and properties, move with link rewriting, archive, tick tasks, run queries, orphans and unresolved links, recent changes; a note of instructions for assistants; ready-made prompts (process the inbox, weekly review, distill a note, connect ideas) | ✅ |
| P21 | [See and undo what an assistant changed](phases/P21-assistant-undo.md): its commits marked as its own, a list in the app with "undo" | ✅ |
| P22 | [Related notes and suggested links](phases/P22-related-notes.md), computed in the browser with no AI and no network (works in the portable file too) | ✅ |
| P23 | [Quick capture](phases/P23-quick-capture.md): an inbox, a capture shortcut, share to Snowlog from the phone | ✅ |
| P26 | [What the assistant gets](phases/P26-assistant-care.md): passwords and tokens in a note hidden from assistants (and kept when they write), review dates with a reason, lists that say how much they left out | ✅ |
