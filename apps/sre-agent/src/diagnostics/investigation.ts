import { z } from 'zod';

import type { ToolDeclaration, ToolSession } from '../llm/vertex-gemini.js';
import { settingsOf, type ServiceSettings } from '../baselines/baseline.js';
import type { CloudRunJobState, CloudSqlState, Collectors, Revision } from './collectors.js';
import type { Component } from './components.js';
import { findPersonalData } from './privacy.js';

// Lecture des composants (contexte initial) et outils d'enquête du modèle (lot 3 bis, ADR 0021).
// Les outils sont un catalogue FERMÉ de lectures : chaque paramètre est une valeur d'une liste fermée (composant
// de policies/components.yaml, fenêtre de 1, 5 ou 24 h). Aucun texte libre, aucune URL, aucune écriture.
// Chaque résultat passe par le contrôle final de privacy.ts avant d'être rendu au modèle.

/** Faits relevés pendant le diagnostic, utiles au moteur de règles (révisions, état de la base). */
export class FactStore {
  readonly revisions = new Map<string, Revision[]>();
  readonly cloudSql = new Map<string, CloudSqlState>();
  readonly jobs = new Map<string, CloudRunJobState>();
  /** Réglages lus en direct (ingress, min/max d'instances) des services Cloud Run ; null si illisibles. */
  readonly cloudRunSettings = new Map<string, ServiceSettings | null>();

  knownRevisions(): string[] {
    return [...this.revisions.values()].flat().map((r) => r.name);
  }
}

export class ComponentReader {
  constructor(
    private readonly collectors: Collectors,
    private readonly project: string,
    private readonly region: string,
    readonly facts: FactStore,
  ) {}

  private target(c: Component) {
    return { project: this.project, location: this.region, service: c.name };
  }

  /** Configuration en direct du composant, champs choisis. */
  async config(c: Component, signal: AbortSignal): Promise<object> {
    switch (c.kind) {
      case 'cloud_run_service': {
        const config = await this.collectors.cloudRunConfig(this.target(c), signal);
        this.facts.cloudRunSettings.set(c.name, settingsOf(config));
        return config;
      }
      case 'cloud_sql_instance': {
        const sql = await this.collectors.cloudSql(this.project, c.name, signal);
        this.facts.cloudSql.set(c.name, sql);
        return sql;
      }
      case 'cloud_run_job': {
        const job = await this.collectors.cloudRunJob(this.project, this.region, c.name, signal);
        this.facts.jobs.set(c.name, job);
        return job;
      }
      case 'redis_instance':
        return this.collectors.redis(this.project, this.region, c.name, signal);
    }
  }

  async revisions(c: Component, signal: AbortSignal): Promise<Revision[]> {
    const revisions = await this.collectors.revisions(this.target(c), signal);
    this.facts.revisions.set(c.name, revisions);
    return revisions;
  }

  requestCounts(c: Component, since: Date, until: Date, signal: AbortSignal) {
    return this.collectors.requestCounts(this.target(c), since, until, signal);
  }

  logs(c: Component, since: Date, signal: AbortSignal) {
    return this.collectors.logs(this.target(c), since, signal);
  }

  applicationLogs(c: Component, since: Date, signal: AbortSignal) {
    return this.collectors.applicationLogs(this.target(c), since, signal);
  }
}

export const WINDOW_HOURS = ['1', '5', '24'] as const;

export interface ToolCallRecord {
  tool: string;
  args: Record<string, string>;
  outcome: 'ok' | 'invalid_arguments' | 'unknown_tool' | 'error' | 'refused_personal_data';
}

export interface InvestigationOptions {
  maxCalls: number;
  /** Instant limite du diagnostic (ms depuis l'époque). */
  deadlineAt: number;
  /** Temps gardé pour la réponse finale : plus d'enquête en dessous. */
  reserveMs: number;
  now: () => Date;
}

/** Outils d'enquête offerts au modèle pour un diagnostic. */
export class InvestigationTools implements ToolSession {
  readonly calls: ToolCallRecord[] = [];
  readonly declarations: ToolDeclaration[];
  readonly maxCalls: number;
  private readonly cloudRun: Component[];

  constructor(
    private readonly reader: ComponentReader,
    private readonly components: Component[],
    private readonly options: InvestigationOptions,
  ) {
    this.maxCalls = options.maxCalls;
    this.cloudRun = components.filter((c) => c.kind === 'cloud_run_service');
    const all = components.map((c) => c.id);
    const services = this.cloudRun.map((c) => c.id);
    const component = (ids: string[]) => ({ description: 'Composant (liste fermée)', enum: ids });
    const window = { description: 'Fenêtre en heures, jusqu\u2019à maintenant', enum: [...WINDOW_HOURS] };
    const declarations: ToolDeclaration[] = [
      {
        name: 'get_component_config',
        description:
          'Configuration en direct d\u2019un composant : Cloud Run (accès, révision prête, conditions, instances, ressources, sondes, noms des variables), Cloud SQL (état, palier, disque, opérations récentes), Redis (état, mémoire et part utilisée, version) ou job Cloud Run (dernières exécutions et leur issue).',
        parameters: { component: component(all) },
      },
      {
        name: 'get_revisions',
        description: 'Dix dernières révisions d\u2019un service Cloud Run : date, part du trafic, prête ou non.',
        parameters: { component: component(services) },
      },
      {
        name: 'get_application_errors',
        description: 'Erreurs de l\u2019application (WARNING et plus) d\u2019un service Cloud Run, texte masqué, regroupées, 50 au plus.',
        parameters: { component: component(services), window_hours: window },
      },
      {
        name: 'get_request_metrics',
        description: 'Nombre de requêtes d\u2019un service Cloud Run par classe de réponse (2xx, 4xx, 5xx), environ 20 points.',
        parameters: { component: component(services), window_hours: window },
      },
      {
        name: 'get_platform_logs',
        description:
          'Journaux système de Cloud Run (démarrage, arrêt, mémoire, sondes) et requêtes comptées par route et classe de réponse.',
        parameters: { component: component(services), window_hours: window },
      },
    ];
    this.declarations = declarations.filter((d) => Object.values(d.parameters).every((p) => p.enum.length > 0));
  }

  canInvestigate(): boolean {
    return this.options.now().getTime() < this.options.deadlineAt - this.options.reserveMs;
  }

  async execute(name: string, args: unknown, signal: AbortSignal): Promise<object> {
    const declaration = this.declarations.find((d) => d.name === name);
    const record: ToolCallRecord = { tool: name.slice(0, 40), args: {}, outcome: 'ok' };
    this.calls.push(record);
    if (!declaration) {
      record.outcome = 'unknown_tool';
      return { error: 'unknown_tool' };
    }
    // Chaque paramètre doit être une valeur de sa liste fermée ; aucun paramètre en trop
    const schema = z.strictObject(
      Object.fromEntries(
        Object.entries(declaration.parameters).map(([key, p]) => [key, z.enum(p.enum as [string, ...string[]])]),
      ),
    );
    const parsed = schema.safeParse(args);
    if (!parsed.success) {
      record.outcome = 'invalid_arguments';
      return { error: 'invalid_arguments' };
    }
    record.args = parsed.data;
    const component = this.components.find((c) => c.id === parsed.data.component);
    if (!component) {
      record.outcome = 'invalid_arguments';
      return { error: 'invalid_arguments' };
    }
    const until = this.options.now();
    const since = new Date(until.getTime() - Number(parsed.data.window_hours ?? '5') * 3_600_000);
    try {
      const result = await this.run(name, component, since, until, signal);
      // Contrôle final : un résultat qui contient encore un motif n'est jamais rendu au modèle
      if (findPersonalData(JSON.stringify(result))) {
        record.outcome = 'refused_personal_data';
        return { error: 'refused_personal_data' };
      }
      return { component: component.id, result };
    } catch {
      record.outcome = 'error';
      return { error: 'source_unavailable' };
    }
  }

  private async run(name: string, c: Component, since: Date, until: Date, signal: AbortSignal): Promise<unknown> {
    switch (name) {
      case 'get_component_config':
        return this.reader.config(c, signal);
      case 'get_revisions':
        return this.reader.revisions(c, signal);
      case 'get_application_errors':
        return this.reader.applicationLogs(c, since, signal);
      case 'get_request_metrics':
        return this.reader.requestCounts(c, since, until, signal);
      case 'get_platform_logs':
        return this.reader.logs(c, since, signal);
      default:
        throw new Error('unknown_tool');
    }
  }
}
