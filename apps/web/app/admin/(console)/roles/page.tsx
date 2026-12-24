import type { Metadata } from "next";
import { ChevronDown } from "lucide-react";

import { AdminBack } from "@/components/admin/admin-nav";
import { AdminPage } from "@/components/admin/admin-page";
import { Section } from "@/components/admin/detail";
import { Fronton, PageBody } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { RowList, RowMeta, RowTitle } from "@/components/ui/row-list";
import { ROLE_SCOPES, ROLE_SCOPE_LABEL, platformRoleLabel } from "@/lib/admin/accounts";
import { fetchPermissions, fetchRoles } from "@/lib/admin/accounts-server";
import { requirePlatform } from "@/lib/admin/guard";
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
  if (!roles || !catalog)
    return (
      <>
        <Fronton back={<AdminBack />} title="Rôles" />
        <PageBody>
          <Notice tone="warning">Rôles indisponibles. Rechargez la page dans un instant.</Notice>
        </PageBody>
      </>
    );
  const canUpdate = can(session.platform, "admin:role.update");
  const describe = new Map(catalog.map((permission) => [permission.code, permission.description ?? permission.code]));

  return (
    <>
      <Fronton back={<AdminBack />} title="Rôles" meta="Chaque changement s’applique à tous les comptes qui ont le rôle." />
      <PageBody>
        {ROLE_SCOPES.map((scope) => {
          const list = roles.filter((role) => role.scope === scope);
          if (list.length === 0) return null;
          return (
            <Section key={scope} id={`scope-${scope}`} title={ROLE_SCOPE_LABEL[scope]}>
              <RowList>
                {list.map((role) => {
                  const name = roleName(role.code);
                  return (
                    <li key={role.id} className="relative flex flex-col gap-1 px-4 py-4 sm:px-3">
                      <div className={canUpdate && !role.all_permissions ? "pr-28" : undefined}>
                        <RowTitle>{name}</RowTitle>
                        <RowMeta>
                          {name !== role.code ? `${role.code} · ` : ""}
                          {role.all_permissions
                            ? "Toutes les permissions"
                            : `${role.permissions.length} permission${role.permissions.length > 1 ? "s" : ""}`}
                        </RowMeta>
                      </div>
                      {role.all_permissions || role.permissions.length === 0 ? null : (
                        <details className="group/details">
                          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
                            <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open/details:rotate-180" />
                            Voir les permissions
                          </summary>
                          <ul className="flex list-disc flex-col gap-1 pt-1 pb-2 pl-5 text-sm lg:block lg:columns-2 lg:gap-x-10 lg:*:mb-1 lg:*:break-inside-avoid">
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
              </RowList>
            </Section>
          );
        })}
      </PageBody>
    </>
  );
}

export default function RolesPage() {
  return (
    <AdminPage title="Rôles" permission="admin:role.read">
      <RolesView />
    </AdminPage>
  );
}
