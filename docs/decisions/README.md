# Decisions (ADR)

One record per decision that is costly to undo or that someone (you or Claude) might reopen three weeks from now: stack, database, authentication, where it is deployed, what is not done…

- Created with `/decision` from [`_template.md`](_template.md), numbered `0001`, `0002`…
- **Not edited once accepted.** If you change your mind, create a new one that *supersedes* the previous one and mark the old one.
- Before proposing something that contradicts an accepted decision, Claude must cite it and ask.

| No. | Decision | Status |
|---|---|---|
| [0001](0001-working-with-ai-agents.md) | Organizing work with AI agents | accepted |
| [0002](0002-stack-static-site-no-dependencies.md) | Stack: a static site in plain JavaScript, with no runtime dependencies | accepted |
| [0003](0003-end-to-end-encryption-on-github.md) | End-to-end encryption in the browser, notes in a private GitHub repository | accepted |
| [0004](0004-distribution-web-portable-desktop.md) | Distribution: the web app, a portable HTML file and a desktop app | accepted |
| [0005](0005-agent-access-through-a-local-clone.md) | Agent and script access through a local clone and an MCP server | accepted |
| [0006](0006-adopt-project-template-in-english.md) | Adopt project-template 1.0.0 in full mode, everything in English | accepted |
| [0007](0007-proprietary-license.md) | The license: all rights reserved, no use by AI | accepted |
| [0008](0008-vault-format-version-1.md) | The vault format version 1, and the promise to keep reading it | accepted |
| [0009](0009-company-use-and-desktop-parity.md) | Company use, and the day-to-day features of desktop notes apps | accepted; its sign-in Worker superseded by 0011 |
| [0010](0010-portable-file-for-github.md) | A portable file that opens the vault on GitHub | accepted |
| [0011](0011-token-only-access.md) | Access to GitHub with a personal token only: no sign-in service | accepted |
| [0012](0012-shared-vaults.md) | Shared vaults: one key pair per colleague, the data key wrapped for each | accepted |
