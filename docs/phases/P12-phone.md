# P12 — The phone

- **Stage:** S4
- **Status:** ✅ done
- **Issue:** —
- **Dates:** 2026-12-02 → 2026-12-02
- **Owner approvals:** 2026-12-02 "empieza con S4, S5"

## Goal
Writing on a phone needs no hunting for `#`, `[[` or `- [ ]` on the keyboard, and the side panels open with a
thumb.

## Scope
**In:**
- A Markdown toolbar on touch screens while editing, kept above the on-screen keyboard (visual viewport): heading
  (cycles # → ## → ### → none), bold, italic, `[[ ]]` (opens the link suggestions), `#`, task, list, outdent,
  indent. Tapping it keeps the keyboard open.
- Swipes: from the left edge opens the files, from the right edge the side panel; swiping the other way closes
  them. Mostly vertical moves (scrolling) are ignored.
- Share to Snowlog: done in P23.
- `editor.js`: `cycleHeading`, `toggleBullet` (a task becomes a plain item), `surround`.

**Out:**
- A toolbar on desktop: the keyboard shortcuts cover it.

## Acceptance criteria
- [x] The new editing functions (`editor.test.mjs`).
- [x] In an emulated phone: the toolbar shows when tapping the text, its buttons edit without closing the keyboard,
  and the swipes open and close both panels.

## Security impact
- None: input handling only.

---

## Result
- **What was done:** as in *In*.
- **How it was tested:** `editor.test.mjs`; in the browser with the phone preset (touch, 375×812).
- **What was left out and why:** as in *Out*.
- **Lessons learned:** `pointerdown` with `preventDefault` on the toolbar is what keeps the keyboard up.
- **PR:** see the development → main PR.
