/** Types de fichiers acceptés (ADR 0008) : photos et documents. */
export const ACCEPTED_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'application/pdf': 'pdf',
} as const;

export type AcceptedMimeType = keyof typeof ACCEPTED_TYPES;

/** Taille maximale d'un fichier : 10 Mo. */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis']);
const HEIF_BRANDS = new Set(['mif1', 'msf1', 'heif']);

function ascii(data: Buffer, start: number, end: number): string {
  return data.subarray(start, end).toString('latin1');
}

/**
 * Type réel d'un fichier d'après ses premiers octets (signature), jamais d'après son nom ni le type annoncé
 * par le navigateur. null : type non accepté.
 */
export function detectFileType(data: Buffer): AcceptedMimeType | null {
  if (
    data.length >= 3 &&
    data[0] === 0xff &&
    data[1] === 0xd8 &&
    data[2] === 0xff
  )
    return 'image/jpeg';
  if (
    data.length >= 8 &&
    data
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return 'image/png';
  if (
    data.length >= 12 &&
    ascii(data, 0, 4) === 'RIFF' &&
    ascii(data, 8, 12) === 'WEBP'
  )
    return 'image/webp';
  if (data.length >= 5 && ascii(data, 0, 5) === '%PDF-')
    return 'application/pdf';
  if (data.length >= 12 && ascii(data, 4, 8) === 'ftyp') {
    const brand = ascii(data, 8, 12);
    if (HEIC_BRANDS.has(brand)) return 'image/heic';
    if (HEIF_BRANDS.has(brand)) return 'image/heif';
  }
  return null;
}

/**
 * Nom envoyé dans un formulaire : multer lit ses octets en latin1 alors que les navigateurs et l'application l'écrivent
 * en UTF-8 (« reçu.pdf » devenait « reÃ§u.pdf »). Un nom qui n'est pas de l'UTF-8 reste tel quel.
 */
export function uploadedFileName(name: string): string {
  if ([...name].some((char) => char.charCodeAt(0) > 0xff)) return name;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(
      Buffer.from(name, 'latin1'),
    );
  } catch {
    return name;
  }
}

/** Nom d'origine nettoyé pour la base et l'en-tête de téléchargement (ni chemin, ni caractère de contrôle). */
export function cleanFileName(name: string, fallbackExtension: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  // Retire les caractères de contrôle et les guillemets (en-têtes HTTP, affichage)
  let kept = '';
  for (const char of base) {
    const code = char.charCodeAt(0);
    if (code >= 0x20 && code !== 0x7f && char !== '"') kept += char;
  }
  const cleaned = kept.trim().slice(0, 200);
  return cleaned || `fichier.${fallbackExtension}`;
}
