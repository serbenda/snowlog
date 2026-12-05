// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewOf, reviewsDue } from '../public/js/review.js';

test('a review date, its reason, and values that are not dates', () => {
  assert.equal(reviewOf({}), null);
  assert.equal(reviewOf({ review: '' }), null);
  assert.deepEqual(reviewOf({ review: '2026-12-20', 'review-reason': ' check the plan ' }), { date: '2026-12-20', reason: 'check the plan' });
  assert.deepEqual(reviewOf({ review: '2026-12-20', review_reason: 'x' }), { date: '2026-12-20', reason: 'x' });
  for (const bad of ['someday', '2026-13-01', '2026-02-30', '20-12-2026']) assert.deepEqual(reviewOf({ review: bad }), { bad: true, value: bad }, bad);
});

test('due from that day, the most overdue first; future and bad dates are not', () => {
  const n = (path, fm) => ({ path, fm });
  const notes = [n('B', { review: '2026-12-05' }), n('A', { review: '2026-12-01', 'review-reason': 'why' }), n('C', { review: '2026-12-06' }), n('D', { review: 'soon' }), n('E', {})];
  const due = reviewsDue(notes, new Date(2026, 11, 5, 23, 0));
  assert.deepEqual(due.map((r) => [r.note.path, r.daysLate, r.reason]), [['A', 4, 'why'], ['B', 0, '']]);
});
