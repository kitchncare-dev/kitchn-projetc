"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { FileText, LoaderCircle, Send } from "lucide-react";

import { DocumentRow } from "@/components/technician/document-row";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  submitProfile,
  type DocumentType,
  type SubmitState,
} from "@/lib/technician/dossier-actions";

import { SignupSteps } from "../_shared/signup-steps";

import { TECHNICIAN_STEPS } from "./fields";

// Étape 3 : justificatifs (F10). Le compte et le dossier existent déjà : chaque pièce est déposée seule,
// puis le dossier est envoyé à l'administration. L'API dit ce qui manque (`incomplete_profile`).

const initialSubmit: SubmitState = { status: "idle", message: "", missing: [] };

export function DocumentsStep({
  email,
  documentTypes,
}: {
  email: string;
  documentTypes: DocumentType[];
}) {
  const [submitState, setSubmitState] = useState<SubmitState>(initialSubmit);
  const [submitting, startSubmit] = useTransition();
  const [uploaded, setUploaded] = useState<Record<string, boolean>>({});
  const headingRef = useRef<HTMLHeadingElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);

  // Arrivée sur l'étape, envoi réussi ou dossier incomplet : le focus suit (lecteurs d'écran, clavier).
  useEffect(() => {
    const target =
      submitState.status === "error" ? messageRef.current : headingRef.current;
    target?.focus();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [submitState]);

  const required = documentTypes.filter((type) => type.is_required);
  const optional = documentTypes.filter((type) => !type.is_required);
  // L'API désigne chaque manque par son champ (`documents.CODE`, `siret`) : le texte affiché est construit ici,
  // à partir du libellé du type de justificatif, pour ne jamais montrer de code technique.
  const labelOfCode = new Map(
    documentTypes.map((type) => [type.code, type.label]),
  );
  // Une pièce déposée depuis le dernier envoi ne figure plus dans la liste des manques.
  const codeOf = (field: string) =>
    field.startsWith("documents.") ? field.slice("documents.".length) : "";
  const stillMissing = submitState.missing.filter(
    (item) => !uploaded[codeOf(item.field)],
  );
  const missingCodes = new Set(
    stillMissing.map((item) => codeOf(item.field)).filter(Boolean),
  );
  const missingLabels = stillMissing.map((item) =>
    item.field === "siret"
      ? "Un SIRET valide pour votre entreprise"
      : (labelOfCode.get(codeOf(item.field)) ?? item.message),
  );
  const showSubmitError =
    submitState.status === "error" &&
    (submitState.missing.length === 0 || stillMissing.length > 0);
  const onChange = (code: string, isUploaded: boolean) =>
    setUploaded((current) => ({ ...current, [code]: isUploaded }));
  const requiredDone = required.filter((type) => uploaded[type.code]).length;

  if (submitState.status === "submitted") {
    return (
      <section aria-labelledby="dossier-envoye" className="flex flex-col gap-6">
        <Send aria-hidden="true" className="size-8 text-primary" />
        <h2
          id="dossier-envoye"
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl font-semibold outline-none"
        >
          Votre dossier est envoyé
        </h2>
        <p className="text-muted-foreground">
          L&apos;administration vérifie vos informations et vos justificatifs.
          Vous recevrez des demandes d&apos;intervention une fois votre dossier
          accepté.
        </p>
        <p className="text-muted-foreground">
          Un lien de vérification a été envoyé à{" "}
          <span className="font-medium text-foreground">{email}</span> :
          ouvrez-le pour confirmer votre adresse.
        </p>
        <Link
          href="/technicien/dossier"
          className={buttonVariants({
            size: "touch",
            className: "mt-4 w-full sm:w-auto",
          })}
        >
          Voir mon dossier
        </Link>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <SignupSteps
        steps={TECHNICIAN_STEPS}
        current={3}
        headingRef={headingRef}
      />

      <p className="-mt-2 text-muted-foreground">
        Votre compte est créé. Déposez les pièces exigées, puis envoyez votre
        dossier : l&apos;administration le vérifie avant votre première mission.
      </p>

      {showSubmitError ? (
        <div
          ref={messageRef}
          tabIndex={-1}
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive outline-none"
        >
          <p>{submitState.message}</p>
          {missingLabels.length > 0 ? (
            <ul className="mt-2 list-disc pl-5">
              {missingLabels.map((label) => (
                <li key={label}>{label}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {documentTypes.length === 0 ? (
        <p role="alert" className="text-sm text-destructive">
          La liste des justificatifs ne peut pas être affichée pour le moment.
          Votre compte et votre dossier sont enregistrés : rechargez la page
          plus tard pour les déposer.
        </p>
      ) : null}

      {required.length > 0 ? (
        <section aria-labelledby="pieces-exigees" className="flex flex-col">
          <h3
            id="pieces-exigees"
            className="flex items-baseline justify-between gap-4 text-xl font-semibold"
          >
            Pièces exigées
            <span className="font-sans text-sm font-normal text-muted-foreground">
              {requiredDone} sur {required.length}
            </span>
          </h3>
          <ul className="mt-2 divide-y divide-border border-y border-border">
            {required.map((type) => (
              <DocumentRow
                key={type.code}
                type={type}
                missing={missingCodes.has(type.code)}
                onChange={onChange}
              />
            ))}
          </ul>
        </section>
      ) : null}

      {optional.length > 0 ? (
        <section
          aria-labelledby="pieces-facultatives"
          className="flex flex-col"
        >
          <h3 id="pieces-facultatives" className="text-xl font-semibold">
            Pièces facultatives
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Qualifications utiles selon les équipements que vous réparez.
          </p>
          <ul className="mt-2 divide-y divide-border border-y border-border">
            {optional.map((type) => (
              <DocumentRow
                key={type.code}
                type={type}
                missing={missingCodes.has(type.code)}
                onChange={onChange}
              />
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-col gap-3 border-t border-border pt-6">
        <Button
          type="button"
          size="touch"
          isDisabled={submitting}
          className="w-full sm:w-auto sm:self-end"
          onPress={() =>
            startSubmit(async () => setSubmitState(await submitProfile()))
          }
        >
          {submitting ? (
            <>
              <LoaderCircle
                aria-hidden="true"
                data-icon="inline-start"
                className="animate-spin"
              />
              Envoi en cours
            </>
          ) : (
            <>
              <FileText aria-hidden="true" data-icon="inline-start" />
              Envoyer mon dossier
            </>
          )}
        </Button>
        <p className="text-sm text-muted-foreground sm:text-right">
          Vous pouvez aussi l&apos;envoyer plus tard : votre compte et votre
          dossier sont enregistrés.
        </p>
      </div>
    </div>
  );
}
