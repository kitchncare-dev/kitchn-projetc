import type request from 'supertest';
import { base32Decode, totpCode, totpStep } from '../src/modules/auth/totp.js';

type Http = () => ReturnType<typeof request>;

/** Code TOTP courant d'un secret base32 (ce que ferait l'application d'authentification). */
export function currentCode(secretBase32: string, offsetSteps = 0): string {
  return totpCode(base32Decode(secretBase32), totpStep() + offsetSteps);
}

/**
 * Active le second facteur d'un compte et valide la session de ce jeton : les routes d'administration
 * (@RequirePermission) l'exigent (F06, lot 3).
 */
export async function enrollMfa(
  http: Http,
  auth: { Authorization: string },
): Promise<{ secret: string; recoveryPhrase: string }> {
  const setup = await http().post('/v1/auth/mfa/setup').set(auth).expect(201);
  const secret = (setup.body as { secret: string }).secret;
  const verify = await http()
    .post('/v1/auth/mfa/verify')
    .set(auth)
    .send({ code: currentCode(secret) })
    .expect(200);
  return {
    secret,
    recoveryPhrase: (verify.body as { recovery_phrase: string })
      .recovery_phrase,
  };
}
