import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AdminBack } from "@/components/admin/admin-nav";
import { AdminRecord } from "@/components/admin/admin-page";
import { Section } from "@/components/admin/detail";
import { SuspensionPanel } from "@/components/admin/suspension-panel";
import { Avatar } from "@/components/ui/avatar";
import { Fronton, PageBody } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { Plate } from "@/components/ui/plate";
import { RowContent, RowLink, RowList, RowMeta, RowTitle, rowClass } from "@/components/ui/row-list";
import { Status } from "@/components/ui/status";
import { type AdminUserDetail, ACCOUNT_STATUS_LABEL, DEVICE_LABEL, ORGANIZATION_STATUS_LABEL, ORGANIZATION_TYPE_LABEL, lastActivityLabel, platformRoleLabel } from "@/lib/admin/accounts";
import { fetchPlatformRoles, fetchUser } from "@/lib/admin/accounts-server";
import { requirePlatform } from "@/lib/admin/guard";
import { can } from "@/lib/admin/platform";
import { safeId } from "@/lib/customer/equipment-server";
import { roleLabel } from "@/lib/session/labels";

import { RolesPanel } from "./roles-panel";

// A11 : fiche d'un compte (docs/web/pages-admin.md, F03, F06). Suspendre ou réactiver avec
// `admin:user.suspend` ; rôles plateforme avec `admin:role.assign` (et `admin:role.read` pour les lister).
// L'API refuse son propre compte, le dernier super-administrateur et ses propres rôles.

export const metadata: Metadata = { title: "Compte" };

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });
const dateTimeFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" });

/** Sessions montrées d'emblée, les plus récentes ; le reste se déplie. */
const SESSIONS_SHOWN = 4;

const sessionRow = (item: AdminUserDetail["sessions"][number]) => (
  <li key={item.id} className={rowClass}>
    <RowContent>
      <RowTitle>{item.device_name ?? DEVICE_LABEL[item.device_type] ?? item.device_type}</RowTitle>
      <RowMeta>
        Dernière activité le {dateTimeFormat.format(new Date(item.last_used_at))} · expire le {dateFormat.format(new Date(item.expires_at))}
      </RowMeta>
    </RowContent>
  </li>
);

async function UserView({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePlatform("admin:user.read");
  const id = safeId((await params).id);
  if (!id) notFound();
  const canReadRoles = can(session.platform, "admin:role.read");
  const [user, roles] = await Promise.all([
    fetchUser(session.accessToken, id),
    canReadRoles ? fetchPlatformRoles(session.accessToken) : Promise.resolve(undefined),
  ]);
  if (user === null) return null; // session perdue
  if (!user) notFound();
  const self = user.id === session.me.id;
  const suspended = user.status === "SUSPENDED";
  const canSuspend = can(session.platform, "admin:user.suspend") && !self;
  const canAssign = can(session.platform, "admin:role.assign") && Array.isArray(roles);
  const canOpenOrganization = can(session.platform, "admin:organization.read");

  const journal = can(session.platform, "admin:audit.read");

  return (
    <>
      <Fronton
        back={<AdminBack />}
        title={`${user.first_name} ${user.last_name}`}
        lead={<Avatar firstName={user.first_name} lastName={user.last_name} size="xl" />}
        meta={lastActivityLabel(user.last_activity_at)}
        status={
          <Status tone={suspended ? "problem" : "done"}>
            {ACCOUNT_STATUS_LABEL[user.status] ?? user.status}
            {suspended && user.suspended_at ? ` depuis le ${dateFormat.format(new Date(user.suspended_at))}` : ""}
          </Status>
        }
      />
      <PageBody
        aside={
          <>
            <Section id="account-title" title="Compte">
              <Plate
                columns={1}
                items={[
                  {
                    label: user.email_verified ? "Adresse e-mail" : "Adresse e-mail (non vérifiée)",
                    value: (
                      <a href={`mailto:${user.email}`} className="break-all text-anchor">
                        {user.email}
                      </a>
                    ),
                  },
                  user.phone
                    ? {
                        label: "Téléphone",
                        value: (
                          <a href={`tel:${user.phone.replace(/\s/g, "")}`} className="text-anchor">
                            {user.phone}
                          </a>
                        ),
                      }
                    : { label: "Téléphone", value: "Non renseigné" },
                  { label: "Inscription", value: dateFormat.format(new Date(user.created_at)) },
                ]}
              />
              {journal ? (
                <RowList aria-label="Journal">
                  <li>
                    <RowLink href={`/admin/journal?auteur=${user.id}`}>
                      <RowTitle className="font-medium">Actions faites par ce compte</RowTitle>
                    </RowLink>
                  </li>
                  <li>
                    <RowLink href={`/admin/journal?ressource=user&cible=${user.id}`}>
                      <RowTitle className="font-medium">Actions sur ce compte</RowTitle>
                    </RowLink>
                  </li>
                </RowList>
              ) : null}
            </Section>
            {canSuspend ? <SuspensionPanel kind="user" id={user.id} suspended={suspended} /> : null}
          </>
        }
      >
        {self ? <Notice tone="plain">C’est votre compte : vous ne pouvez ni le suspendre, ni changer ses rôles.</Notice> : null}
        {suspended && user.suspension_reason ? (
          <Notice tone="danger" title="Motif de la suspension">
            {user.suspension_reason}
          </Notice>
        ) : null}

        <Section id="organizations-title" title="Organisations">
          {user.organizations.length === 0 ? (
            <p className="text-muted-foreground">Membre d’aucune organisation.</p>
          ) : (
            <RowList>
              {user.organizations.map((membership) => {
                const body = (
                  <>
                    <RowTitle>{membership.legal_name}</RowTitle>
                    <RowMeta>
                      {ORGANIZATION_TYPE_LABEL[membership.type] ?? membership.type} · {roleLabel(membership.role)} · depuis le{" "}
                      {dateFormat.format(new Date(membership.member_since))}
                    </RowMeta>
                    {membership.status === "SUSPENDED" ? <Status tone="problem">{ORGANIZATION_STATUS_LABEL.SUSPENDED}</Status> : null}
                  </>
                );
                return (
                  <li key={membership.organization_id}>
                    {canOpenOrganization ? (
                      <RowLink href={`/admin/organisations/${membership.organization_id}`}>{body}</RowLink>
                    ) : (
                      <div className={rowClass}>
                        <RowContent>{body}</RowContent>
                      </div>
                    )}
                  </li>
                );
              })}
            </RowList>
          )}
        </Section>

        <Section id="roles-title" title="Rôles plateforme">
          {canAssign && roles ? (
            <RolesPanel
              userId={user.id}
              current={user.platform_roles.map((code) => ({ id: roles.find((role) => role.code === code)?.id ?? code, code }))}
              available={roles.map((role) => ({ id: role.id, code: role.code }))}
            />
          ) : user.platform_roles.length === 0 ? (
            <p className="text-muted-foreground">Aucun rôle plateforme.</p>
          ) : (
            <RowList>
              {user.platform_roles.map((code) => (
                <li key={code} className={rowClass}>
                  <RowTitle>{platformRoleLabel(code)}</RowTitle>
                </li>
              ))}
            </RowList>
          )}
        </Section>

        <Section id="sessions-title" title="Sessions ouvertes">
          {user.sessions.length === 0 ? (
            <p className="text-muted-foreground">Aucune session ouverte.</p>
          ) : (
            <>
              <RowList>{user.sessions.slice(0, SESSIONS_SHOWN).map(sessionRow)}</RowList>
              {user.sessions.length > SESSIONS_SHOWN ? (
                <details>
                  <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-anchor">
                    Voir les {user.sessions.length - SESSIONS_SHOWN} autres
                  </summary>
                  <RowList className="mt-2">{user.sessions.slice(SESSIONS_SHOWN).map(sessionRow)}</RowList>
                </details>
              ) : null}
            </>
          )}
        </Section>
      </PageBody>
    </>
  );
}

export default function UserPage({ params }: PageProps<"/admin/utilisateurs/[id]">) {
  return (
    <AdminRecord>
      <UserView params={params} />
    </AdminRecord>
  );
}
