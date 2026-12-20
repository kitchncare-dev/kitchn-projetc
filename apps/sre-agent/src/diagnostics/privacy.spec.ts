import { findPersonalData, maskPersonalData, routeTemplate, safeText, statusClass } from './privacy.js';

describe('privacy', () => {
  it('remplace les identifiants dans les routes et retire hôte et paramètres', () => {
    expect(routeTemplate('https://api.example/v1/requests/3f2a1b4c-1111-2222-3333-444455556666/quotes?token=abc')).toBe(
      '/v1/requests/:id/quotes',
    );
    expect(routeTemplate('/v1/users/42/avatar')).toBe('/v1/users/:id/avatar');
    expect(routeTemplate('/v1/auth/verify/eyJhbGciOiJIUzI1NiJ9.payload.signature')).toBe('/v1/auth/verify/:id');
    expect(routeTemplate('/contact/jean%40exemple.fr')).toBe('/contact/:id');
    expect(routeTemplate('/health')).toBe('/health');
  });

  it('trouve e-mail, UUID, téléphone, adresse IP', () => {
    expect(findPersonalData('{"x":"jean@exemple.fr"}')).toBe('email');
    expect(findPersonalData('3f2a1b4c-1111-2222-3333-444455556666')).toBe('uuid');
    expect(findPersonalData('appel au 06 12 34 56 78')).toBe('phone');
    expect(findPersonalData('client 203.0.113.7')).toBe('ipv4');
  });

  it('laisse passer un contexte normal (dates ISO, révisions, comptes)', () => {
    const normal = JSON.stringify({
      opened_at: '2026-12-19T10:05:00.000Z',
      revision: 'my-api-00042-abc',
      counts: [{ end: '2026-12-19T10:00:00Z', count: 1240 }],
      route: '/v1/requests/:id',
      url: 'https://my-web-app-300788231817.europe-west9.run.app',
      project_number: '300788231817',
      created: '2026-12-19T09:55:31.123456Z',
      memory: 'Memory limit of 512 MiB exceeded with 530 MiB used.',
      ready: 'Deploying revision succeeded in 12.34s.',
      text: 'Default STARTUP TCP probe failed 1 time consecutively for container "my-api-1" on port 8080.',
    });
    expect(findPersonalData(normal)).toBeNull();
  });

  it('donne la classe de statut', () => {
    expect(statusClass(503)).toBe('5xx');
    expect(statusClass(undefined)).toBe('unknown');
  });
});

describe('maskPersonalData et safeText', () => {
  it('masque identifiants, secrets et paramètres d\u2019adresse, garde ce qui sert au diagnostic', () => {
    expect(maskPersonalData('GET /v1/auth/callback?code=4/0AbC&state=xyz échoue')).toBe('GET /v1/auth/callback?<query> échoue');
    expect(maskPersonalData('password=hunter2 api_key: "AbC123"')).toBe('password=<secret> api_key: "<secret>"');
    expect(maskPersonalData('cuid clx9k2m3n0000abcdefghijkl introuvable')).toBe('cuid <id> introuvable');
    expect(maskPersonalData('commande 12345678 refusée')).toBe('commande <n> refusée');
    const kept = 'PrismaClientKnownRequestError P2002 on my-api-00043-xyz: GET /v1/organizations/members 500 in 1532ms';
    expect(maskPersonalData(kept)).toBe(kept);
  });

  it('safeText écarte une ligne où le contrôle final trouve encore un motif', () => {
    expect(safeText('  Erreur\n  sur   deux lignes ', 100)).toBe('Erreur sur deux lignes');
    expect(safeText('x'.repeat(500), 10)).toHaveLength(10);
  });
});
