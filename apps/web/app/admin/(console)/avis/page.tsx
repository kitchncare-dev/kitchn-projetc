import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ReviewRatings } from "@/components/reviews/stars";
import { buttonVariants } from "@/components/ui/button-variants";
import { chipClass } from "@/components/ui/filter-chips";
import { PlatformGate, requirePlatform } from "@/lib/admin/guard";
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
  if (!data) return <p className="text-muted-foreground">Liste indisponible. Rechargez la page dans un instant.</p>;
  const pages = Math.max(1, Math.ceil(data.total / REVIEW_REPORTS_PAGE_SIZE));
  const base = status === "RESOLVED" ? "/admin/avis?statut=traites" : "/admin/avis?";
  const filters = [
    { label: "À traiter", href: "/admin/avis", current: status === "OPEN" },
    { label: "Traités", href: "/admin/avis?statut=traites", current: status === "RESOLVED" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Filtrer les signalements">
        <ul className="flex flex-wrap gap-2">
          {filters.map((filter) => (
            <li key={filter.label}>
              <Link href={filter.href} aria-current={filter.current ? "page" : undefined} className={chipClass(filter.current)}>
                {filter.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {data.items.length === 0 ? (
        <div className="border-y border-border py-8">
          <h2 className="text-xl font-semibold">{status === "OPEN" ? "Aucun signalement à traiter" : "Aucun signalement traité"}</h2>
          <p className="mt-2 max-w-prose text-muted-foreground">
            Les techniciens peuvent signaler un avis dont le commentaire est injurieux. Les signalements arrivent ici.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {data.items.map((report) => (
            <li key={report.id} className="flex flex-col gap-3 py-6">
              <ReviewRatings punctuality={report.punctuality_rating} competence={report.competence_rating} />
              {report.comment ? (
                <blockquote className="max-w-prose border-l-2 border-border pl-3 whitespace-pre-line">{report.comment}</blockquote>
              ) : (
                <p className="text-sm text-muted-foreground">Sans commentaire.</p>
              )}
              <dl className="grid gap-1 text-sm">
                <div className="flex flex-wrap gap-x-2">
                  <dt className="text-muted-foreground">Motif du technicien :</dt>
                  <dd>{report.reason ?? "non précisé"}</dd>
                </div>
                <div className="flex flex-wrap gap-x-2">
                  <dt className="text-muted-foreground">Avis du</dt>
                  <dd className="tabular-nums">{dateFormat.format(new Date(report.reviewed_at))}</dd>
                  <dt className="text-muted-foreground">· signalé le</dt>
                  <dd className="tabular-nums">{dateFormat.format(new Date(report.reported_at))}</dd>
                </div>
                <div className="flex flex-wrap gap-x-2">
                  <dt className="text-muted-foreground">Technicien :</dt>
                  <dd>
                    <Link href={`/admin/utilisateurs/${encodeURIComponent(report.technician_user_id)}`} className="font-medium underline underline-offset-4">
                      voir le compte
                    </Link>
                  </dd>
                </div>
              </dl>
              {report.resolution === null ? (
                <ReportDecision reportId={report.id} />
              ) : (
                <p className="text-sm font-medium">
                  {report.resolution === "COMMENT_HIDDEN" ? "Commentaire masqué" : "Avis conservé"}
                  {report.resolved_at ? ` le ${dateFormat.format(new Date(report.resolved_at))}` : ""}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {pages > 1 ? (
        <nav aria-label="Pages" className="flex justify-between gap-4">
          {page > 1 ? (
            <Link href={`${base}&page=${page - 1}`} className={buttonVariants({ variant: "outline", size: "touch" })}>
              Plus récents
            </Link>
          ) : (
            <span />
          )}
          {page < pages ? (
            <Link href={`${base}&page=${page + 1}`} className={buttonVariants({ variant: "outline", size: "touch" })}>
              Plus anciens
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}

export default function ReviewReportsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-3xl">
        <Suspense fallback={<div aria-hidden="true" className="h-16 w-1/2 animate-pulse rounded-md bg-muted" />}>
          <PlatformGate permission={PERMISSION}>
            <h1 className="text-3xl font-semibold tracking-tight">Avis signalés</h1>
            <div className="mt-8">
              <Suspense fallback={<div aria-hidden="true" className="h-72 animate-pulse rounded-md bg-muted" />}>
                <Reports searchParams={searchParams} />
              </Suspense>
            </div>
          </PlatformGate>
        </Suspense>
      </div>
    </main>
  );
}
