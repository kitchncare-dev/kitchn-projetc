import {
  currentRlsUserId,
  requestContext,
  RequestContextMiddleware,
} from './request-context.js';

describe('Contexte de requête (Row-Level Security)', () => {
  it('hors requête, aucun utilisateur', () => {
    expect(currentRlsUserId()).toBe('');
  });

  it('rend l’utilisateur posé dans le contexte, et rien en dehors', async () => {
    await requestContext.run({ userId: 'user-1' }, async () => {
      await Promise.resolve();
      expect(currentRlsUserId()).toBe('user-1');
    });
    expect(currentRlsUserId()).toBe('');
  });

  it('le middleware ouvre un contexte vide propre à chaque requête', () => {
    const middleware = new RequestContextMiddleware();
    let seen: unknown = 'non appelé';
    middleware.use({}, {}, () => {
      seen = requestContext.getStore();
      requestContext.getStore()!.userId = 'user-2';
    });
    expect(seen).toEqual({ userId: 'user-2' });
    middleware.use({}, {}, () => {
      expect(requestContext.getStore()).toEqual({});
    });
  });
});
