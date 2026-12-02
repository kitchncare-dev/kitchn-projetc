import {
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';

/**
 * TOTP (RFC 6238, sur HOTP RFC 4226) avec node:crypto uniquement, sans dépendance :
 * HMAC-SHA1, pas de 30 secondes, codes à 6 chiffres — réglages par défaut des applications d'authentification.
 */
export const TOTP_STEP_SECONDS = 30;
export const TOTP_DIGITS = 6;
/** Tolérance d'horloge : le pas précédent et le suivant sont aussi acceptés. */
export const TOTP_WINDOW = 1;
export const TOTP_ISSUER = 'Kitchn';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Secret de 160 bits (taille recommandée par la RFC 4226 pour HMAC-SHA1). */
export function generateTotpSecret(): Buffer {
  return randomBytes(20);
}

export function base32Encode(data: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of data) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32[(value << (5 - bits)) & 31];
  return output;
}

export function base32Decode(text: string): Buffer {
  const clean = text.replace(/[\s=-]/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = BASE32.indexOf(char);
    if (index === -1) throw new Error('Caractère base32 invalide');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** Pas de temps courant (nombre de périodes de 30 s depuis l'époque Unix). */
export function totpStep(nowMs: number = Date.now()): number {
  return Math.floor(nowMs / 1000 / TOTP_STEP_SECONDS);
}

/** Code HOTP d'un pas donné (RFC 4226, troncature dynamique). */
export function totpCode(
  secret: Buffer,
  step: number,
  digits: number = TOTP_DIGITS,
): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac('sha1', secret).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    (hmac[offset + 1] << 16) |
    (hmac[offset + 2] << 8) |
    hmac[offset + 3];
  return String(binary % 10 ** digits).padStart(digits, '0');
}

/**
 * Vérifie un code dans la fenêtre de tolérance ; renvoie le pas reconnu (pour refuser son rejeu), sinon null.
 * Comparaison en temps constant.
 */
export function verifyTotp(
  secret: Buffer,
  code: string,
  nowMs: number = Date.now(),
): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const current = totpStep(nowMs);
  const given = Buffer.from(code);
  for (let delta = -TOTP_WINDOW; delta <= TOTP_WINDOW; delta += 1) {
    const step = current + delta;
    if (timingSafeEqual(Buffer.from(totpCode(secret, step)), given))
      return step;
  }
  return null;
}

/** Adresse otpauth:// lue par les applications d'authentification (QR code affiché par le front). */
export function otpauthUrl(secretBase32: string, accountName: string): string {
  const label = encodeURIComponent(`${TOTP_ISSUER}:${accountName}`);
  const params = new URLSearchParams({
    secret: secretBase32,
    issuer: TOTP_ISSUER,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

/** Alphabet de la phrase de secours : sans caractères ambigus (0/O, 1/I/L, U). */
const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';

/** Phrase de secours : 6 groupes de 4 caractères (≈ 117 bits), affichée une seule fois. */
export function generateRecoveryPhrase(): string {
  const groups: string[] = [];
  for (let group = 0; group < 6; group += 1) {
    let text = '';
    for (let i = 0; i < 4; i += 1)
      text += RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)];
    groups.push(text);
  }
  return groups.join('-');
}

/** Forme canonique d'une phrase saisie : majuscules, sans espaces ni tirets. */
export function normalizeRecoveryPhrase(phrase: string): string {
  return phrase.replace(/[\s-]/g, '').toUpperCase();
}
