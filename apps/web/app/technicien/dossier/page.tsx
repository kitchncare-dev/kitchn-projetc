import type { Metadata } from "next";
import { Suspense } from "react";
import { Plus } from "lucide-react";

import { DocumentHeading } from "@/components/technician/document-row";
import { buttonVariants } from "@/components/ui/button-variants";
import { fileRowClass } from "@/components/ui/form-section";
import { BackLink, FormSkeleton, Fronton, PageBody, PageSkeleton } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { Panel } from "@/components/ui/panel";
import { Plate } from "@/components/ui/plate";
import { Status, type StatusTone } from "@/components/ui/status";
import { apiFetch } from "@/lib/api/server";
import { getSessionContext } from "@/lib/session/context";
import type { DocumentType } from "@/lib/technician/dossier-actions";
import { cn } from "@/lib/utils";

import { RemoveDocument, SubmitDossier, UploadRow } from "./dossier-client";

// T02 : mon dossier (docs/web/pages-technicien.md, F10). Le fronton dit où en est la vérification. Boutons affichés selon `allowed_actions` de l'API, jamais recalculés.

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

const STATUS: Record<string, { title: string; text: string; tone: StatusTone }> = {
  DRAFT: {
    tone: "todo",
    title: "Dossier à compléter",
    text: "Déposez les pièces exigées, puis envoyez votre dossier : l'administration le vérifie avant votre première mission.",
  },
  SUBMITTED: {
    tone: "wait",
    title: "Dossier envoyé",
    text: "L'administration va le vérifier. Vous pouvez encore déposer une pièce qui expire ou a été refusée.",
  },
  IN_REVIEW: {
    tone: "progress",
    title: "Dossier en cours de vérification",
    text: "L'administration vérifie vos informations et vos justificatifs.",
  },
  CHANGES_REQUESTED: {
    tone: "todo",
    title: "Compléments demandés",
    text: "L'administration a besoin d'informations ou de pièces supplémentaires. Complétez votre dossier, puis renvoyez-le.",
  },
  ACCEPTED: {
    tone: "done",
    title: "Dossier accepté",
    text: "Vous pouvez recevoir des demandes d'intervention. Gardez vos justificatifs à jour.",
  },
  REFUSED: {
    tone: "problem",
    title: "Dossier refusé",
    text: "L'administration n'a pas accepté votre dossier.",
  },
  SUSPENDED: {
    tone: "problem",
    title: "Compte technicien suspendu",
    text: "Vous ne recevez plus de demandes d'intervention pour le moment.",
  },
};

const formatDate = (iso: string) =>
  iso.slice(0, 10).split("-").reverse().join("/");

function documentState(document: Profile["documents"][number]): { tone: StatusTone; text: string } {
  if (document.status === "REJECTED")
    return { tone: "problem", text: `Refusé${document.rejection_reason ? ` : ${document.rejection_reason}` : ""}` };
  if (document.is_expired) return { tone: "problem", text: "Expiré : déposez une version en cours de validité" };
  if (document.status === "ACCEPTED")
    return document.expires_soon ? { tone: "todo", text: "Accepté, expire bientôt" } : { tone: "done", text: "Accepté" };
  return { tone: "wait", text: "Déposé, en attente de vérification" };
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
  const fronton = (
    <Fronton
      back={<BackLink href="/technicien/profil">Mon profil</BackLink>}
      title="Mon dossier"
      meta={profile.team_member && profile.verification_status === "ACCEPTED" ? undefined : <p className="max-w-prose">{status.text}</p>}
      status={
        <Status tone={status.tone} className="text-base">
          {status.title}
          {profile.submitted_at ? <span className="font-normal"> · envoyé le {formatDate(profile.submitted_at)}</span> : null}
        </Status>
      }
    />
  );
  if (profile.team_member)
    return (
      <>
        {fronton}
        <PageBody>
          <Notice tone="plain" title={`Le dossier de ${profile.organization.trade_name ?? profile.organization.legal_name}`}>
            Son responsable dépose les justificatifs et l&apos;administration le vérifie pour toute l&apos;équipe. Vous n&apos;avez
            rien à fournir vous-même.
          </Notice>
        </PageBody>
      </>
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
    // Rien de déposé : la ligne de dépôt porte déjà le nom de la pièce
    if (documents.length === 0 && needsUpload)
      return <UploadRow key={type.code} type={type} missing={missingCodes.has(type.code)} />;
    return (
      <li key={type.code} className="flex flex-col gap-3 py-5">
        <DocumentHeading type={type}>
          {documents.length === 0 ? <p className="text-sm text-muted-foreground">Aucune pièce déposée.</p> : null}
        </DocumentHeading>
        {documents.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {documents.map((document) => {
              const state = documentState(document);
              return (
                <li key={document.id} className={cn(fileRowClass, "flex-wrap")}>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5 py-2">
                    <span className="truncate font-medium">{document.original_name}</span>
                    <Status tone={state.tone}>
                      {state.text}
                      {document.expires_on ? ` · expire le ${formatDate(document.expires_on)}` : ""}
                    </Status>
                  </span>
                  {document.allowed_actions.includes("archive") ? (
                    <RemoveDocument id={document.id} name={document.original_name} />
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
        {needsUpload ? (
          <ul>
            <UploadRow type={{ ...type, label: "Déposer une nouvelle version" }} missing={false} />
          </ul>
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
    <>
      {fronton}
      <PageBody
        aside={
          <>
            {profile.allowed_actions.includes("submit") ? <SubmitDossier labels={labels} /> : null}
            <Panel id="entreprise" title="Votre entreprise">
              <Plate
                columns={1}
                items={[
                  { label: "Raison sociale", value: organization.legal_name },
                  { label: "Nom commercial", value: organization.trade_name },
                  { label: "SIRET", value: organization.siret },
                  { label: "Adresse", value: address.join(", ") },
                ]}
              />
            </Panel>
          </>
        }
      >
        {profile.decision_reason ? (
          <Notice tone="warning" title="Message de l'administration">
            {profile.decision_reason}
          </Notice>
        ) : null}

        {required.length > 0 ? (
          <Panel id="pieces-exigees" title="Pièces exigées">
            <ul className="divide-y divide-border border-y border-border">{required.map(renderType)}</ul>
          </Panel>
        ) : null}

        {optional.length > 0 ? (
          <Panel id="pieces-facultatives" title="Pièces facultatives">
            {/* Pièces déjà déposées visibles ; les autres, repliées derrière « Ajouter » : dépliées, elles faisaient
                un millier de pixels sur mobile pour des pièces que la plupart ne fourniront pas. */}
            {optionalFilled.length > 0 ? (
              <ul className="divide-y divide-border border-y border-border">{optionalFilled.map(renderType)}</ul>
            ) : null}
            {optionalEmpty.length > 0 ? (
              <details className="group">
                <summary
                  className={cn(
                    buttonVariants({ variant: "secondary" }),
                    "w-full list-none sm:w-fit [&::-webkit-details-marker]:hidden",
                  )}
                >
                  <Plus aria-hidden="true" className="transition-transform duration-200 group-open:rotate-45" />
                  {canUpload ? "Ajouter une pièce" : "Voir les pièces"} ({optionalEmpty.length})
                </summary>
                <ul className="mt-3 divide-y divide-border border-y border-border">{optionalEmpty.map(renderType)}</ul>
              </details>
            ) : null}
          </Panel>
        ) : null}
      </PageBody>
    </>
  );
}

export default function DossierPage() {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense
        fallback={
          <PageSkeleton title="Mon dossier" back={<BackLink href="/technicien/profil">Mon profil</BackLink>}>
            <FormSkeleton />
          </PageSkeleton>
        }
      >
        <Dossier />
      </Suspense>
    </main>
  );
}
