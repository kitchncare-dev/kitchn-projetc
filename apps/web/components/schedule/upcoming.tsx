"use client";

import Link from "next/link";
import { CalendarDays } from "lucide-react";

import { RowsSkeleton } from "@/components/ui/fronton";
import { RowList } from "@/components/ui/row-list";
import { useIsOffline } from "@/lib/offline/connection";
import { dateTimeFormat } from "@/lib/quote";
import { CALENDAR_PATH, type SchedulePage, type ScheduleSide } from "@/lib/schedule/types";

import { ScheduleCard } from "./schedule-card";
import { useSchedule } from "./use-schedule";

const SHOWN = 3;

/**
 * Accueil : les rendez-vous les plus proches dans le temps (demandes planifiées, réparations au créneau choisi),
 * et l'icône du calendrier, à côté du titre, pour tout voir.
 */
export function UpcomingSchedule({
  side,
  ownerId,
  initial,
}: {
  side: ScheduleSide;
  ownerId: string;
  initial: SchedulePage | null;
}) {
  const offline = useIsOffline();
  const query = useSchedule(side, ownerId, initial);
  const items = query.data?.items;
  const more = items ? items.length - SHOWN : 0;

  return (
    <section aria-labelledby="a-venir" className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="a-venir" className="text-xl font-bold">
          À venir
        </h2>
        <Link
          href={CALENDAR_PATH[side]}
          aria-label={more > 0 ? `Voir le calendrier (${more} rendez-vous de plus)` : "Voir le calendrier"}
          className="inline-flex min-h-11 items-center gap-2 text-sm text-anchor"
        >
          <CalendarDays aria-hidden="true" className="size-4" />
          Calendrier
        </Link>
      </div>
      {items === undefined ? (
        query.isPending ? (
          <RowsSkeleton rows={2} />
        ) : (
          <p className="text-muted-foreground" role="status">
            Planning indisponible pour le moment.{" "}
            <button type="button" className="text-anchor" onClick={() => query.refetch()}>
              Réessayer
            </button>
          </p>
        )
      ) : (
        <>
          {offline || query.isError ? (
            <p className="text-sm text-muted-foreground" role="status">
              {offline ? "Hors ligne" : "Mise à jour impossible pour le moment"} : planning du{" "}
              {dateTimeFormat.format(new Date(query.dataUpdatedAt))}.
            </p>
          ) : null}
          {items.length > 0 ? (
            <RowList>
              {items.slice(0, SHOWN).map((item) => (
                <ScheduleCard key={`${item.kind}-${item.service_request_id}`} side={side} item={item} withDay />
              ))}
            </RowList>
          ) : (
            <p className="max-w-prose text-sm text-muted-foreground">
              {side === "customer"
                ? "Aucune intervention planifiée. Les dates choisies pour vos demandes et vos réparations apparaîtront ici."
                : "Aucun rendez-vous planifié. Les interventions planifiées et les réparations aux créneaux choisis apparaîtront ici."}
            </p>
          )}
        </>
      )}
    </section>
  );
}
