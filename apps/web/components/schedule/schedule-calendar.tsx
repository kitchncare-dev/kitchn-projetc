"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { CardList } from "@/components/ui/card-list";
import { useIsOffline } from "@/lib/offline/connection";
import { dateTimeFormat } from "@/lib/quote";
import {
  dayKey,
  dayLabel,
  groupByDay,
  longDayFormat,
  type SchedulePage,
  type ScheduleSide,
} from "@/lib/schedule/types";
import { cn } from "@/lib/utils";

import { ScheduleCard } from "./schedule-card";
import { useSchedule } from "./use-schedule";

// Calendrier du planning (F21) : grille du mois (lundi en premier), jours marqués d'un point s'ils ont un
// rendez-vous ; un jour choisi n'affiche que ses rendez-vous, sinon ceux du mois, jour par jour.

const WEEKDAYS = [
  ["L", "lundi"],
  ["M", "mardi"],
  ["M", "mercredi"],
  ["J", "jeudi"],
  ["V", "vendredi"],
  ["S", "samedi"],
  ["D", "dimanche"],
] as const;

const monthFormat = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
const pad = (n: number) => String(n).padStart(2, "0");

/** Mois (année, mois de 1 à 12) décalé de `delta`. */
function shift({ year, month }: { year: number; month: number }, delta: number) {
  const index = year * 12 + month - 1 + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export function ScheduleCalendar({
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
  const today = dayKey(new Date());
  const [month, setMonth] = useState(() => ({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) }));
  const [selected, setSelected] = useState<string | null>(null);

  const items = query.data?.items ?? [];
  const byDay = new Map(groupByDay(items));
  const prefix = `${month.year}-${pad(month.month)}`;
  const daysInMonth = new Date(Date.UTC(month.year, month.month, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(month.year, month.month - 1, 1)).getUTCDay() + 6) % 7;
  const label = monthFormat.format(new Date(Date.UTC(month.year, month.month - 1, 1)));
  const shown = selected
    ? [[selected, byDay.get(selected) ?? []] as const]
    : [...byDay.entries()].filter(([key]) => key.startsWith(prefix));

  const go = (delta: number) => {
    setMonth((current) => shift(current, delta));
    setSelected(null);
  };

  if (query.data === undefined && query.isPending) {
    return <div aria-hidden="true" className="h-80 animate-pulse rounded-xl bg-muted" />;
  }
  if (query.data === undefined) {
    return (
      <p className="text-muted-foreground" role="status">
        Planning indisponible pour le moment.{" "}
        <button type="button" className="font-medium text-primary underline-offset-4 hover:underline dark:underline" onClick={() => query.refetch()}>
          Réessayer
        </button>
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      {offline || query.isError ? (
        <p className="text-sm text-muted-foreground" role="status">
          {offline ? "Hors ligne" : "Mise à jour impossible pour le moment"} : planning du{" "}
          {dateTimeFormat.format(new Date(query.dataUpdatedAt))}.
        </p>
      ) : null}

      <section aria-labelledby="mois" className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 id="mois" className="text-xl font-semibold first-letter:uppercase" aria-live="polite">
            {label}
          </h2>
          <div className="flex gap-2">
            <button
              type="button"
              aria-label="Mois précédent"
              onClick={() => go(-1)}
              className="inline-flex size-11 items-center justify-center rounded-full bg-muted hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <ChevronLeft aria-hidden="true" className="size-5" />
            </button>
            <button
              type="button"
              aria-label="Mois suivant"
              onClick={() => go(1)}
              className="inline-flex size-11 items-center justify-center rounded-full bg-muted hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <ChevronRight aria-hidden="true" className="size-5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAYS.map(([short, long]) => (
            <abbr key={long} title={long} className="pb-1 text-sm font-medium text-muted-foreground no-underline">
              {short}
            </abbr>
          ))}
          {Array.from({ length: lead }, (_, index) => (
            <span key={`vide-${index}`} aria-hidden="true" />
          ))}
          {Array.from({ length: daysInMonth }, (_, index) => {
            const key = `${prefix}-${pad(index + 1)}`;
            const count = byDay.get(key)?.length ?? 0;
            const isSelected = selected === key;
            const name = longDayFormat.format(new Date(`${key}T12:00:00Z`));
            return (
              <button
                key={key}
                type="button"
                aria-pressed={isSelected}
                aria-label={`${name}${key === today ? ", aujourd'hui" : ""}${
                  count ? `, ${count} rendez-vous` : ", aucun rendez-vous"
                }`}
                onClick={() => setSelected(isSelected ? null : key)}
                className={cn(
                  "relative flex min-h-11 flex-col items-center justify-center rounded-full text-base tabular-nums hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                  key === today && "font-semibold ring-1 ring-input",
                  key < today && "text-muted-foreground",
                  isSelected && "bg-foreground text-background hover:bg-foreground",
                )}
              >
                {index + 1}
                {count ? (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute bottom-1 size-1.5 rounded-full",
                      isSelected ? "bg-background" : "bg-primary",
                    )}
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </section>

      <section aria-label="Rendez-vous" className="flex flex-col gap-6">
        {shown.length === 0 || shown.every(([, list]) => list.length === 0) ? (
          <p className="max-w-prose text-muted-foreground">
            {selected
              ? "Rien de planifié ce jour-là."
              : items.length === 0
                ? "Rien de planifié pour le moment."
                : "Rien de planifié ce mois-ci."}
          </p>
        ) : (
          shown.map(([key, list]) => (
            <div key={key} className="flex flex-col gap-3">
              <h3 className="font-heading text-lg font-semibold">{dayLabel(key)}</h3>
              <CardList>
                {list.map((item) => (
                  <ScheduleCard key={`${item.kind}-${item.service_request_id}`} side={side} item={item} />
                ))}
              </CardList>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
