import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AdminBack } from "@/components/admin/admin-nav";
import { AdminRecord } from "@/components/admin/admin-page";
import { Section } from "@/components/admin/detail";
import { MediaLink } from "@/components/media/media-gallery";
import { Avatar } from "@/components/ui/avatar";
import { Fronton, PageBody } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { Panel } from "@/components/ui/panel";
import { Plate } from "@/components/ui/plate";
import { RowList } from "@/components/ui/row-list";
import { Status } from "@/components/ui/status";
import { requirePlatform } from "@/lib/admin/guard";
import { can } from "@/lib/admin/platform";
import {
  COMPLIANCE_LABEL,
  COMPLIANCE_TONE,
  DOCUMENT_STATUS_LABEL,
  DOCUMENT_STATUS_TONE,
  STRUCTURE_LABEL,
  VERIFICATION_LABEL,
  VERIFICATION_TONE,
} from "@/lib/admin/technicians";
import { fetchTechnician, fetchTechnicianCoverage } from "@/lib/admin/technicians-server";
import { safeId } from "@/lib/customer/equipment-server";
import { mediaKind } from "@/lib/media";
import { WEEKDAYS } from "@/lib/technician/coverage";

import { DecisionPanel } from "./decision-panel";
import { DocumentActions } from "./document-actions";

// A21 : dossier d'un technicien (docs/web/pages-admin.md, F10, F11). Décisions et revue des justificatifs
// selon `allowed_actions` et la permission `admin:technician.verify` ; l'API vérifie tout.

export const metadata: Metadata = { title: "Dossier technicien" };

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });
const dateTimeFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" });
const day = (iso: string) => dateFormat.format(new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso));
const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} Ko` : `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`);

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

  const canDecide = canVerify && profile.allowed_actions.length > 0;
  /** Une décision est attendue : en tête de page. Sinon (suspendre un technicien accepté), au bas du panneau d'appui. */
  const toDecide = canDecide && (profile.verification_status === "SUBMITTED" || profile.verification_status === "IN_REVIEW");
  const accepted = profile.verification_status === "ACCEPTED" || profile.verification_status === "SUSPENDED";

  return (
    <>
      <Fronton
        back={<AdminBack />}
        title={org.trade_name ?? org.legal_name}
        meta={`${profile.user.first_name} ${profile.user.last_name} · ${STRUCTURE_LABEL[org.technician_structure] ?? org.technician_structure}`}
        lead={<Avatar firstName={profile.user.first_name} lastName={profile.user.last_name} size="xl" />}
        status={
          <span className="flex flex-col gap-1">
            <Status tone={VERIFICATION_TONE[profile.verification_status] ?? "off"}>
              {VERIFICATION_LABEL[profile.verification_status] ?? profile.verification_status}
            </Status>
            {accepted ? (
              <Status tone={COMPLIANCE_TONE[profile.compliance.status] ?? "wait"}>
                {COMPLIANCE_LABEL[profile.compliance.status] ?? profile.compliance.status}
                {profile.compliance.deadline ? ` · ${day(profile.compliance.deadline)}` : ""}
              </Status>
            ) : null}
          </span>
        }
      />
      <PageBody
        aside={
          <>
            <Section id="company-title" title="Entreprise">
              <Plate
                columns={1}
                items={[
                  { label: "Raison sociale", value: org.legal_name },
                  { label: "SIRET", value: org.siret ?? "Non renseigné" },
                  { label: "Forme juridique", value: org.legal_form ?? "Non renseignée" },
                  { label: "Adresse", value: address || "Non renseignée" },
                  {
                    label: "Adresse e-mail",
                    value: (
                      <a href={`mailto:${profile.user.email}`} className="break-all text-anchor">
                        {profile.user.email}
                      </a>
                    ),
                  },
                  {
                    label: "Téléphone",
                    value: profile.phone ? (
                      <a href={`tel:${profile.phone.replace(/\s/g, "")}`} className="text-anchor">
                        {profile.phone}
                      </a>
                    ) : (
                      "Non renseigné"
                    ),
                  },
                ]}
              />
              {profile.bio ? <p className="max-w-prose whitespace-pre-line">{profile.bio}</p> : null}
            </Section>

            {coverage ? (
              <Section id="coverage-title" title="Activité">
                <Status tone={coverage.readiness.receives_requests ? "done" : "off"}>
                  {coverage.readiness.receives_requests ? "Reçoit des demandes" : "Ne reçoit pas de demandes"}
                </Status>
                <dl className="flex flex-col gap-4">
                  {(
                    [
                      [
                        "Compétences",
                        [...coverage.skills.categories, ...coverage.skills.equipment_types].map((item) => item.name).join(", ") || "Aucune",
                      ],
                      [
                        "Zone",
                        coverage.service_area
                          ? `${coverage.service_area.city} (${coverage.service_area.postal_code}), ${coverage.service_area.radius_km} km${coverage.service_area.department_codes.length > 0 ? ` · départements ${coverage.service_area.department_codes.join(", ")}` : ""}`
                          : "Non renseignée",
                      ],
                      [
                        "Disponibilités",
                        coverage.availability.weekly_hours
                          .map((slot) => `${WEEKDAYS[slot.weekday - 1] ?? slot.weekday} ${slot.start}-${slot.end}`)
                          .join(" ; ") || "Aucune",
                      ],
                    ] as const
                  ).map(([term, value]) => (
                    <div key={term} className="flex flex-col gap-0.5">
                      <dt className="text-sm text-muted-foreground">{term}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </Section>
            ) : null}

            {canDecide && !toDecide ? (
              <Section id="decision-title" title="Décision">
                <DecisionPanel profileId={profile.id} actions={profile.allowed_actions} />
              </Section>
            ) : null}
          </>
        }
      >
        {profile.decision_reason ? (
          <Notice tone="plain" title="Motif de la dernière décision">
            {profile.decision_reason}
          </Notice>
        ) : null}

        {toDecide ? (
          <Panel id="decision-title" title="Décision" tone="highlight">
            {profile.missing_requirements.length > 0 ? (
              <div className="flex flex-col gap-1">
                <p className="font-semibold">Il manque encore au dossier :</p>
                <ul className="flex list-disc flex-col gap-1 pl-5">
                  {profile.missing_requirements.map((item) => (
                    <li key={item.field}>{item.message}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            <DecisionPanel profileId={profile.id} actions={profile.allowed_actions} />
          </Panel>
        ) : profile.missing_requirements.length > 0 ? (
          <Notice tone="warning" title="Il manque encore au dossier :">
            <ul className="flex list-disc flex-col gap-1 pl-5">
              {profile.missing_requirements.map((item) => (
                <li key={item.field}>{item.message}</li>
              ))}
            </ul>
          </Notice>
        ) : null}

        <Section id="documents-title" title="Justificatifs">
          {documents.length === 0 ? (
            <p className="text-muted-foreground">Aucun justificatif déposé.</p>
          ) : (
            <RowList>
              {documents.map((document) => (
                <li key={document.id} className="flex flex-col gap-3 px-4 py-5 sm:px-3">
                  <div className="flex flex-col gap-x-6 gap-y-2 md:flex-row md:items-start md:justify-between">
                    <div className="flex min-w-0 flex-col gap-1">
                      <h3 className="font-semibold">{document.document_type_label}</h3>
                      <Status tone={document.is_expired ? "problem" : (DOCUMENT_STATUS_TONE[document.status] ?? "off")}>
                        {DOCUMENT_STATUS_LABEL[document.status] ?? document.status}
                        {document.expires_on
                          ? ` · ${document.is_expired ? "expiré le" : "expire le"} ${day(document.expires_on)}${document.expires_soon && !document.is_expired ? " (bientôt)" : ""}`
                          : ""}
                      </Status>
                      <MediaLink
                        item={{
                          src: `/bff/admin/justificatifs/${encodeURIComponent(document.id)}`,
                          kind: mediaKind(document.mime_type),
                          name: document.original_name,
                        }}
                        className="inline-flex min-h-11 items-center gap-2 self-start text-sm break-all text-anchor"
                      >
                        {document.original_name} ({size(document.size_bytes)})
                      </MediaLink>
                      {document.rejection_reason ? <p className="text-sm">Motif du refus : {document.rejection_reason}</p> : null}
                    </div>
                    {canVerify ? (
                      <DocumentActions documentId={document.id} label={document.document_type_label} actions={document.allowed_actions} />
                    ) : null}
                  </div>
                </li>
              ))}
            </RowList>
          )}
        </Section>

        <Section id="history-title" title="Historique">
          {profile.verifications.length === 0 ? (
            <p className="text-muted-foreground">Aucune décision.</p>
          ) : (
            <ol className="-mx-4 divide-y divide-border border-y border-border sm:mx-0">
              {[...profile.verifications].reverse().map((entry, index) => (
                <li key={`${entry.created_at}-${entry.to_status}`} className="flex flex-col gap-1 px-4 py-3.5 sm:px-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <Status tone={index === 0 ? (VERIFICATION_TONE[entry.to_status] ?? "off") : "off"} className="text-base">
                      {VERIFICATION_LABEL[entry.to_status] ?? entry.to_status}
                    </Status>
                    <span className="text-sm text-muted-foreground tabular-nums">{dateTimeFormat.format(new Date(entry.created_at))}</span>
                  </div>
                  {entry.reason ? <p className="pl-5.5 text-sm">Motif : {entry.reason}</p> : null}
                </li>
              ))}
            </ol>
          )}
        </Section>
      </PageBody>
    </>
  );
}

export default function DossierPage({ params }: PageProps<"/admin/techniciens/[id]">) {
  return (
    <AdminRecord>
      <DossierView params={params} />
    </AdminRecord>
  );
}
