# P08 — Footnotes, highlights and block references

- **Stage:** S4
- **Status:** ✅ done
- **Issue:** —
- **Dates:** 2026-12-02 → 2026-12-02
- **Owner approvals:** 2026-12-02 "empieza con S4, S5"

## Goal
Notes written in other Markdown apps keep reading right, and a single paragraph can be linked to and shown inside
another note.

## Scope
**In:**
- Footnotes: `text[^1]` and `[^1]: the note` (continuation lines indented); numbered in the order they are first
  referenced, listed at the end, with a jump to the note and back. Undefined references stay as text; definitions in
  code are left alone; inside callouts they are numbered with the rest of the note.
- Highlights `==text==`: they already worked; kept and tested.
- Block references: `^id` at the end of a paragraph, list item or heading; `[[Note#^id]]` opens the note at that
  block (and `[[Note#Heading]]` at the heading, which did not work before); `![[Note#^id]]` shows that block inside
  the note (up to three levels deep), with a link to its source.
- `blockText(md, id)` in `markdown.js`, and the panels (backlinks, related, suggested) refresh after each save.

**Out:**
- Autocomplete of block ids after `[[Note#^`: later, if it is missed.
- Embedding a whole note (`![[Note]]`): it stays a link, as before.

## Acceptance criteria
- [x] Footnotes numbered, gathered, not in code, undefined ones as text (`markdown.test.mjs`).
- [x] `^id`, `[[Note#^id]]`, `![[Note#^id]]` and `blockText` (`markdown.test.mjs`).
- [x] In the browser: the embedded block shows, the link to a heading and to a footnote scroll to it.

## Security impact
- None new: everything still goes through the escaping renderer; block and footnote labels are `[\w-]+`; an
  embedded block is another note's text, rendered the same way.

---

## Result
- **What was done:** as in *In*.
- **How it was tested:** `npm test` (221); in the browser (local mode) with two notes: the embedded block, a link to
  a heading and a footnote jump.
- **What was left out and why:** as in *Out*.
- **Lessons learned:** footnotes need the whole note (definitions after references), so the outermost `render` call
  owns them and the inner ones (callouts) only read them.
- **PR:** see the development → main PR.
