import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { AdminBackLink } from "@/components/admin/back-link";
import { Facts, Section, shownOf } from "@/components/admin/detail";
import { SuspensionPanel } from "@/components/admin/suspension-panel";
import { ORGANIZATION_STATUS_LABEL, ORGANIZATION_TYPE_LABEL } from "@/lib/admin/accounts";
import { fetchOrganization } from "@/lib/admin/accounts-server";
import { PlatformGate, requirePlatform } from "@/lib/admin/guard";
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

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{organization.trade_name ?? organization.legal_name}</h1>
        <p className={suspended ? "mt-2 font-medium text-destructive" : "mt-2 font-medium"}>
          {ORGANIZATION_TYPE_LABEL[organization.type] ?? organization.type} · {ORGANIZATION_STATUS_LABEL[organization.status] ?? organization.status}
          {suspended && organization.suspended_at ? ` depuis le ${dateFormat.format(new Date(organization.suspended_at))}` : ""}
        </p>
        {suspended && organization.suspension_reason ? (
          <p className="mt-1 text-muted-foreground">Motif : {organization.suspension_reason}</p>
        ) : null}
        {organization.archived_at ? (
          <p className="mt-1 text-muted-foreground">Archivée le {dateFormat.format(new Date(organization.archived_at))}</p>
        ) : null}
      </div>

      {canSuspend ? (
        <Section id="suspension-title" title={suspended ? "Réactivation" : "Suspension"}>
          <SuspensionPanel kind="organization" id={organization.id} suspended={suspended} />
        </Section>
      ) : null}

      <Section id="identity-title" title="Identité">
        <Facts
          rows={[
            ["Raison sociale", organization.legal_name],
            ...(organization.technician_structure
              ? ([["Structure", STRUCTURE_LABEL[organization.technician_structure] ?? organization.technician_structure]] as [string, string][])
              : []),
            ["SIRET", organization.siret ?? "Non renseigné"],
            ["Forme juridique", organization.legal_form ?? "Non renseignée"],
            ["Adresse", address || "Non renseignée"],
            ["Création", dateFormat.format(new Date(organization.created_at))],
          ]}
        />
      </Section>

      <Section id="members-title" title="Membres">
        {membersShown ? <p className="text-sm text-muted-foreground">{membersShown}.</p> : null}
        {organization.members.length === 0 ? (
          <p className="text-muted-foreground">Aucun membre actif.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {organization.members.map((member) => {
              const body = (
                <>
                  <span className="block font-medium">
                    {member.first_name} {member.last_name}
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {roleLabel(member.role)} · {member.email}
                  </span>
                </>
              );
              return (
                <li key={member.user_id}>
                  {canOpenUser ? (
                    <Link
                      href={`/admin/utilisateurs/${member.user_id}`}
                      className="block py-3 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:px-2"
                    >
                      {body}
                    </Link>
                  ) : (
                    <div className="py-3">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      {organization.type === "CUSTOMER" || organization.establishments_total > 0 ? (
        <Section id="establishments-title" title="Établissements">
          {establishmentsShown ? <p className="text-sm text-muted-foreground">{establishmentsShown}.</p> : null}
          {organization.establishments.length === 0 ? (
            <p className="text-muted-foreground">Aucun établissement.</p>
          ) : (
            <ul className="divide-y divide-border border-y border-border">
              {organization.establishments.map((establishment) => (
                <li key={establishment.id} className="flex flex-col gap-1 py-3">
                  <span className="font-medium">{establishment.name}</span>
                  <span className="text-sm text-muted-foreground">
                    {establishment.postal_code} {establishment.city}
                    {establishment.archived_at ? ` · archivé le ${dateFormat.format(new Date(establishment.archived_at))}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      ) : null}

      {can(session.platform, "admin:audit.read") ? (
        <Section id="journal-title" title="Journal">
          <Link
            href={`/admin/journal?organisation=${organization.id}`}
            className="inline-flex min-h-11 items-center self-start font-medium underline underline-offset-4"
          >
            Actions dans cette organisation
          </Link>
        </Section>
      ) : null}
    </div>
  );
}

export default function OrganizationPage({ params }: PageProps<"/admin/organisations/[id]">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-2xl">
        <Suspense fallback={<div aria-hidden="true" className="h-5 w-24 animate-pulse rounded-md bg-muted" />}>
          <PlatformGate permission="admin:organization.read">
            <AdminBackLink href="/admin/organisations">Organisations</AdminBackLink>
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
            <OrganizationView params={params} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
