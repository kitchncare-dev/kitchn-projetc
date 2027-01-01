import { GoogleAuth } from 'google-auth-library';

/** Ce que rend le service `plate-reader` : le texte de la plaque et les champs que ses règles y trouvent. */
export interface PlateReading {
  lines: string[];
  model: string | null;
  serialNumber: string | null;
  powerKw: number | null;
  /** Le reste de la plaque : tension, gaz, poids… et ce qui n'était pas prévu */
  details: { label: string; value: string }[];
}

/** Attente au plus : le premier appel après une pause démarre le service, qui charge le modèle. */
export const READ_TIMEOUT_MS = 120_000;

/** Lecture d'une photo de plaque signalétique (ADR 0030). */
export abstract class PlateReader {
  abstract read(image: Buffer): Promise<PlateReading>;
}

/** Service non configuré (pas encore déployé, local, tests). */
export class DisabledPlateReader extends PlateReader {
  read(): Promise<PlateReading> {
    return Promise.reject(new Error('PLATE_READER_URL absente'));
  }
}

/** Service Cloud Run privé `plate-reader`, appelé avec l'identité de l'API (roles/run.invoker). */
export class HttpPlateReader extends PlateReader {
  constructor(
    private readonly url: string,
    private readonly auth: Pick<
      GoogleAuth,
      'getIdTokenClient'
    > = new GoogleAuth(),
  ) {
    super();
  }

  async read(image: Buffer): Promise<PlateReading> {
    const client = await this.auth.getIdTokenClient(this.url);
    const { data } = await client.request<unknown>({
      url: `${this.url}/read`,
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: new Uint8Array(image),
      timeout: READ_TIMEOUT_MS,
      retry: false,
    });
    return parseReading(data);
  }
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' && value.length <= 100
    ? value.trim()
    : null;

/** Puissance enregistrable sur une fiche : deux décimales au plus. */
function power(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const rounded = Math.round(value * 100) / 100;
  return rounded >= 0.01 && rounded <= 100_000 ? rounded : null;
}

/** Trente informations au plus, aux limites de la fiche (PlateDetailDto). */
function details(value: unknown): PlateReading['details'] {
  // Absentes tant que le service n'a pas été redéployé
  if (!Array.isArray(value)) return [];
  return value
    .map((item: unknown) => {
      const detail = (item ?? {}) as Record<string, unknown>;
      return { label: text(detail.label), value: text(detail.value) };
    })
    .filter(
      (item): item is PlateReading['details'][number] =>
        item.label !== null && item.label.length <= 60 && item.value !== null,
    )
    .slice(0, 30);
}

export function parseReading(data: unknown): PlateReading {
  const body = (data ?? {}) as Record<string, unknown>;
  if (!Array.isArray(body.lines))
    throw new Error('Réponse inattendue du service de lecture');
  return {
    lines: body.lines.filter((line) => typeof line === 'string'),
    model: text(body.model),
    serialNumber: text(body.serial_number),
    powerKw: power(body.power_kw),
    details: details(body.details),
  };
}

export function resolvePlateReaderUrl(
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const value = env.PLATE_READER_URL?.trim().replace(/\/+$/, '');
  if (!value) return null;
  const { protocol, origin } = new URL(value);
  if (protocol !== 'https:' || origin !== value)
    throw new Error(
      'PLATE_READER_URL invalide : adresse https du service, sans chemin (ADR 0030).',
    );
  return value;
}
