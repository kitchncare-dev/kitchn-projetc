import { randomUUID } from 'node:crypto';
import { HttpException } from '@nestjs/common';
import { parseIdempotencyKey, requestFingerprint } from './idempotency.js';

describe('parseIdempotencyKey', () => {
  it('accepte un UUID et les caractères simples', () => {
    const key = randomUUID();
    expect(parseIdempotencyKey(key)).toBe(key);
    expect(parseIdempotencyKey('demande:1.photo_2')).toBe('demande:1.photo_2');
  });

  it.each([
    ['vide', ''],
    ['espace', 'clé avec espaces'],
    ['trop longue', 'a'.repeat(256)],
    ['plusieurs en-têtes', ['a', 'b']],
  ])('refuse une clé %s (422)', (_label, received) => {
    expect(() => parseIdempotencyKey(received)).toThrow(HttpException);
    try {
      parseIdempotencyKey(received);
    } catch (error) {
      expect((error as HttpException).getStatus()).toBe(422);
    }
  });
});

describe('requestFingerprint', () => {
  const base = {
    method: 'post',
    path: '/v1/establishments/1/service-requests',
    query: {},
    body: { urgency: 'NORMAL', nested: { b: 1, a: [2, 1] } },
  };

  it('ne dépend pas de l’ordre des clés ni de la casse de la méthode', () => {
    const same = {
      ...base,
      method: 'POST',
      body: { nested: { a: [2, 1], b: 1 }, urgency: 'NORMAL' },
    };
    expect(requestFingerprint(same)).toBe(requestFingerprint(base));
    expect(requestFingerprint(base)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('change avec le corps, le chemin, les paramètres, l’ordre d’un tableau ou le fichier', () => {
    const reference = requestFingerprint(base);
    const variants = [
      { ...base, body: { ...base.body, urgency: 'URGENT' } },
      { ...base, path: '/v1/establishments/2/service-requests' },
      { ...base, query: { limit: '5' } },
      { ...base, body: { ...base.body, nested: { b: 1, a: [1, 2] } } },
      {
        ...base,
        file: { buffer: Buffer.from('a'), originalname: 'a.png', size: 1 },
      },
    ];
    for (const variant of variants) {
      expect(requestFingerprint(variant)).not.toBe(reference);
    }
    const withFile = (content: string) =>
      requestFingerprint({
        ...base,
        file: {
          buffer: Buffer.from(content),
          originalname: 'a.png',
          size: content.length,
        },
      });
    expect(withFile('a')).toBe(withFile('a'));
    expect(withFile('a')).not.toBe(withFile('b'));
  });
});
