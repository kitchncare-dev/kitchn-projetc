import { OAuth2Client } from 'google-auth-library';

// Vérification des messages poussés par Pub/Sub (ADR 0020) : jeton OIDC signé par Google, audience attendue,
// émis pour le seul compte sre-pubsub-push-sa. Cloud Run vérifie déjà le droit d'appel (run.invoker) ;
// cette seconde vérification protège si l'IAM du service était élargi par erreur.

export interface PushVerifier {
  verify(authorizationHeader: string | undefined): Promise<boolean>;
}

export class GooglePushVerifier implements PushVerifier {
  private readonly client = new OAuth2Client();

  constructor(
    private readonly audience: string,
    private readonly serviceAccount: string,
  ) {}

  async verify(authorizationHeader: string | undefined): Promise<boolean> {
    const token = bearerToken(authorizationHeader);
    if (!token) return false;
    try {
      const ticket = await this.client.verifyIdToken({ idToken: token, audience: this.audience });
      const payload = ticket.getPayload();
      return payload?.email === this.serviceAccount && payload.email_verified === true;
    } catch {
      return false;
    }
  }
}

export function bearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match?.[1] ?? null;
}
