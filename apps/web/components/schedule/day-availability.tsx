"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TextField } from "@/components/ui/field";
import { toast } from "@/components/ui/toaster";
import { useIsOffline } from "@/lib/offline/connection";
import {
  dayKey,
  scheduleKey,
  timeRange,
  type ScheduleAvailability,
  type ScheduleItem,
  type SchedulePage,
} from "@/lib/schedule/types";
import type { TimeOff } from "@/lib/technician/coverage";
import { addTimeOff, cancelTimeOff, type TimeOffInput } from "@/lib/technician/coverage-actions";
import { nextDay, parisDateTime } from "@/lib/technician/paris-time";
import { blocksOn, timeOffPeriod } from "@/lib/technician/time-off";

// Disponibilité d'un jour dans le calendrier du technicien (T14, F21) : horaires habituels, créneaux bloqués,
// blocage de quelques heures ou de la journée. Mêmes absences que T05, confirmées en ligne (ADR 0013).
// Bloquer un créneau ne touche pas aux rendez-vous déjà pris : on le dit, on ne décide rien ici.

/** Rendez-vous qui tombent dans une période. */
function during(items: ScheduleItem[], period: TimeOffInput): ScheduleItem[] {
  const from = new Date(period.starts_at).getTime();
  const to = new Date(period.ends_at).getTime();
  return items.filter((item) => {
    const start = new Date(item.starts_at).getTime();
    const end = item.ends_at ? new Date(item.ends_at).getTime() : start + 1;
    return start < to && end > from;
  });
}

function usualHours(day: string, { weekly_hours: hours }: ScheduleAvailability): string {
  if (hours.length === 0) return "à toute heure";
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay() || 7;
  const slots = hours.filter((slot) => slot.weekday === weekday).sort((a, b) => a.start.localeCompare(b.start));
  return slots.length === 0 ? "aucun ce jour-là" : slots.map((slot) => `${slot.start} – ${slot.end}`).join(", ");
}

export function DayAvailability({
  day,
  ownerId,
  availability,
  appointments,
}: {
  day: string;
  ownerId: string;
  availability: ScheduleAvailability;
  appointments: ScheduleItem[];
}) {
  const queryClient = useQueryClient();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [adding, setAdding] = useState(false);
  const [allDay, setAllDay] = useState(false);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<{ start?: string; end?: string }>({});
  const [message, setMessage] = useState<string | null>(null);
  // Le bouton utilisé disparaît après l'action : sans ce retour au titre, le focus quitterait la tuile (Échap, clavier)
  const heading = useRef<HTMLHeadingElement>(null);
  const keepFocus = () => heading.current?.focus({ preventScroll: true });

  const blocks = blocksOn(day, availability.time_off);
  const editable = availability.can_edit && day >= dayKey(new Date());
  const fullyBlocked = blocks.some((block) => block.allDay);

  /** Le calendrier montre aussitôt le résultat confirmé par l'API, puis relit le planning. */
  function apply(change: (items: TimeOff[]) => TimeOff[]) {
    const key = scheduleKey("technician", ownerId);
    queryClient.setQueryData<SchedulePage>(key, (page) =>
      page?.availability
        ? { ...page, availability: { ...page.availability, time_off: change(page.availability.time_off) } }
        : page,
    );
    void queryClient.invalidateQueries({ queryKey: key });
  }

  async function create(input: TimeOffInput): Promise<string | null> {
    const result = await addTimeOff(input);
    if (!result.ok) return result.message;
    apply((items) => [...items, result.timeOff].sort((a, b) => a.starts_at.localeCompare(b.starts_at)));
    const kept = during(appointments, input).length;
    toast({
      title: "Créneau bloqué",
      description:
        kept > 0
          ? "Vos rendez-vous déjà pris sur ce créneau sont maintenus."
          : `Pas de nouvelle proposition ${timeOffPeriod(result.timeOff)}.`,
    });
    return null;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || offline) return;
    setMessage(null);
    const found: typeof errors = {};
    if (!allDay) {
      if (!start) found.start = "Indiquez l'heure de début.";
      if (!end) found.end = "Indiquez l'heure de fin.";
      // 00:00 en fin de créneau : minuit, à la fin du jour
      else if (start && end !== "00:00" && end <= start) found.end = "La fin suit le début.";
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const untilMidnight = allDay || end === "00:00";
    const input = {
      starts_at: parisDateTime(day, allDay ? "00:00" : start),
      ends_at: untilMidnight ? parisDateTime(nextDay(day), "00:00") : parisDateTime(day, end),
      reason: reason.trim() || null,
    };
    startTransition(async () => {
      const failure = await create(input);
      if (failure) {
        setMessage(failure);
        return;
      }
      keepFocus();
      setAdding(false);
      setAllDay(false);
      setStart("");
      setEnd("");
      setReason("");
    });
  }

  function remove(item: TimeOff) {
    if (pending || offline) return;
    startTransition(async () => {
      const result = await cancelTimeOff(item.id);
      if (!result.ok) {
        toast({ tone: "error", title: "Créneau toujours bloqué", description: result.message });
        return;
      }
      keepFocus();
      apply((items) => items.filter((other) => other.id !== item.id));
      toast({
        title: "Créneau libéré",
        description: `Vous pouvez de nouveau recevoir des propositions ${timeOffPeriod(item)}.`,
        action:
          new Date(item.starts_at).getTime() > Date.now()
            ? {
                label: "Annuler",
                onAction: () => {
                  void create({ starts_at: item.starts_at, ends_at: item.ends_at, reason: item.reason }).then((failure) => {
                    if (failure) toast({ tone: "error", title: "Créneau non bloqué", description: failure });
                  });
                },
              }
            : undefined,
      });
    });
  }

  return (
    <section aria-labelledby="disponibilite" className="mt-6 flex flex-col gap-3 border-t border-border pt-4">
      <div>
        <h4 id="disponibilite" ref={heading} tabIndex={-1} className="font-semibold outline-none">
          Disponibilité
        </h4>
        <p className="text-sm text-muted-foreground tabular-nums">Horaires habituels : {usualHours(day, availability)}</p>
      </div>

      {blocks.length > 0 ? (
        <ul className="divide-y divide-border border-y border-border">
          {blocks.map(({ item, label, severalDays }) => (
            <li key={item.id} className="flex min-h-16 items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block font-medium tabular-nums">{label}</span>
                <span className="block text-sm break-words text-muted-foreground">
                  {["Indisponible", severalDays ? timeOffPeriod(item) : null, item.reason].filter(Boolean).join(" · ")}
                </span>
              </span>
              {editable ? (
                <Button
                  variant="ghost"
                  size="touch"
                  isDisabled={offline}
                  onPress={() => remove(item)}
                  aria-label={`Libérer ${timeOffPeriod(item)}`}
                >
                  Libérer
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {editable && offline ? (
        <p role="status" className="text-sm text-muted-foreground">
          Connexion nécessaire pour bloquer ou libérer un créneau.
        </p>
      ) : null}

      {editable && !fullyBlocked && !adding ? (
        <Button variant="outline" size="touch" className="w-full sm:w-auto sm:self-start" isDisabled={offline} onPress={() => setAdding(true)}>
          Bloquer un créneau
        </Button>
      ) : null}

      {editable && adding ? (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <Checkbox isSelected={allDay} onChange={setAllDay}>
            Toute la journée
          </Checkbox>
          {allDay ? null : (
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Début" type="time" value={start} onChange={setStart} errorMessage={errors.start} autoFocus />
              <TextField label="Fin" type="time" value={end} onChange={setEnd} errorMessage={errors.end} />
            </div>
          )}
          <TextField label="Motif" optional placeholder="Rendez-vous, livraison…" value={reason} onChange={setReason} maxLength={200} />
          {appointments.length > 0 ? (
            <p className="text-sm text-muted-foreground tabular-nums">
              Rendez-vous ce jour-là : {appointments.map(timeRange).join(", ")}. Bloquer un créneau ne les annule pas.
            </p>
          ) : null}
          {message ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {message}
            </p>
          ) : null}
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button type="submit" size="touch" isDisabled={offline} isPending={pending}>
              {pending ? "Enregistrement…" : "Bloquer ce créneau"}
            </Button>
            <Button
              variant="ghost"
              size="touch"
              isDisabled={pending}
              onPress={() => {
                keepFocus();
                setAdding(false);
                setErrors({});
                setMessage(null);
              }}
            >
              Annuler
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
