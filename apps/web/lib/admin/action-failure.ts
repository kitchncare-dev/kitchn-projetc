import "server-only";

import { errorCode, failureOf } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";

// Échec d'une action de l'administration : comme `failureOf`, mais un refus 403 parle à un membre de l'équipe
// (ses permissions plateforme ont changé, ou son second facteur n'est plus validé pour la session).

const FORBIDDEN =
  "Votre rôle ne permet plus cette action. Rechargez la page ; si vous en avez besoin, demandez la permission à un super-administrateur.";
const MFA = "Votre second facteur doit être validé à nouveau. Rechargez la page pour saisir le code.";

export async function adminFailureOf(response: Response): Promise<ActionFailure> {
  if (response.status !== 403) return failureOf(response);
  const code = await errorCode(response);
  return { ok: false, kind: "rejected", message: code === "mfa_required" || code === "mfa_setup_required" ? MFA : FORBIDDEN };
}
