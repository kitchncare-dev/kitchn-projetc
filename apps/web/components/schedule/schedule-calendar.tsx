"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { AnimatePresence, motion, type Transition } from "motion/react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { RowList } from "@/components/ui/row-list";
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
import { REDUCED_MOTION, useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

import { DayAvailability } from "./day-availability";
import { ScheduleCard } from "./schedule-card";
import { useSchedule } from "./use-schedule";

// Calendrier du planning (F21) : grille du mois réglée comme un planning mural (lundi en premier), un repère par
// rendez-vous (trois au plus), avec son heure sur grand écran. Un clic sur un jour ouvre une tuile par-dessus le calendrier, depuis le jour cliqué, avec ses rendez-vous ;
// technicien : un repère creux signale un créneau bloqué, une case grisée une journée bloquée (day-availability.tsx) ;
// elle couvre au moins le calendrier et s'allonge vers le bas si la liste est longue. Échap ou la croix la
// referment et rendent le focus au jour. À côté (dessous sur téléphone), les rendez-vous du mois, jour par jour.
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

const MAX_DOTS = 3;
const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];
const SLIDE: Transition = { type: "spring", duration: 0.5, bounce: 0 };
const FADE: Transition = { duration: 0.24, ease: EASE_OUT };
const LEAVE: Transition = { duration: 0.16, ease: EASE_OUT };
const SHEET_HIDDEN = { opacity: 0, scale: 0.94, filter: "blur(6px)" };
const SHEET_SHOWN = { opacity: 1, scale: 1, filter: "blur(0px)" };

const monthFormat = new Intl.DateTimeFormat("fr-FR", { month: "long", timeZone: "UTC" });
const weekdayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "long", timeZone: "UTC" });
const monthYearFormat = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
const hourFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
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
  const reduceMotion = useMediaQuery(REDUCED_MOTION);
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
      <EmptyState
        title="Planning indisponible"
        action={
          <Button variant="outline" onPress={() => void query.refetch()}>
            Réessayer
          </Button>
        }
      >
        Le chargement a échoué. Réessayez dans un instant.
      </EmptyState>
    );
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-14">
      <div className="flex min-w-0 flex-col gap-4">
      {offline || query.isError ? (
        <p className="text-sm text-muted-foreground" role="status">
          {offline ? "Hors ligne" : "Mise à jour impossible pour le moment"} : planning du{" "}
          {dateTimeFormat.format(new Date(query.dataUpdatedAt))}.
        </p>
      ) : null}

      <div ref={root} className="relative" onKeyDown={onKeyDown}>
        <section aria-labelledby="mois" className="flex flex-col gap-4" inert={open !== null}>
          <div className="flex items-center justify-between gap-3">
            <h2 id="mois" aria-live="polite" className="relative flex overflow-hidden font-heading text-2xl font-bold">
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
            <div className="flex">
              <Button variant="ghost" size="icon" aria-label="Mois précédent" onPress={() => go(-1)}>
                <ChevronLeft aria-hidden="true" />
              </Button>
              <Button variant="ghost" size="icon" aria-label="Mois suivant" onPress={() => go(1)}>
                <ChevronRight aria-hidden="true" />
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-7">
            {WEEKDAYS.map(([short, long]) => (
              <abbr
                key={long}
                title={long}
                className="flex h-7 items-center justify-center text-sm font-semibold text-muted-foreground no-underline sm:justify-start sm:pl-2"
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
                className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border-[1.5px] border-foreground bg-border"
              >
                {Array.from({ length: cellCount }, (_, index) => {
                  const day = index - lead + 1;
                  if (day < 1 || day > daysInMonth) {
                    return (
                      <span
                        key={`vide-${index}`}
                        aria-hidden="true"
                        className="aspect-square bg-muted"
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
                        <span aria-hidden="true" className="block size-full bg-accent" />
                      ) : (
                        <motion.button
                          ref={(node) => {
                            if (node) tiles.current.set(key, node);
                            else tiles.current.delete(key);
                          }}
                          type="button"
                          aria-haspopup="dialog"
                          onClick={() => openDay(key)}
                          whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                          className={cn(
                            "relative flex size-full min-h-11 cursor-pointer flex-col items-center justify-between overflow-hidden px-1 py-1.5 transition-colors duration-100 hover:bg-accent focus-visible:-outline-offset-3 sm:items-start sm:p-2",
                            dayOff ? "bg-secondary" : "bg-background",
                          )}
                        >
                          <span className="sr-only">
                            {`${name}${isToday ? ", aujourd’hui" : ""}, ${plural(list.length).toLowerCase()}${blocked}`}
                          </span>
                          <span
                            aria-hidden="true"
                            className={cn(
                              "flex size-7 items-center justify-center rounded-md text-sm tabular-nums",
                              isToday
                                ? "bg-foreground font-bold text-background"
                                : cn("sm:w-auto", key < today ? "text-muted-foreground" : "font-semibold"),
                            )}
                          >
                            {day}
                          </span>
                          <span className="flex min-h-2 max-w-full gap-1 sm:flex-col">
                            {list.slice(0, MAX_DOTS).map((item) => (
                              <span
                                key={`${item.kind}-${item.service_request_id}`}
                                className="flex items-center gap-1.5 text-sm leading-none font-semibold tabular-nums"
                              >
                                <span className="size-2 shrink-0 rounded-full bg-foreground" />
                                <span className="hidden sm:inline">{hourFormat.format(new Date(item.starts_at))}</span>
                              </span>
                            ))}
                            {blocks.length > 0 ? (
                              <span className="size-2 shrink-0 rounded-full border-[1.5px] border-foreground" />
                            ) : null}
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
              className="absolute -inset-x-2 -top-2 z-20 flex min-h-full flex-col rounded-xl border-[1.5px] border-foreground bg-background p-4 shadow-float sm:p-6"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-muted-foreground first-letter:uppercase">
                    {open === today ? "Aujourd’hui" : weekdayFormat.format(noon(open))}
                  </p>
                  <h3 id="jour-titre" className="mt-1 flex items-baseline gap-2">
                    <span className="font-heading text-3xl font-bold tabular-nums">{Number(open.slice(8, 10))}</span>
                    <span className="font-heading text-lg font-bold text-muted-foreground">{monthYearFormat.format(noon(open))}</span>
                  </h3>
                </div>
                <Button ref={closeButton} variant="secondary" size="icon" aria-label="Fermer" onPress={close}>
                  <X aria-hidden="true" />
                </Button>
              </div>

              <p className="mt-4 mb-2 text-sm text-muted-foreground">{openItems.length === 0 ? null : plural(openItems.length)}</p>

              {openItems.length === 0 ? (
                <p className="flex-1 text-muted-foreground">
                  Rien de planifié ce jour-là.
                </p>
              ) : (
                <div className="flex-1">
                  <RowList>
                    {openItems.map((item) => (
                      <ScheduleCard key={`${item.kind}-${item.service_request_id}`} side={side} item={item} />
                    ))}
                  </RowList>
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
          <span aria-hidden="true" className="mr-2 inline-block size-2 rounded-full bg-foreground" />
          Rendez-vous
          <span aria-hidden="true" className="mr-2 ml-5 inline-block size-2 rounded-full border-[1.5px] border-foreground" />
          Créneau bloqué
        </p>
      ) : availability === null ? (
        <p role="status" className="text-sm text-muted-foreground">
          Vos créneaux bloqués ne sont pas affichés : le chargement a échoué.
        </p>
      ) : null}

      </div>

      <section aria-label="Rendez-vous du mois" className="flex min-w-0 flex-col gap-6">
        {monthDays.length === 0 ? (
          <EmptyState title={items.length === 0 ? "Rien de planifié" : "Rien de planifié ce mois-ci"}>
            {side === "technician"
              ? "Vos interventions planifiées et vos réparations s’affichent ici, jour par jour."
              : "Les interventions planifiées et les réparations aux créneaux choisis s’affichent ici."}
          </EmptyState>
        ) : (
          monthDays.map(([key, list]) => (
            <div key={key} className="flex flex-col gap-2">
              <h3 className="font-heading text-lg font-bold">{dayLabel(key)}</h3>
              <RowList>
                {list.map((item) => (
                  <ScheduleCard key={`${item.kind}-${item.service_request_id}`} side={side} item={item} />
                ))}
              </RowList>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
