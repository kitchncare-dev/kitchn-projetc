import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import { AdminBackLink } from "@/components/admin/back-link";
import { MediaLink } from "@/components/media/media-gallery";
import { PlatformGate, requirePlatform } from "@/lib/admin/guard";
import { can } from "@/lib/admin/platform";
import {
  COMPLIANCE_LABEL,
  DOCUMENT_STATUS_LABEL,
  STRUCTURE_LABEL,
  VERIFICATION_LABEL,
} from "@/lib/admin/technicians";
import { fetchTechnician, fetchTechnicianCoverage } from "@/lib/admin/technicians-server";
import { safeId } from "@/lib/customer/equipment-server";
import { mediaKind } from "@/lib/media";
import { WEEKDAYS } from "@/lib/technician/coverage";

import { DecisionPanel } from "./decision-panel";
import { DocumentActions } from "./document-actions";
import { Panel } from "@/components/ui/panel";

// A21 : dossier d'un technicien (docs/web/pages-admin.md, F10, F11). Décisions et revue des justificatifs
// selon `allowed_actions` et la permission `admin:technician.verify` ; l'API vérifie tout.

export const metadata: Metadata = { title: "Dossier technicien" };

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });
const dateTimeFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" });
const day = (iso: string) => dateFormat.format(new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso));
const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} Ko` : `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`);

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Panel id={id} title={title}>
      {children}
    </Panel>
  );
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-border border-y border-border">
      {rows.map(([term, value]) => (
        <div key={term} className="flex flex-col gap-1 py-3 sm:flex-row sm:gap-4">
          <dt className="text-sm text-muted-foreground sm:w-40 sm:shrink-0">{term}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

async function DossierView({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePlatform("admin:technician.read");
  const id = safeId((await params).id);
  if (!id) notFound();
  const [profile, coverage] = await Promise.all([
    fetchTechnician(session.accessToken, id),
    fetchTechnicianCoverage(session.accessToken, id),
  ]);
  if (profile === null) return null; // session perdue
  if (!profile) notFound();
  const canVerify = can(session.platform, "admin:technician.verify");
  const org = profile.organization;
  const documents = profile.documents.filter((document) => !document.archived_at);
  const address = [org.address_line1, org.address_line2, [org.postal_code, org.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{org.trade_name ?? org.legal_name}</h1>
        <p className="mt-2 font-medium">{VERIFICATION_LABEL[profile.verification_status] ?? profile.verification_status}</p>
        {profile.verification_status === "ACCEPTED" || profile.verification_status === "SUSPENDED" ? (
          <p className="text-sm text-muted-foreground">
            {COMPLIANCE_LABEL[profile.compliance.status] ?? profile.compliance.status}
            {profile.compliance.deadline ? ` · ${day(profile.compliance.deadline)}` : ""}
          </p>
        ) : null}
        {profile.decision_reason ? <p className="mt-2 text-muted-foreground">Motif : {profile.decision_reason}</p> : null}
      </div>

      {canVerify && profile.allowed_actions.length > 0 ? (
        <Section id="decision-title" title="Décision">
          <DecisionPanel profileId={profile.id} actions={profile.allowed_actions} />
        </Section>
      ) : null}

      {profile.missing_requirements.length > 0 ? (
        <Section id="missing-title" title="Manquant">
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {profile.missing_requirements.map((item) => (
              <li key={item.field}>{item.message}</li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section id="documents-title" title="Justificatifs">
        {documents.length === 0 ? (
          <p className="text-muted-foreground">Aucun justificatif déposé.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {documents.map((document) => (
              <li key={document.id} className="flex flex-col gap-3 py-3">
                <div className="flex flex-col gap-1">
                  <span className="font-medium">{document.document_type_label}</span>
                  <span className="text-sm text-muted-foreground">
                    {DOCUMENT_STATUS_LABEL[document.status] ?? document.status}
                    {document.expires_on
                      ? ` · ${document.is_expired ? "expiré le" : "expire le"} ${day(document.expires_on)}${document.expires_soon && !document.is_expired ? " (bientôt)" : ""}`
                      : ""}
                  </span>
                  {document.rejection_reason ? <span className="text-sm">Motif : {document.rejection_reason}</span> : null}
                  <MediaLink
                    item={{
                      src: `/bff/admin/justificatifs/${encodeURIComponent(document.id)}`,
                      kind: mediaKind(document.mime_type),
                      name: document.original_name,
                    }}
                    className="inline-flex min-h-11 items-center self-start text-sm font-medium underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    {document.original_name} ({size(document.size_bytes)})
                  </MediaLink>
                </div>
                {canVerify ? (
                  <DocumentActions documentId={document.id} label={document.document_type_label} actions={document.allowed_actions} />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="company-title" title="Entreprise">
        <Facts
          rows={[
            ["Raison sociale", org.legal_name],
            ["Structure", STRUCTURE_LABEL[org.technician_structure] ?? org.technician_structure],
            ["SIRET", org.siret ?? "Non renseigné"],
            ["Forme juridique", org.legal_form ?? "Non renseignée"],
            ["Adresse", address || "Non renseignée"],
            ["Responsable", `${profile.user.first_name} ${profile.user.last_name}`],
            ["Adresse e-mail", <a key="m" href={`mailto:${profile.user.email}`} className="underline underline-offset-4">{profile.user.email}</a>],
            ["Téléphone", profile.phone ? <a key="t" href={`tel:${profile.phone.replace(/\s/g, "")}`} className="underline underline-offset-4">{profile.phone}</a> : "Non renseigné"],
            ...(profile.bio ? ([["Présentation", profile.bio]] as [string, ReactNode][]) : []),
          ]}
        />
      </Section>

      {coverage ? (
        <Section id="coverage-title" title="Activité">
          <Facts
            rows={[
              ["Reçoit des demandes", coverage.readiness.receives_requests ? "Oui" : "Non"],
              [
                "Compétences",
                coverage.skills.equipment_types.length + coverage.skills.categories.length === 0
                  ? "Aucune"
                  : [...coverage.skills.categories.map((item) => item.name), ...coverage.skills.equipment_types.map((item) => item.name)].join(", "),
              ],
              [
                "Zone",
                coverage.service_area
                  ? `${coverage.service_area.city} (${coverage.service_area.postal_code}), ${coverage.service_area.radius_km} km · départements ${coverage.service_area.department_codes.join(", ")}`
                  : "Non renseignée",
              ],
              [
                "Disponibilités",
                coverage.availability.weekly_hours.length === 0
                  ? "Aucune"
                  : coverage.availability.weekly_hours.map((slot) => `${WEEKDAYS[slot.weekday - 1] ?? slot.weekday} ${slot.start}-${slot.end}`).join(" ; "),
              ],
            ]}
          />
        </Section>
      ) : null}

      <Section id="history-title" title="Historique">
        {profile.verifications.length === 0 ? (
          <p className="text-muted-foreground">Aucune décision.</p>
        ) : (
          <ol className="divide-y divide-border border-y border-border">
            {[...profile.verifications].reverse().map((entry) => (
              <li key={`${entry.created_at}-${entry.to_status}`} className="flex flex-col gap-1 py-3">
                <span className="font-medium">{VERIFICATION_LABEL[entry.to_status] ?? entry.to_status}</span>
                <span className="text-sm text-muted-foreground">{dateTimeFormat.format(new Date(entry.created_at))}</span>
                {entry.reason ? <span className="text-sm">Motif : {entry.reason}</span> : null}
              </li>
            ))}
          </ol>
        )}
      </Section>
    </div>
  );
}

export default function DossierPage({ params }: PageProps<"/admin/techniciens/[id]">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-2xl">
        <Suspense fallback={<div aria-hidden="true" className="h-5 w-24 animate-pulse rounded-md bg-muted" />}>
          <PlatformGate permission="admin:technician.read">
            <AdminBackLink href="/admin/techniciens">Techniciens</AdminBackLink>
          </PlatformGate>
        </Suspense>
        <div className="mt-2">
          <Suspense
            fallback={
              <div aria-hidden="true" className="flex flex-col gap-6">
                <div className="h-9 w-2/3 animate-pulse rounded-md bg-muted" />
                <div className="h-96 animate-pulse rounded-md bg-muted" />
              </div>
            }
          >
            <DossierView params={params} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
