"use client";

import Link from "next/link";
import { CalendarDays } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { CardList } from "@/components/ui/card-list";
import { useIsOffline } from "@/lib/offline/connection";
import { dateTimeFormat } from "@/lib/quote";
import { CALENDAR_PATH, type SchedulePage, type ScheduleSide } from "@/lib/schedule/types";
import { cn } from "@/lib/utils";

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
    <section aria-labelledby="a-venir" className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <h2 id="a-venir" className="text-xl font-semibold">
          À venir
        </h2>
        <Link
          href={CALENDAR_PATH[side]}
          aria-label={more > 0 ? `Voir le calendrier (${more} rendez-vous de plus)` : "Voir le calendrier"}
          title="Voir le calendrier"
          className={cn(buttonVariants({ variant: "secondary", size: "icon" }), "size-11")}
        >
          <CalendarDays aria-hidden="true" className="size-5 dark:text-brand" />
        </Link>
      </div>
      {items === undefined ? (
        query.isPending ? (
          <div aria-hidden="true" className="flex flex-col gap-3">
            <div className="h-20 animate-pulse rounded-xl bg-muted" />
            <div className="h-20 animate-pulse rounded-xl bg-muted" />
          </div>
        ) : (
          <p className="text-muted-foreground" role="status">
            Planning indisponible pour le moment.{" "}
            <button type="button" className="font-medium text-primary underline-offset-4 hover:underline dark:underline" onClick={() => query.refetch()}>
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
            <CardList>
              {items.slice(0, SHOWN).map((item) => (
                <ScheduleCard key={`${item.kind}-${item.service_request_id}`} side={side} item={item} withDay />
              ))}
            </CardList>
          ) : (
            <p className="max-w-prose text-muted-foreground">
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
