# P11 — Diagrams from text inside notes

- **Stage:** S4
- **Status:** ✅ done (flowcharts; sequence diagrams left for the engine)
- **Issue:** —
- **Dates:** 2026-12-02 → 2026-12-02
- **Owner approvals:** 2026-12-02 "empieza con S4, S5"

## Goal
A diagram written as text in a note is drawn in the reading view, by the same hand-drawn engine as drawings, with
no network and no extra library.

## Scope
**In:**
- A ` ```diagram ` block (an indented list, `A -> B` lines, or a Mermaid flowchart) and a ` ```mermaid ` block that
  is a flowchart (`graph` / `flowchart`) are drawn with bsketch's text-to-diagram (`sketch-textdiagram.js`), as an
  SVG with a label for screen readers; the source stays under "Source".
- Anything the engine cannot read (a Mermaid sequence diagram, a single box) stays as code.

**Out:**
- Sequence diagrams: bsketch's engine does not draw them yet; they belong in bsketch first (copied here by
  `scripts/update-sketch.mjs`), not as a Snowlog-only fork.
- Editing the drawn diagram: copy the source into a drawing (bsketch's "Text to diagram") for that.

## Acceptance criteria
- [x] In the browser: a `diagram` block and a Mermaid flowchart drawn; a Mermaid sequence diagram left as code.
- [x] `npm test` and the e2e flows pass; no console errors.

## Security impact
- None new: the text goes to the same pure parser the drawing editor uses (with its limits: 50,000 characters, 300
  boxes, 600 arrows) and is drawn as SVG built with DOM calls, never as markup from the note.

---

## Result
- **What was done:** as in *In*.
- **How it was tested:** in the browser (local mode) with a note holding the three kinds; `npm test` (224), e2e (23).
- **What was left out and why:** as in *Out*.
- **Lessons learned:** move a node into its new container after the container is in the page, or the DOM refuses it.
- **PR:** see the development → main PR.
