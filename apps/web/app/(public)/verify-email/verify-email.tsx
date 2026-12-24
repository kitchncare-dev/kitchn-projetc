"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LoaderCircle } from "lucide-react";

import { Outcome } from "@/components/site/outcome";
import { ResendVerification } from "@/components/site/resend-verification";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  confirmEmail,
  type ConfirmResult,
} from "@/lib/auth/email-verification";

const homeLink = (
  <Link
    href="/"
    prefetch={false}
    className={buttonVariants({ size: "touch" })}
  >
    Continuer
  </Link>
);

export function VerifyEmail() {
  const token = useSearchParams().get("token") ?? "";
  const [result, setResult] = useState<ConfirmResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const started = useRef(-1);

  // Confirmation dans le navigateur, jamais au rendu serveur : un prérendu ou l'analyseur de liens d'une
  // messagerie consommerait ce lien à usage unique. La garde évite le double appel du mode strict.
  useEffect(() => {
    if (token === "" || started.current === attempt) return;
    started.current = attempt;
    confirmEmail(token).then(setResult);
  }, [token, attempt]);

  if (token === "") {
    return (
      <Outcome tone="problem" title="Ce lien est incomplet">
        <p>
          Ouvrez le lien directement depuis l&apos;e-mail reçu, sans le
          recopier.
        </p>
      </Outcome>
    );
  }

  if (result === null) {
    return (
      <p
        role="status"
        className="flex items-center gap-3 text-muted-foreground"
      >
        <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />
        Vérification en cours…
      </p>
    );
  }

  switch (result.status) {
    case "verified":
      return (
        <Outcome tone="done" title="Votre adresse est vérifiée" action={homeLink}>
          <p>
            Merci. Vous pouvez continuer à utiliser Kitchn.
          </p>
        </Outcome>
      );
    case "already_verified":
      return (
        <Outcome tone="done" title="Votre adresse est déjà vérifiée" action={homeLink}>
          <p>
            Ce lien a déjà servi : rien d&apos;autre à faire.
          </p>
        </Outcome>
      );
    case "invalid_link":
      return (
        <Outcome tone="problem" title="Ce lien n'est plus valable">
          <p>
            Un lien est valable 48 heures et ne sert qu&apos;une fois.
          </p>
          {result.signedIn ? (
            <ResendVerification variant="default" />
          ) : (
            <p>
              <Link
                href="/connexion"
                className="text-anchor"
              >
                Connectez-vous
              </Link>{" "}
              pour recevoir un nouveau lien.
            </p>
          )}
        </Outcome>
      );
    default:
      return (
        <Outcome
          tone="problem"
          title={
            result.status === "throttled"
              ? "Trop de tentatives"
              : "Vérification impossible pour le moment"
          }
          action={
            <Button
              type="button"
              size="touch"
              onPress={() => {
                setResult(null);
                setAttempt((value) => value + 1);
              }}
            >
              Réessayer
            </Button>
          }
        >
          <p>
            {result.status === "throttled"
              ? "Patientez quelques minutes, puis réessayez."
              : "Le service ne répond pas. Votre lien reste valable : réessayez dans quelques instants."}
          </p>
        </Outcome>
      );
  }
}
