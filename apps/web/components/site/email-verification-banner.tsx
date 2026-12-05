import { MailWarning } from "lucide-react";

import { ResendVerification } from "./resend-verification";

/**
 * Bandeau « Adresse e-mail non vérifiée » (F02, F12), sous l'en-tête de chaque espace connecté (docs/web/espaces.md),
 * jamais sur l'accueil public. L'espace le monte avec le contexte de session, si `email_verified` est faux.
 */
export function EmailVerificationBanner({ email }: { email: string }) {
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
              <span className="font-medium text-foreground">{email}</span> pour
              la confirmer. Lien introuvable ou expiré&nbsp;? Demandez-en un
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
