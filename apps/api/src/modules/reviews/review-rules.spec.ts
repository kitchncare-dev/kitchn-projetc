import { describe, expect, it } from 'vitest';
import { normalizeComment, reviewActions } from './review-rules.js';

describe('review-rules', () => {
  it('noter une fois, après la clôture, avec la permission', () => {
    expect(reviewActions(true, false, true)).toEqual(['review']);
    expect(reviewActions(false, false, true)).toEqual([]);
    expect(reviewActions(true, true, true)).toEqual([]);
    expect(reviewActions(true, false, false)).toEqual([]);
  });

  it('commentaire facultatif : vide → null', () => {
    expect(normalizeComment(undefined)).toBeNull();
    expect(normalizeComment('   ')).toBeNull();
    expect(normalizeComment('  Très ponctuel ')).toBe('Très ponctuel');
  });
});
