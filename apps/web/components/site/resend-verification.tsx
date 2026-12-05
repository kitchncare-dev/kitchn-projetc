"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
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

/** Bouton « Renvoyer le lien » et son résultat, annoncé aux lecteurs d'écran. */
export function ResendVerification({
  variant = "outline",
}: {
  variant?: "outline" | "default";
}) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ResendResult | null>(null);
  const done =
    result?.status === "sent" || result?.status === "already_verified";

  return (
    <div className="flex flex-col gap-3">
      {done ? null : (
        <Button
          type="button"
          variant={variant}
          size="touch"
          isDisabled={pending}
          className="self-start"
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
              Envoi en cours
            </>
          ) : (
            "Renvoyer le lien"
          )}
        </Button>
      )}
      <p
        role="status"
        className={result && !done ? "text-sm text-destructive" : "text-sm"}
      >
        {result ? MESSAGES[result.status] : null}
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
