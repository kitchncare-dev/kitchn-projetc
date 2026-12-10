import { describe, expect, it } from 'vitest';
import {
  contactDetailsIn,
  conversationActions,
  EXCERPT_LENGTH,
  messageNotificationKey,
  notificationBody,
} from './message-rules.js';

describe('message-rules', () => {
  it('une notification par conversation et destinataire toutes les 10 minutes', () => {
    const at = (iso: string) => new Date(iso);
    const key = (iso: string, recipient = 'u1') =>
      messageNotificationKey('a1', recipient, at(iso));
    expect(key('2026-12-09T10:00:00Z')).toBe(key('2026-12-09T10:09:59Z'));
    expect(key('2026-12-09T10:00:00Z')).not.toBe(key('2026-12-09T10:10:00Z'));
    expect(key('2026-12-09T10:00:00Z')).not.toBe(
      key('2026-12-09T10:00:00Z', 'u2'),
    );
    expect(key('2026-12-09T10:00:00Z')).toMatch(/^message\.created:a1:u1:/);
  });

  it('texte de la notification : prénom et extrait sur une ligne, ou photo', () => {
    expect(notificationBody('Inès', 'La porte  est\nouverte')).toBe(
      'Inès : La porte est ouverte',
    );
    expect(notificationBody('Inès', null)).toBe(
      'Inès vous a envoyé une photo.',
    );
    const long = notificationBody('Inès', 'a'.repeat(500));
    expect(long.endsWith('…')).toBe(true);
    expect(long.length).toBe('Inès : '.length + EXCERPT_LENGTH);
  });

  it('écrire : conversation ouverte et permission message.send', () => {
    expect(conversationActions(true, true)).toEqual(['send_message']);
    expect(conversationActions(false, true)).toEqual([]);
    expect(conversationActions(true, false)).toEqual([]);
  });
});

describe('contactDetailsIn (modération)', () => {
  it.each([
    ['Voici le lien https://exemple.test/x', 'link'],
    ['allez sur www.exemple.fr', 'link'],
    ['voir monsite.com pour la notice', 'link'],
    ['écrivez-moi : jean.dupont@exemple.fr', 'email'],
    ['jean (at) exemple . com', 'email'],
    ['appelez le 06 12 34 56 78', 'phone'],
    ['06.12.34.56.78', 'phone'],
    ['0612345678', 'phone'],
    ['+33 6 12 34 56 78', 'phone'],
    ['0033 6 12 34 56 78', 'phone'],
    ['+32 470 12 34 56', 'phone'],
    ['contactez-moi sur WhatsApp', 'app'],
  ])('refuse « %s »', (text, kind) => {
    expect(contactDetailsIn(text)).toBe(kind);
  });

  it.each([
    'Le devis fait 1 250 € TTC',
    'Je passe à 14h30 le 12/12/2026',
    'Référence de la pièce : 4A-221-3080',
    'Il faut 2 joints et 3 vis M6',
    'La pièce coûte 89,90 €, commandée ce matin. Ok ?',
    'Numéro de série 123456',
  ])('laisse passer « %s »', (text) => {
    expect(contactDetailsIn(text)).toBeNull();
  });
});
