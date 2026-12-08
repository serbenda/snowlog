# Snowlog

> A personal Markdown notebook, **end-to-end encrypted**, that lives in a private GitHub repository. No server of
> its own: GitHub only ever sees ciphertext.

🔗 **Web:** https://snowlog.bendi.dev/

## What it does
- Notes and folders in Markdown, with `[[links]]`, backlinks, tags, frontmatter properties, tables, callouts and
  tasks; a reading mode and an editor with highlighting, list continuation and `[[` autocomplete.
- **Day to day:** a daily note (Ctrl+D) from a template, a dashboard note, Dataview-style queries
  (`TASK`, `LIST`, `TABLE`), a calendar, Kanban boards, a graph view and hand-drawn drawings
  (engine from [bsketch](https://github.com/serbenda/bsketch)).
- **Encrypted in the browser** with AES-256-GCM. The key comes from your passphrase and never leaves the device; a
  recovery code can set a new passphrase, and renewing that code rotates the key so the old code cannot open later
  content. File names in the repository are random and reveal no titles.
- Every save is a commit: full history with a restore button, and copies for free. Changes made on two devices are
  merged line by line; only clashing lines keep a copy.
- Works offline once opened (installable app), with encrypted backups (`.snowlog`) and import of a Markdown folder.
- Search across all notes, a command palette (Ctrl+P), bookmarks, link previews and settings inside the app.
- **Connections without AI:** each note shows related notes and the titles it mentions without a link, worked out
  in the browser.
- **Quick capture** (Ctrl+Shift+Space, or share from the phone) into an inbox, to sort later.
- **Shared vaults** for a team, in an organization's repository: each colleague with their own passphrase, let in
  after comparing a short code, and removed with a new key ([ADR 0012](docs/decisions/0012-shared-vaults.md)).

## Ways to use it
| Case | What you open | Where the notes are |
|---|---|---|
| **Every day** | <https://snowlog.bendi.dev> (installable as an app) with a fine-grained personal token; the repository is typed at sign-in | Your private GitHub repository, encrypted |
| **A computer where nothing can be installed** | `snowlog-portable-github.html`, opened from disk: repository + token; it only talks to the GitHub API | The same encrypted vault on GitHub |
| **No network, no GitHub** | `snowlog-portable.html` → *Open a folder* (or inside the browser on Firefox and Safari) | Plain `.md` files on that computer |
| **Desktop app** | The executable for Windows, macOS or Linux (unsigned), attached to each release | Inside the app, on that computer (a folder only where the system's web engine allows it); export as `.zip` |
| **With an AI assistant** | `claude mcp add snowlog -- node agent/mcp.js --dir <clone of the notes repository>`; Settings → Assistants chooses what it can read, and passwords and tokens in your notes never reach it; ⋯ → Changes by assistants undoes its changes; ⋯ → Notes to review lists the notes whose `review:` date has come | Your GitHub repository |
| **A company's own copy** | `node scripts/configure-site.mjs --github https://…` and publish `public/` ([SELF_HOSTING.md](docs/SELF_HOSTING.md)) | The company's GitHub, one repository per person |

More: [PORTABLE.md](docs/PORTABLE.md), [AGENT_ACCESS.md](docs/AGENT_ACCESS.md), [SUPPORT.md](SUPPORT.md). Every
release file comes with its signed provenance. For a security team: the
[security white paper](docs/SECURITY_WHITEPAPER.md) and the [accessibility report](docs/ACCESSIBILITY.md).

## Shortcuts

| Key | Action |
| --- | --- |
| Ctrl/Cmd + N | New note |
| Ctrl/Cmd + O | Quick switcher: open or create a note |
| Ctrl/Cmd + P | Command palette |
| Ctrl/Cmd + E | Switch between editing and reading |
| Ctrl/Cmd + S | Save now |
| Ctrl/Cmd + D | Today's note |
| Ctrl/Cmd + G | Graph view |
| Ctrl/Cmd + Shift + F | Search all notes |
| F2 (in the tree) | Rename |

Also: right click in the tree, drag notes into folders, and `[[Another note]]` links that open or create notes.

A query, for example:

````markdown
```dataview
TASK
WHERE contains(text, "#commitment") AND !completed
GROUP BY file.link
```
````

## Data sources
| Source | What it provides | License |
|---|---|---|
| GitHub API (your private repository) | Storage, history and sync of your encrypted notes | GitHub terms |
| [Caveat](https://github.com/googlefonts/caveat) | The handwriting font in drawings, served from the site | SIL Open Font License ([public/fonts/OFL.txt](public/fonts/OFL.txt)) |

## Running locally
```bash
git clone https://github.com/serbenda/snowlog.git
cd snowlog
git switch development
```
How to start and verify it: [docs/SETUP.md](docs/SETUP.md). Publishing the site and creating the token:
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md); releasing a version: [docs/RELEASING.md](docs/RELEASING.md).

## Structure
```
.
├── public/            # the site, served as is from GitHub Pages (HTML, CSS, ES modules, service worker)
│   └── js/            # crypto, github, vault, localvault, markdown, query, editor, app… (see docs/ARCHITECTURE.md)
├── agent/             # MCP server and script access over a clone of the notes repository
├── desktop/           # desktop version (Tauri): icon, smoke test and src-tauri/
├── scripts/           # build-portable.mjs (--github), configure-site.mjs, set-version.mjs, make-vault-fixtures.mjs,
│                      # update-sketch.mjs, and the template's setup, sync and check scripts
├── tests/             # node --test with a fake GitHub; tests/e2e: walkthroughs in Chrome over DevTools
├── docs/              # VISION, STATE, WORKLOG, ROADMAP, phases, decisions, ARCHITECTURE, THREAT_MODEL…
├── .claude/ · .githooks/ · .github/
├── AGENTS.md          # rules for any AI agent
└── CLAUDE.md          # imports AGENTS.md and adds what is specific to Claude Code
```

The notes repository only holds:

```
.snowlog/vault.json    encryption parameters and the wrapped data key (nothing readable)
.snowlog/index.enc     the encrypted index (titles, folders, dates, settings)
.snowlog/keyring.enc   earlier keys after a rotation, encrypted with the current one
n/<id>.enc             one encrypted note per file, with a random name
a/<id>.enc             one encrypted attachment per file
```

## How to work with Claude
Every flow, as diagrams: [docs/WORKFLOWS.md](docs/WORKFLOWS.md).

```
/status                      at the start of every session
/new-phase <what>            phase file + plan → you approve → Claude implements on development
(automatic)                  record-changes skill: WORKLOG after every change
/close-phase                 criteria + DoD + updates STATE, ROADMAP and CHANGELOG (once per phase)
/prepare-pr                  reviewers + development → main PR (you merge it)
/decision <what>             when something hard to undo has to be chosen
```

## Contributing
Read [AGENTS.md](AGENTS.md) and the [Definition of Done](docs/DEFINITION_OF_DONE.md).

## License
© 2026 Sergio Santiago Bendaña Quesada. **All rights reserved** ([LICENSE](LICENSE)): the code may be viewed and the
official site used for personal evaluation; anything else (using it beyond that, copying, modifying, redistributing,
embedding) needs the author's written permission, asked through [GitHub](https://github.com/serbenda). **No use by
AI or automated tools** (training, datasets, retrieval, code generation, scraping): the text-and-data-mining rights
are reserved. The drawing editor comes from [bsketch](https://github.com/serbenda/bsketch), under its own license.
