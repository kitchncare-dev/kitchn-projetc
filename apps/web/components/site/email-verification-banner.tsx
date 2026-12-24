import { cookies } from "next/headers";
import { MailWarning } from "lucide-react";

import { hideEmailBanner } from "@/lib/auth/email-banner";
import { EMAIL_BANNER_COOKIE, EMAIL_BANNER_HIDE_DAYS } from "@/lib/auth/email-banner-cookie";

import { DismissibleBanner } from "./dismissible-banner";
import { ResendVerification } from "./resend-verification";

/**
 * Bandeau « E-mail non vérifié » (F02, F12), sous l'en-tête de chaque espace connecté (docs/web/espaces.md).
 * Court (docs/web/direction-artistique.md, règle 4) : l'alerte, « Renvoyer » et un bouton pour le masquer ;
 * masqué, il revient quelques jours plus tard. L'espace le monte si `email_verified` est faux.
 */
export async function EmailVerificationBanner({ userId }: { userId: string }) {
  if ((await cookies()).get(EMAIL_BANNER_COOKIE)?.value === userId) return null;
  return (
    <DismissibleBanner
      labelledBy="adresse-non-verifiee"
      hideLabel={`Masquer pendant ${EMAIL_BANNER_HIDE_DAYS} jours`}
      onDismiss={hideEmailBanner}
    >
      <MailWarning aria-hidden="true" className="size-5 shrink-0 text-primary" />
      <h2 id="adresse-non-verifiee" className="min-w-0 flex-1 text-sm font-medium">
        E-mail non vérifié
      </h2>
      <ResendVerification compact />
    </DismissibleBanner>
  );
}
