# Support

Snowlog is made and maintained by one person, as a personal project. Its use is governed by the [LICENSE](LICENSE):
all rights reserved; using it, a company included, needs the owner's written permission, and no AI or automated tool
may reuse it.

## Which versions get fixes
- **Only the latest version** gets fixes, security ones included. The web version at https://snowlog.bendi.dev/ is
  always the latest; the portable files and the desktop apps are updated by downloading the latest release.
- After 1.0.0, changes come as **1.0.x** (fixes) and **1.x** (improvements that keep everything working).

## Your notes
- **Every vault made by an earlier version opens in every later one**, with nothing lost: [the vault format and its
  promise](docs/FORMAT.md), checked by the tests with a vault made by each version.
- Your notes are in your own private repository on GitHub, encrypted: Snowlog's author has no copy and can't recover
  them. Keep your **recovery code** on paper: without the passphrase or the code, nobody can open the vault.
- Notes in a local folder are plain Markdown files: any editor opens them.

## Checking a download
Each release file comes with its signed provenance (`.intoto.jsonl`), made by GitHub when it built it:
`gh attestation verify snowlog-portable-github.html -R serbenda/snowlog`

## Reporting a problem
- A security problem: privately, as [SECURITY.md](SECURITY.md) says.
- Anything else: an issue on GitHub, with the browser or app, the steps, and never the text of your notes.
