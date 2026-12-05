import { MailWarning } from "lucide-react";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { readAccessToken } from "@/lib/session/cookies";

import { ResendVerification } from "./resend-verification";

/**
 * Bandeau « Adresse non vérifiée » (F02, F12), pour la personne connectée dont l'adresse n'est pas confirmée.
 * À placer dans un <Suspense fallback={null}> (lecture des cookies). En rendu serveur, les cookies ne peuvent
 * pas être réécrits : sans jeton d'accès valable, ou si l'API ne répond pas, rien n'est affiché.
 * À monter dans chaque espace connecté (docs/web/espaces.md) ; aujourd'hui sur l'accueil, où arrive la connexion.
 */
export async function EmailVerificationBanner() {
  const accessToken = await readAccessToken();
  if (!accessToken) return null;
  let me: { email?: string; email_verified?: boolean };
  try {
    const response = await apiFetch("/v1/me", { accessToken });
    if (!response.ok) return null;
    me = (await response.json()) as typeof me;
  } catch (error) {
    if (error instanceof ApiUnavailableError) return null;
    throw error;
  }
  if (me.email_verified !== false) return null;

  return (
    <section
      aria-labelledby="adresse-non-verifiee"
      className="border-b border-border bg-card"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-5 sm:px-6 md:flex-row md:items-start md:justify-between lg:px-8">
        <div className="flex gap-3">
          <MailWarning
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-primary"
          />
          <div>
            <h2 id="adresse-non-verifiee" className="font-heading font-medium">
              Adresse e-mail non vérifiée
            </h2>
            <p className="mt-1 max-w-prose text-sm text-muted-foreground">
              Ouvrez le lien envoyé à{" "}
              <span className="font-medium text-foreground">{me.email}</span>{" "}
              pour la confirmer. Lien introuvable ou expiré&nbsp;? Demandez-en un
              nouveau.
            </p>
          </div>
        </div>
        <div className="md:shrink-0">
          <ResendVerification />
        </div>
      </div>
    </section>
  );
}
