# P10 — A properties editor, and sortable tables

- **Stage:** S4
- **Status:** ✅ done
- **Issue:** —
- **Dates:** 2026-12-02 → 2026-12-02
- **Owner approvals:** 2026-12-02 "empieza con S4, S5"

## Goal
Properties are edited in a form instead of by hand in YAML, and any table (a query's or a note's own) sorts by a
column with a click.

## Scope
**In:**
- `public/js/properties.js`: `setProperty` (moved from `agent/ops.js`, which now uses it), `propertyKind`,
  `propertyValue` and `applyProperties` (only what changed is written; untouched lines keep their format).
- "Edit properties" (note menu, palette, or a click on the properties in reading): one row per property with its
  name, type (text, list, number, checkbox, date) and value; add and remove; names checked; a name twice refused.
- Sortable tables in reading: each header is a button; again sorts the other way; numbers sort as numbers, empty
  cells last; `aria-sort` for screen readers.
- Queries' own words ("Note", "No results.", "No tasks.", the task checkbox's label) in the reader's language: they
  were always in English.

**Out:**
- Editing properties inline in the reading view: the form is enough and keeps the reading view read-only.
- Sorting that is saved into the query: `SORT` in the query does that.

## Acceptance criteria
- [x] Kinds, values, edits, renames, removals, untouched lines kept (`properties.test.mjs`).
- [x] The agent's `set_property` still passes its tests (`agent.test.mjs`).
- [x] In the browser: a note's properties edited (a value changed, a date added) and a query table sorted both ways.

## Security impact
- None new: the editor writes the note's own text through the normal save; values are written by the same YAML
  writer the agent server used, and the reader escapes them as before.

---

## Result
- **What was done:** as in *In*.
- **How it was tested:** `npm test` (224), the e2e flows (23), and in the browser with the examples (US-02's
  properties; the "Recipe website" stories table).
- **What was left out and why:** as in *Out*.
- **Lessons learned:** rewriting every property on save would have changed lines the owner did not touch (quotes,
  `- item` lists); writing only what changed avoids surprises in the history.
- **PR:** see the development → main PR.
