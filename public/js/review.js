// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Review dates (P26): a note with `review: YYYY-MM-DD` (and, if wanted, `review-reason: what to check`) is due from
// that day. Clearing the property or moving the date forward clears it. Used by the app (⋯ → Notes to review) and the
// agent server (vault_health).

import { parseIsoDate, isoDate } from './templates.js';

// The note's review date: null without one; { bad: true } when the value isn't a real date.
export function reviewOf(fm) {
  const raw = fm?.review;
  if (raw == null || String(raw).trim() === '') return null;
  const s = String(raw).trim();
  const d = parseIsoDate(s);
  if (!d || isoDate(d) !== s) return { bad: true, value: s };
  const reason = String(fm['review-reason'] ?? fm.review_reason ?? '').trim();
  return { date: s, reason };
}

// The notes whose review date has come, the most overdue first: [{ note, date, reason, daysLate }].
export function reviewsDue(notes, now = new Date()) {
  const today = isoDate(now);
  const day = 86400000;
  const out = [];
  for (const note of notes) {
    const r = reviewOf(note.fm);
    if (!r || r.bad || r.date > today) continue;
    const daysLate = Math.round((parseIsoDate(today) - parseIsoDate(r.date)) / day);
    out.push({ note, date: r.date, reason: r.reason, daysLate });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.note.path.localeCompare(b.note.path, 'en'));
}
