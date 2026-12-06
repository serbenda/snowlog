# Phases

Each block of work has a phase file `PNN-short-title.md` created with `/new-phase` from [`_template.md`](_template.md).

- A phase must fit in **one reviewable PR**. If it doesn't, split it in two.
- The **plan is approved before** writing code.
- The **Result** section is filled in on closing (`/close-phase`) and is the project's history: [STATE.md](../STATE.md) only summarizes the latest ones.
- Phases are never deleted: dropped ones stay marked ⛔ with the reason.

| Phase | Stage | Title | Status |
|---|---|---|---|
| [P01](P01-adopt-project-template.md) | S3 | Adopt project-template 1.0.0, everything in English | ✅ |
| [P02](P02-security-review.md) | S3 | Independent security review; tests on real devices | ✅ |
| [P05](P05-vault-format.md) | S3 | The vault format, written down and tested | ✅ |
| [P06](P06-fuzz-and-performance.md) | S3 | Fuzzing and a big vault | ✅ |
| [P07](P07-any-github.md) | S5 | Any GitHub and any repository | ✅ |
| [P17](P17-portable-github.md) | S5 | The portable file for GitHub | ✅ |
| [P13](P13-company-rules.md) | S5 | Company rules | ✅ |
| [P16](P16-security-documents.md) | S5 | The documents a security team asks for | ✅ |
| [P14](P14-shared-vaults.md) | S5 | Shared vaults | ✅ |
| [P19](P19-assistant-tools.md) | S6 | The assistant as the vault's helper | ✅ |
| [P08](P08-footnotes-blocks.md) | S4 | Footnotes, highlights and block references | ✅ |
| [P09](P09-tabs-panes.md) | S4 | Tabs and a second pane | ✅ |
| [P10](P10-properties-tables.md) | S4 | A properties editor, and sortable tables | ✅ |
| [P11](P11-text-diagrams.md) | S4 | Diagrams from text inside notes | ✅ |
| [P12](P12-phone.md) | S4 | The phone | ✅ |
| [P20](P20-ai-scope.md) | S6 | What assistants can read | ✅ |
| [P21](P21-assistant-undo.md) | S6 | See and undo what an assistant changed | ✅ |
| [P22](P22-related-notes.md) | S6 | Related notes and suggested links | ✅ |
| [P23](P23-quick-capture.md) | S6 | Quick capture | ✅ |
| [P27](P27-audit-hardening.md) | S7 | After the audit: key epochs, the agent, attachments | ✅ |
| [P28](P28-signed-member-slots.md) | S7 | Shared vaults: signed key changes (ADR 0013) | ⬜ |
| [P29](P29-audit-robustness.md) | S7 | After the audit: Markdown limits, damaged index, drawings | ⏳ |

P03 moved to P19; P04 (the first release) follows [RELEASING.md](../RELEASING.md); P18 was dropped (see the
[ROADMAP](../ROADMAP.md)); the other phases have no file until they start.
