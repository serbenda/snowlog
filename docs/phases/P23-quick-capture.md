# P23 — Quick capture

- **Stage:** S6
- **Status:** ✅ done
- **Issue:** —
- **Dates:** 2026-12-02 → 2026-12-02
- **Owner approvals:** 2026-12-02 "continua" (after the list of what was left: P22 and P23 first)

## Goal
Jotting something down takes a second, from the keyboard, a button, or the phone's share sheet, and it lands in the
inbox to be sorted later (by hand or with the assistant's `process_inbox` prompt).

## Scope
**In:**
- `public/js/capture.js`: `captureNote` (a new note named after the first line or the shared title, with
  `captured: YYYY-MM-DD HH:MM` in its properties; a shared link is not repeated if the text has it) and
  `sharedFromHash`.
- A "Quick capture" dialog: Ctrl+Shift+Space, a ribbon button, the palette; Ctrl+Enter saves. The note goes to the
  inbox folder (`inboxFolder`, `Inbox`).
- Share to Snowlog: `share_target` in the manifest (POST). The service worker answers it with a redirect to
  `./#share=<JSON>`: what follows `#` is never sent to a server and nothing is stored; the page keeps it in memory,
  cleans the address at once and opens the capture dialog once the vault is open.

**Out:**
- iPhone and iPad: Safari has no share target. There the button or the shortcut on the home screen app.
- The desktop app and the portable file: no share sheet (the dialog and shortcut work).

## Acceptance criteria
- [x] A capture is a new note in the inbox with its time (`capture.test.mjs`, e2e).
- [x] The shortcut and the ribbon button open it; Esc closes without saving (e2e).
- [x] What is shared reaches the dialog after unlocking, the address is cleaned, and nothing is stored on the way
  (`capture.test.mjs`; checked in the browser with `#share=`).

## Security impact
- New entry point: what another app shares. It is text put into a new note, like typing it: the note is rendered by
  the same escaping renderer, and only the page reads the `#share=` fragment (never in a request; cleaned from the
  address before anything else). The service worker stores nothing of it. See THREAT_MODEL.

---

## Result
- **What was done:** as in *In*.
- **How it was tested:** `npm test` (219), the e2e flow "quick capture lands in the inbox", and in the browser: a
  typed capture and a shared one (title, text and link) became notes in `Inbox/`.
- **What was left out and why:** as in *Out*. The real share sheet needs the app installed on Android: an owner
  check.
- **Lessons learned:** a redirect with the data after `#` hands it to the page without storing it anywhere.
- **PR:** see the development → main PR.
