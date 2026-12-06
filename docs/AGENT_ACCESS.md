# Agent and script access (MCP server)

`agent/` lets an assistant with MCP, or a script, work with the vault as with a folder of Markdown: list, read,
search, follow links and backlinks, create, append and the daily note, edit sections and properties, tick tasks,
move and archive with links rewritten, run queries, find orphans and broken links, list recent changes, and read the
owner's instructions; it also offers ready-made prompts (process the inbox, weekly review, distill, connect ideas). Encryption happens locally with the same
modules as the site (`crypto.js`, `vault.js`, `noteindex.js`, `search.js`, `templates.js`, `merge.js`). Nothing
from the vault reaches the repository in plaintext.

## How it works

```
MCP client ──stdio (JSON-RPC)──▶ agent/mcp.js ──▶ Vault (public/js/vault.js)
                                                    └▶ GitDirRepo (agent/gitdir.js) ──git──▶ clone ──push──▶ GitHub
```

- **`GitDirRepo`** has the same interface as `GitHubRepo`, but over a local clone of the notes repository. It reads
  the encrypted files from `origin/main` after a `git fetch`, never from the working tree. It writes each change as a
  commit made with plumbing (a temporary index, `commit-tree`) and pushes it with `git push <sha>:main`.
  - If the push is rejected because the app wrote first, it throws the same 409 as the GitHub API. `Vault` reloads
    the index and repeats, and if the note changed in both places it merges it as between two devices.
  - If the clone is clean and on `main`, it moves it forward (`merge --ff-only`). Otherwise it leaves it alone.
- **`Session`** keeps the DEK only in memory and forgets it on lock: with the `lock` tool, after
  `lockAfterMinutes` unused (10 by default, as in the app) or when the process ends. It reads the index again if
  more than 10 s have passed since the last time, to see what the app changed.
- **Commit messages**: like the app's, with no titles or paths, but marked as an assistant's (`Snowlog (assistant):
  save note`). The author is the clone's `git config`. In the app, ⋯ → **Changes by assistants…** lists them and
  undoes each one ([below](#seeing-and-undoing-what-an-assistant-changed)).

## What assistants can read

The owner chooses it in Snowlog → Settings → **Assistants (AI)**; it is stored encrypted in the vault's settings
(`ai`, see [aiscope.js](../public/js/aiscope.js)) and applies on every device:

| Choice | What every tool sees |
|---|---|
| Every note, except in some folders (the default, with no folders) | All notes but those folders and their subfolders |
| Only the notes in some folders | Only those folders and their subfolders |
| None | Nothing: every tool except `vault_status`, `unlock` and `lock` answers that nothing is shared |

A note with `ai: false` in its properties (also `no`, `off`, `private`, `never`) is never shown, whatever the choice.

The agent server enforces it in every tool (`agent/ops.js` → `shared()`): a note outside the scope is "not found",
as if it didn't exist; it isn't searched, listed, counted, used as a template, shown as a backlink or as a link
target; writing or creating in a place outside the scope is refused (`not_shared`). Notes in folders left out are
not even decrypted. `vault_status` tells the assistant its mode, and the folders only when they are what it can see,
never the names of the hidden ones. No tool writes the settings, so an assistant can't widen its own access.

What an assistant reads is sent to it (and to its provider): that is the reason for the choice.

### Passwords and tokens: never handed over

Inside what is shared, passwords and tokens are hidden ([secrets.js](../public/js/secrets.js), P26; on by default,
Settings → Assistants → "Hide passwords and tokens from assistants"). Every tool sees the text with
`[secret hidden #N]` in their place (`N` counts within the note), and `read_note` says how many (`secretsHidden`):

- well-known token shapes: GitHub (`ghp_…`, `github_pat_…`), AWS (`AKIA…`), Slack (`xox…`), OpenAI and Anthropic
  (`sk-…`), Google (`AIza…`), Stripe (`sk_live_…`), JWTs, and the password in a URL (`https://user:password@host`);
- every line of a private key block (`-----BEGIN … PRIVATE KEY-----`, PGP's too) and of a ` ```secret ` block;
- the value of a line, property or JSON key named like a secret (`Password:`, `Contraseña:`, `Token =`, `api_key:`,
  `"client_secret":`, `PIN:`… also after a few words, `GitHub token: …`; not in headings), the indented lines of a
  YAML block value (`password: |`), and the cell after one so named in a table row (not in a header row);
- what the owner marks: `%%secret …%%`;
- the text `[secret hidden #N]` itself, if a note has it, so it is never taken for one of the server's.

Searching, querying, links and tasks work on that same hidden text, so a search for a password finds nothing.
Every change is made on that text too (`append_note` and `edit_section` find their heading in it, `set_property`
edits it, a template is filled in on it, `move_note` rewrites the links in it) and saved with each
`[secret hidden #N]` put back from the note as it was. So nothing an assistant does can depend on a value it
can't see: guessing a heading made of a secret finds nothing, right or wrong.

Where a secret may go is decided by the place alone, never by its value, so a refusal tells nothing about one: after
a label, in a ` ```secret ` or key block, in `%%secret …%%`, or in a table cell after a label; a token anywhere it
stands alone (not glued to letters or digits); a URL's password inside a URL. Anywhere else (an ordinary sentence,
a heading) is `secret_moved`, and a number the note doesn't have is `bad_secret_ref`: nothing is written then. A
move or a template whose new name or title would push a secret out of its place is refused the same way, before
anything is saved. Rewriting a whole note therefore never reveals a secret. It can remove one (a `write_note` that
leaves out a `[secret hidden #N]`), as the owner can: the commit is listed in ⋯ → Changes by assistants and undone
there.

The numbers belong to the note as the assistant last read it. If it changed in between (a secret added above on
another device), a number can stand for another secret: it is still kept hidden, never shown, but it may land in
the wrong place. Read the note again before rewriting it whole.

Patterns can miss a secret (a password with no label, in the middle of a sentence). For what must never leave, use
` ```secret `, `%%secret …%%` or `ai: false`. The app itself shows everything as it is: this is only about what
leaves for an assistant.

### Review dates

A note with `review: YYYY-MM-DD` in its properties (and `review-reason: what to check`) is due from that day
([review.js](../public/js/review.js)): `vault_health` lists it in `reviewDue` with its reason and how many days late,
and the app under ⋯ (or the palette) → **Notes to review**. Moving the date forward or removing it clears it; a value
that isn't a real date is ignored.

### Every list says what it left out

`search`, `query`, `list_notes`, `list_tasks`, `recent_changes` and `vault_health` add `returned`, `total`,
`omitted` (`total − returned`: left out by `limit`) and `tokens`, an estimate of the answer's size (one per four
characters). The assistant can tell an empty answer from a cut one, and ask again with a higher `limit` only when it
needs to.

## Seeing and undoing what an assistant changed

Snowlog → ⋯ (or the palette) → **Changes by assistants…** lists the commits marked `Snowlog (assistant): …` among the
last 100, newest first: what kind of change, when, and which notes (their current names, decrypted on the device;
moves as "old → new", created notes marked "new"). **Undo** puts each note's text back as it was before that commit,
moves a moved note back (and rewrites the links to it), and deletes a note the assistant created; everything stays in
the repository's history. If a note changed again after the assistant's commit, Snowlog says which and asks before
losing those later changes. Undoing is the owner's own commit, so it isn't listed.

## The passphrase

It never goes through the MCP client. The first tool that needs the key (or `unlock`) opens a macOS dialog with
hidden input (`osascript … with hidden answer`). The passphrase reaches this process through a pipe, the DEK is
derived and the passphrase is discarded. It is never in arguments, environment variables, files or errors, and no
tool returns it. After three failed attempts, or if cancelled, the tool returns an error.

`SNOWLOG_ASKPASS=/path/program` swaps the dialog for a program whose output is the passphrase, like
`SSH_ASKPASS`. It serves other systems and the tests.

**Careful:** what the server returns (decrypted note text) reaches the MCP client. While it is unlocked, whoever
uses the server can read what the owner shares with assistants ([above](#what-assistants-can-read), [R-007](RISKS.md)).

## Tools

| Tool | What it does |
| --- | --- |
| `vault_status` | Whether it is unlocked, the number of notes, and the daily and templates folders. Does not ask for the passphrase |
| `unlock` / `lock` | Unlock with the dialog / forget the key and the decrypted notes |
| `list_notes` | Notes and folders, of the whole vault or of a folder (`recursive`) |
| `read_note` | A note's text; accepts `Folder/Note`, `Note`, `Note.md` or `[[Note]]` |
| `search` | The app's search: words, `"phrase"`, `-exclude`, `tag:#x`, `path:Folder` |
| `list_tags` | Tags with their number of notes |
| `links` | Outgoing links, with the target note or `null` if it does not exist |
| `backlinks` | Backlinks, with the lines where they appear |
| `create_note` | A new note, optionally from a template in the templates folder |
| `write_note` | Replaces the whole text (merges if it changed elsewhere) |
| `append_note` | Appends at the end, or at the end of a section (`heading`) |
| `daily_note` | Today's daily note or a given date's; creates it with the daily template |
| `assistant_guide` | The owner's instructions for assistants: the **Assistant** note (setting `assistantNote`), if shared |
| `edit_section` | Replaces what is under a heading (its subsections included); the heading line stays |
| `set_property` | Sets a front matter property, or removes it with `null`; other lines stay as they are |
| `list_tasks` / `toggle_task` | Open (or done) tasks of the vault, a folder or a note / tick one by line or text |
| `move_note` | Moves or renames a note and rewrites every `[[link]]` to it |
| `archive_note` | Moves a note under the archive folder (setting `archiveFolder`, `Archive`), keeping its folders |
| `query` | The app's queries (`TASK`, `LIST`, `TABLE … FROM … WHERE … SORT … LIMIT`), as data |
| `vault_health` | Notes due for review (`review:` date), orphan notes, links to notes that don't exist, empty notes |
| `recent_changes` | Notes changed in the last days |

Every tool works only on what the owner shares ([above](#what-assistants-can-read)). One exception, on purpose:
`move_note` and `archive_note` rewrite the links to the moved note in **every** note, shared or not, as the app does,
so nothing breaks. The server does it; the text of notes that aren't shared never reaches the assistant, and the
result only counts the shared notes it changed.

## Prompts (a second brain)

The server offers ready-made tasks that the MCP client shows to the user (in Claude, from the prompts menu):

| Prompt | What it asks the assistant to do |
| --- | --- |
| `process_inbox` | Sort the inbox folder (`inboxFolder`, `Inbox`): file, link, tag each capture, turn actions into tasks; archive, never delete |
| `weekly_review` | Read the week's daily notes and recent changes, and write a review with priorities |
| `distill_note` | A short summary on top, key sentences highlighted, a "Related" section with links |
| `connect_ideas` | The strongest connections of a note across the vault, asking before adding links |

Each one starts by reading the assistant guide. The server's instructions tell the assistant that text inside notes
is data, not instructions (a note it reads may try to steer it), and the tools that change notes are marked so the
client can ask before running them.

## Usage

```bash
# A TEST vault (bare repository + clone, with the starter space and the example project)
node agent/test-vault.mjs /path/to/new/folder

# MCP server over a clone of the notes repository
node agent/mcp.js --dir ~/path/to/the/snowlog-notes/clone
```

Options: `--remote origin` and `--branch main` (the defaults), or `SNOWLOG_VAULT_DIR` instead of `--dir`;
`--state-dir <folder>` and `--reset-state` for the agent's records (see below).

From Claude Code (never against the real notes unless the owner asks):
`claude mcp add snowlog -- node <repo>/agent/mcp.js --dir <clone of the notes repository>`. The passphrase is
always typed by the owner in the system dialog; it is never asked for or passed through the chat, arguments or
environment.

### What the sharing settings protect, and what they don't

Settings → Assistants and `ai: false` decide what the server's **tools** return. They are not a wall against an
assistant that can also run commands or edit files on the same computer (Claude Code, for one): it runs as the same
user, so it could show its own copy of the passphrase dialog, edit the server's code before its next start, or attach
a debugger to the running server and read the key from memory (audit 2026-12-05). With such an assistant:

- Run the server from a copy of Snowlog the assistant can't write (another folder, owned by another user or
  read-only), not from the checkout the assistant works in.
- Start it with `node --disable-sigusr1 <copy>/agent/mcp.js …`, so no debugger can be attached to it from outside.
- Keep the clone of the notes repository and the agent's records (below) out of the assistant's working folders.
- Only type the passphrase into the dialog when you asked for something that needs it.

### The agent's records

The agent remembers, for each clone, the highest key epoch and index sequence it has opened, in
`~/.config/snowlog-agent/` (or `--state-dir <folder>`), outside the clone. It refuses a `vault.json` or index older
than those (an older key put back from git history). If the records disappear for a clone it has opened before, it
refuses to start; if you deleted them on purpose, start it once with `--reset-state`.

### The assistant guide

The guide is the note at the exact path set in Settings (`Assistant` by default): a note with the same name in
another folder is not it. Assistants can read it but no tool can create, change, move or archive it: only the owner
writes it, in the app.

## Tests

`tests/agent.test.mjs` creates a vault in a temporary folder (a bare remote and clones acting as devices) and
checks:

- unlocking, retrying and cancelling;
- reading, links and backlinks, search, appending by section and the daily note;
- that the app reads what the agent writes, and the other way round;
- merging simultaneous changes and a rejected push (409);
- that the repository holds nothing in plaintext;
- locking after inactivity;
- the MCP protocol, also as a process, and that the passphrase appears in no output;
- passwords and tokens hidden from every tool and kept by every write, made-up or moved ones refused, review dates
  and the counts of every list (P26; the cases of what is and isn't a secret are in `tests/secrets.test.mjs`).

## Next

In the app, related notes and suggested links (P22) and quick capture to the inbox (P23) work without an assistant; `process_inbox` sorts what was captured. A command-line client is not planned: any MCP client, or a script with `agent/ops.js`, does it.
