import type { Metadata } from "next";
import { Suspense } from "react";

import { toOrganizationInput, type MemberPermissions } from "@/lib/customer/organization";
import {
  fetchInvitations,
  fetchMemberPermissions,
  fetchMembers,
  fetchFavoriteTechnicians,
  fetchOrganization,
} from "@/lib/customer/organization-server";
import { getSessionContext } from "@/lib/session/context";
import { roleLabel } from "@/lib/session/labels";
import { customerOrganization } from "@/lib/session/organizations";

import Link from "next/link";

import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { Fronton, PageBody, RowsSkeleton } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { Panel } from "@/components/ui/panel";
import { Status } from "@/components/ui/status";

import { FavoriteRow } from "./favorite-row";
import { InviteForm } from "./invite-form";
import { MemberRow } from "./member-row";
import { OrganizationForm } from "./organization-form";

// R30 : organisation (docs/web/pages-restaurateur.md, F04, F08) : informations, membres (rôle, droits délégués,
// retrait), invitations. Ouverte depuis le menu du profil. L'API décide de qui peut faire quoi.

export const metadata: Metadata = { title: "Organisation" };

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });

async function OrganizationView() {
  const session = await getSessionContext();
  const organization = session ? customerOrganization(session) : undefined;
  if (!session || !organization) return null; // le layout a déjà redirigé
  const token = session.accessToken;
  const canManage = organization.permissions.includes("organization.manage_members");
  const [info, members, invitations, favorites] = await Promise.all([
    fetchOrganization(token, organization.id),
    fetchMembers(token, organization.id),
    canManage ? fetchInvitations(token, organization.id) : Promise.resolve(undefined),
    fetchFavoriteTechnicians(token, organization.id).catch(() => undefined),
  ]);
  const canFavorite = organization.permissions.includes("technician.favorite");
  if (info === null || members === null) return null; // session perdue
  if (!info || !members) return (
      <PageBody>
        <Notice tone="plain">Votre rôle ne donne pas accès à l&apos;organisation.</Notice>
      </PageBody>
    );

  // Droits délégués : lus pour chaque autre membre, seulement par qui peut les changer.
  const permissions = new Map<string, MemberPermissions>();
  if (canManage) {
    const others = members.items.filter((member) => member.user_id !== session.me.id);
    const results = await Promise.all(others.map((member) => fetchMemberPermissions(token, organization.id, member.user_id)));
    results.forEach((result, index) => {
      if (result) permissions.set(others[index].user_id, result);
    });
  }
  const pending = (invitations ?? []).filter((invitation) => invitation.status === "PENDING");

  return (
    <PageBody
      aside={
        <Panel id="info-title" title="Informations légales">
          <OrganizationForm initial={toOrganizationInput(info)} readOnly={!organization.permissions.includes("organization.update")} />
        </Panel>
      }
    >
      <Panel id="members-title" title="Membres">
        <ul className="-mt-2 divide-y divide-border border-y border-border">
          {members.items.map((member) => (
            <MemberRow
              key={member.user_id}
              member={member}
              isSelf={member.user_id === session.me.id}
              canManage={canManage}
              permissions={permissions.get(member.user_id) ?? null}
            />
          ))}
          {pending.map((invitation) => (
            <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{invitation.email}</span>
                <span className="text-sm text-muted-foreground">{roleLabel(invitation.role)}</span>
              </span>
              <Status tone="wait">Invité jusqu&apos;au {dateFormat.format(new Date(invitation.expires_at))}</Status>
            </li>
          ))}
        </ul>
        {canManage ? <InviteForm /> : null}
      </Panel>

      {favorites ? (
        <Panel id="favorites-title" title="Techniciens favoris">
          <p className="max-w-prose text-muted-foreground">
            Prévenus en premier de vos demandes, s&apos;ils sont compétents et disponibles.
          </p>
          {favorites.items.length === 0 ? (
            <EmptyState
              title="Aucun favori pour le moment"
              action={
                <Link href="/demandes" className={buttonVariants({ variant: "outline" })}>
                  Voir mes demandes
                </Link>
              }
            >
              Ouvrez une demande, touchez la photo du technicien, puis «&nbsp;Ajouter aux favoris&nbsp;».
            </EmptyState>
          ) : (
            <ul className="divide-y divide-border border-y border-border">
              {favorites.items.map((favorite) => (
                <FavoriteRow key={favorite.technician_profile_id} favorite={favorite} canManage={canFavorite} />
              ))}
            </ul>
          )}
        </Panel>
      ) : null}
    </PageBody>
  );
}

export default function OrganizationPage() {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Fronton title="Organisation" />
      <Suspense
        fallback={
          <PageBody>
            <RowsSkeleton />
          </PageBody>
        }
      >
        <OrganizationView />
      </Suspense>
    </main>
  );
}
