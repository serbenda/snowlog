# P33 — Responsive editing in large notes (incremental highlight)

- **Stage:** S3
- **Status:** ✅ done
- **Issue:** —
- **Dates:** 2026-12-22 → 2026-12-22
- **Owner approvals:** 2026-12-22 the owner asked to keep working through the audit's deferred backlog; this is the
  editor-performance item recorded in the 2026-12-07 audit as *"Large text notes do full-document work per keystroke —
  full re-highlight (editor.js), height measure (app.js); cap/viewport-ize past a size threshold"* (related to P29's
  deferred "incremental indexing").

## Goal
Typing in a large note stays smooth. On every keystroke the editor re-highlighted the **whole** note (`editor.js` →
`highlight`, re-tokenizing every line and rebuilding every node of the highlight `<pre>`) and re-measured the whole
document's height (`app.js` → `autosize`, resetting the height to `auto` and reading `scrollHeight`). P33 makes that
work bounded by the size of the edit, not the size of the note — without changing what a note looks like or how it is
saved for normal-size notes.

## Scope
**In (Snowlog's own code only: `public/js/editor.js`, `public/js/app.js`, tests):**
- **Incremental, line-based highlight.** Highlighting is already line-oriented; the only state carried across lines is
  "inside the frontmatter" and "inside a code fence". `editor.js` exposes that one line at a time (`hlLine`) and as a
  per-line array (`highlightLines`); `highlight(text)` is now `highlightLines(text).join('\n')`, so its output is
  byte-for-byte what it was. The highlight `<pre>` is rendered as one `<span class="hl-line">` per line (each ending in
  its newline, so the rendered text is identical). On repaint, `diffLines(prev, next)` finds the changed run of lines as
  a common prefix/suffix, and `paintHighlight` rebuilds only those line nodes. Typing within a line rebuilds one line
  node instead of all of them.
- **Graceful degradation past a size threshold.** `HL_PLAIN_CHARS` (100 000 characters) is a named constant: at or above
  it a note is shown as plain escaped text (no per-line tokenizing) while editing, so even a pathologically large note
  stays responsive. Reading mode still renders it fully (`markdown.js` is untouched).
- **Cheaper height measure on the keystroke path.** `autosize(grewOnly)` gains a fast path: when the text only got
  longer (an insertion), its height can only need to increase, so it skips the `height = 'auto'` reset (a full-document
  reflow) and only grows when the text now overflows. Any other change (a deletion, a shrinking paste, opening a note,
  switching mode) takes the original reset-and-measure path, which is always correct. The input handler passes
  `editor.value.length > hlLastLen`.

**Out (noted so the phase does not grow):**
- A full editor rewrite or CodeMirror-style viewport virtualization.
- Moving highlighting or indexing to a Web Worker.
- Any change to `markdown.js` output, the stored bytes, the crypto/vault format, or the assistant contract.

## Acceptance criteria
- [x] For a normal note, `highlight(text)` is identical to before (same spans, same escaping) — existing
  `editor.test.mjs` highlight test still passes, and `highlightLines(text).join('\n') === highlight(text)`.
- [x] Typing one character in a large (1 000-line) note rebuilds only a couple of line nodes, not the whole document
  (e2e MutationObserver on `#editor-hl`), while headings/links are still coloured.
- [x] Caret, selection and scroll are unaffected by the repaint (e2e: caret advances by one, view does not jump).
- [x] Past `HL_PLAIN_CHARS` the note degrades to plain text (no colour spans) but is still shown in full (unit + e2e).
- [x] `diffLines` region logic covered by unit tests (edit/insert/delete, reconstruction).
- [x] `npm test`, `npm run test:e2e`, Semgrep `p/default`, the record/guard/githook checks and both portable builds pass.

## Plan
1. `editor.js`: extract the per-line body into `hlOther`/`hlLine` with explicit `{ front, fence }` state; add
   `highlightLines`, keep `highlight` as the join; add `HL_PLAIN_CHARS` degradation and `diffLines`.
2. `app.js`: render the highlight `<pre>` as one `hl-line` node per line; make `paintHighlight` diff-and-patch; add the
   `grewOnly` fast path to `autosize` and wire `hlLastLen` through the input handler; reset the cache on lock
   (`resetHighlight`).
3. Tests: unit (`highlightLines`/`diffLines`/threshold), e2e (large-note bounded repaint + caret/scroll + threshold).

## Security impact
None. Editor UX/performance only. No new entry point, input surface, dependency, network call or stored data. The
highlight layer is still built from DOM nodes (text as text nodes via `spansToNodes`), never `innerHTML`, so a note's
text still never reaches an HTML parser; the escaping in `hlInline`/`escapeHtml` is unchanged. The P26 secret-hiding
path (`secrets.js`, `aiscope.js`) is not in the editor-highlight path and is untouched. `markdown.js` output, the stored
bytes and the crypto/vault format do not change.

## Risks and open questions
- The highlight cache (`hlMarkup`/`hlLineNodes`) could drift from the live DOM. Mitigated: `paintHighlight` checks the
  cache against the live node count and falls back to a full rebuild if they ever disagree, and `resetHighlight` clears
  it on lock/logout (the only other writer of `#editor-hl`).
- Wrapping each line in an (unstyled, inline) `hl-line` span could in theory shift layout. It does not: the rendered
  text (including the trailing newline) is identical, and the existing highlight e2e test asserts the spans, text and
  absence of raw tags.

---

## Result
- **What was done:** Highlighting is now incremental and bounded by the edit, not the note size. `editor.js` computes
  highlight one line at a time (`hlLine`, `highlightLines`) with `highlight()` unchanged as the join; `diffLines` finds
  the changed run of lines; `app.js` renders the highlight `<pre>` as one `hl-line` node per line and `paintHighlight`
  patches only the changed ones. Past `HL_PLAIN_CHARS` (100 000) the editor shows plain escaped text. `autosize` gained
  an insertion fast path that skips the `height:auto` reflow. Changed only `public/js/editor.js`, `public/js/app.js` and
  the two test files; no engine, `markdown.js`, crypto, format, network or CSP change.
- **How it was tested:** `npm test` (367 unit tests, incl. new `highlightLines`/`diffLines`/threshold cases in
  `editor.test.mjs`); `npm run test:e2e` (46 flows in Chrome, incl. a new "typing in a large note repaints only the
  edited lines" flow that watches `#editor-hl` with a MutationObserver and checks caret/scroll and the plain-text
  threshold, and the existing "editor highlights Markdown from nodes" flow that validates normal-note highlighting);
  Semgrep `p/default` (no new finding in the changed production code); `scripts/check-records.sh`,
  `test-check-records.sh`, `test-guard.sh`, `test-githooks.sh`; both portable builds (`npm run build:portable` and
  `--github`).
- **What was left out and why:** Viewport virtualization, a highlight Web Worker and incremental indexing (out of
  scope, noted above) — the incremental diff makes typing bounded without them.
- **Lessons learned:** The highlight `<pre>`'s text is colour-only and the textarea's own text is transparent, so the
  highlight must repaint on the same frame as typing; debouncing it would make typed characters lag. Incremental
  per-line patching (not a debounce) is what keeps a large note responsive.
- **PR:** —
