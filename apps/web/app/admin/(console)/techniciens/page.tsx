import type { Metadata } from "next";
import Link from "next/link";

import { AdminBack } from "@/components/admin/admin-nav";
import { AdminPage } from "@/components/admin/admin-page";
import { ListSearch, Pager } from "@/components/admin/list-controls";
import { RecordList, RecordRow } from "@/components/admin/record-list";
import { Avatar } from "@/components/ui/avatar";
import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { Fronton, PageBody } from "@/components/ui/fronton";
import { ListTools } from "@/components/ui/list-tools";
import { Notice } from "@/components/ui/notice";
import { Status } from "@/components/ui/status";
import { TabLinks } from "@/components/ui/tab-links";
import { requirePlatform } from "@/lib/admin/guard";
import {
  COMPLIANCE_LABEL,
  COMPLIANCE_TONE,
  FILTER_LABEL,
  STRUCTURE_LABEL,
  VERIFICATION_LABEL,
  VERIFICATION_STATUSES,
  VERIFICATION_TONE,
} from "@/lib/admin/technicians";
import { PAGE_SIZE, fetchTechnicians } from "@/lib/admin/technicians-server";

// A20 : dossiers techniciens (docs/web/pages-admin.md, F10). « À instruire » par défaut ; `?statut=tous` pour
// tout voir, `?q=` pour chercher (raison sociale, SIRET, nom, adresse e-mail), `?page=`.

export const metadata: Metadata = { title: "Techniciens" };

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" });
const ALL = "tous";
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

function href(statut: string, q: string, page = 1) {
  const params = new URLSearchParams();
  if (statut !== "SUBMITTED") params.set("statut", statut);
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/admin/techniciens${query ? `?${query}` : ""}`;
}

async function TechniciansView({ searchParams }: { searchParams: PageProps<"/admin/techniciens">["searchParams"] }) {
  const session = await requirePlatform("admin:technician.read");
  const params = await searchParams;
  const raw = first(params.statut);
  const statut = raw === ALL || (raw && (VERIFICATION_STATUSES as readonly string[]).includes(raw)) ? raw : "SUBMITTED";
  const q = (first(params.q) ?? "").trim().slice(0, 100);
  const page = Math.max(1, Number.parseInt(first(params.page) ?? "1", 10) || 1);
  const result = await fetchTechnicians(session.accessToken, { status: statut === ALL ? null : statut, q: q || null, page });
  const tabs = (
    <TabLinks
      label="Dossiers par statut"
      items={[...VERIFICATION_STATUSES, ALL].map((value) => ({
        key: value,
        label: value === ALL ? "Tous" : FILTER_LABEL[value],
        href: href(value, q),
        current: value === statut,
      }))}
    />
  );
  const fronton = (
    <Fronton
      back={<AdminBack />}
      title="Techniciens"
      action={
        <Link href="/admin/justificatifs" className={buttonVariants({ variant: "secondary" })}>
          Justificatifs demandés
        </Link>
      }
      tabs={tabs}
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
          search={
            <ListSearch
              action="/admin/techniciens"
              placeholder="Raison sociale, SIRET, nom ou adresse e-mail"
              value={q}
              hidden={{ statut: statut === "SUBMITTED" ? null : statut }}
            />
          }
        >
          <p className="text-muted-foreground tabular-nums">
            {result.total} dossier{result.total > 1 ? "s" : ""}
          </p>
        </ListTools>

        {result.items.length === 0 ? (
          <EmptyState title={q ? "Aucun dossier ne correspond" : statut === "SUBMITTED" ? "Aucun dossier à instruire" : "Aucun dossier"}>
            {q ? "Essayez avec une partie du nom ou du SIRET, ou un autre statut." : "Les dossiers envoyés par les techniciens arrivent ici."}
          </EmptyState>
        ) : (
          <RecordList headings={["Entreprise", "Dossier", "Date"]}>
            {result.items.map((item) => (
              <RecordRow
                key={item.id}
                href={`/admin/techniciens/${item.id}`}
                lead={<Avatar firstName={item.user.first_name} lastName={item.user.last_name} />}
                title={item.legal_name}
                meta={
                  <>
                    {item.user.first_name} {item.user.last_name} · {STRUCTURE_LABEL[item.technician_structure] ?? item.technician_structure}
                    {item.siret ? ` · ${item.siret}` : ""}
                  </>
                }
                status={
                  item.verification_status === "ACCEPTED" && item.compliance_status !== "OK" ? (
                    <Status tone={COMPLIANCE_TONE[item.compliance_status] ?? "wait"}>
                      {COMPLIANCE_LABEL[item.compliance_status] ?? item.compliance_status}
                    </Status>
                  ) : (
                    <Status tone={VERIFICATION_TONE[item.verification_status] ?? "off"}>
                      {VERIFICATION_LABEL[item.verification_status] ?? item.verification_status}
                    </Status>
                  )
                }
                detail={
                  item.submitted_at
                    ? `Envoyé le ${dateFormat.format(new Date(item.submitted_at))}`
                    : `Créé le ${dateFormat.format(new Date(item.created_at))}`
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

export default function TechniciansPage({ searchParams }: PageProps<"/admin/techniciens">) {
  return (
    <AdminPage title="Techniciens" permission="admin:technician.read" tabs>
      <TechniciansView searchParams={searchParams} />
    </AdminPage>
  );
}
