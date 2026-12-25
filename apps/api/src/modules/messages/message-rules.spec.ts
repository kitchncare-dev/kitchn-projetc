import { describe, expect, it } from 'vitest';
import { splitPhone } from './spoken-phone.js';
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
    ['zeros 6 cinquante cinque 4 vingt dis douze trente quatre', 'phone'],
    ['zéro six douze trente-quatre cinquante-six soixante-dix-huit', 'phone'],
    ['zero six, un deux, trois quatre, cinq six, sept huit', 'phone'],
    ['06 douze 34 cinquante six 78', 'phone'],
    ['zerosix douze trentequatre cinquantesix soixantedixhuit', 'phone'],
    ['o6 12 34 56 78', 'phone'],
    ['0 6 puis 12 ensuite 34 et 56 et enfin... 06-12-34-56-78', 'phone'],
    ['06,12,34,56,78', 'phone'],
    ['06_12_34*56(78)', 'phone'],
    ['06:12:34:56:78', 'phone'],
    ['0️⃣6️⃣1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣8️⃣', 'phone'],
    ['０６１２３４５６７８', 'phone'],
    ['06\u200b12\u200b34\u200b56\u200b78', 'phone'],
    ['zéro un quarante deux quatre vingt dix neuf onze seize', 'phone'],
    ['plus trente trois six douze trente quatre cinquante six 78', 'phone'],
    ['zéro six soixante et onze vingt et un trente et un quarante', 'phone'],
    ['zero sept nonante huit septante deux 11 22', 'phone'],
    ['zero six douze trente quatrre cinqante six 78', 'phone'],
    ['appelez-moi, sans le premier chiffre : 6 12 34 56 78', 'phone'],
    ['voici mon numero zero\nsix\ndouze\ntrente\nquatre\n56\n78', 'phone'],
    ['jean arobase gmail point com', 'email'],
    ['jean dupont chez hotmail', 'email'],
    ['allez sur monsite point fr', 'link'],
    ['je suis sur watsap', 'app'],
    ['ajoutez-moi sur Wattsapp', 'app'],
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
    'Je passe le 05/12/2026 14h30',
    'Voir le code F06, 2026-12-10',
    'Entre le 05.12.2026 et le 06.12.2026, 10 joints à changer',
    "C'est réparé. Me confirmer la remise en route",
    'Bien reçu. Info : le four est éteint',
    'Il me faut zéro joint, deux vis de six et quatre écrous de dix',
    'Un four, deux plaques, trois frigos, quatre hottes, cinq éviers',
    'Températures relevées : 0, 5, 10, 15, 20, 25 degrés',
    'Sections de câble : 0,75 1,5 2,5 4 6 10 16',
    'Créneaux : 08:30 09:30 10:30 ou 14:00',
    'Ouvert de 08h30 à 12h00 et de 14h00 à 18h30',
    'Erreur E06 puis E12, code 34 affiché',
    'Le total fait quatre vingt dix neuf euros et cinquante centimes',
    "J'arrive dans vingt cinq minutes, au 12 rue du 4 septembre 75002 Paris",
    'Numéro de série 0612-3456-7890-12',
    'Le numéro de la pièce est 612345678',
    'Appelez le service au code 4521, puis tapez 12',
    'Le signal sonore ne marche plus, un neuf coûte cent dix euros',
    'Il est neuf, il a dix ans de garantie. Pro et solide.',
    'Le moteur est chez moi, je le remets sur place demain',
  ])('laisse passer « %s »', (text) => {
    expect(contactDetailsIn(text)).toBeNull();
  });
});

describe('contactDetailsIn : tenue à la charge', () => {
  it.each([
    ['mots', 'quatre vingt dix '.repeat(120)],
    ['mots collés', 'quatrevingtdix'.repeat(140)],
    ['chiffres', '4 20 10 '.repeat(250)],
    ['lettres', 'a'.repeat(2000)],
  ])('un long message (%s) est lu vite', (_, text) => {
    const start = performance.now();
    contactDetailsIn(text.slice(0, 2000));
    expect(performance.now() - start).toBeLessThan(200);
  });
});

describe('splitPhone (numéro découpé en plusieurs messages)', () => {
  /** Verdict de chaque message, dans l'ordre. */
  const verdicts = (messages: string[]) =>
    messages.map(
      (text, index) => splitPhone(messages.slice(0, index), text).status,
    );

  it.each([
    [
      ['06 12', '34 56 78'],
      [null, 'complete'],
    ],
    [
      ['06 12', '34 56', '78 90'],
      [null, 'partial', 'complete'],
    ],
    [
      ['06', '12', '34', '56', '78'],
      [null, 'partial', 'partial', 'partial', 'complete'],
    ],
    [
      ['zéro six douze', 'trente quatre', 'cinquante six 78'],
      [null, 'partial', 'complete'],
    ],
    [
      ['mon numéro commence par 06 12', 'ensuite 34 56', 'et la fin 78, merci'],
      [null, 'partial', 'complete'],
    ],
    [
      ['06 12', 'bonjour', '34 56', "j'arrive dans 20 minutes", '78'],
      [null, null, 'partial', null, 'complete'],
    ],
    [
      ['+33 6 12', '34 56 78'],
      [null, 'complete'],
    ],
    [
      ['0612', '345678'],
      [null, 'complete'],
    ],
    [
      ['06 12', '34 56 78 et encore 99'],
      [null, 'complete'],
    ],
    [
      [...'0612345678'],
      [null, ...Array<string>(8).fill('partial'), 'complete'],
    ],
  ])('%j', (messages, expected) => {
    expect(verdicts(messages)).toEqual(expected);
  });

  it.each([
    [['Le code du portail est 4821', 'Étage 3, porte 12', 'Je pars à 14h30']],
    [['Je passe le 05/12', 'plutôt vers 14 h 30', 'comptez 120 euros']],
    [['Erreur E06 affichée', 'puis E12', 'et code 34']],
    [
      [
        'Il est 08:30',
        'je pars dans 20 minutes',
        'au 12 rue Pasteur 75011 Paris',
      ],
    ],
    [['Il faut 2 joints', 'et 3 vis', 'soit 45 euros']],
    [['un ou deux', 'oui', 'plutôt deux', 'dix personnes']],
    [['Référence 4A-221-3080', 'numéro de série 123456', 'puissance 34 kW']],
  ])('laisse passer %j', (messages) => {
    expect(verdicts(messages)).toEqual(messages.map(() => null));
  });

  it('désigne les messages qui portent le numéro, pas les autres', () => {
    expect(
      splitPhone(['Bonjour', '06 12', 'porte 3', '34 56'], '78 90').parts,
    ).toEqual([1, 3]);
  });

  it('beaucoup de messages longs : lu vite', () => {
    const long = 'zéro six quatre vingt dix '.repeat(75);
    const start = performance.now();
    splitPhone(Array<string>(20).fill(long), long);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
