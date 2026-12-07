"use client";

import { useState, useTransition } from "react";
import { ExternalLink, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useIsOffline } from "@/lib/offline/connection";

import { acceptLegalDocuments } from "./actions";

export type PendingDocument = {
  id: string;
  type: string;
  version: string;
  url: string | null;
  published_at: string;
};

const LABELS: Record<string, string> = {
  TERMS: "Conditions générales d'utilisation",
  PRIVACY: "Politique de confidentialité",
};

const day = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" });

/** Étape 1 des premiers pas : nouvelles versions des documents légaux, acceptées d'un seul geste. */
export function LegalAcceptance({ documents, suite }: { documents: PendingDocument[]; suite: string }) {
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  function accept() {
    setMessage(null);
    startTransition(async () => {
      // En cas de succès, l'action redirige : seul un refus revient ici.
      const result = await acceptLegalDocuments(
        documents.map((document) => document.id),
        suite,
      );
      if (!result.ok) setMessage(result.message);
    });
  }

  return (
    <section aria-labelledby="documents-titre" className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2 id="documents-titre" className="text-xl font-semibold">
          Conditions mises à jour
        </h2>
        <p className="text-muted-foreground">
          Nous avons modifié les documents ci-dessous. Lisez-les, puis acceptez-les pour continuer à utiliser
          Kitchn.
        </p>
      </div>

      <ul className="divide-y divide-border border-y border-border">
        {documents.map((document) => (
          <li key={document.id} className="flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="font-medium">{LABELS[document.type] ?? "Document"}</p>
              <p className="text-sm text-muted-foreground">
                Version {document.version}, publiée le {day.format(new Date(document.published_at))}
              </p>
            </div>
            {document.url ? (
              <a
                href={document.url}
                target="_blank"
                rel="noopener noreferrer"
                className="-ml-1 inline-flex min-h-11 shrink-0 items-center gap-2 px-1 font-medium text-primary underline underline-offset-4 sm:ml-0"
              >
                Lire le document
                <ExternalLink aria-hidden="true" className="size-4" />
                <span className="sr-only">(nouvel onglet)</span>
              </a>
            ) : (
              <p className="text-sm text-muted-foreground">Texte bientôt disponible en ligne.</p>
            )}
          </li>
        ))}
      </ul>

      {message ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {message}
        </p>
      ) : null}
      {offline ? (
        <p role="status" className="text-sm text-muted-foreground">
          Connexion nécessaire pour accepter les conditions.
        </p>
      ) : null}
      <div>
        <Button size="touch" className="w-full sm:w-auto" isDisabled={pending || offline} onPress={accept}>
          {pending ? (
            <>
              <LoaderCircle aria-hidden="true" data-icon="inline-start" className="animate-spin" />
              Enregistrement…
            </>
          ) : (
            "Accepter"
          )}
        </Button>
        <p className="mt-3 text-sm text-muted-foreground">
          En cliquant sur « Accepter », vous acceptez ces nouvelles versions.
        </p>
      </div>
    </section>
  );
}
