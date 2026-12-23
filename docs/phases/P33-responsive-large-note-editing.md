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
- **Incremental, line-based highlight — on CPU and on the DOM.** Highlighting is already line-oriented; the only state
  carried across lines is "inside the frontmatter" and "inside a code fence". `editor.js` exposes that one line at a
  time (`hlLine`), as a full-document array (`highlightLines`, with `highlight(text) = highlightLines(text).join('\n')`
  byte-for-byte unchanged), and incrementally (`highlightIncremental(prev, text)`). The incremental path re-tokenizes
  only from the first changed line and **stops once the source line and the entering `{ front, fence }` state
  reconverge** with the previous result — so a typical mid-line edit re-tokenizes exactly one line (not the whole
  note), and a fence/frontmatter toggle cascades downward only until the state matches again. Its output equals
  `highlightLines` exactly. On the DOM side the highlight `<pre>` is one `<span class="hl-line">` per line (each ending
  in its newline, so the rendered text is identical); `diffLines(prev, next)` finds the changed run as a common
  prefix/suffix and `paintHighlight` rebuilds only those line nodes. So both the tokenizing (CPU) and the node
  rebuild (DOM) are bounded by the size of the edit, not the size of the note.
- **Graceful degradation past a size threshold.** `HL_PLAIN_CHARS` (100 000 characters) is a named constant: at or above
  it a note is shown as plain escaped text (no per-line tokenizing) while editing, so even a pathologically large note
  stays responsive. Reading mode still renders it fully (`markdown.js` is untouched).
- **Height measure.** `autosize` always resets to `height = 'auto'` and re-measures (the pre-P33 behaviour): a text
  edit can change the wrapped height in either direction without removing a character — inserting a space can split
  a too-wide word so its halves pack beside neighbours, dropping a wrapped line — so there is no reliable "only grew"
  shortcut (two review rounds found one). The reflow is a single cheap layout per keystroke; the per-keystroke cost
  P33 removes is the full re-tokenize, now incremental. `autosize` also preserves `#view`'s scroll across the reset,
  so editing in the middle of a long note no longer jumps the scroll.

**Out (noted so the phase does not grow):**
- A full editor rewrite or CodeMirror-style viewport virtualization.
- Moving highlighting or indexing to a Web Worker.
- Any change to `markdown.js` output, the stored bytes, the crypto/vault format, or the assistant contract.

## Acceptance criteria
- [x] For a normal note, `highlight(text)` is identical to before (same spans, same escaping) — existing
  `editor.test.mjs` highlight test still passes, and `highlightLines(text).join('\n') === highlight(text)`.
- [x] Typing one character in a large note re-tokenizes exactly one line (unit: `highlightIncremental` `tokenized===1`
  for a mid-line edit of a 1 000-line note) and rebuilds only a couple of line nodes, not the whole document (e2e
  MutationObserver on `#editor-hl`), while headings/links are still coloured.
- [x] `highlightIncremental` output equals the full `highlight` exactly, including a fence toggle cascade and a
  400-edit random fuzz (unit).
- [x] The text box ends at the correct height for a net-longer replacement, an IME commit, undo/redo AND a plain
  mid-line space that reduces a wrapped three-line value to two (e2e) — `autosize` always re-measures.
- [x] Caret, selection and scroll are unaffected by the repaint (e2e: caret advances by one, view does not jump —
  `autosize` preserves the scroll across the height reset).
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
- **What was done:** Editing is now bounded by the edit, not the note size, on both axes. `editor.js` tokenizes one
  line at a time (`hlLine`); `highlightLines`/`highlight` are the full-document entry (byte-identical);
  `highlightIncremental(prev, text)` re-tokenizes only from the first changed line and stops once the source and
  `{ front, fence }` state reconverge with the cache. `app.js` renders the highlight `<pre>` as one `hl-line` node per
  line, `paintHighlight` keeps the incremental cache and `diffLines` patches only the changed nodes. Past
  `HL_PLAIN_CHARS` (100 000) the editor shows plain escaped text. `autosize` always reset-and-measures (no height
  fast path, the pre-P33 behaviour) and preserves `#view`'s scroll across the reset. Changed only
  `public/js/editor.js`, `public/js/app.js` and the two test files; no engine, `markdown.js`, crypto, format, network
  or CSP change.
- **How it was tested:** `npm test` (371 unit tests, incl. `highlightIncremental` byte-identity + a 400-edit random
  fuzz, `tokenized===1` for a mid-line edit of a 1 000-line note, a bounded fence cascade, the plain-text threshold
  crossing, `diffLines`); `npm run test:e2e` (47 flows in Chrome: the large-note MutationObserver flow with
  caret/scroll + threshold, a "text box re-measures correctly…" flow covering a replacement, an IME commit, undo and
  a mid-line space that reduces a wrapped three-line value to two, and the existing "editor highlights Markdown from
  nodes" flow for normal-note highlighting); Semgrep `p/default` (no finding in the changed production code; one
  pre-existing test-helper finding at `editor.test.mjs:14` is unrelated); `scripts/check-records.sh`,
  `test-check-records.sh`, `test-guard.sh`, `test-githooks.sh`; both portable builds.
- **What was left out and why:** Viewport virtualization, a highlight Web Worker and incremental indexing (out of
  scope, noted above) — the incremental lexer makes typing bounded without them.
- **Lessons learned:** The highlight `<pre>`'s text is colour-only and the textarea's own text is transparent, so the
  highlight must repaint on the same frame as typing; debouncing it would make typed characters lag. Three adversarial
  review passes were needed on the autosize side: a first cut was only DOM-incremental (still re-tokenizing the whole
  note), then the height fast path was keyed on net length (wrong for a net-longer edit needing less height), then on
  a collapsed insertion (wrong because a space can split a too-wide word and reduce wrapped height). The lesson:
  wrapped height is not monotonic in text length or in "did we remove anything", so there is no safe grow-only
  shortcut — always re-measure (it is cheap) and spend the optimization budget on the tokenization instead.
- **PR:** —
