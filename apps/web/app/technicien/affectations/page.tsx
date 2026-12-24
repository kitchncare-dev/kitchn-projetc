import type { Metadata } from "next";
import { Suspense } from "react";

import { FilterChips } from "@/components/ui/filter-chips";
import { getTechnicianContext } from "@/lib/technician/context";
import { parsePage } from "@/lib/technician/offers";
import { fetchAssignments, fetchMissionHistory } from "@/lib/technician/offers-server";
import { managesTeam } from "@/lib/technician/team";
import { fetchTeamAssignments } from "@/lib/technician/team-server";
import { TeamMissions } from "@/components/technician/team-missions";

import { HistoryList } from "./history-list";
import { MissionsList } from "./missions-list";

// T12 : missions du technicien. Onglet « En cours » (affectations actives, F14, cache client) et onglet
// « Historique » (missions terminées, F16) : une mission clôturée reste consultable. Responsable d'une équipe (R14) :
// les missions de ses techniciens, réaffectables avant le départ.

export const metadata: Metadata = { title: "Missions" };

async function Missions({ history, page }: { history: boolean; page: number }) {
  const context = await getTechnicianContext();
  if (!context) return null;
  const token = context.session.accessToken;
  if (history) {
    const data = await fetchMissionHistory(token, page);
    if (!data) return null;
    return <HistoryList page={page} data={data} />;
  }
  const managed = managesTeam(context.organization);
  const [initial, team] = await Promise.all([
    fetchAssignments(token),
    managed ? fetchTeamAssignments(token, context.organization.id) : null,
  ]);
  if (!initial) return null;
  return (
    <>
      <MissionsList ownerId={context.session.me.id} initial={initial} />
      {managed ? <TeamMissions items={team} /> : null}
    </>
  );
}

function MissionsSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <div className="h-20 animate-pulse rounded-md bg-muted" />
      <div className="h-20 animate-pulse rounded-md bg-muted" />
    </div>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/technicien/affectations">["searchParams"] }) {
  const params = await searchParams;
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const history = one(params.onglet) === "historique";
  const page = parsePage(one(params.page));
  return (
    <>
      <FilterChips
        label="Missions"
        items={[
          { key: "en-cours", label: "En cours", href: "/technicien/affectations", current: !history },
          {
            key: "historique",
            label: "Historique",
            href: "/technicien/affectations?onglet=historique",
            current: history,
          },
        ]}
      />
      <Suspense key={`${history}:${page}`} fallback={<MissionsSkeleton />}>
        <Missions history={history} page={page} />
      </Suspense>
    </>
  );
}

export default function MissionsPage({ searchParams }: PageProps<"/technicien/affectations">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto w-full max-w-4xl">
        <h1 className="text-3xl font-semibold tracking-tight">Missions</h1>
        <div className="mt-8 flex flex-col gap-6">
          <Suspense fallback={<MissionsSkeleton />}>
            <Content searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
