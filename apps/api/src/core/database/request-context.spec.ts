import type { Request, Response } from 'express';
import {
  currentRlsUserId,
  requestContext,
  RequestContextMiddleware,
  resolveRequestId,
} from './request-context.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function fakeHttp(headers: Record<string, string> = {}) {
  const sent: Record<string, string> = {};
  const req = { headers } as unknown as Request;
  const res = {
    setHeader: (name: string, value: string) => {
      sent[name] = value;
    },
  } as unknown as Response;
  return { req, res, sent };
}

describe('Contexte de requête (Row-Level Security, corrélation)', () => {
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

  it('le middleware ouvre un contexte propre à chaque requête, sans utilisateur', () => {
    const middleware = new RequestContextMiddleware();
    let seen: unknown = 'non appelé';
    const first = fakeHttp();
    middleware.use(first.req, first.res, () => {
      seen = requestContext.getStore();
      requestContext.getStore()!.userId = 'user-2';
    });
    expect(seen).toEqual({
      requestId: expect.stringMatching(UUID),
      userId: 'user-2',
    });
    const second = fakeHttp();
    middleware.use(second.req, second.res, () => {
      expect(requestContext.getStore()?.userId).toBeUndefined();
    });
  });

  it('reprend un X-Request-Id sûr et le renvoie dans la réponse', () => {
    const middleware = new RequestContextMiddleware();
    const http = fakeHttp({ 'x-request-id': 'trace-abc.123' });
    middleware.use(http.req, http.res, () => {
      expect(requestContext.getStore()?.requestId).toBe('trace-abc.123');
    });
    expect(http.sent['x-request-id']).toBe('trace-abc.123');
  });

  it('remplace un X-Request-Id absent, trop long ou dangereux par un UUID', () => {
    expect(resolveRequestId(undefined)).toMatch(UUID);
    expect(resolveRequestId('a'.repeat(101))).toMatch(UUID);
    expect(resolveRequestId('abc\ninjection')).toMatch(UUID);
    expect(resolveRequestId(['a', 'b'])).toMatch(UUID);
  });
});
