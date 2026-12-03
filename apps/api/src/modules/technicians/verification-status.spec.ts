import { availableActions, nextStatus } from './verification-status.js';

describe('machine à états du dossier technicien', () => {
  it('suit le parcours brouillon → soumis → en vérification → accepté', () => {
    expect(nextStatus('DRAFT', 'submit')).toBe('SUBMITTED');
    expect(nextStatus('SUBMITTED', 'start_review')).toBe('IN_REVIEW');
    expect(nextStatus('IN_REVIEW', 'accept')).toBe('ACCEPTED');
    expect(nextStatus('ACCEPTED', 'suspend')).toBe('SUSPENDED');
    expect(nextStatus('SUSPENDED', 'reinstate')).toBe('ACCEPTED');
  });

  it('permet un complément puis une nouvelle soumission', () => {
    expect(nextStatus('IN_REVIEW', 'request_changes')).toBe(
      'CHANGES_REQUESTED',
    );
    expect(nextStatus('CHANGES_REQUESTED', 'submit')).toBe('SUBMITTED');
  });

  it('refuse les transitions interdites', () => {
    expect(() => nextStatus('DRAFT', 'accept')).toThrow(
      expect.objectContaining({
        response: expect.objectContaining({ code: 'invalid_transition' }),
      }),
    );
    expect(() => nextStatus('REFUSED', 'submit')).toThrow();
    expect(() => nextStatus('SUBMITTED', 'accept')).toThrow();
    expect(() => nextStatus('ACCEPTED', 'refuse')).toThrow();
  });

  it('liste les actions possibles', () => {
    expect(
      availableActions('IN_REVIEW', [
        'request_changes',
        'accept',
        'refuse',
        'suspend',
      ]),
    ).toEqual(['request_changes', 'accept', 'refuse']);
    expect(availableActions('REFUSED', ['submit', 'start_review'])).toEqual([]);
  });
});
