import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AdminBack } from "@/components/admin/admin-nav";
import { AdminRecord } from "@/components/admin/admin-page";
import { Section, shownOf } from "@/components/admin/detail";
import { SuspensionPanel } from "@/components/admin/suspension-panel";
import { Avatar } from "@/components/ui/avatar";
import { Fronton, PageBody } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { Panel } from "@/components/ui/panel";
import { Plate } from "@/components/ui/plate";
import { RowContent, RowLink, RowList, RowMeta, RowTitle, rowClass } from "@/components/ui/row-list";
import { Status } from "@/components/ui/status";
import { ORGANIZATION_STATUS_LABEL, ORGANIZATION_TYPE_LABEL } from "@/lib/admin/accounts";
import { fetchOrganization } from "@/lib/admin/accounts-server";
import { requirePlatform } from "@/lib/admin/guard";
import { can } from "@/lib/admin/platform";
import { STRUCTURE_LABEL } from "@/lib/admin/technicians";
import { safeId } from "@/lib/customer/equipment-server";
import { roleLabel } from "@/lib/session/labels";

// A13 : fiche d'une organisation (docs/web/pages-admin.md, F06) : identité, membres et établissements (les 100
// premiers, l'API donne le total). Suspendre ou réactiver avec `admin:organization.suspend`.

export const metadata: Metadata = { title: "Organisation" };

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });

async function OrganizationView({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePlatform("admin:organization.read");
  const id = safeId((await params).id);
  if (!id) notFound();
  const organization = await fetchOrganization(session.accessToken, id);
  if (organization === null) return null; // session perdue
  if (!organization) notFound();
  const suspended = organization.status === "SUSPENDED";
  const canSuspend = can(session.platform, "admin:organization.suspend");
  const canOpenUser = can(session.platform, "admin:user.read");
  const address = [
    organization.address_line1,
    organization.address_line2,
    [organization.postal_code, organization.city].filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join(", ");
  const membersShown = shownOf(organization.members.length, organization.members_total);
  const establishmentsShown = shownOf(organization.establishments.length, organization.establishments_total);

  const showEstablishments = organization.type === "CUSTOMER" || organization.establishments_total > 0;

  return (
    <>
      <Fronton
        back={<AdminBack />}
        title={organization.trade_name ?? organization.legal_name}
        meta={[ORGANIZATION_TYPE_LABEL[organization.type] ?? organization.type, organization.city].filter(Boolean).join(" · ")}
        status={
          organization.archived_at ? (
            <Status tone="off">Archivée le {dateFormat.format(new Date(organization.archived_at))}</Status>
          ) : (
            <Status tone={suspended ? "problem" : "done"}>
              {ORGANIZATION_STATUS_LABEL[organization.status] ?? organization.status}
              {suspended && organization.suspended_at ? ` depuis le ${dateFormat.format(new Date(organization.suspended_at))}` : ""}
            </Status>
          )
        }
      />
      <PageBody
        aside={
          <>
            <Section id="identity-title" title="Identité">
              <Plate
                columns={1}
                items={[
                  { label: "Raison sociale", value: organization.legal_name },
                  organization.technician_structure
                    ? { label: "Structure", value: STRUCTURE_LABEL[organization.technician_structure] ?? organization.technician_structure }
                    : null,
                  { label: "SIRET", value: organization.siret ?? "Non renseigné" },
                  { label: "Forme juridique", value: organization.legal_form ?? "Non renseignée" },
                  { label: "Adresse", value: address || "Non renseignée" },
                  { label: "Création", value: dateFormat.format(new Date(organization.created_at)) },
                ]}
              />
              {can(session.platform, "admin:audit.read") ? (
                <RowList aria-label="Journal">
                  <li>
                    <RowLink href={`/admin/journal?organisation=${organization.id}`}>
                      <RowTitle className="font-medium">Actions dans cette organisation</RowTitle>
                    </RowLink>
                  </li>
                </RowList>
              ) : null}
            </Section>
            {canSuspend ? <SuspensionPanel kind="organization" id={organization.id} suspended={suspended} /> : null}
          </>
        }
      >
        {suspended && organization.suspension_reason ? (
          <Notice tone="danger" title="Motif de la suspension">
            {organization.suspension_reason}
          </Notice>
        ) : null}

        <Panel id="members-title" title="Membres" description={membersShown}>
          {organization.members.length === 0 ? (
            <p className="text-muted-foreground">Aucun membre actif.</p>
          ) : (
            <RowList>
              {organization.members.map((member) => {
                const lead = <Avatar firstName={member.first_name} lastName={member.last_name} />;
                const body = (
                  <>
                    <RowTitle>
                      {member.first_name} {member.last_name}
                    </RowTitle>
                    <RowMeta className="break-words">
                      {roleLabel(member.role)} · {member.email}
                    </RowMeta>
                  </>
                );
                return (
                  <li key={member.user_id}>
                    {canOpenUser ? (
                      <RowLink href={`/admin/utilisateurs/${member.user_id}`} lead={lead}>
                        {body}
                      </RowLink>
                    ) : (
                      <div className={rowClass}>
                        <RowContent lead={lead}>{body}</RowContent>
                      </div>
                    )}
                  </li>
                );
              })}
            </RowList>
          )}
        </Panel>

        {showEstablishments ? (
          <Panel id="establishments-title" title="Établissements" description={establishmentsShown}>
            {organization.establishments.length === 0 ? (
              <p className="text-muted-foreground">Aucun établissement.</p>
            ) : (
              <RowList>
                {organization.establishments.map((establishment) => (
                  <li key={establishment.id} className={rowClass}>
                    <RowContent>
                      <RowTitle>{establishment.name}</RowTitle>
                      <RowMeta>
                        {establishment.postal_code} {establishment.city}
                      </RowMeta>
                      {establishment.archived_at ? (
                        <Status tone="off">Archivé le {dateFormat.format(new Date(establishment.archived_at))}</Status>
                      ) : null}
                    </RowContent>
                  </li>
                ))}
              </RowList>
            )}
          </Panel>
        ) : null}
      </PageBody>
    </>
  );
}

export default function OrganizationPage({ params }: PageProps<"/admin/organisations/[id]">) {
  return (
    <AdminRecord>
      <OrganizationView params={params} />
    </AdminRecord>
  );
}
