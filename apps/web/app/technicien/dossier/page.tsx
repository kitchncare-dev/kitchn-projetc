import type { Metadata } from "next";
import { Suspense } from "react";
import { Check, Clock, Plus, TriangleAlert } from "lucide-react";

import { apiFetch } from "@/lib/api/server";
import { getSessionContext } from "@/lib/session/context";
import type { DocumentType } from "@/lib/technician/dossier-actions";

import { RemoveDocument, SubmitDossier, UploadRow } from "./dossier-client";
import { Panel } from "@/components/ui/panel";

// T02 : mon dossier (docs/web/pages-technicien.md, F10). Accueil de l'espace technicien tant que les
// propositions (T10) n'existent pas. Boutons affichés selon `allowed_actions` de l'API, jamais recalculés.

export const metadata: Metadata = { title: "Mon dossier" };

type Profile = {
  verification_status: string;
  decision_reason: string | null;
  submitted_at: string | null;
  organization: {
    legal_name: string;
    trade_name: string | null;
    siret: string | null;
    address_line1: string | null;
    address_line2: string | null;
    postal_code: string | null;
    city: string | null;
  };
  documents: {
    id: string;
    document_type: string;
    original_name: string;
    expires_on: string | null;
    is_expired: boolean;
    expires_soon: boolean;
    status: "PENDING" | "ACCEPTED" | "REJECTED";
    rejection_reason: string | null;
    archived_at: string | null;
    allowed_actions: string[];
  }[];
  missing_requirements: { field: string; message: string }[];
  allowed_actions: string[];
  /** Technicien d'une équipe : le dossier est celui de son organisation, tenu par le propriétaire (R14). */
  team_member?: boolean;
};

type FullDocumentType = DocumentType & { is_active: boolean; position: number };

const STATUS: Record<string, { title: string; text: string }> = {
  DRAFT: {
    title: "Dossier à compléter",
    text: "Déposez les pièces exigées, puis envoyez votre dossier : l'administration le vérifie avant votre première mission.",
  },
  SUBMITTED: {
    title: "Dossier envoyé",
    text: "L'administration va le vérifier. Vous pouvez encore déposer une pièce qui expire ou a été refusée.",
  },
  IN_REVIEW: {
    title: "Dossier en cours de vérification",
    text: "L'administration vérifie vos informations et vos justificatifs.",
  },
  CHANGES_REQUESTED: {
    title: "Compléments demandés",
    text: "L'administration a besoin d'informations ou de pièces supplémentaires. Complétez votre dossier, puis renvoyez-le.",
  },
  ACCEPTED: {
    title: "Dossier accepté",
    text: "Vous pouvez recevoir des demandes d'intervention. Gardez vos justificatifs à jour.",
  },
  REFUSED: {
    title: "Dossier refusé",
    text: "L'administration n'a pas accepté votre dossier.",
  },
  SUSPENDED: {
    title: "Compte technicien suspendu",
    text: "Vous ne recevez plus de demandes d'intervention pour le moment.",
  },
};

const formatDate = (iso: string) =>
  iso.slice(0, 10).split("-").reverse().join("/");

function documentState(document: Profile["documents"][number]) {
  if (document.status === "REJECTED") {
    return {
      tone: "error",
      text: `Refusé${document.rejection_reason ? ` : ${document.rejection_reason}` : ""}`,
    };
  }
  if (document.is_expired)
    return {
      tone: "error",
      text: "Expiré : déposez une version en cours de validité",
    };
  if (document.status === "ACCEPTED") {
    return {
      tone: document.expires_soon ? "warning" : "ok",
      text: document.expires_soon ? "Accepté, expire bientôt" : "Accepté",
    };
  }
  return { tone: "pending", text: "Déposé, en attente de vérification" };
}

async function Dossier() {
  const session = await getSessionContext();
  if (!session) return null; // le layout a déjà redirigé
  const [profileResponse, typesResponse] = await Promise.all([
    apiFetch("/v1/me/technician-profile", { accessToken: session.accessToken }),
    apiFetch("/v1/technician-document-types", {
      accessToken: session.accessToken,
    }),
  ]);
  if (!profileResponse.ok || !typesResponse.ok)
    throw new Error("Dossier indisponible");
  const profile = (await profileResponse.json()) as Profile;
  const types = ((await typesResponse.json()) as FullDocumentType[])
    .filter((type) => type.is_active)
    .sort((a, b) => a.position - b.position);

  const status = STATUS[profile.verification_status] ?? STATUS.DRAFT;
  if (profile.team_member)
    return (
      <Panel id="dossier-status-title" title={status.title}>
        <p className="max-w-prose text-muted-foreground">
          Votre dossier est celui de {profile.organization.trade_name ?? profile.organization.legal_name} : son responsable
          dépose les justificatifs et l&apos;administration le vérifie pour toute l&apos;équipe. Vous n&apos;avez rien à
          fournir vous-même.
        </p>
        {profile.verification_status !== "ACCEPTED" ? (
          <p className="max-w-prose">{status.text}</p>
        ) : null}
      </Panel>
    );
  const canUpload = profile.allowed_actions.includes("upload_document");
  const missingCodes = new Set(
    profile.missing_requirements.map((item) =>
      item.field.replace(/^documents\./, ""),
    ),
  );
  const labels = Object.fromEntries(
    types.map((type) => [type.code, type.label]),
  );
  const active = profile.documents.filter(
    (document) => document.archived_at === null,
  );
  const organization = profile.organization;
  const address = [
    organization.address_line1,
    organization.address_line2,
    [organization.postal_code, organization.city].filter(Boolean).join(" "),
  ].filter(Boolean);

  const renderType = (type: FullDocumentType) => {
    const documents = active.filter(
      (document) => document.document_type === type.code,
    );
    const current = documents.find(
      (document) => document.status !== "REJECTED" && !document.is_expired,
    );
    const needsUpload = canUpload && (!current || current.expires_soon);
    return (
      <li key={type.code} className="flex flex-col gap-4 py-6">
        {documents.length > 0 ? (
          <div className="flex flex-col gap-1">
            <h3 className="flex flex-wrap items-baseline gap-x-2 font-heading text-lg font-medium">
              {type.label}
              <span className="font-sans text-sm font-normal text-muted-foreground">
                {type.is_required ? "exigé" : "facultatif"}
              </span>
            </h3>
            <ul className="mt-2 flex flex-col gap-4">
              {documents.map((document) => {
                const state = documentState(document);
                const Icon =
                  state.tone === "ok"
                    ? Check
                    : state.tone === "pending"
                      ? Clock
                      : TriangleAlert;
                return (
                  <li
                    key={document.id}
                    className="flex flex-wrap items-center justify-between gap-3"
                  >
                    <p className="flex min-w-0 flex-1 items-start gap-3">
                      <Icon
                        aria-hidden="true"
                        className={
                          state.tone === "error"
                            ? "mt-0.5 size-5 shrink-0 text-destructive"
                            : "mt-0.5 size-5 shrink-0 text-primary"
                        }
                      />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          {document.original_name}
                        </span>
                        <span
                          className={
                            state.tone === "error"
                              ? "block text-sm text-destructive"
                              : "block text-sm text-muted-foreground"
                          }
                        >
                          {state.text}
                          {document.expires_on
                            ? ` · expire le ${formatDate(document.expires_on)}`
                            : ""}
                        </span>
                      </span>
                    </p>
                    {document.allowed_actions.includes("archive") ? (
                      <RemoveDocument id={document.id} name={document.original_name} />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
        {needsUpload ? (
          documents.length > 0 ? (
            <ul>
              <UploadRow
                type={{ ...type, label: "Déposer une nouvelle version" }}
                missing={false}
              />
            </ul>
          ) : (
            <ul>
              <UploadRow type={type} missing={missingCodes.has(type.code)} />
            </ul>
          )
        ) : documents.length === 0 ? (
          <div className="flex flex-col gap-1">
            <h3 className="font-heading text-lg font-medium">{type.label}</h3>
            <p className="text-sm text-muted-foreground">
              Aucune pièce déposée.
            </p>
          </div>
        ) : null}
      </li>
    );
  };

  const required = types.filter((type) => type.is_required);
  const optional = types.filter((type) => !type.is_required);
  const hasDocument = (type: FullDocumentType) => active.some((document) => document.document_type === type.code);
  const optionalFilled = optional.filter(hasDocument);
  const optionalEmpty = optional.filter((type) => !hasDocument(type));

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <section
        aria-labelledby="etat"
        className="flex flex-col gap-2 border-b border-border pb-8"
      >
        <h2 id="etat" className="text-2xl font-semibold">
          {status.title}
        </h2>
        <p className="text-muted-foreground">{status.text}</p>
        {profile.submitted_at ? (
          <p className="text-sm text-muted-foreground">
            Envoyé le {formatDate(profile.submitted_at)}.
          </p>
        ) : null}
        {profile.decision_reason ? (
          <p className="mt-2 border-l-2 border-border pl-4">
            <span className="block text-sm font-medium">
              Message de l&apos;administration
            </span>
            {profile.decision_reason}
          </p>
        ) : null}
      </section>

      {required.length > 0 ? (
        <Panel id="pieces-exigees" title="Pièces exigées">
          <ul className="mt-2 divide-y divide-border border-y border-border">
            {required.map(renderType)}
          </ul>
        </Panel>
      ) : null}

      {optional.length > 0 ? (
        <Panel id="pieces-facultatives" title="Pièces facultatives">
          {/* Pièces déjà déposées visibles ; les autres, repliées derrière « Ajouter » : dépliées, elles faisaient
              un millier de pixels sur mobile pour des pièces que la plupart ne fourniront pas. */}
          {optionalFilled.length > 0 ? (
            <ul className="mt-2 divide-y divide-border border-y border-border">
              {optionalFilled.map(renderType)}
            </ul>
          ) : null}
          {optionalEmpty.length > 0 ? (
            <details className="group mt-2">
              <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-full font-medium focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
                <Plus aria-hidden="true" className="size-5 transition-transform duration-200 group-open:rotate-45" />
                {canUpload ? "Ajouter une pièce facultative" : "Voir les pièces facultatives"} ({optionalEmpty.length})
              </summary>
              <ul className="mt-2 divide-y divide-border border-y border-border">
                {optionalEmpty.map(renderType)}
              </ul>
            </details>
          ) : null}
        </Panel>
      ) : null}

      {profile.allowed_actions.includes("submit") ? (
        <div className="border-t border-border pt-6">
          <SubmitDossier labels={labels} />
        </div>
      ) : null}

      <Panel id="entreprise" title="Votre entreprise">
        <dl className="mt-2 divide-y divide-border border-y border-border">
          {[
            ["Raison sociale", organization.legal_name],
            ["Nom commercial", organization.trade_name],
            ["SIRET", organization.siret],
            ["Adresse", address.join(", ")],
          ]
            .filter((row): row is [string, string] => Boolean(row[1]))
            .map(([term, value]) => (
              <div
                key={term}
                className="grid gap-1 py-4 sm:grid-cols-3 sm:gap-6"
              >
                <dt className="text-sm text-muted-foreground">{term}</dt>
                <dd className="sm:col-span-2">{value}</dd>
              </div>
            ))}
        </dl>
      </Panel>
    </div>
  );
}

function DossierSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      <div className="h-8 w-2/3 animate-pulse rounded-md bg-muted" />
      <div className="h-16 animate-pulse rounded-md bg-muted" />
      <div className="h-40 animate-pulse rounded-md bg-muted" />
    </div>
  );
}

export default function DossierPage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto w-full max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">Mon dossier</h1>
        <div className="mt-8">
          <Suspense fallback={<DossierSkeleton />}>
            <Dossier />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
