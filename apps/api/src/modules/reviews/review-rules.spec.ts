import { describe, expect, it } from 'vitest';
import {
  normalizeComment,
  reviewActions,
  reviewDeadline,
} from './review-rules.js';

describe('review-rules', () => {
  const completedAt = new Date('2026-12-01T10:00:00Z');
  const base = {
    completedAt,
    alreadyReviewed: false,
    isCreator: true,
    canReview: true,
    now: new Date('2026-12-02T10:00:00Z'),
  };

  it('le créateur note une fois, dans la semaine qui suit la clôture', () => {
    expect(reviewActions(base)).toEqual(['review']);
    expect(reviewActions({ ...base, completedAt: null })).toEqual([]);
    expect(reviewActions({ ...base, alreadyReviewed: true })).toEqual([]);
    expect(reviewActions({ ...base, isCreator: false })).toEqual([]);
    expect(reviewActions({ ...base, canReview: false })).toEqual([]);
    expect(
      reviewActions({ ...base, now: new Date('2026-12-08T09:59:59Z') }),
    ).toEqual(['review']);
    expect(
      reviewActions({ ...base, now: new Date('2026-12-08T10:00:00Z') }),
    ).toEqual([]);
  });

  it('délai : 7 jours après la clôture', () => {
    expect(reviewDeadline(completedAt).toISOString()).toBe(
      '2026-12-08T10:00:00.000Z',
    );
  });

  it('commentaire facultatif : vide → null', () => {
    expect(normalizeComment(undefined)).toBeNull();
    expect(normalizeComment('   ')).toBeNull();
    expect(normalizeComment('  Très ponctuel ')).toBe('Très ponctuel');
  });
});
