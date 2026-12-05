"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CircleCheck, LoaderCircle, TriangleAlert } from "lucide-react";

import { ResendVerification } from "@/components/site/resend-verification";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  confirmEmail,
  type ConfirmResult,
} from "@/lib/auth/email-verification";

function Outcome({
  tone,
  title,
  children,
}: {
  tone: "success" | "error";
  title: string;
  children: ReactNode;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  return (
    <section aria-labelledby="resultat" className="flex flex-col gap-4">
      {tone === "success" ? (
        <CircleCheck aria-hidden="true" className="size-8 text-primary" />
      ) : (
        <TriangleAlert aria-hidden="true" className="size-8 text-destructive" />
      )}
      <h2
        id="resultat"
        ref={headingRef}
        tabIndex={-1}
        className="text-2xl font-semibold outline-none"
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

const homeLink = (
  <Link
    href="/"
    prefetch={false}
    className={buttonVariants({ size: "touch", className: "mt-4 w-full" })}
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
      <Outcome tone="error" title="Ce lien est incomplet">
        <p className="text-muted-foreground">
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
        <Outcome tone="success" title="Votre adresse est vérifiée">
          <p className="text-muted-foreground">
            Merci. Vous pouvez continuer à utiliser Kitchn.
          </p>
          {homeLink}
        </Outcome>
      );
    case "already_verified":
      return (
        <Outcome tone="success" title="Votre adresse est déjà vérifiée">
          <p className="text-muted-foreground">
            Ce lien a déjà servi : rien d&apos;autre à faire.
          </p>
          {homeLink}
        </Outcome>
      );
    case "invalid_link":
      return (
        <Outcome tone="error" title="Ce lien n'est plus valable">
          <p className="text-muted-foreground">
            Un lien de vérification est valable 48 heures et ne sert qu&apos;une
            fois ; une nouvelle demande rend les précédents caducs.
          </p>
          {result.signedIn ? (
            <ResendVerification variant="default" />
          ) : (
            <p className="text-muted-foreground">
              <Link
                href="/connexion"
                className="font-medium text-primary underline underline-offset-4"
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
          tone="error"
          title={
            result.status === "throttled"
              ? "Trop de tentatives"
              : "Vérification impossible pour le moment"
          }
        >
          <p className="text-muted-foreground">
            {result.status === "throttled"
              ? "Patientez quelques minutes, puis réessayez."
              : "Le service ne répond pas. Votre lien reste valable : réessayez dans quelques instants."}
          </p>
          <Button
            type="button"
            size="touch"
            className="mt-4 w-full"
            onPress={() => {
              setResult(null);
              setAttempt((value) => value + 1);
            }}
          >
            Réessayer
          </Button>
        </Outcome>
      );
  }
}
