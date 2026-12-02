# P22 — Related notes and suggested links

- **Stage:** S6
- **Status:** ✅ done
- **Issue:** —
- **Dates:** 2026-12-02 → 2026-12-02
- **Owner approvals:** 2026-12-02 "continua" (after the list of what was left: P22 and P23 first)

## Goal
A note shows the notes it is close to and the titles it mentions without a link, so connections appear without
an assistant, with no AI and no network (the portable file too).

## Scope
**In:**
- `public/js/related.js`: `relatedNotes` (shared tags, shared links and shared words weighted by how rare they are;
  notes already linked either way are left out, since they are in the text and the backlinks), `suggestedLinks`
  (titles written in the note without a `[[link]]`, as whole words; not in code, links or the properties; titles of
  fewer than 4 letters and daily-note dates are left out) and `linkMention` (the first plain mention becomes
  `[[Title]]`, or `[[Title|as written]]`, or `[[Folder/Title|…]]` when two notes share the title).
- Chinese and Japanese: words are pairs of characters, and a title is found inside text with no spaces.
- Two sections in the right panel, "Related notes" and "Suggested links" (with an "Add link" button), in every
  language; emptied on lock like the backlinks.

**Out:**
- Embeddings or any AI: not in the page (VISION); the assistant's `connect_ideas` prompt covers the deeper version.
- Suggestions while typing: they follow what is saved (a few seconds behind), which keeps the editor fast.

## Acceptance criteria
- [x] Related notes by tags, links and rare words; not the ones already linked; nothing when there is nothing in
  common (`related.test.mjs`).
- [x] Suggested links only for plain mentions; "Add link" keeps how it was written (`related.test.mjs`, e2e).
- [x] 2,000 notes within 1.5 s for both lists (`related.test.mjs`).
- [x] No English left in any language (e2e).

## Security impact
- None new: it reads the decrypted notes already in memory and writes nothing but the link the owner asks for,
  through the normal save. No network, no storage.

---

## Result
- **What was done:** as in *In*.
- **How it was tested:** `npm test` (219), the e2e flows (23) including "quick capture … suggests linking", and the
  examples in the browser: US-02 shows the other three stories and the guide as related.
- **What was left out and why:** as in *Out*.
- **Lessons learned:** a shared tag weighs more than a few shared words; the order between close notes is not
  worth testing, only which ones appear.
- **PR:** see the development → main PR.
