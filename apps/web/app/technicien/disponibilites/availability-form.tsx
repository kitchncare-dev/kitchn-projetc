"use client";

import { Plus, X } from "lucide-react";
import { useState, type FormEvent } from "react";

import { useReplacementSave } from "@/components/technician/use-replacement-save";
import { Button } from "@/components/ui/button";
import { choiceCardClass } from "@/components/ui/choice-card";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { saveAvailability, type AvailabilityInput } from "@/lib/technician/coverage-actions";
import { AVAILABILITY_KIND } from "@/lib/technician/coverage-outbox";
import { WEEKDAYS, type WeeklySlot } from "@/lib/technician/coverage";

// T05 : interrupteur général et horaires habituels (heure de Paris). L'API contrôle les plages (début avant la
// fin, pas de chevauchement) ; une liste vide veut dire « à toute heure ».

const DEFAULT_SLOT = { start: "08:00", end: "18:00" };
const WORKWEEK = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, ...DEFAULT_SLOT }));

type Slot = WeeklySlot & { key: string };

// Clés stables entre le rendu serveur et le navigateur (elles servent aussi d'identifiants de champs).
let counter = 0;
const nextKey = () => `plage-${++counter}`;
const withKeys = (slots: WeeklySlot[]): Slot[] => slots.map((slot, index) => ({ ...slot, key: `plage-initiale-${index}` }));

export function AvailabilityForm({
  ownerId,
  initial,
  locked,
}: {
  ownerId: string;
  initial: AvailabilityInput;
  locked: boolean;
}) {
  const { save, saving, queued } = useReplacementSave<AvailabilityInput>({
    kind: AVAILABILITY_KIND,
    ownerId,
    label: "Horaires",
    success: "Horaires enregistrés",
    send: saveAvailability,
  });
  const start = queued?.variables ?? initial;
  const [available, setAvailable] = useState(start.is_available);
  const [fixed, setFixed] = useState(start.weekly_hours.length > 0);
  // Horaires proposés par défaut la première fois : du lundi au vendredi, 8 h à 18 h.
  const [slots, setSlots] = useState<Slot[]>(() =>
    withKeys(start.weekly_hours.length > 0 ? start.weekly_hours : WORKWEEK),
  );
  const [error, setError] = useState<string | null>(null);

  const daySlots = (weekday: number) => slots.filter((slot) => slot.weekday === weekday);
  const update = (key: string, change: Partial<WeeklySlot>) =>
    setSlots((all) => all.map((slot) => (slot.key === key ? { ...slot, ...change } : slot)));
  const remove = (key: string) => setSlots((all) => all.filter((slot) => slot.key !== key));
  const add = (weekday: number) => {
    const last = daySlots(weekday).at(-1);
    setSlots((all) => [
      ...all,
      { weekday, ...(last ? { start: last.end, end: last.end < "20:00" ? "20:00" : "24:00" } : DEFAULT_SLOT), key: nextKey() },
    ]);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const weekly = fixed
      ? slots
          .map(({ weekday, start: from, end }) => ({ weekday, start: from, end }))
          .sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start))
      : [];
    if (fixed && weekly.length === 0) {
      setError("Cochez au moins un jour, ou choisissez « À toute heure ».");
      return;
    }
    const failure = await save({ is_available: available, weekly_hours: weekly });
    if (failure) setError(failure.message);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-8" noValidate>
      {queued ? (
        <p role="status" className="border-l-2 border-primary pl-3 text-sm">
          {queued.failed
            ? `Envoi refusé : ${queued.error ?? "vérifiez vos horaires et enregistrez de nouveau."}`
            : "En attente d'envoi : vos horaires partiront dès le retour du réseau."}
        </p>
      ) : null}

      <Checkbox isSelected={available} onChange={setAvailable} isDisabled={locked}>
        <span className="font-medium">Je prends des interventions</span>
        <span className="block text-sm text-muted-foreground">
          Décochez pour ne plus recevoir de propositions, par exemple en période creuse.
        </span>
      </Checkbox>

      <fieldset className="flex flex-col gap-3" disabled={locked || !available}>
        <legend className="mb-2 text-xl font-semibold">Horaires habituels</legend>
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Type d'horaires">
          {[
            { value: false, label: "À toute heure", hint: "Les demandes vous sont proposées jour et nuit." },
            { value: true, label: "Horaires fixes", hint: "Seulement pendant vos plages, heure de Paris." },
          ].map((option) => (
            <label key={option.label} className={cn(choiceCardClass(fixed === option.value), "items-start")}>
              <input
                type="radio"
                name="fixed"
                className="mt-1 size-5 accent-primary"
                checked={fixed === option.value}
                onChange={() => setFixed(option.value)}
              />
              <span>
                <span className="font-medium">{option.label}</span>
                <span className="block text-sm text-muted-foreground">{option.hint}</span>
              </span>
            </label>
          ))}
        </div>

        {fixed ? (
          <ul className="mt-2 divide-y divide-border border-y border-border">
            {WEEKDAYS.map((label, index) => {
              const weekday = index + 1;
              const own = daySlots(weekday);
              return (
                <li key={label} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:gap-4">
                  <Checkbox
                    className="sm:w-36"
                    isSelected={own.length > 0}
                    isDisabled={locked || !available}
                    onChange={(on) =>
                      on
                        ? add(weekday)
                        : setSlots((all) => all.filter((slot) => slot.weekday !== weekday))
                    }
                  >
                    {label}
                  </Checkbox>
                  {own.length > 0 ? (
                    <div className="flex flex-col gap-2 pl-8 sm:pl-0">
                      {own.map((slot, position) => (
                        <div key={slot.key} className="flex items-center gap-2">
                          <label className="sr-only" htmlFor={`${slot.key}-start`}>
                            {label}, début de la plage {position + 1}
                          </label>
                          <input
                            id={`${slot.key}-start`}
                            type="time"
                            step={900}
                            value={slot.start}
                            onChange={(event) => update(slot.key, { start: event.target.value })}
                            className="min-h-11 rounded-full border border-input bg-card px-4 text-base outline-none transition-[border-color,box-shadow] duration-200 hover:border-foreground/60 focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/20"
                          />
                          <span aria-hidden="true">à</span>
                          <label className="sr-only" htmlFor={`${slot.key}-end`}>
                            {label}, fin de la plage {position + 1}
                          </label>
                          <input
                            id={`${slot.key}-end`}
                            type="time"
                            step={900}
                            value={slot.end === "24:00" ? "23:59" : slot.end}
                            onChange={(event) =>
                              update(slot.key, { end: event.target.value === "23:59" ? "24:00" : event.target.value })
                            }
                            className="min-h-11 rounded-full border border-input bg-card px-4 text-base outline-none transition-[border-color,box-shadow] duration-200 hover:border-foreground/60 focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/20"
                          />
                          {own.length > 1 ? (
                            <button
                              type="button"
                              aria-label={`Retirer la plage ${position + 1} du ${label.toLocaleLowerCase("fr")}`}
                              onClick={() => remove(slot.key)}
                              className="inline-flex size-11 items-center justify-center rounded-md hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                            >
                              <X aria-hidden="true" className="size-4" />
                            </button>
                          ) : null}
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => add(weekday)}
                        className="inline-flex min-h-11 items-center gap-1 self-start rounded-md px-2 text-sm font-medium text-primary hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        <Plus aria-hidden="true" className="size-4" />
                        Ajouter une plage
                      </button>
                    </div>
                  ) : (
                    <span className="pl-8 text-sm text-muted-foreground sm:pl-0 sm:pt-2.5">Pas de demande ce jour-là</span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}
      </fieldset>

      {locked ? null : (
        <div className="flex flex-col gap-3">
          {error ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          ) : null}
          <Button type="submit" size="touch" className="w-full sm:w-auto" isDisabled={saving} isPending={saving}>
            {saving ? "Enregistrement…" : "Enregistrer les horaires"}
          </Button>
        </div>
      )}
    </form>
  );
}
