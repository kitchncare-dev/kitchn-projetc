import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";

import { toOrganizationInput, type MemberPermissions } from "@/lib/customer/organization";
import {
  fetchInvitations,
  fetchMemberPermissions,
  fetchMembers,
  fetchOrganization,
} from "@/lib/customer/organization-server";
import { getSessionContext } from "@/lib/session/context";
import { roleLabel } from "@/lib/session/labels";
import { customerOrganization } from "@/lib/session/organizations";

import { InviteForm } from "./invite-form";
import { MemberRow } from "./member-row";
import { OrganizationForm } from "./organization-form";

// R30 : organisation (docs/web/pages-restaurateur.md, F04, F08) : informations, membres (rôle, droits délégués,
// retrait), invitations. Ouverte depuis le menu du profil. L'API décide de qui peut faire quoi.

export const metadata: Metadata = { title: "Organisation" };

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

async function OrganizationView() {
  const session = await getSessionContext();
  const organization = session ? customerOrganization(session) : undefined;
  if (!session || !organization) return null; // le layout a déjà redirigé
  const token = session.accessToken;
  const canManage = organization.permissions.includes("organization.manage_members");
  const [info, members, invitations] = await Promise.all([
    fetchOrganization(token, organization.id),
    fetchMembers(token, organization.id),
    canManage ? fetchInvitations(token, organization.id) : Promise.resolve(undefined),
  ]);
  if (info === null || members === null) return null; // session perdue
  if (!info || !members) return <p className="text-muted-foreground">Votre rôle ne donne pas accès à l&apos;organisation.</p>;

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
    <div className="flex flex-col gap-12">
      <Section id="info-title" title="Informations">
        <OrganizationForm initial={toOrganizationInput(info)} readOnly={!organization.permissions.includes("organization.update")} />
      </Section>

      <Section id="members-title" title="Membres">
        {canManage ? <InviteForm /> : null}
        <ul className="divide-y divide-border border-y border-border">
          {members.items.map((member) => (
            <MemberRow
              key={member.user_id}
              member={member}
              isSelf={member.user_id === session.me.id}
              canManage={canManage}
              permissions={permissions.get(member.user_id) ?? null}
            />
          ))}
        </ul>
      </Section>

      {pending.length > 0 ? (
        <Section id="invitations-title" title="Invitations en attente">
          <ul className="divide-y divide-border border-y border-border">
            {pending.map((invitation) => (
              <li key={invitation.id} className="flex flex-col py-3">
                <span className="truncate font-medium">{invitation.email}</span>
                <span className="text-sm text-muted-foreground">
                  {roleLabel(invitation.role)} · jusqu&apos;au {dateFormat.format(new Date(invitation.expires_at))}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}

export default function OrganizationPage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">Organisation</h1>
        <div className="mt-8">
          <Suspense
            fallback={
              <div aria-hidden="true" className="flex flex-col gap-6">
                <div className="h-72 animate-pulse rounded-md bg-muted" />
                <div className="h-40 animate-pulse rounded-md bg-muted" />
              </div>
            }
          >
            <OrganizationView />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
