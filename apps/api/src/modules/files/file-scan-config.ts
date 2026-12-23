/** Types que l'API ne sait pas réécrire : analysés par ClamAV avant d'être montrés à d'autres (ADR 0028). */
export const SCANNED_TYPES: ReadonlySet<string> = new Set([
  'application/pdf',
  'image/heic',
  'image/heif',
]);

/**
 * Service d'analyse `file-scanner` (ADR 0028). `url` null (variable FILE_SCANNER_URL absente : service pas encore
 * déployé, local, tests) : rien n'est analysé ni retenu, comme avant.
 */
export class FileScanFeature {
  constructor(readonly url: string | null) {}

  get enabled(): boolean {
    return this.url !== null;
  }
}

export function resolveFileScannerUrl(
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const value = env.FILE_SCANNER_URL?.trim().replace(/\/+$/, '');
  if (!value) return null;
  const { protocol, origin } = new URL(value);
  if (protocol !== 'https:' || origin !== value)
    throw new Error(
      'FILE_SCANNER_URL invalide : adresse https du service, sans chemin (ADR 0028).',
    );
  return value;
}
