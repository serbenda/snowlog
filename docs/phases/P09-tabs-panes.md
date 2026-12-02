# P09 — Tabs and a second pane

- **Stage:** S4
- **Status:** ✅ done
- **Issue:** —
- **Dates:** 2026-12-02 → 2026-12-02
- **Owner approvals:** 2026-12-02 "empieza con S4, S5"

## Goal
Going back and forth between notes is one click, and one note can be read beside the one being written.

## Scope
**In:**
- Tabs: the notes opened lately (up to 12, kept on this device as note ids), shown when there are two or more;
  click to switch, × or the middle button to close (the neighbour opens), Ctrl+click to open in the second pane;
  "Close this tab" in the palette. Renamed or deleted notes follow.
- The second pane: Ctrl+click (Cmd on a Mac) on a link or a tab, or "Open this note in the second pane" in the
  palette, shows that note beside the open one, in reading (with its embeds, diagrams, tables and queries), at the
  heading or block the link names. Links inside it open there; "Open here to edit" moves it to the main pane. It
  follows saves of that note. On a phone it is not shown (links open as usual).
- Emptied on lock, like the rest of the view.

**Out:**
- Editing in both panes at once: one editor keeps saving, merging and conflicts simple; the second pane is for
  reading while writing.
- More than two panes, and dragging tabs to reorder.

## Acceptance criteria
- [x] In the browser: tabs open, switch and close; Ctrl+click on a link to a heading opens the second pane there,
  with its footnotes; "Open here to edit" and close work.
- [x] e2e (23) pass with the tab bar and the pane in the page.

## Security impact
- None new: the second pane uses the same renderer and the same decrypted cache; the tab list holds only note ids
  (random, no titles) in `localStorage`, like "last note" already did.

---

## Result
- **What was done:** as in *In*.
- **How it was tested:** in the browser (local mode) with four notes; `npm test` (225), e2e (23).
- **What was left out and why:** as in *Out*.
- **Lessons learned:** a reading-only second pane gives most of what side-by-side is used for without a second
  editor.
- **PR:** see the development → main PR.
