import { z } from 'zod';

// Composants de l'application et rattachement d'une alerte à ses composants (policies/components.yaml, lot 3 bis).
// Liste FERMÉE : le contexte du diagnostic et les outils d'enquête du modèle ne lisent que ces composants.

export const COMPONENT_KINDS = ['cloud_run_service', 'cloud_run_job', 'cloud_sql_instance', 'redis_instance'] as const;
export type ComponentKind = (typeof COMPONENT_KINDS)[number];

const componentId = z.string().regex(/^[a-z][a-z0-9-]{0,40}$/);
const nameTemplate = z.string().regex(/^[a-z][a-z0-9{}-]{0,62}$/);
const host = z.string().regex(/^[a-z0-9.-]{1,253}$/);

export const componentsSchema = z
  .strictObject({
    components: z.record(
      componentId,
      z.strictObject({
        kind: z.enum(COMPONENT_KINDS),
        name: nameTemplate,
        hosts: z.array(host).default([]),
        depends_on: z.array(componentId).default([]),
      }),
    ),
    policy_rules: z
      .array(
        z.strictObject({
          contains: z.string().min(2).max(60),
          components: z.array(componentId).min(1),
        }),
      )
      .default([]),
  })
  .superRefine((value, ctx) => {
    const ids = new Set(Object.keys(value.components));
    for (const [id, c] of Object.entries(value.components)) {
      for (const dep of c.depends_on) {
        if (!ids.has(dep)) ctx.addIssue({ code: 'custom', message: `components.${id}: dépendance ${dep} inconnue` });
      }
    }
    for (const rule of value.policy_rules) {
      for (const id of rule.components) {
        if (!ids.has(id)) ctx.addIssue({ code: 'custom', message: `policy_rules: composant ${id} inconnu` });
      }
    }
  });

export type ComponentMap = z.infer<typeof componentsSchema>;

export interface Component {
  id: string;
  kind: ComponentKind;
  /** Nom réel de la ressource dans l'environnement ({env} remplacé). */
  name: string;
}

export interface ResolvedComponent extends Component {
  /** `alert` : désigné par l'alerte ; `dependency` : dépendance directe d'un composant désigné. */
  role: 'alert' | 'dependency';
}

/** Composants de l'environnement, noms réels. */
export function componentsOf(map: ComponentMap, env: string): Component[] {
  return Object.entries(map.components).map(([id, c]) => ({ id, kind: c.kind, name: c.name.replaceAll('{env}', env) }));
}

export interface AlertFacts {
  policyName: string | null;
  conditionName: string | null;
  labels: Record<string, string>;
}

/** Composants concernés par une alerte, puis leurs dépendances directes. Ordre stable, sans doublon. */
export function resolveComponents(map: ComponentMap, env: string, alert: AlertFacts): ResolvedComponent[] {
  const all = componentsOf(map, env);
  const byId = new Map(all.map((c) => [c.id, c]));
  const found: string[] = [];
  const add = (id: string | undefined) => {
    if (id && !found.includes(id)) found.push(id);
  };
  const find = (kind: ComponentKind, name: string | undefined) =>
    name ? all.find((c) => c.kind === kind && c.name === name)?.id : undefined;

  const { labels } = alert;
  add(find('cloud_run_service', labels.service_name));
  const database = labels.database_id?.includes(':') ? labels.database_id.split(':')[1] : labels.database_id;
  add(find('cloud_sql_instance', database));
  // Redis : « projects/…/locations/…/instances/queues-dev »
  add(find('redis_instance', labels.instance_id?.split('/').pop()));
  if (labels.host) add(componentForHost(map, all, labels.host.toLowerCase()));

  const text = `${alert.policyName ?? ''} ${alert.conditionName ?? ''}`.toLowerCase();
  for (const rule of map.policy_rules) {
    if (text.includes(rule.contains.toLowerCase())) rule.components.forEach(add);
  }

  const result: ResolvedComponent[] = found.flatMap((id) => {
    const c = byId.get(id);
    return c ? [{ ...c, role: 'alert' as const }] : [];
  });
  for (const id of found) {
    for (const dep of map.components[id]?.depends_on ?? []) {
      const c = byId.get(dep);
      if (c && !result.some((r) => r.id === dep)) result.push({ ...c, role: 'dependency' });
    }
  }
  return result;
}

/**
 * Service Cloud Run d'une adresse : une adresse déclarée dans `hosts`, ou l'adresse run.app du service
 * (« my-api-123456789.europe-west9.run.app » ou « my-api-abc123-ew.a.run.app »). La forme exacte évite qu'une
 * adresse de my-api-worker soit attribuée à my-api.
 */
function componentForHost(map: ComponentMap, all: Component[], value: string): string | undefined {
  for (const c of all) {
    if (map.components[c.id]?.hosts.includes(value)) return c.id;
  }
  const first = value.split('.')[0] ?? '';
  for (const c of all) {
    if (c.kind !== 'cloud_run_service' || !first.startsWith(`${c.name}-`)) continue;
    const rest = first.slice(c.name.length + 1);
    if (/^\d+$/.test(rest) || /^[a-z0-9]+-[a-z]{2}$/.test(rest)) return c.id;
  }
  return undefined;
}
