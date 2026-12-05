import { connection } from "next/server";

import { apiFetch } from "@/lib/api/server";

import { LegalConsentField, type LegalDocument } from "./legal-consent-field";

function isLegalDocument(value: unknown): value is LegalDocument {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "string" && typeof item.type === "string" && typeof item.version === "string";
}

/** Versions en vigueur des documents légaux, lues à chaque visite (GET /v1/legal-documents/current). */
export async function LegalConsent() {
  await connection();
  let documents: LegalDocument[] = [];
  try {
    const response = await apiFetch("/v1/legal-documents/current");
    const body: unknown = response.ok ? await response.json() : null;
    documents = Array.isArray(body) ? body.filter(isLegalDocument) : [];
  } catch {
    documents = [];
  }

  if (documents.length === 0) {
    return (
      <p role="alert" className="border-t border-border pt-6 text-sm text-destructive">
        Les conditions d&apos;utilisation ne peuvent pas être affichées pour le moment, et elles doivent être
        acceptées pour créer un compte. Rechargez la page dans quelques instants.
      </p>
    );
  }
  return <LegalConsentField documents={documents} />;
}

export function LegalConsentSkeleton() {
  return (
    <div className="flex items-start gap-3 border-t border-border pt-6" aria-busy="true">
      <span className="mt-0.5 size-5 shrink-0 animate-pulse rounded-sm bg-muted" />
      <span className="flex flex-1 flex-col gap-2">
        <span className="h-4 w-full animate-pulse rounded-sm bg-muted" />
        <span className="h-4 w-2/3 animate-pulse rounded-sm bg-muted" />
      </span>
      <span className="sr-only">Chargement des conditions d&apos;utilisation</span>
    </div>
  );
}
