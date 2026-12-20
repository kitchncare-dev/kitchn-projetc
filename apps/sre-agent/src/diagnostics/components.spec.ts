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
