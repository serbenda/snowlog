# Accessibility conformance report

> Snowlog 1.2 (web app, portable files and desktop app, which share the same interface) against
> **WCAG 2.2, levels A and AA**, in the format of a VPAT® 2.5 (WCAG edition). Self-assessed by the maintainer on
> 2026-12-02 with automated checks in the browser and by hand; **not** audited by a third party. Snowlog's code is all
> rights reserved ([LICENSE](../LICENSE)).

## How it was checked
- Chrome on macOS, Spanish interface, light and dark themes, with the examples vault open.
- In the page: every visible button, link, tab and tree item has an accessible name; every field has a label; no
  duplicate ids; the page language is set (`<html lang>`, from the interface's language); landmarks (`main`, `nav`,
  `aside`, `header`) are present.
- Contrast of every visible text against its background, in both themes: no text under 4.5:1 (3:1 for large text).
- Keyboard: every control reached with Tab, with a visible focus outline; the app's shortcuts (Ctrl+P, Ctrl+O,
  Ctrl+N, Ctrl+E, Ctrl+D, Ctrl+G, Ctrl+Shift+Space) have menu and palette equivalents.
- Not done: testing with screen readers (VoiceOver, NVDA, TalkBack) by their users. Until then, the remarks below
  about screen readers are expectations from the markup, not observations.

## Terms
**Supports** · **Partially supports** (some functionality does not meet it) · **Does not support** ·
**Not applicable**.

## Table 1: Level A
| Criterion | Level | Remarks |
|---|---|---|
| 1.1.1 Non-text content | Supports | Icons inside buttons are hidden from assistive technology and the button carries the name; pictures in notes use the alt text written in the note (`![alt](…)`). Drawings: see 1.1.1 note below |
| 1.2.1–1.2.3 Time-based media | Not applicable | Snowlog has no audio or video of its own |
| 1.3.1 Info and relationships | Supports | Headings, lists, tables (with `th` and `aria-sort`), labels and landmarks in the markup; the file tree is a `tree` with `treeitem`s, the panels are `tablist`s |
| 1.3.2 Meaningful sequence | Supports | The DOM order is the reading order |
| 1.3.3 Sensory characteristics | Supports | Instructions name controls by their label, not by shape or place |
| 1.4.1 Use of color | Supports | States (task done, active tab, errors) also change text, icon or `aria` state |
| 1.4.2 Audio control | Not applicable | No audio |
| 2.1.1 Keyboard | Partially supports | Everything except drawing freehand in the drawing editor works by keyboard; shapes, text and selection in drawings do have keyboard commands |
| 2.1.2 No keyboard trap | Supports | Dialogs close with Esc; the editor releases Tab with Esc then Tab |
| 2.1.4 Character key shortcuts | Supports | Shortcuts use Ctrl/Cmd (or Alt); none is a single letter outside the drawing editor, where they only act while it has the focus |
| 2.2.1 Timing adjustable | Supports | The lock after inactivity is a security feature the person sets (1–240 minutes, or the company's maximum); typing or clicking resets it, and nothing typed is lost (it is saved first) |
| 2.2.2 Pause, stop, hide | Supports | Notices disappear after 30 seconds and can be closed; nothing moves on its own |
| 2.3.1 Three flashes | Supports | Nothing flashes |
| 2.4.1 Bypass blocks | Supports | Landmarks; Ctrl+O and Ctrl+P go straight to any note or command |
| 2.4.2 Page titled | Supports | "Note name · Snowlog" |
| 2.4.3 Focus order | Supports | Follows the layout; dialogs take the focus and give it back |
| 2.4.4 Link purpose | Supports | Links are note titles or the note's own link text |
| 2.5.1 Pointer gestures | Supports | Swipes on the phone have buttons that do the same |
| 2.5.2 Pointer cancellation | Supports | Actions happen on release (click) |
| 2.5.3 Label in name | Supports | The accessible name starts with the visible label |
| 2.5.4 Motion actuation | Not applicable | Nothing is driven by moving the device |
| 3.1.1 Language of page | Supports | Set to the interface's language (8 languages) |
| 3.2.1 On focus / 3.2.2 On input | Supports | Focus or typing never changes the page by itself; settings apply on Save |
| 3.2.6 Consistent help | Supports | Help is in the same place (⋯ menu, palette) on every screen |
| 3.3.1 Error identification | Supports | Errors are written next to the form, in a live region |
| 3.3.2 Labels or instructions | Supports | Every field has a label and, where needed, a hint |
| 3.3.7 Redundant entry | Supports | Nothing already entered is asked again in the same flow |
| 4.1.2 Name, role, value | Supports | Native controls, or ARIA roles with names and states (`aria-selected`, `aria-expanded`, `aria-sort`, `aria-pressed`) |

**1.1.1 note:** a drawing is an image of shapes and text. Its text is real text in the SVG and can be read, but the
drawing as a whole has no description unless the author writes one next to it.

## Table 2: Level AA
| Criterion | Level | Remarks |
|---|---|---|
| 1.2.4–1.2.5 Media | Not applicable | |
| 1.3.4 Orientation | Supports | Works in portrait and landscape |
| 1.3.5 Identify input purpose | Supports | The few personal fields (none ask for name, address or e-mail) need no `autocomplete` purpose; the passphrase uses `current-password`/`new-password` |
| 1.4.3 Contrast (minimum) | Supports | Checked in both themes; no text under 4.5:1 |
| 1.4.4 Resize text | Supports | Layout in `rem`; works at 200 % browser zoom |
| 1.4.5 Images of text | Supports | No images of text (the handwriting in drawings is real text in a font) |
| 1.4.10 Reflow | Supports | At 320 px wide the panels collapse into one column (the phone layout) |
| 1.4.11 Non-text contrast | Supports | Focus outlines, field borders and icons use the theme's accent and text colors |
| 1.4.12 Text spacing | Supports | No fixed heights on text containers |
| 1.4.13 Content on hover or focus | Supports | Tooltips are the browser's own (`title`); link previews close with Esc and stay while hovered |
| 2.4.5 Multiple ways | Supports | File tree, search, quick open, tags, links, the graph and the calendar |
| 2.4.6 Headings and labels | Supports | |
| 2.4.7 Focus visible | Supports | A 2 px accent outline on every focusable element |
| 2.4.11 Focus not obscured | Supports | The phone's Markdown toolbar sits above the keyboard, below the text being written |
| 2.5.7 Dragging movements | Partially supports | Moving notes between folders has a menu command; drawing in the drawing editor needs dragging (moving and resizing shapes also work with the arrow keys) |
| 2.5.8 Target size (minimum) | Supports | Controls are at least 24×24 px, or spaced so |
| 3.1.2 Language of parts | Partially supports | The language names in Settings carry their own `lang`; text in another language inside a note is not marked |
| 3.2.3 Consistent navigation / 3.2.4 Consistent identification | Supports | |
| 3.3.3 Error suggestion | Supports | Errors say what to do (e.g. "Write the repository as owner/name.") |
| 3.3.4 Error prevention | Supports | Deleting asks first and goes to a recoverable history; changes by assistants can be undone |
| 3.3.8 Accessible authentication | Supports | The passphrase field allows pasting and password managers; no puzzle or memory test |
| 4.1.3 Status messages | Supports | Saving and notices are announced through `aria-live` regions |

## Also
- `prefers-reduced-motion` turns off the small transitions (and the drawing editor's animations).
- Light and dark themes follow the system or the person's choice.
- Known improvement: the calendar in the right panel puts each day in the Tab order; arrow keys inside it would be
  quicker.
