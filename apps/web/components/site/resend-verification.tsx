"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  resendVerification,
  type ResendResult,
} from "@/lib/auth/email-verification";

const MESSAGES: Record<ResendResult["status"], string> = {
  sent: "Un nouveau lien a été demandé. Il est valable 48 heures ; les liens précédents ne fonctionnent plus.",
  already_verified: "Votre adresse est déjà vérifiée.",
  session_lost: "Votre session a expiré.",
  throttled: "Trop de demandes. Patientez quelques minutes, puis réessayez.",
  unavailable:
    "Le service ne répond pas pour le moment. Réessayez dans quelques instants.",
};

/** Messages courts du bandeau (docs/web/direction-artistique.md, règle 4). */
const COMPACT_MESSAGES: Record<ResendResult["status"], string> = {
  sent: "Lien envoyé",
  already_verified: "Adresse déjà vérifiée",
  session_lost: "Session expirée.",
  throttled: "Trop de demandes, réessayez plus tard",
  unavailable: "Service indisponible, réessayez",
};

/** Bouton « Renvoyer le lien » et son résultat, annoncé aux lecteurs d'écran. `compact` : version du bandeau. */
export function ResendVerification({
  variant = "outline",
  compact = false,
}: {
  variant?: "outline" | "default";
  compact?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ResendResult | null>(null);
  const done =
    result?.status === "sent" || result?.status === "already_verified";
  const messages = compact ? COMPACT_MESSAGES : MESSAGES;

  return (
    <div className={compact ? "flex min-w-0 items-center gap-x-2" : "flex flex-col gap-3"}>
      {done ? null : (
        <Button
          type="button"
          // Dans le bandeau, un lien souligné de 44 px de haut : une pilule de 48 px doublait la hauteur du bandeau.
          variant={compact ? "link" : variant}
          size={compact ? "lg" : "touch"}
          isDisabled={pending}
          className={compact ? "h-11 px-1 underline" : "self-start"}
          aria-label={compact ? "Renvoyer le lien de vérification" : undefined}
          onPress={() =>
            startTransition(async () => setResult(await resendVerification()))
          }
        >
          {pending ? (
            <>
              <LoaderCircle
                aria-hidden="true"
                data-icon="inline-start"
                className="animate-spin"
              />
              {compact ? "Envoi…" : "Envoi en cours"}
            </>
          ) : (
            compact ? "Renvoyer" : "Renvoyer le lien"
          )}
        </Button>
      )}
      <p
        role="status"
        className={cn(result && !done ? "text-sm text-destructive" : "text-sm", compact && "truncate")}
      >
        {result ? messages[result.status] : null}
        {result?.status === "session_lost" ? (
          <>
            {" "}
            <Link
              href="/connexion"
              className="font-medium text-primary underline underline-offset-4"
            >
              Se connecter
            </Link>
          </>
        ) : null}
      </p>
    </div>
  );
}
