import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { AdminBackLink } from "@/components/admin/back-link";
import { Facts, Section } from "@/components/admin/detail";
import { SuspensionPanel } from "@/components/admin/suspension-panel";
import { ACCOUNT_STATUS_LABEL, DEVICE_LABEL, ORGANIZATION_STATUS_LABEL, ORGANIZATION_TYPE_LABEL, lastActivityLabel, platformRoleLabel } from "@/lib/admin/accounts";
import { fetchPlatformRoles, fetchUser } from "@/lib/admin/accounts-server";
import { PlatformGate, requirePlatform } from "@/lib/admin/guard";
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

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">
          {user.first_name} {user.last_name}
        </h1>
        <p className={suspended ? "mt-2 font-medium text-destructive" : "mt-2 font-medium"}>
          {ACCOUNT_STATUS_LABEL[user.status] ?? user.status}
          {suspended && user.suspended_at ? ` depuis le ${dateFormat.format(new Date(user.suspended_at))}` : ""}
        </p>
        <p className="mt-1 text-muted-foreground tabular-nums">{lastActivityLabel(user.last_activity_at)}</p>
        {suspended && user.suspension_reason ? <p className="mt-1 text-muted-foreground">Motif : {user.suspension_reason}</p> : null}
        {self ? <p className="mt-1 text-sm text-muted-foreground">C’est votre compte.</p> : null}
      </div>

      {canSuspend ? (
        <Section id="suspension-title" title={suspended ? "Réactivation" : "Suspension"}>
          <SuspensionPanel kind="user" id={user.id} suspended={suspended} />
        </Section>
      ) : null}

      <Section id="account-title" title="Compte">
        <Facts
          rows={[
            [
              "Adresse e-mail",
              <span key="m">
                <a href={`mailto:${user.email}`} className="underline underline-offset-4">
                  {user.email}
                </a>
                {user.email_verified ? "" : " (non vérifiée)"}
              </span>,
            ],
            [
              "Téléphone",
              user.phone ? (
                <a key="t" href={`tel:${user.phone.replace(/\s/g, "")}`} className="underline underline-offset-4">
                  {user.phone}
                </a>
              ) : (
                "Non renseigné"
              ),
            ],
            ["Inscription", dateFormat.format(new Date(user.created_at))],
          ]}
        />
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
          <ul className="divide-y divide-border border-y border-border">
            {user.platform_roles.map((code) => (
              <li key={code} className="py-3 font-medium">
                {platformRoleLabel(code)}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="organizations-title" title="Organisations">
        {user.organizations.length === 0 ? (
          <p className="text-muted-foreground">Membre d’aucune organisation.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {user.organizations.map((membership) => {
              const body = (
                <>
                  <span className="block font-medium">{membership.legal_name}</span>
                  <span className="block text-sm text-muted-foreground">
                    {ORGANIZATION_TYPE_LABEL[membership.type] ?? membership.type} · {roleLabel(membership.role)}
                    {membership.status === "SUSPENDED" ? ` · ${ORGANIZATION_STATUS_LABEL.SUSPENDED}` : ""} · depuis le{" "}
                    {dateFormat.format(new Date(membership.member_since))}
                  </span>
                </>
              );
              return (
                <li key={membership.organization_id}>
                  {canOpenOrganization ? (
                    <Link
                      href={`/admin/organisations/${membership.organization_id}`}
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

      <Section id="sessions-title" title="Sessions ouvertes">
        {user.sessions.length === 0 ? (
          <p className="text-muted-foreground">Aucune session ouverte.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {user.sessions.map((item) => (
              <li key={item.id} className="flex flex-col gap-1 py-3">
                <span className="font-medium">{item.device_name ?? DEVICE_LABEL[item.device_type] ?? item.device_type}</span>
                <span className="text-sm text-muted-foreground">
                  Dernière activité le {dateTimeFormat.format(new Date(item.last_used_at))} · expire le{" "}
                  {dateFormat.format(new Date(item.expires_at))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {can(session.platform, "admin:audit.read") ? (
        <Section id="journal-title" title="Journal">
          <div className="flex flex-col gap-1">
            <Link href={`/admin/journal?auteur=${user.id}`} className="inline-flex min-h-11 items-center self-start font-medium underline underline-offset-4">
              Actions faites par ce compte
            </Link>
            <Link
              href={`/admin/journal?ressource=user&cible=${user.id}`}
              className="inline-flex min-h-11 items-center self-start font-medium underline underline-offset-4"
            >
              Actions sur ce compte
            </Link>
          </div>
        </Section>
      ) : null}
    </div>
  );
}

export default function UserPage({ params }: PageProps<"/admin/utilisateurs/[id]">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-2xl">
        <Suspense fallback={<div aria-hidden="true" className="h-5 w-24 animate-pulse rounded-md bg-muted" />}>
          <PlatformGate permission="admin:user.read">
            <AdminBackLink href="/admin/utilisateurs">Utilisateurs</AdminBackLink>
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
            <UserView params={params} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
