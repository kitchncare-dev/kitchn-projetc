"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion, type Transition } from "motion/react";

import { CardList } from "@/components/ui/card-list";
import { useIsOffline } from "@/lib/offline/connection";
import { dateTimeFormat } from "@/lib/quote";
import {
  dayKey,
  dayLabel,
  groupByDay,
  longDayFormat,
  type ScheduleItem,
  type SchedulePage,
  type ScheduleSide,
} from "@/lib/schedule/types";
import { blocksOn } from "@/lib/technician/time-off";
import { cn } from "@/lib/utils";

import { DayAvailability } from "./day-availability";
import { ScheduleCard } from "./schedule-card";
import { useSchedule } from "./use-schedule";

// Calendrier du planning (F21) : grille du mois en tuiles (lundi en premier), une pastille par jour occupé, avec le nombre
// à partir de deux rendez-vous. Un clic sur un jour ouvre une tuile par-dessus le calendrier, depuis le jour cliqué, avec ses rendez-vous ;
// technicien : un point gris signale un créneau bloqué, une tuile grisée une journée bloquée (day-availability.tsx) ;
// elle couvre au moins le calendrier et s'allonge vers le bas si la liste est longue. Échap ou la croix la
// referment et rendent le focus au jour. Sous le calendrier, les rendez-vous du mois, jour par jour.
// Mouvements coupés si l'appareil le demande (prefers-reduced-motion).

const WEEKDAYS = [
  ["L", "lundi"],
  ["M", "mardi"],
  ["M", "mercredi"],
  ["J", "jeudi"],
  ["V", "vendredi"],
  ["S", "samedi"],
  ["D", "dimanche"],
] as const;

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];
const SLIDE: Transition = { type: "spring", duration: 0.5, bounce: 0 };
const FADE: Transition = { duration: 0.24, ease: EASE_OUT };
const LEAVE: Transition = { duration: 0.16, ease: EASE_OUT };
const SHEET_HIDDEN = { opacity: 0, scale: 0.94, filter: "blur(6px)" };
const SHEET_SHOWN = { opacity: 1, scale: 1, filter: "blur(0px)" };

const monthFormat = new Intl.DateTimeFormat("fr-FR", { month: "long", timeZone: "UTC" });
const weekdayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "long", timeZone: "UTC" });
const monthYearFormat = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
const pad = (n: number) => String(n).padStart(2, "0");
const noon = (key: string) => new Date(`${key}T12:00:00Z`);

/** Mois (année, mois de 1 à 12) décalé de `delta`. */
function shift({ year, month }: { year: number; month: number }, delta: number) {
  const index = year * 12 + month - 1 + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

const plural = (count: number) => (count === 0 ? "Aucun rendez-vous" : `${count} rendez-vous`);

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
  const reduceMotion = Boolean(useReducedMotion());
  const today = dayKey(new Date());
  const [month, setMonth] = useState(() => ({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) }));
  const [direction, setDirection] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [origin, setOrigin] = useState("50% 50%");
  const root = useRef<HTMLDivElement>(null);
  const tiles = useRef(new Map<string, HTMLButtonElement>());
  const closeButton = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<string | null>(null);

  // Focus : sur la croix à l'ouverture, puis rendu au jour à la fermeture
  useEffect(() => {
    if (open) closeButton.current?.focus({ preventScroll: true });
    else if (returnTo.current) {
      tiles.current.get(returnTo.current)?.focus({ preventScroll: true });
      returnTo.current = null;
    }
  }, [open]);

  const items = query.data?.items ?? [];
  const availability = query.data?.availability;
  const byDay = new Map(groupByDay(items));
  const prefix = `${month.year}-${pad(month.month)}`;
  const daysInMonth = new Date(Date.UTC(month.year, month.month, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(month.year, month.month - 1, 1)).getUTCDay() + 6) % 7;
  const cellCount = Math.ceil((lead + daysInMonth) / 7) * 7;
  const firstOfMonth = new Date(Date.UTC(month.year, month.month - 1, 1));
  const monthDays = [...byDay.entries()].filter(([key]) => key.startsWith(prefix));
  const openItems: ScheduleItem[] = open ? (byDay.get(open) ?? []) : [];
  const motionOf = (transition: Transition): Transition => (reduceMotion ? { duration: 0 } : transition);

  const go = (delta: number) => {
    setDirection(delta);
    setMonth((current) => shift(current, delta));
  };

  const openDay = (key: string) => {
    const tile = tiles.current.get(key)?.getBoundingClientRect();
    const box = root.current?.getBoundingClientRect();
    // La tuile déborde de 8 px autour du calendrier : son origine est le centre du jour, décalé d'autant
    if (tile && box) setOrigin(`${tile.left - box.left + tile.width / 2 + 8}px ${tile.top - box.top + tile.height / 2 + 8}px`);
    setOpen(key);
  };

  const close = () => {
    if (!open) return;
    returnTo.current = open;
    setOpen(null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" && open) {
      event.stopPropagation();
      close();
    }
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

  const navButton =
    "inline-flex size-11 items-center justify-center rounded-xl bg-muted text-foreground transition-[background-color,scale] duration-150 hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none active:scale-[0.97]";

  return (
    <div className="flex flex-col gap-8">
      {offline || query.isError ? (
        <p className="text-sm text-muted-foreground" role="status">
          {offline ? "Hors ligne" : "Mise à jour impossible pour le moment"} : planning du{" "}
          {dateTimeFormat.format(new Date(query.dataUpdatedAt))}.
        </p>
      ) : null}

      <div ref={root} className="relative" onKeyDown={onKeyDown}>
        <section aria-labelledby="mois" className="flex flex-col gap-4" inert={open !== null}>
          <div className="flex items-center justify-between gap-3">
            <h2 id="mois" aria-live="polite" className="relative flex overflow-hidden font-heading text-2xl font-bold tracking-tight">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={prefix}
                  initial={reduceMotion ? false : { y: direction >= 0 ? "100%" : "-100%", opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={reduceMotion ? { opacity: 0 } : { y: direction >= 0 ? "-100%" : "100%", opacity: 0, transition: LEAVE }}
                  transition={motionOf({ y: SLIDE, opacity: FADE })}
                  className="block whitespace-nowrap first-letter:uppercase"
                >
                  {monthFormat.format(firstOfMonth)} <span className="text-muted-foreground">{month.year}</span>
                </motion.span>
              </AnimatePresence>
            </h2>
            <div className="flex gap-2">
              <button type="button" aria-label="Mois précédent" onClick={() => go(-1)} className={navButton}>
                <ChevronLeft aria-hidden="true" className="size-5" />
              </button>
              <button type="button" aria-label="Mois suivant" onClick={() => go(1)} className={navButton}>
                <ChevronRight aria-hidden="true" className="size-5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-0.5 sm:gap-1.5">
            {WEEKDAYS.map(([short, long]) => (
              <abbr
                key={long}
                title={long}
                className="flex h-6 items-center justify-center rounded-full bg-muted text-sm font-medium text-muted-foreground no-underline"
              >
                {short}
              </abbr>
            ))}
          </div>

          {/* Le mois sortant quitte le flux : le bloc passe en douceur de quatre à six rangées */}
          <motion.div layout={!reduceMotion} transition={SLIDE} className="relative">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={prefix}
                initial={reduceMotion ? false : { x: direction * 24, opacity: 0, filter: "blur(3px)" }}
                animate={{ x: 0, opacity: 1, filter: "blur(0px)" }}
                exit={reduceMotion ? { opacity: 0 } : { x: direction * -16, opacity: 0, filter: "blur(3px)", transition: LEAVE }}
                transition={motionOf({ x: SLIDE, opacity: FADE, filter: FADE })}
                className="grid grid-cols-7 gap-0.5 sm:gap-1.5"
              >
                {Array.from({ length: cellCount }, (_, index) => {
                  const day = index - lead + 1;
                  if (day < 1 || day > daysInMonth) {
                    return (
                      <span
                        key={`vide-${index}`}
                        aria-hidden="true"
                        className="aspect-square rounded-lg border border-dashed border-border"
                      />
                    );
                  }
                  const key = `${prefix}-${pad(day)}`;
                  const list = byDay.get(key) ?? [];
                  const blocks = availability ? blocksOn(key, availability.time_off) : [];
                  const dayOff = blocks.some((block) => block.allDay);
                  const blocked = dayOff ? ", indisponible" : blocks.length > 0 ? ", en partie indisponible" : "";
                  const isOpen = open === key;
                  const isToday = key === today;
                  const name = longDayFormat.format(noon(key));
                  return (
                    <div key={key} className="relative aspect-square">
                      {isOpen ? (
                        // Pendant que la tuile est ouverte, le jour laisse une place vide : la grille ne bouge pas
                        <span aria-hidden="true" className="block size-full rounded-lg bg-muted/60" />
                      ) : (
                        <motion.button
                          ref={(node) => {
                            if (node) tiles.current.set(key, node);
                            else tiles.current.delete(key);
                          }}
                          type="button"
                          aria-haspopup="dialog"
                          aria-label={`${name}${isToday ? ", aujourd'hui" : ""}, ${plural(list.length).toLowerCase()}${blocked}`}
                          onClick={() => openDay(key)}
                          whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                          className={cn(
                            "group relative block size-full min-h-11 rounded-lg border transition-colors duration-150 hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                            dayOff ? "bg-muted" : "bg-card",
                            isToday ? "border-foreground" : "border-border",
                          )}
                        >
                          {blocks.length > 0 ? (
                            <span aria-hidden="true" className="absolute top-1.5 left-1.5 size-2.5 rounded-full bg-muted-foreground" />
                          ) : null}
                          {list.length === 1 ? (
                            <span aria-hidden="true" className="absolute top-1.5 right-1.5 size-3 rounded-full bg-brand" />
                          ) : list.length > 1 ? (
                            <span
                              aria-hidden="true"
                              className="absolute top-0.5 right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-xs font-medium text-background tabular-nums"
                            >
                              {list.length}
                            </span>
                          ) : null}
                          <span
                            className={cn(
                              "absolute inset-x-0 bottom-0.5 sm:bottom-1.5 text-center text-sm tabular-nums",
                              isToday ? "font-semibold text-foreground" : key < today ? "text-muted-foreground" : "font-medium",
                            )}
                          >
                            {day}
                          </span>
                        </motion.button>
                      )}
                    </div>
                  );
                })}
              </motion.div>
            </AnimatePresence>
          </motion.div>
        </section>

        <AnimatePresence>
          {open ? (
            <motion.div
              key="jour"
              role="dialog"
              aria-labelledby="jour-titre"
              initial={reduceMotion ? { opacity: 0 } : SHEET_HIDDEN}
              animate={SHEET_SHOWN}
              exit={reduceMotion ? { opacity: 0, transition: { duration: 0.12 } } : { ...SHEET_HIDDEN, scale: 0.97, transition: { duration: 0.18, ease: EASE_OUT } }}
              transition={reduceMotion ? { duration: 0.15 } : { duration: 0.38, ease: EASE_OUT }}
              style={{ transformOrigin: origin }}
              className="absolute -inset-x-2 -top-2 z-20 flex min-h-full flex-col rounded-xl border border-border bg-card p-4 shadow-md sm:p-6"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-muted-foreground first-letter:uppercase">
                    {open === today ? "Aujourd'hui" : weekdayFormat.format(noon(open))}
                  </p>
                  <h3 id="jour-titre" className="mt-1 flex items-baseline gap-2">
                    <span className="font-heading text-3xl font-bold tracking-tight tabular-nums">{Number(open.slice(8, 10))}</span>
                    <span className="font-heading text-lg font-semibold text-muted-foreground">{monthYearFormat.format(noon(open))}</span>
                  </h3>
                </div>
                <button
                  ref={closeButton}
                  type="button"
                  aria-label="Fermer"
                  onClick={close}
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none active:scale-[0.97]"
                >
                  <X aria-hidden="true" className="size-5" />
                </button>
              </div>

              <p className="mt-4 mb-2 text-sm font-medium text-muted-foreground">{plural(openItems.length)}</p>

              {openItems.length === 0 ? (
                <p className="grid min-h-20 flex-1 place-items-center rounded-lg bg-muted px-4 text-center text-muted-foreground">
                  Rien de planifié ce jour-là.
                </p>
              ) : (
                <div className="flex-1">
                  <CardList>
                    {openItems.map((item) => (
                      <ScheduleCard key={`${item.kind}-${item.service_request_id}`} side={side} item={item} />
                    ))}
                  </CardList>
                </div>
              )}

              {availability ? (
                <DayAvailability key={open} day={open} ownerId={ownerId} availability={availability} appointments={openItems} />
              ) : null}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      {availability ? (
        <p className="text-sm text-muted-foreground">
          <span aria-hidden="true" className="mr-1.5 inline-block size-3 rounded-full bg-brand align-middle" />
          Rendez-vous
          <span aria-hidden="true" className="mr-1.5 ml-4 inline-block size-2.5 rounded-full bg-muted-foreground align-middle" />
          Créneau bloqué
        </p>
      ) : availability === null ? (
        <p role="status" className="text-sm text-muted-foreground">
          Vos créneaux bloqués ne sont pas affichés : le chargement a échoué.
        </p>
      ) : null}

      <section aria-label="Rendez-vous du mois" className="flex flex-col gap-6">
        {monthDays.length === 0 ? (
          <p className="max-w-prose text-muted-foreground">
            {items.length === 0 ? "Rien de planifié pour le moment." : "Rien de planifié ce mois-ci."}
          </p>
        ) : (
          monthDays.map(([key, list]) => (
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
