"use client";

import type { Dispatch, SetStateAction } from "react";
import { Plus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { parisDateTime, parisDay } from "@/lib/technician/paris-time";

const MAX_SLOTS = 5;

export type Slot = { key: string; date: string; start: string; end: string };

let counter = 0;
export const emptySlot = (): Slot => ({
  key: `s${Date.now().toString(36)}${++counter}`,
  date: parisDay(1),
  start: "08:00",
  end: "12:00",
});

/** Créneaux saisis → format de l'API (heure de Paris) ; les erreurs vont dans `found`. */
export function slotsOut(slots: Slot[], found: Record<string, string>) {
  return slots.map((slot) => {
    if (!slot.date || !slot.start || !slot.end) found[`slot-${slot.key}`] = "Indiquez le jour et les heures.";
    else if (slot.end <= slot.start) found[`slot-${slot.key}`] = "La fin suit le début.";
    return { starts_at: parisDateTime(slot.date, slot.start), ends_at: parisDateTime(slot.date, slot.end) };
  });
}

const fieldClass =
  "min-h-11 rounded-xl border border-input bg-card px-4 text-base outline-none transition-[border-color,box-shadow] duration-200 hover:border-foreground/60 focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/20";

/** Saisie de créneaux (heure de Paris) : ceux du technicien (devis, après coup) et celui du client. */
export function SlotsEditor({
  slots,
  setSlots,
  errors,
  max = MAX_SLOTS,
  hint = "Créneaux proposés au client, heure de Paris (12 h au plus chacun, dans les 90 jours).",
}: {
  slots: Slot[];
  setSlots: Dispatch<SetStateAction<Slot[]>>;
  errors: Record<string, string>;
  max?: number;
  hint?: string;
}) {
  const updateSlot = (key: string, change: Partial<Slot>) =>
    setSlots((all) => all.map((slot) => (slot.key === key ? { ...slot, ...change } : slot)));
  return (
    <>
      <p className="text-sm text-muted-foreground">{hint}</p>
      <ul className="flex flex-col gap-3">
        {slots.map((slot, index) => (
          <li key={slot.key} className="flex flex-col gap-1">
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex flex-col gap-2">
                <label htmlFor={`${slot.key}-date`} className="text-sm font-medium">
                  {max === 1 ? "Jour et heures" : `Créneau ${index + 1}`}
                </label>
                <input
                  id={`${slot.key}-date`}
                  type="date"
                  min={parisDay()}
                  value={slot.date}
                  onChange={(event) => updateSlot(slot.key, { date: event.target.value })}
                  className={fieldClass}
                />
              </div>
              <label className="sr-only" htmlFor={`${slot.key}-start`}>
                Début du créneau {index + 1}
              </label>
              <input
                id={`${slot.key}-start`}
                type="time"
                step={900}
                value={slot.start}
                onChange={(event) => updateSlot(slot.key, { start: event.target.value })}
                className={fieldClass}
              />
              <span aria-hidden="true" className="pb-3">
                à
              </span>
              <label className="sr-only" htmlFor={`${slot.key}-end`}>
                Fin du créneau {index + 1}
              </label>
              <input
                id={`${slot.key}-end`}
                type="time"
                step={900}
                value={slot.end}
                onChange={(event) => updateSlot(slot.key, { end: event.target.value })}
                className={fieldClass}
              />
              {slots.length > 1 ? (
                <button
                  type="button"
                  aria-label={`Retirer le créneau ${index + 1}`}
                  onClick={() => setSlots((all) => all.filter((other) => other.key !== slot.key))}
                  className="inline-flex size-11 items-center justify-center rounded-md hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <X aria-hidden="true" className="size-4" />
                </button>
              ) : null}
            </div>
            {errors[`slot-${slot.key}`] ? <p className="text-sm text-destructive">{errors[`slot-${slot.key}`]}</p> : null}
          </li>
        ))}
      </ul>
      {slots.length < max ? (
        <Button
          type="button"
          variant="ghost"
          size="touch"
          className="self-start"
          onPress={() => setSlots((all) => [...all, { ...emptySlot(), date: all.at(-1)?.date ?? parisDay(1), start: "14:00", end: "18:00" }])}
        >
          <Plus aria-hidden="true" data-icon="inline-start" />
          Proposer un autre créneau
        </Button>
      ) : null}
      {errors.slots ? <p className="text-sm text-destructive">{errors.slots}</p> : null}
    </>
  );
}
