import { OutboxCipher, resolveMailOutboxKey } from './outbox-crypto.js';

const message = {
  to: 'a@b.fr',
  subject: 'Sujet',
  text: 'Lien ?token=abc',
  html: '<p>x</p>',
  category: 'password_reset',
};

describe('OutboxCipher', () => {
  const cipher = new OutboxCipher('k'.repeat(40));

  it('chiffre et déchiffre', () => {
    const payload = cipher.encrypt(message, 'id-1');
    expect(payload).not.toContain('a@b.fr');
    expect(payload).not.toContain('token');
    expect(cipher.decrypt(payload, 'id-1')).toEqual(message);
  });

  it('refuse un contenu recopié sur une autre ligne ou une autre clé', () => {
    const payload = cipher.encrypt(message, 'id-1');
    expect(() => cipher.decrypt(payload, 'id-2')).toThrow();
    expect(() =>
      new OutboxCipher('z'.repeat(40)).decrypt(payload, 'id-1'),
    ).toThrow();
  });
});

describe('resolveMailOutboxKey', () => {
  it('obligatoire sur Cloud Run', () => {
    expect(() => resolveMailOutboxKey({ ENV: 'prod' })).toThrow(
      /MAIL_OUTBOX_KEY/,
    );
  });

  it('refuse une clé trop courte', () => {
    expect(() => resolveMailOutboxKey({ MAIL_OUTBOX_KEY: 'court' })).toThrow();
  });

  it('clé temporaire hors de Cloud Run', () => {
    expect(resolveMailOutboxKey({}).length).toBeGreaterThanOrEqual(32);
  });
});
