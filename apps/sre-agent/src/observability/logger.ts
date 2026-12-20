// Journaux structurés (une ligne JSON par événement) : Cloud Logging lit `severity` et range le reste dans
// jsonPayload. Le champ `event` alimente les métriques de surveillance de l'agent (infra/modules/sre-agent/watchdog.tf).

export type Severity = 'DEBUG' | 'INFO' | 'WARNING' | 'ERROR';

export type LogFields = Record<string, string | number | boolean | null | undefined | string[]>;

export interface Logger {
  log(severity: Severity, event: string, fields?: LogFields): void;
}

export const jsonLogger: Logger = {
  log(severity, event, fields = {}) {
    const line = JSON.stringify({ severity, event, ...fields, time: new Date().toISOString() });
    if (severity === 'ERROR' || severity === 'WARNING') process.stderr.write(`${line}\n`);
    else process.stdout.write(`${line}\n`);
  },
};

/** Garde les événements en mémoire (tests). */
export class MemoryLogger implements Logger {
  readonly entries: { severity: Severity; event: string; fields: LogFields }[] = [];

  log(severity: Severity, event: string, fields: LogFields = {}): void {
    this.entries.push({ severity, event, fields });
  }

  events(): string[] {
    return this.entries.map((e) => e.event);
  }
}
