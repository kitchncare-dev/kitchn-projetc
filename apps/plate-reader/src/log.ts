/** Journal JSON : Cloud Run ne donne une gravité à une ligne que si elle porte `severity`. */
export function log(severity: 'INFO' | 'WARNING' | 'ERROR', message: string): void {
  process.stdout.write(`${JSON.stringify({ severity, message })}\n`);
}

export const errorText = (error: unknown): string => (error instanceof Error ? error.message : 'erreur');
