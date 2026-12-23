import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { DismissibleNotice } from "@/components/site/dismissible-notice";
import { MissionMap } from "@/components/technician/mission-map";
import { NotOperating } from "@/components/technician/not-operating";
import { FilterChips } from "@/components/ui/filter-chips";
import { isNoticeHidden } from "@/lib/notices/server";
import { getCoverage, getOnlineStatus, getTechnicianContext } from "@/lib/technician/context";
import { OFFER_TABS, parseOfferStatus, parsePage } from "@/lib/technician/offers";
import { fetchMissionMap, fetchOffersPage } from "@/lib/technician/offers-server";
import { managesTeam } from "@/lib/technician/team";
import { fetchTeamOffers } from "@/lib/technician/team-server";
import { TeamOffers } from "@/components/technician/team-offers";

import { OffersList } from "./offers-list";
import { OnlineNote } from "./online-note";

// T10 : propositions reçues (F14). L'accueil (T00, /technicien) en montre le nombre. Responsable d'une équipe (R14) :
// les demandes reçues par ses techniciens, pour choisir qui intervient.

export const metadata: Metadata = { title: "Propositions" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

async function Offers({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const context = await getTechnicianContext();
  if (!context) return null;
  const { session, organization } = context;
  const coverage = await getCoverage(session.accessToken);
  if (coverage && !coverage.readiness.can_operate) return <NotOperating what="recevoir des propositions" />;

  const params = await searchParams;
  const status = parseOfferStatus(first(params.statut));
  const page = parsePage(first(params.page));
  const team = status === "PENDING" && managesTeam(organization);
  const [initial, online, map, teamOffers] = await Promise.all([
    fetchOffersPage(session.accessToken, status, page),
    getOnlineStatus(session.accessToken),
    // Carte en complément : en cas d'erreur, le navigateur la relit
    status === "PENDING" ? fetchMissionMap(session.accessToken, null).catch(() => null) : null,
    team ? fetchTeamOffers(session.accessToken, organization.id) : null,
  ]);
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
      {status === "PENDING" ? <OnlineNote initial={online} /> : null}
      {teamOffers ? <TeamOffers items={teamOffers} /> : null}
      <FilterChips
        label="Filtrer par statut"
        items={OFFER_TABS.map((tab) => ({
          key: tab.value,
          label: tab.label,
          href: tab.value === "PENDING" ? "/technicien/propositions" : `/technicien/propositions?statut=${tab.value}`,
          current: tab.value === status,
        }))}
      />
      {/* La liste d'abord ; la carte, repliée, vient en complément (audit mobile du 2026-12-18). */}
      <OffersList key={`${status}:${page}`} ownerId={session.me.id} status={status} page={page} initial={initial} />
      {status === "PENDING" && map !== undefined ? <MissionMap ownerId={session.me.id} initial={map} collapsible /> : null}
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
