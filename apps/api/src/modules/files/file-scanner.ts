import { GoogleAuth } from 'google-auth-library';

export type ScanVerdict =
  { status: 'CLEAN' } | { status: 'INFECTED'; signature: string };

/** Attente au plus : le premier appel peut démarrer le service, qui charge toutes les signatures. */
export const SCAN_TIMEOUT_MS = 180_000;

/** Analyse antivirus d'un objet du bucket des fichiers (ADR 0028). */
export abstract class FileScanner {
  /** Verdict, ou erreur si l'analyse n'a pas abouti : jamais « sain » par défaut. */
  abstract scan(storageKey: string): Promise<ScanVerdict>;
}

/** Service non configuré : le balayage ne démarre pas, cet appel ne devrait pas arriver. */
export class DisabledFileScanner extends FileScanner {
  scan(): Promise<ScanVerdict> {
    return Promise.reject(new Error('FILE_SCANNER_URL absente'));
  }
}

/** Service Cloud Run privé `file-scanner`, appelé avec l'identité du worker (roles/run.invoker). */
export class HttpFileScanner extends FileScanner {
  constructor(
    private readonly url: string,
    private readonly auth: Pick<
      GoogleAuth,
      'getIdTokenClient'
    > = new GoogleAuth(),
  ) {
    super();
  }

  async scan(storageKey: string): Promise<ScanVerdict> {
    const client = await this.auth.getIdTokenClient(this.url);
    const { data } = await client.request<unknown>({
      url: `${this.url}/scan`,
      method: 'POST',
      data: { key: storageKey },
      timeout: SCAN_TIMEOUT_MS,
      retry: false,
    });
    return parseVerdict(data);
  }
}

export function parseVerdict(data: unknown): ScanVerdict {
  const body = (data ?? {}) as { status?: unknown; signature?: unknown };
  if (body.status === 'CLEAN') return { status: 'CLEAN' };
  if (body.status === 'INFECTED')
    return {
      status: 'INFECTED',
      signature:
        typeof body.signature === 'string'
          ? body.signature.slice(0, 200)
          : 'inconnue',
    };
  throw new Error('Réponse inattendue du service d’analyse');
}
