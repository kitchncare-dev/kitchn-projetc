import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { DismissibleNotice } from "@/components/site/dismissible-notice";
import { NotOperating } from "@/components/technician/not-operating";
import { buttonVariants } from "@/components/ui/button-variants";
import { isNoticeHidden } from "@/lib/notices/server";
import { getCoverage, getTechnicianContext } from "@/lib/technician/context";
import { OFFER_TABS, parseOfferStatus, parsePage } from "@/lib/technician/offers";
import { fetchOffersPage } from "@/lib/technician/offers-server";

import { OffersList } from "./offers-list";

// T10 : propositions reçues (F14), accueil de l'espace technicien quand il peut opérer.

export const metadata: Metadata = { title: "Propositions" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

async function Offers({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const context = await getTechnicianContext();
  if (!context) return null;
  const { session } = context;
  const coverage = await getCoverage(session.accessToken);
  if (coverage && !coverage.readiness.can_operate) return <NotOperating what="recevoir des propositions" />;

  const params = await searchParams;
  const status = parseOfferStatus(first(params.statut));
  const page = parsePage(first(params.page));
  const initial = await fetchOffersPage(session.accessToken, status, page);
  if (!initial) return null;

  return (
    <div className="flex flex-col gap-6">
      {coverage && !coverage.readiness.receives_requests && status === "PENDING" && !(await isNoticeHidden("sans-proposition", session.me.id)) ? (
        <DismissibleNotice notice="sans-proposition">
          Vous ne recevez pas de nouvelle proposition pour le moment.{" "}
          <Link href="/technicien/profil" className="font-medium underline underline-offset-4">
            Voir ce qu&apos;il manque
          </Link>
        </DismissibleNotice>
      ) : null}
      <nav aria-label="Filtrer par statut" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ul className="flex gap-2 sm:flex-wrap">
          {OFFER_TABS.map((tab) => {
            const current = tab.value === status;
            return (
              <li key={tab.value} className="shrink-0">
                <Link
                  href={tab.value === "PENDING" ? "/technicien/propositions" : `/technicien/propositions?statut=${tab.value}`}
                  aria-current={current ? "page" : undefined}
                  className={buttonVariants({
                    variant: current ? "default" : "outline",
                    size: "lg",
                    className: "min-h-11 px-3",
                  })}
                >
                  {tab.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <OffersList key={`${status}:${page}`} ownerId={session.me.id} status={status} page={page} initial={initial} />
    </div>
  );
}

function OffersSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      <div className="h-11 w-3/4 animate-pulse rounded-md bg-muted" />
      <div className="h-20 animate-pulse rounded-md bg-muted" />
      <div className="h-20 animate-pulse rounded-md bg-muted" />
    </div>
  );
}

export default function OffersPage({ searchParams }: PageProps<"/technicien/propositions">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto w-full max-w-4xl">
        <h1 className="text-3xl font-semibold tracking-tight">Propositions</h1>
        <div className="mt-8">
          <Suspense fallback={<OffersSkeleton />}>
            <Offers searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
