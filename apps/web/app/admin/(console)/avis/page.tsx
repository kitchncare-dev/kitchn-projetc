import type { Metadata } from "next";
import Link from "next/link";

import { AdminBack } from "@/components/admin/admin-nav";
import { AdminPage } from "@/components/admin/admin-page";
import { Pager } from "@/components/admin/list-controls";
import { ReviewRatings } from "@/components/reviews/stars";
import { EmptyState } from "@/components/ui/empty-state";
import { Fronton, PageBody } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { Status } from "@/components/ui/status";
import { TabLinks } from "@/components/ui/tab-links";
import { requirePlatform } from "@/lib/admin/guard";
import { REVIEW_REPORTS_PAGE_SIZE } from "@/lib/admin/review-reports";
import { fetchReviewReports } from "@/lib/admin/review-reports-server";

import { ReportDecision } from "./report-decision";

// A50 : avis signalés par les techniciens pour injure (docs/web/pages-admin.md, F23). L'administration conserve
// l'avis ou masque son commentaire ; les notes restent. Permission `admin:review.moderate`.

export const metadata: Metadata = { title: "Avis signalés" };

const PERMISSION = "admin:review.moderate";

const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

async function Reports({ searchParams }: { searchParams: SearchParams }) {
  const session = await requirePlatform(PERMISSION);
  const params = await searchParams;
  const status = first(params.statut) === "traites" ? "RESOLVED" : "OPEN";
  const page = Math.max(1, Number.parseInt(first(params.page) ?? "1", 10) || 1);
  const data = await fetchReviewReports(session.accessToken, status, page);
  const fronton = (
    <Fronton
      back={<AdminBack />}
      title="Avis signalés"
      tabs={
        <TabLinks
          label="Signalements par état"
          items={[
            { key: "open", label: "À traiter", href: "/admin/avis", current: status === "OPEN", count: (status === "OPEN" && data?.total) || undefined },
            { key: "resolved", label: "Traités", href: "/admin/avis?statut=traites", current: status === "RESOLVED" },
          ]}
        />
      }
    />
  );
  if (!data)
    return (
      <>
        {fronton}
        <PageBody>
          <Notice tone="warning">Liste indisponible. Rechargez la page dans un instant.</Notice>
        </PageBody>
      </>
    );
  const base = status === "RESOLVED" ? "/admin/avis?statut=traites" : "/admin/avis?";

  return (
    <>
      {fronton}
      <PageBody>
        {data.items.length === 0 ? (
          <EmptyState title={status === "OPEN" ? "Aucun signalement à traiter" : "Aucun signalement traité"}>
            Les techniciens peuvent signaler un avis dont le commentaire est injurieux. Les signalements arrivent ici.
          </EmptyState>
        ) : (
          <ul className="flex flex-col divide-y divide-border border-b border-border">
            {data.items.map((report) => (
              // À gauche les faits, à droite ce qu'il faut juger : le commentaire et le motif du technicien.
              <li key={report.id} className="grid gap-5 py-7 first:pt-0 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-10">
                <div className="flex min-w-0 flex-col gap-3 max-lg:order-last lg:row-span-2">
                  <ReviewRatings punctuality={report.punctuality_rating} competence={report.competence_rating} />
                  <p className="text-sm text-muted-foreground tabular-nums">
                    Avis du {dateFormat.format(new Date(report.reviewed_at))}, signalé le {dateFormat.format(new Date(report.reported_at))}.
                  </p>
                  <Link
                    href={`/admin/utilisateurs/${encodeURIComponent(report.technician_user_id)}`}
                    className="inline-flex min-h-11 items-center self-start text-sm text-anchor"
                  >
                    Compte du technicien
                  </Link>
                </div>
                <div className="flex min-w-0 flex-col gap-4">
                  {report.comment ? (
                    <blockquote className="max-w-prose rounded-xl bg-muted p-4 text-lg whitespace-pre-line sm:p-5">{report.comment}</blockquote>
                  ) : (
                    <p className="text-muted-foreground">Avis sans commentaire.</p>
                  )}
                  <div className="flex flex-col gap-1">
                    <h2 className="text-sm font-medium text-muted-foreground">Motif du technicien</h2>
                    <p className="max-w-prose">{report.reason ?? "Non précisé"}</p>
                  </div>
                  {report.resolution === null ? (
                    <ReportDecision reportId={report.id} />
                  ) : (
                    <Status tone="done">
                      {report.resolution === "COMMENT_HIDDEN" ? "Commentaire masqué" : "Avis conservé"}
                      {report.resolved_at ? ` le ${dateFormat.format(new Date(report.resolved_at))}` : ""}
                    </Status>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        <Pager
          page={page}
          pages={Math.ceil(data.total / REVIEW_REPORTS_PAGE_SIZE)}
          href={(target) => `${base}&page=${target}`}
          previous="Plus récents"
          next="Plus anciens"
        />
      </PageBody>
    </>
  );
}

export default function ReviewReportsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <AdminPage title="Avis signalés" permission={PERMISSION} tabs>
      <Reports searchParams={searchParams} />
    </AdminPage>
  );
}
