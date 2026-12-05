"use client";

import { useState } from "react";

import { Checkbox } from "@/components/ui/checkbox";

import { useConsentError } from "./consent-context";

export type LegalDocument = {
  id: string;
  type: "TERMS" | "PRIVACY" | string;
  version: string;
  url: string | null;
};

const LABELS: Record<string, string> = {
  TERMS: "conditions générales d'utilisation",
  PRIVACY: "politique de confidentialité",
};

function DocumentLink({ document }: { document: LegalDocument }) {
  const label = LABELS[document.type] ?? "document";
  if (!document.url) return <>{label}</>;
  return (
    <a
      href={document.url}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-primary underline underline-offset-4"
      onClick={(event) => event.stopPropagation()}
    >
      {label}
      <span className="sr-only"> (nouvel onglet)</span>
    </a>
  );
}

/** Acceptation des versions en vigueur des documents légaux (envoyées à POST /v1/auth/register). */
export function LegalConsentField({ documents }: { documents: LegalDocument[] }) {
  const [accepted, setAccepted] = useState(false);
  const consent = useConsentError();
  const terms = documents.find((document) => document.type === "TERMS");
  const privacy = documents.find((document) => document.type === "PRIVACY");

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-6">
      <Checkbox
        name="legal_consent"
        isRequired
        isSelected={accepted}
        onChange={(selected) => {
          setAccepted(selected);
          consent.onChange(selected);
        }}
        errorMessage={consent.error}
      >
        J&apos;accepte les {terms ? <DocumentLink document={terms} /> : "conditions générales d'utilisation"}{" "}
        et la {privacy ? <DocumentLink document={privacy} /> : "politique de confidentialité"} de Kitchn.
      </Checkbox>
      {accepted
        ? documents.map((document) => (
            <input key={document.id} type="hidden" name="accepted_legal_document_ids" value={document.id} />
          ))
        : null}
    </div>
  );
}
