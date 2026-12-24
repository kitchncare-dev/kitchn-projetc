import type { Metadata } from "next";

import { AdminBack } from "@/components/admin/admin-nav";
import { AdminPage } from "@/components/admin/admin-page";
import { ListSearch, Pager } from "@/components/admin/list-controls";
import { RecordList, RecordRow } from "@/components/admin/record-list";
import { Avatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { Fronton, PageBody } from "@/components/ui/fronton";
import { ListTools } from "@/components/ui/list-tools";
import { Notice } from "@/components/ui/notice";
import { Status } from "@/components/ui/status";
import { TabLinks } from "@/components/ui/tab-links";
import { ACCOUNT_STATUSES, ACCOUNT_STATUS_LABEL, STATUS_FILTER_LABEL, lastActivityLabel } from "@/lib/admin/accounts";
import { PAGE_SIZE, fetchUsers } from "@/lib/admin/accounts-server";
import { requirePlatform } from "@/lib/admin/guard";

// A10 : comptes utilisateurs (docs/web/pages-admin.md, F06). Tous les statuts par défaut ; `?statut=`,
// `?q=` (adresse e-mail, prénom, nom) et `?page=`.

export const metadata: Metadata = { title: "Utilisateurs" };

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Paris" });
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

function href(statut: string | null, q: string, page = 1) {
  const params = new URLSearchParams();
  if (statut) params.set("statut", statut);
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/admin/utilisateurs${query ? `?${query}` : ""}`;
}

async function UsersView({ searchParams }: { searchParams: PageProps<"/admin/utilisateurs">["searchParams"] }) {
  const session = await requirePlatform("admin:user.read");
  const params = await searchParams;
  const raw = first(params.statut);
  const statut = raw && (ACCOUNT_STATUSES as readonly string[]).includes(raw) ? raw : null;
  const q = (first(params.q) ?? "").trim().slice(0, 100);
  const page = Math.max(1, Number.parseInt(first(params.page) ?? "1", 10) || 1);
  const result = await fetchUsers(session.accessToken, { status: statut, q: q || null, page });
  const fronton = (
    <Fronton
      back={<AdminBack />}
      title="Utilisateurs"
      tabs={
        <TabLinks
          label="Comptes par statut"
          items={[null, ...ACCOUNT_STATUSES].map((value) => ({
            key: value ?? "tous",
            label: value ? STATUS_FILTER_LABEL[value] : "Tous",
            href: href(value, q),
            current: value === statut,
          }))}
        />
      }
    />
  );
  if (!result)
    return (
      <>
        {fronton}
        <PageBody>
          <Notice tone="warning">Liste indisponible. Rechargez la page dans un instant.</Notice>
        </PageBody>
      </>
    );

  return (
    <>
      {fronton}
      <PageBody className="gap-6">
        <ListTools
          search={<ListSearch action="/admin/utilisateurs" placeholder="Adresse e-mail, prénom ou nom" value={q} hidden={{ statut }} />}
        >
          <p className="text-muted-foreground tabular-nums">
            {result.total} compte{result.total > 1 ? "s" : ""}
          </p>
        </ListTools>

        {result.items.length === 0 ? (
          <EmptyState title={q || statut ? "Aucun compte ne correspond" : "Aucun compte"}>
            {q ? "Essayez avec une partie du nom ou de l'adresse e-mail." : null}
          </EmptyState>
        ) : (
          <RecordList headings={["Compte", "Statut", "Activité"]}>
            {result.items.map((user) => (
              <RecordRow
                key={user.id}
                href={`/admin/utilisateurs/${user.id}`}
                lead={<Avatar firstName={user.first_name} lastName={user.last_name} />}
                title={`${user.first_name} ${user.last_name}`}
                meta={user.email}
                status={
                  <Status tone={user.status === "SUSPENDED" ? "problem" : "done"}>{ACCOUNT_STATUS_LABEL[user.status] ?? user.status}</Status>
                }
                detail={
                  <>
                    <span className="block">{lastActivityLabel(user.last_activity_at)}</span>
                    <span className="hidden lg:block">Inscrit le {dateFormat.format(new Date(user.created_at))}</span>
                  </>
                }
              />
            ))}
          </RecordList>
        )}

        <Pager page={page} pages={Math.ceil(result.total / PAGE_SIZE)} href={(target) => href(statut, q, target)} />
      </PageBody>
    </>
  );
}

export default function UsersPage({ searchParams }: PageProps<"/admin/utilisateurs">) {
  return (
    <AdminPage title="Utilisateurs" permission="admin:user.read" tabs>
      <UsersView searchParams={searchParams} />
    </AdminPage>
  );
}
