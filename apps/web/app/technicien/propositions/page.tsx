import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { DismissibleNotice } from "@/components/site/dismissible-notice";
import { MissionMap } from "@/components/technician/mission-map";
import { NotOperating } from "@/components/technician/not-operating";
import { Fronton, PageBody, PageSkeleton } from "@/components/ui/fronton";
import { TabLinks } from "@/components/ui/tab-links";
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
  if (coverage && !coverage.readiness.can_operate)
    return (
      <>
        <Fronton title="Propositions" />
        <PageBody>
          <NotOperating what="propositions" />
        </PageBody>
      </>
    );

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

  const pending = status === "PENDING";

  return (
    <>
      <Fronton
        title="Propositions"
        tabs={
          <TabLinks
            label="Afficher les propositions"
            items={OFFER_TABS.map((tab) => ({
              key: tab.value,
              label: tab.label,
              href: tab.value === "PENDING" ? "/technicien/propositions" : `/technicien/propositions?statut=${tab.value}`,
              current: tab.value === status,
              count: tab.value === status ? initial.total : undefined,
            }))}
          />
        }
      />
      {/* La liste d'abord ; la carte vient en complément : repliée sur téléphone, à côté de la liste sur ordinateur. */}
      <PageBody className={pending ? "lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:content-start lg:items-start lg:gap-14" : undefined}>
        <div className="flex min-w-0 flex-col gap-6">
          {coverage && !coverage.readiness.receives_requests && pending && !(await isNoticeHidden("sans-proposition", session.me.id)) ? (
            <DismissibleNotice notice="sans-proposition">
              Vous ne recevez pas de nouvelle proposition pour le moment.{" "}
              <Link href="/technicien/profil" className="text-anchor">
                Voir ce qu&apos;il manque
              </Link>
            </DismissibleNotice>
          ) : null}
          {pending ? <OnlineNote initial={online} /> : null}
          <OffersList key={`${status}:${page}`} ownerId={session.me.id} status={status} page={page} initial={initial} />
          {/* Ses propres propositions d'abord : l'attribution à l'équipe ne les pousse plus hors de l'écran. */}
          {team ? (
            <div className="pt-6">
              <TeamOffers items={teamOffers} />
            </div>
          ) : null}
        </div>
        {pending && map !== undefined ? <MissionMap ownerId={session.me.id} initial={map} collapsible /> : null}
      </PageBody>
    </>
  );
}

export default function OffersPage({ searchParams }: PageProps<"/technicien/propositions">) {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense fallback={<PageSkeleton title="Propositions" tabs />}>
        <Offers searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
