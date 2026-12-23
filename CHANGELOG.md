# Changelog

All notable changes to Snowlog. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and versions follow [SemVer](https://semver.org/).

## [Unreleased]

### Changed
- **Editing a large note stays smooth** (P33): typing in a long note no longer re-colours and re-measures the whole
  document on every keystroke — only the lines you actually changed are repainted. Very large notes (past ~100 000
  characters) show plain text while editing to stay responsive; reading mode still renders them in full. Normal notes
  look and save exactly as before.
- **The element lock in drawings is now a true invariant** (P32, from the engine): a locked element is never moved,
  resized, rotated, re-bound, restyled, re-grouped, reordered or deleted, however it was selected or reached.
- **The offline cache no longer grows without bound** (P31): if you use Snowlog with several notes repositories over
  time, it now keeps the offline copy of only the most recently used ones and prunes older, inactive ones. The
  repository you are using and any repository with changes not yet uploaded (or a drawing still pending) are never
  pruned. This happens quietly and can never block unlocking or lose unsynced work.
- **Accessibility and mobile pass** (P29): modal dialogs trap focus and make the background inert; closed mobile
  sidebars leave the keyboard/screen-reader order; the note graph is keyboard-navigable, exposes a list and
  honours reduced motion; the tree, tabs and menus have full keyboard models; dark "delete" buttons and form
  borders meet contrast; long dialogs scroll on small screens with safe-area padding; the drawing editor's
  presentation bar no longer clips at 375px.
- Folder deletion now lists every kind of item it will remove (notes, drawings, images, PDFs, subfolders).
- A stalled GitHub request times out and offers Retry instead of a permanent "busy" state; a read-only or
  conflicted drawing shows a durable indicator, not just a passing toast.
- The app starts from its cached shell first (faster offline/flaky-network start); each open serves one consistent
  version (a new deployment is picked up on a later open, never mixing a new page with old code).

### Added
- **Drawings are navigable with a screen reader** (P32): the drawing editor now exposes an off-screen list of the
  drawing's elements, each named by its type, its text and its frame/group/locked state, in reading order and kept
  in sync with the drawing and the selection; arrow keys move through it and select each element on the canvas. The
  list, its instructions and the element names follow the app's language (also in es/fr/pt/de/it/zh/ja). The drawing
  surface is now the labelled "application" for direct keyboard drawing, while the rest of the editor reads as an
  ordinary document.
- **First run guides you to your notes repository** (P30): if you sign in with a token but the notes repository
  does not exist yet (or the token cannot see it), Snowlog no longer dead-ends on a "cannot be found" error — it
  offers to create a new private repository for you (after you confirm) or to pick one you already have. A token
  without permission to create repositories is told so clearly, with the option to create it yourself on GitHub or
  choose an existing one.
- **The drawing editor speaks your language**: its tools, style controls, help, status and screen-reader labels
  now follow the app's language (also in es/fr/pt/de/it/zh/ja), not only English.
- **Passwords and tokens never reach an AI assistant** (P26): the agent server hands it `[secret hidden #N]` in their
  place (token shapes, the value after "Password:" or "API key:", private keys, and what you mark with
  `%%secret …%%` or a ```secret block), and puts them back when it writes the note. On by default; Settings →
  Assistants.
- **Review dates**: `review: YYYY-MM-DD` (and `review-reason`) in a note's properties; ⋯ → **Notes to review** lists
  the ones due, and an assistant sees them in `vault_health`.
- Every list an assistant gets says how much it holds and how much it left out (`returned`, `total`, `omitted`,
  `tokens`).
- **Related notes and suggested links** in the right panel: the notes closest to the open one (shared tags, links
  and rare words) and the titles it mentions without a link, with "Add link". Worked out in the browser, with no AI
  and no network.
- **Footnotes** (`[^1]`), and **block references**: `^id` at the end of a paragraph, `[[Note#^id]]` opens the note
  there, `![[Note#^id]]` shows that block inside another note. Links to a heading (`[[Note#Heading]]`) now open at
  the heading.
- **Properties editor** (note menu, palette, or a click on the properties): name, type and value per property;
  only what changes is written. **Tables sort** by a column with a click, in reading and in query results.
- **Diagrams from text**: a ` ```diagram ` block (a list, `A -> B` lines) or a ` ```mermaid ` flowchart is drawn in
  reading, hand-drawn like the drawings, offline.
- **Tabs** for the notes opened lately, and a **second pane**: Ctrl+click (Cmd on a Mac) on a link shows that note
  beside the one you are writing.
- **On the phone**: a Markdown toolbar above the keyboard while writing, and swipes from the edges for the panels.
- **Quick capture** (Ctrl+Shift+Space, a ribbon button or the palette): a new note in the inbox folder with the time
  it was captured. On Android, with Snowlog installed, share a page or text to it from any app.
- **Shared vaults** (⋯ → Shared vault): the creator shares an encrypted vault in an organization's repository;
  colleagues ask to join with their own passphrase, and a member lets each one in after comparing a short code with
  them. Removing someone encrypts everything again with a new key that only the others receive. Names stay inside
  the encrypted index. Everyone using a shared vault needs this version or a later one: older versions can't open it.
- **Company rules** for a company's own copy (`config.js` → `policy`): whose repositories can hold notes, the
  longest lock, notes outside GitHub, the portable files, backups (all, encrypted only, none) and the agent server.
- For a company's security team: a security white paper (how notes are protected and where data goes), an
  accessibility conformance report (WCAG 2.2 AA), and an SBOM (CycloneDX) of each release.
- The system's "reduce motion" setting turns off the interface's transitions.
- **A pen while presenting a drawing** (P28, from bsketch), next to the laser pointer: draw on the slide with a
  finger, a stylus or the mouse (P); C clears it, L goes back to the laser. The ink is never saved in the drawing.

### Fixed
- **Nothing in a drawing is cut when it opens again** (P28): a change that would pass what a drawing can hold
  (20,000 elements, 5,000 points per line, 10,000 characters per text, 500 pictures or 60 MB of pictures) is not
  done, with a notice; a save past it fails and keeps the change; a `.sketch` or `.excalidraw` file past it is not
  attached; a drawing already past it (from another app or an old backup) opens read-only, so saving can't cut it;
  and if the changes from another device would take a drawing past it, your version is kept and the other one is
  saved as a copy beside it. A drawing with a picture that isn't a PNG, JPEG, GIF or WebP (an SVG, say) or is
  damaged says so, and is refused on import or opens read-only in the same way.
- A drawing that can't be read (offline, damaged) shows an error instead of an empty drawing whose first stroke would
  have been saved over it; opening a note or anything else afterwards shows it in place of the error.
- **Renewing a recovery code now revokes the old one for later content:** solo and shared vaults rotate the data key
  and re-encrypt everything (after uploading what is being written); shared vaults remove the old recovery identity
  in that same commit. The passphrase-change text says an old copy in Git history still opens with the old
  passphrase, and what to do: change the encryption key, or, in a shared vault, get a new identity.
- Offline saves are durable as one encrypted transaction and report when they were not stored; unreadable outboxes
  are kept for a later unlock, also across a key rotation. A drawing whose save is pending or failed at lock is kept
  encrypted and offered after unlocking, merged with what another device saved meanwhile.
- Locking warns before it wipes a note that could be neither saved nor stored (it locks anyway after a minute).
- A browser without IndexedDB, or with a full disk, still unlocks, reads and saves: the local cache is best effort.
- Concurrent saves recheck path uniqueness, replay fingerprints and assistant access against the index they commit;
  settings only patch the fields changed (the assistants' access field by field); an assistant's move and every
  rewritten link are one commit.
- A drawing is saved once per change, so a save can't undo what was merged from another device.
- Assistants no longer expose secret-bearing paths (when hiding is on) or out-of-scope home, daily or templates
  settings; ambiguous basenames are refused, templates are found in the templates folder first, a note deleted
  elsewhere is reported as such, caches follow the full note revision, and offline agent writes cannot append twice.
- Newly entered GitHub credentials must be fine-grained tokens. Imports read eight files at a time; backup and key
  rotation refuse more than 512 MB of attachments with a clear error; timed-out service-worker requests are aborted.
- Stale security metadata is not retried after a conflict, and note or attachment ciphertext fetched while resolving
  a conflict is checked for replacement before it is decrypted.
- A query's own words ("Note", "No results.") are shown in the interface's language.
- The keyboard can leave the editor: Esc, then Tab (Tab alone indents). Esc closes a link preview.

### Security
- **Hostile drawings in a shared vault use less memory** (P28, the drawing engine from bsketch 00dba50): a
  picture's size is read from its header and a new one over 50 megapixels is refused before decoding, decodes stay
  within a hard pixel ceiling (a picture whose header claims more is never decoded), Excalidraw points and library items are cut before they are read, the undo history is
  bounded by size, and a drawing that closes forgets its pictures.

## [1.2.0] - 2026-12-02

### Added
- **Chinese (simplified) and Japanese**: the whole interface, the help, the welcome note and the drawing templates.
  Search finds their words without spaces, tags work in them, and the word count counts each character, as word
  processors do.

## [1.1.0] - 2026-12-02

### Added
- **German and Italian**: the whole interface, the help, the welcome note of a new vault and the drawing
  templates, chosen in Settings or taken from the browser.

## [1.0.0] - 2026-12-02

### Added
- **Ready to release:** [SUPPORT.md](SUPPORT.md) (only the latest version gets fixes; every vault keeps opening),
  `scripts/set-version.mjs` (the version everywhere at once) and [RELEASING.md](docs/RELEASING.md); the release carries
  the three executables and both portable files, each with its signed provenance. A vault made by this version is in
  the compatibility tests.
- **See and undo what an assistant changed:** the agent server marks its commits as an assistant's, and ⋯ →
  **Changes by assistants…** lists them with the notes they touched and undoes each one (asking first if a note
  changed since).
- **The assistant as the vault's helper** (agent server): edit a section or a property, list and tick tasks, move or
  archive a note with its links rewritten, run queries, find orphan notes and broken links, recent changes, the
  owner's **Assistant** note of instructions, and ready-made prompts (process the inbox, weekly review, distill a
  note, connect ideas).
- **What AI assistants can read** (Settings → Assistants): every note except some folders, only some folders, or
  nothing; a note with `ai: false` in its properties is never shown. The agent server enforces it in every tool and
  no tool can change it ([AGENT_ACCESS.md](docs/AGENT_ACCESS.md)).
- **The portable file for GitHub** (`snowlog-portable-github.html`): for computers where nothing can be installed.
  The same single file, opened from disk, opens the encrypted vault on GitHub with a personal token; it connects
  only to the GitHub API. The offline portable file doesn't change ([PORTABLE.md](docs/PORTABLE.md)).
- **Any GitHub and any repository:** each person types their own notes repository at sign-in (remembered on the
  device; switching forgets what the device kept for the previous vault). A company can run its own copy against
  GitHub Enterprise Cloud or Server with `node scripts/configure-site.mjs`, which sets the addresses and the CSP
  together ([SELF_HOSTING.md](docs/SELF_HOSTING.md)).
- **French, Portuguese and Spanish**, chosen in Settings (on each device) or taken from the browser: the whole
  interface, the help, and the welcome note of a new vault. As in bsketch.
- **Help inside the app** (press **?** or "Help" in the command palette): a short guide (encryption, the recovery
  code, offline, links and tasks, backups) and every keyboard shortcut.
- **The vault format is documented and kept** ([docs/FORMAT.md](docs/FORMAT.md)): every vault made by an earlier version
  opens in later ones, tested with a vault made by each version that changed the vault code.
- From the same engine: speaker notes per frame (N while presenting) and a timer; elbow arrows that go around the
  shapes in their way; templates in French and Portuguese.
- **The drawing library** (Shift+L in a drawing): pieces kept to reuse in any drawing, shared between devices. In a
  GitHub vault it is one more encrypted file (`.snowlog/library.enc`, encrypted again when the key is rotated); in a
  folder, a plain `.snowlog/library.bsketchlib`.
- **Drawing templates** in the command palette ("New drawing from a template: …"): flowchart, decision,
  architecture, mind map and org chart.
- **MCP server and script access** (`agent/`, see `docs/AGENT_ACCESS.md`): list, read, search, follow links and backlinks, create notes (also from a template), append at the end or to a section, and the daily note, encrypting and decrypting locally with the same modules as the site. It works on a clone of the notes repository: each change is a commit pushed with git, and if the app wrote first it is merged as between two devices. The passphrase is asked for in a system dialog and never reaches the client; the key only lives in memory and is forgotten after 10 minutes unused. `agent/test-vault.mjs` creates a test vault.
- **Desktop version with Tauri** for Windows (an `.exe` that opens without installing), macOS (an `.app` for Intel and Apple Silicon) and Linux (AppImage): a window of its own with the site inside, no browser. The "Desktop" workflow builds it and leaves it as an artifact. Unsigned: on company computers the antivirus may block it; for those cases the portable HTML version remains.
- **Drawings changed on two devices are merged** element by element: if one moves a box and the other adds a diamond, both stay without creating copies. Only if both change the same element differently is the other version also kept apart. This also applies to a folder on the computer (changes made outside).
- **Search finds drawings** by their name and by the texts inside them, and when a drawing is open, "Backlinks" shows the notes that embed it.
- Drawings with the keyboard (create, go through, move, resize and rotate without a mouse) and smoother with many elements (sketch engine updated).
- Drawings: handwriting, text inside shapes (double click), arrows attached to shapes, rotate, group, align and distribute (sketch engine updated). In the portable version texts use the system cursive, because its CSP allows no fonts.
- **Hand-drawn drawings** (engine from [sketch](https://github.com/serbenda/sketch)): "New drawing" creates a `.sketch` in the drawings folder and opens it on a whiteboard with rectangles, diamonds, ellipses, arrows, lines, pencil, text and eraser; undo, zoom and light and dark themes. "Insert a new drawing" adds `![[Drawing….sketch]]` to the note, shown as an image in reading mode and opened when clicked. They are stored encrypted like any attachment. Attaching an `.excalidraw` converts it to `.sketch`. `scripts/update-sketch.mjs` copies the engine from the sketch repository.
- **Change the encryption key** ("Passphrase and recovery…" → "Change the encryption key"): every note, attachment and the index are encrypted again with a new key in a single commit, and a new recovery code is generated. Earlier keys are kept encrypted with the new one in a keyring, so the history is still readable. Other devices ask for the passphrase when saving or entering, and what they were writing is not lost: it is uploaded after unlocking.
- If the passphrase is changed on another device, this one asks for the new one when unlocking (before, the old one still worked here).
- **Automatic merging:** if the same note changes on two devices (or outside Snowlog, in the portable version) in different parts, both changes are combined without copies. If both add lines at the same place, both stay. Only when the same lines change differently is the other version kept as a copy, as before.
- Much faster first entry on a new device: notes are downloaded in blocks of 100 (GitHub GraphQL) instead of one by one. With 1,000 notes and 150 ms of latency, the full index goes from 17.5 s to 2.9 s. If GraphQL is unavailable, it works as before.
- **Browser tests** (`npm run test:e2e`, and in CI on every push and PR): create a vault, write, lock and enter again with nothing in plaintext in the repository; a note's HTML does not run and the CSP does not complain; examples, search and renaming with links; and the portable version from disk with no connection at all. They drive Chrome directly over the DevTools protocol, with no dependencies.
- **Moving notes between the portable and the online version:** "Import a backup (.snowlog or .zip)…" accepts the online encrypted backup and the portable `.zip` (or "Export unencrypted"). It can import into a separate folder or as is, with folders and attachments.
- Portable version on Firefox and Safari (and any browser that cannot pick folders): "Store inside the browser" keeps the notes in IndexedDB (or localStorage if there is none) and they are still there when the file is opened again.
- Folders on the computer: Snowlog detects what changes from outside (another editor, OneDrive, Dropbox…) when coming back to the window and every 10 s. It updates the tree and the open note; if the open note is deleted outside while typing, what was written is saved in "Recovered".
- **Kanban boards** on plain Markdown (`## Column` and `- [ ] card`, with `kanban-plugin: basic` or `kanban: true` in the properties): drag cards between columns; add, edit, tick and delete cards; and create, rename, move and delete columns. "New Kanban board" in the menu and the palette. The text stays editable with Ctrl+E.
- **Graph view** (Ctrl+G or the ribbon button): notes and links with a force-directed layout, zoom, drag, neighbors highlighted on hover and a note opened on click. "Graph of this note" shows only the note and its neighbors (1 to 3 hops); notes without links can be hidden.
- **Command palette** (Ctrl+P or the `>_` button): every action by name, ignoring accents and case, with the most recent first. Ctrl+O still opens notes.
- **Bookmarks:** "Add to bookmarks" in the note or tree menu, and a Bookmarks tab in the left panel. They follow the note on rename or move and are shared between devices (they go in the encrypted settings).
- **Preview** of a note when hovering over a `[[link]]` in reading mode.
- **Settings** inside the app (gear button or ⋯ menu): dashboard, daily folder and template, open today's note on start, templates and attachments folders, minutes until lock, days between backup reminders, and theme (automatic, light or dark). Online they are stored encrypted in the vault and apply on every device; locally, in a JSON file inside the folder. `config.js` stays as the defaults.
- A security document: what Snowlog protects and from whom, what stays on the device, the CSP, the review's findings and the accepted risks (now `docs/THREAT_MODEL.md`).
- The online version works offline: the site is stored in the browser (service worker) and opens without a network; notes already downloaded can be read and edited, and new ones created. What is written stays encrypted on this device and is uploaded when the network is back, with the usual conflict detection. The status bar says so: "Offline · 2 changes to upload". Renaming, deleting, moving or attaching while offline says a network is needed (except renaming a note created offline).
- It can be installed as an app from the browser (web manifest).
- An encrypted local cache (IndexedDB) of the online version's notes and attachments: only what changed is downloaded. With 1,000 notes, entering takes under half a second and search is ready in under 1 s; on a new device, the first time everything is downloaded in the background (10 at a time) while you can already work. "Sign out" and "Forget this device" delete it.
- Search says how many notes match even when it only shows the first 200, and how many it has decrypted while it prepares the index.
- Backups: "Encrypted backup" downloads a `.snowlog` file with every note and attachment encrypted, which opens with the passphrase or the recovery code, without GitHub. Importing it brings it into a separate folder or downloads it as an unencrypted `.zip`; it also works in the portable version, offline. Locally, the backup is the usual `.zip`.
- A reminder when 7 days pass without a backup (`backupReminderDays` in the configuration), with "Back up now" or "Tomorrow".
- Locking also clears the notices on screen.
- "Passphrase and recovery…" in the ⋯ menu: change the passphrase (asks for the current one) and generate a new recovery code (the previous one stops working). Only the key is re-wrapped; notes are not re-encrypted. Changing it applies the configured PBKDF2 iterations if they are more.
- Version history of each note (menu ⋯ › "Version history…"): a list of versions with dates, a preview, how many lines differ from the current one, and a button to restore (restoring deletes nothing from the history). Online they are read, encrypted, from the repository's commits; locally a copy is kept in `.history/` at most every 10 minutes (the last 50 per note).
- No change is lost between devices: if the same note changed elsewhere since you opened it, saving keeps your version and the other goes to a copy "Note (other device YYYY-MM-DD HHMM)", with a notice that opens it. If it was deleted on another device, saving it restores it. In the portable version the same happens when the folder is synced (OneDrive, Dropbox…) and the file changed outside.
- Attachments: paste or drop images and PDFs into the editor (or "Attach an image or PDF…" in the menu). They are saved in the attachments folder and inserted as `![[name]]`; in reading mode the image shows (`![[photo.png|300]]` sets the width) or a PDF card to open it. Online they are encrypted (`a/<id>.enc`); in the portable version they are normal files. At most 20 MB per attachment.
- Attachments appear in the tree (open, insert into the note, delete), move with their folder and go into the `.zip` backup.
- Search across all notes (Ctrl+Shift+F): ignoring accents and case, with each match's snippet highlighted; supports `"phrase"`, `-word`, `tag:#tag` and `path:folder`. Clicking a result opens the note with the text selected.
- A tags panel with the number of notes for each; clicking a tag searches its notes.
- A left panel with tabs: Files, Search and Tags.
- Editor: Markdown highlighting while typing (color only, the text does not move); Enter continues lists, tasks and quotes, and on an empty item leaves the list; Tab and Shift+Tab indent.
- Editor: typing `[[` suggests notes; if the note does not exist, it can be created from there.
- Shortcuts: Ctrl+B (bold), Ctrl+I (italic), Ctrl+K (link) and Ctrl+Enter (tick or create a task), with normal undo.
- Renaming or moving a note or folder updates the `[[links]]` that point to it in every note (a single commit online).
- Reading mode: the frontmatter shows as properties (with tags, lists and checkboxes).
- Markdown tables with alignment, empty cells and escaped `\|`.
- Callouts (`> [!info]`, `[!warning]`, `[!danger]`…) with colors, aliases and a foldable version (`+`/`-`).
- `#tag` tags in the text and in tasks.
- Project instructions for Claude, a context document, a Definition of Done and commands in `.claude/commands/`.
- A CI check of commit authorship.
- Daily note: a **Today** button (Ctrl+D); it opens by itself on entry and is created from the daily template.
- Templates with `{{title}}`, `{{date:FORMAT}}` and `{{time}}`: "Insert template" and "New note from template".
- Dataview-style queries in ```` ```dataview ```` blocks: `TASK`, `LIST` and `TABLE` with `FROM`, `WHERE`, `GROUP BY`, `SORT` and `LIMIT`.
- Tasks ticked with a click in reading mode and from a query's results; the change is saved in its note.
- A right panel with a monthly calendar (dots on the days with a note) and backlinks.
- A dashboard with `cssclasses: dashboard`: top-level lists show as columns.
- "Set up my space": creates the dashboard, the daily folder, projects, templates (daily note, note, project, meeting, knowledge pill and procedure) and an archive.
- Import a folder of Markdown (for example, an existing vault): it is encrypted in the browser and uploaded in batches.
- **Portable version** `snowlog-portable.html`: a single file that opens with a double click in Chrome or Edge, with nothing to install and no internet. Notes are `.md` files in a folder on the computer; the CSP forbids any connection.
- Local mode in the online version too: "Use notes on this computer, without GitHub".
- Export a copy (`.zip`) of every note, in both versions.
- What is deleted in local mode goes to `.trash` inside the folder.
- GitHub Actions builds the portable version and publishes it at `https://snowlog.bendi.dev/snowlog-portable.html`.
- "Load examples": an example project (Recipe website) with 4 stories, a board, a meeting, a knowledge pill and linked daily notes, to see how to organize.

### Changed
- **Access to GitHub is a personal token only: no sign-in service.** "Sign in with GitHub" and its Cloudflare Worker
  are gone; Snowlog talks only to GitHub. The sign-in screen opens GitHub's form already filled in (one year,
  *Contents: read and write*), refuses classic tokens, and Snowlog reminds you two weeks before the token expires;
  ⋯ → **Change the GitHub token…** renews it, checking the new one first ([ADR 0011](docs/decisions/0011-token-only-access.md)).
- **License:** all rights reserved, with no use by AI or automated tools ([LICENSE](LICENSE),
  [ADR 0007](docs/decisions/0007-proprietary-license.md)); every source file carries the notice.
- **Drawings get bsketch 1.3's engine:** frames clip what lies on them, a presentation mode (Shift+P) shows the frames
  one by one with a laser pointer, and arrows bend by dragging their middle.
- **Drawings get bsketch's latest engine:** pictures (insert, paste or drop), frames, text to diagram without AI
  (paste an indented list, a Mermaid flowchart or `A -> B` lines on a drawing), Ctrl+arrow keys to chain the next
  shape, animated flow arrows, and copy and paste of drawings' pieces between tabs.
- **Drawings use the latest bsketch engine** (the project was renamed from sketch to
  [bsketch](https://github.com/serbenda/bsketch)): elbow and curved arrows and lines, arrowheads at either end, three
  fonts for text (hand, normal, code), and the grid when resizing and rotating.
- Security: the CSP only allows connecting to the GitHub API; Trusted Types are required for all rendered HTML; Snowlog does not start inside an iframe; locking also clears the tab title, the breadcrumbs and open dialogs; open folders are remembered encrypted.
- Grouped saves: online, a save happens after 4 s without typing (before 2.5 s) and at most every 30 s while typing non-stop, so there are fewer commits and nothing is lost; switching tab or app saves at once. Locally, 1 s.
- Snowlog is published at `https://snowlog.bendi.dev`.
- In done tasks only the text is struck through, not the checkbox or the space.
- The outline and the word count ignore the frontmatter.
- Lists nest by the real indentation (2 or 4 spaces, or tabs).
- Links and tags written inside `code` no longer count as links or tags.

### Removed
- **Catalan** is no longer offered: the languages are English, Spanish, French and Portuguese, with German and
  Italian, then Chinese and Japanese, planned. A Catalan browser gets its next language.

### Fixed
- **Things left in English in the other languages** (found in the owner's device checks, D1): a new note was called
  "Untitled", the calendar showed "December 2026" and English day names, the edit button's label and the dates in
  the history were English; also "Recovered", "Board" and new drawings' names, and the lock and sign-out buttons'
  labels. Now in the interface's language.
- The desktop app on macOS (and Linux) can't open folders; its message no longer tells you to use Chrome or Edge, and
  says the notes stay inside the app.
- The agent server's idle lock no longer fires in the middle of a long operation.
- Locking right after saving the settings no longer shows the previous settings when unlocking: the lock waits for
  every write in flight.
- Accessibility (axe-core on the unlocked app): the calendar is a labelled group of day buttons instead of an
  incomplete ARIA grid; the switcher and palette lists have a name; dialogs keep the form's own role; faint text meets
  4.5:1 contrast; the app has a level-one heading.
- A Kanban board whose column title held a carriage return or a line separator could no longer be opened.
- **Two devices saving in the same millisecond no longer overwrite each other.** A note's or drawing's version was
  only its date, so two saves that landed in the same millisecond looked like the same version and the second one
  silently replaced the first. Each save now also records a random `rev`; versions written before keep working.
- The ⋯ menu opens below its button without covering it (before, with the menu open it could not be clicked again).
- Boards on a phone: one column per screen, with scrolling that snaps to each column.
- The ⋯ menu no longer goes off screen (it has its own scrolling) and closes when a keyboard shortcut is used.
- With many notes, the tree no longer stretches the whole page: each panel scrolls on its own.

### Security
- **An older index, note or attachment put back in the repository is noticed:** the index carries a sequence that
  only goes up, and each note and attachment has its file's fingerprint in it. A device refuses an index older than
  the one it saw, and a file that isn't the version the index expects (R-002).
- **The key file can no longer weaken or roll back the encryption** (independent review, [P02](docs/phases/P02-security-review.md)):
  the passphrase's key-derivation work is checked before use (a changed `vault.json` can't make a new passphrase cheap
  to crack, nor hang unlocking), and each key slot carries a sealed counter so a device refuses an older `vault.json`
  put back in the repository (for example the one from before a key rotation).
- A note with an unusual code fence (```` ```js title ````, ```` ```` ````) no longer freezes the app.
- A note whose file was deleted in the repository shows an error instead of an empty note.
- Locking no longer waits for a stalled save; the text waits encrypted on the device.
- The agent server tells AI clients which tools change notes, and locks 8 hours after unlocking at most.
- **bsketch's drawing engine after its pre-2.0 audits** (serbenda/bsketch `0a573ca`). A hostile drawing in a vault can
  no longer use up the page's memory or freeze it: hachure and elbow routing have a budget per drawing, presentations
  and PDFs are capped at 500 slides, libraries share their pictures, and text to diagram parses in linear time.
  Texts with control characters no longer break an exported SVG.

## [0.1.0] - 2026-11-09

### Added
- End-to-end encryption with WebCrypto: a data key wrapped with the passphrase and a recovery code.
- A vault in a private GitHub repository: an encrypted index and one encrypted note per file, with a random name.
- One atomic commit per save, with a retry on simultaneous writes.
- Sign-in with a personal token or with GitHub (GitHub App and Cloudflare Worker), with automatic refresh.
- An interface with a ribbon, a tree with folders, an editor, reading mode, a quick switcher, an outline and a status bar.
- Automatic lock after 10 minutes of inactivity.
- Tests with `node --test`, publishing to GitHub Pages with GitHub Actions, and a setup guide.
