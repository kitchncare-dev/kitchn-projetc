import { parse } from 'yaml';

import { repoPolicies } from '../testing/fakes.js';
import { componentsOf, componentsSchema, resolveComponents } from './components.js';

const map = repoPolicies().components;
const resolve = (labels: Record<string, string>, policyName: string | null = null) =>
  resolveComponents(map, 'dev', { policyName, conditionName: null, labels }).map((c) => `${c.id}:${c.role}`);

describe('Composants et rattachement des alertes', () => {
  it('donne les noms réels de l\u2019environnement', () => {
    expect(componentsOf(map, 'prod').filter((c) => c.kind !== 'cloud_run_service').map((c) => c.name)).toEqual([
      'monapp-prod-db',
      'queues-prod',
      'my-api-migrate',
      'file-scanner-signatures',
    ]);
  });

  it('rattache par étiquette de service, de base ou de Redis', () => {
    expect(resolve({ service_name: 'my-api-worker' })).toEqual(['my-api-worker:alert', 'database:dependency', 'redis:dependency']);
    expect(resolve({ database_id: 'kitchn-dev-515310:monapp-dev-db' })).toEqual(['database:alert']);
    expect(resolve({ instance_id: 'projects/p/locations/europe-west9/instances/queues-dev' })).toEqual(['redis:alert']);
    // Instance d'un autre environnement : inconnue
    expect(resolve({ database_id: 'kitchn-prod:monapp-prod-db' })).toEqual([]);
  });

  it('rattache un test de disponibilité par son adresse, sans confondre my-api et my-api-worker', () => {
    expect(resolve({ host: 'my-web-app-300788231817.europe-west9.run.app' })).toEqual(['my-web-app:alert', 'my-api:dependency']);
    expect(resolve({ host: 'my-api-abc123xyz-ew.a.run.app' })[0]).toBe('my-api:alert');
    expect(resolve({ host: 'my-api-worker-300788231817.europe-west9.run.app' })[0]).toBe('my-api-worker:alert');
    expect(resolve({ host: 'autre.exemple.fr' })).toEqual([]);
  });

  it('distingue /dbup par le nom de la règle d\u2019alerte', () => {
    expect(resolve({ host: 'my-api-300788231817.europe-west9.run.app' }, "[DEV] Base, via l'API (/dbup) injoignable")).toEqual([
      'my-api:alert',
      'database:alert',
      'redis:dependency',
    ]);
    expect(resolve({}, '[DEV] Worker arrêté')).toEqual(['my-api-worker:alert', 'redis:alert', 'database:dependency']);
  });

  it('rattache chaque règle d\u2019alerte de Terraform à au moins un composant, même sans étiquette', () => {
    // Noms de infra/modules/observability (alerts.tf, queues.tf), environnement dev
    const policies: [string, string[]][] = [
      ['[DEV] API (/health) injoignable', ['my-api']],
      ["[DEV] Base, via l'API (/dbup) injoignable", ['my-api', 'database']],
      ['[DEV] Front (/api/health) injoignable', ['my-web-app']],
      ["[DEV] Erreurs serveur de l'API", ['my-api']],
      ["[DEV] Lenteur de l'API", ['my-api']],
      ['[DEV] Worker arrêté', ['my-api-worker', 'redis']],
      ['[DEV] Migration de base échouée', ['my-api-migrate', 'database']],
      ['[DEV] Base : CPU > 80 %', ['database']],
      ['[DEV] Base : mémoire > 90 %', ['database']],
      ['[DEV] Base : disque > 80 %', ['database']],
      ['[DEV] Base : connexions presque épuisées', ['database', 'my-api']],
      ['[DEV] Redis : mémoire > 80 %', ['redis', 'my-api-worker']],
      ['[DEV] Fichier infecté bloqué', ['my-api-worker']],
      ['[DEV] Analyses antivirus en retard', ['file-scanner', 'file-scanner-signatures', 'my-api-worker']],
      ['[DEV] Signatures antivirus périmées', ['file-scanner-signatures', 'file-scanner']],
      ['[DEV] Mise à jour des signatures antivirus échouée', ['file-scanner-signatures', 'file-scanner']],
      ['[DEV] Balayages du worker arrêtés', ['my-api-worker', 'redis']],
    ];
    for (const [name, expected] of policies) {
      const alertIds = resolveComponents(map, 'dev', { policyName: name, conditionName: null, labels: {} })
        .filter((c) => c.role === 'alert')
        .map((c) => c.id);
      expect([name, alertIds]).toEqual([name, expected]);
    }
    // « Pic d'erreurs » : le service vient de l'étiquette de la métrique
    expect(resolve({ service_name: 'my-web-app' }, "[DEV] Pic d'erreurs dans les journaux")[0]).toBe('my-web-app:alert');
  });

  it('refuse un fichier dont une dépendance ou une règle vise un composant inconnu', () => {
    const base = { components: { a: { kind: 'redis_instance', name: 'a', depends_on: ['b'] } } };
    expect(componentsSchema.safeParse(base).success).toBe(false);
    expect(
      componentsSchema.safeParse({ components: { a: { kind: 'redis_instance', name: 'a' } }, policy_rules: [{ contains: 'xx', components: ['z'] }] })
        .success,
    ).toBe(false);
    expect(componentsSchema.safeParse(parse('components: { a: { kind: shell, name: a } }')).success).toBe(false);
  });
});
