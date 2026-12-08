import type { Metadata } from "next";
import { Suspense } from "react";

import { AdminBackLink } from "@/components/admin/back-link";
import { Section } from "@/components/admin/detail";
import { ROLE_SCOPES, ROLE_SCOPE_LABEL, platformRoleLabel } from "@/lib/admin/accounts";
import { fetchPermissions, fetchRoles } from "@/lib/admin/accounts-server";
import { PlatformGate, requirePlatform } from "@/lib/admin/guard";
import { can } from "@/lib/admin/platform";
import { ROLE_LABELS } from "@/lib/session/labels";

import { RoleEditor } from "./role-editor";

// A14 : rôles et permissions (docs/web/pages-admin.md, F03). Lecture avec `admin:role.read` ; modifier
// l'ensemble des permissions d'un rôle avec `admin:role.update`. SUPER_ADMIN a tout et ne se modifie pas.

export const metadata: Metadata = { title: "Rôles" };

const roleName = (code: string) => ROLE_LABELS[code] ?? platformRoleLabel(code);

async function RolesView() {
  const session = await requirePlatform("admin:role.read");
  const [roles, catalog] = await Promise.all([fetchRoles(session.accessToken), fetchPermissions(session.accessToken)]);
  if (!roles || !catalog) return <p className="text-muted-foreground">Rôles indisponibles.</p>;
  const canUpdate = can(session.platform, "admin:role.update");
  const describe = new Map(catalog.map((permission) => [permission.code, permission.description ?? permission.code]));

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      {ROLE_SCOPES.map((scope) => {
        const list = roles.filter((role) => role.scope === scope);
        if (list.length === 0) return null;
        return (
          <Section key={scope} id={`scope-${scope}`} title={ROLE_SCOPE_LABEL[scope]}>
            <ul className="divide-y divide-border border-y border-border">
              {list.map((role) => {
                const name = roleName(role.code);
                return (
                  <li key={role.id} className="flex flex-col gap-3 py-4">
                    <div>
                      <p className="font-medium">{name}</p>
                      <p className="text-sm text-muted-foreground">
                        {name !== role.code ? `${role.code} · ` : ""}
                        {role.all_permissions
                          ? "Toutes les permissions"
                          : `${role.permissions.length} permission${role.permissions.length > 1 ? "s" : ""}`}
                      </p>
                    </div>
                    {role.all_permissions || role.permissions.length === 0 ? null : (
                      <details className="group">
                        <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium underline underline-offset-4">
                          Voir les permissions
                        </summary>
                        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm">
                          {[...role.permissions].sort().map((code) => (
                            <li key={code}>{describe.get(code) ?? code}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                    {canUpdate && !role.all_permissions ? (
                      <RoleEditor roleId={role.id} roleName={name} current={role.permissions} catalog={catalog} />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </Section>
        );
      })}
    </div>
  );
}

export default function RolesPage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-2xl">
        <AdminBackLink href="/admin">Administration</AdminBackLink>
        <Suspense fallback={<div aria-hidden="true" className="mt-2 h-9 w-1/2 animate-pulse rounded-md bg-muted" />}>
          <PlatformGate permission="admin:role.read">
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Rôles</h1>
            <p className="mt-2 text-muted-foreground">Chaque changement s’applique à tous les comptes qui ont le rôle.</p>
            <div className="mt-8">
              <Suspense
                fallback={
                  <div aria-hidden="true" className="flex flex-col gap-6">
                    <div className="h-7 w-1/3 animate-pulse rounded-md bg-muted" />
                    <div className="h-64 animate-pulse rounded-md bg-muted" />
                  </div>
                }
              >
                <RolesView />
              </Suspense>
            </div>
          </PlatformGate>
        </Suspense>
      </div>
    </main>
  );
}
