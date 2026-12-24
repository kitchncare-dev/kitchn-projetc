"use client";

import { Plus, X } from "lucide-react";
import { useState, type FormEvent } from "react";

import { useReplacementSave } from "@/components/technician/use-replacement-save";
import { Button } from "@/components/ui/button";
import { ChoiceCard, choiceListClass } from "@/components/ui/choice-card";
import { compactControlClass } from "@/components/ui/control";
import { Notice } from "@/components/ui/notice";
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
      setError("Cochez au moins un jour, ou choisissez « À toute heure ».");
      return;
    }
    const failure = await save({ is_available: available, weekly_hours: weekly });
    if (failure) setError(failure.message);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-8" noValidate>
      {queued ? (
        <Notice tone={queued.failed ? "danger" : "info"} role="status">
          {queued.failed
            ? `Envoi refusé : ${queued.error ?? "vérifiez vos horaires et enregistrez de nouveau."}`
            : "En attente d'envoi : vos horaires partiront dès le retour du réseau."}
        </Notice>
      ) : null}

      <Checkbox className="rounded-xl bg-muted p-4" isSelected={available} onChange={setAvailable} isDisabled={locked}>
        <span className="font-semibold">Je prends des interventions</span>
        <span className="block text-sm text-muted-foreground">
          Décochez pour ne plus recevoir de propositions, par exemple en période creuse.
        </span>
      </Checkbox>

      <fieldset className="flex flex-col gap-3" disabled={locked || !available}>
        <legend className="mb-3 font-heading text-xl font-bold">Horaires habituels</legend>
        <div className={choiceListClass} role="radiogroup" aria-label="Type d'horaires">
          {[
            { value: false, label: "À toute heure", hint: "Les demandes vous sont proposées jour et nuit." },
            { value: true, label: "Horaires fixes", hint: "Seulement pendant vos plages, heure de Paris." },
          ].map((option) => (
            <ChoiceCard
              key={option.label}
              name="fixed"
              value={String(option.value)}
              checked={fixed === option.value}
              disabled={locked || !available}
              onChange={() => setFixed(option.value)}
            >
              <span className="block font-medium">{option.label}</span>
              <span className="block text-sm font-normal text-muted-foreground">{option.hint}</span>
            </ChoiceCard>
          ))}
        </div>

        {fixed ? (
          <ul className="mt-2 divide-y divide-border border-y border-border">
            {WEEKDAYS.map((label, index) => {
              const weekday = index + 1;
              const own = daySlots(weekday);
              return (
                <li key={label} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-start sm:gap-4">
                  <Checkbox
                    className="pt-2.5 sm:w-36"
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
                            className={cn(compactControlClass, "w-auto")}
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
                            className={cn(compactControlClass, "w-auto")}
                          />
                          {own.length > 1 ? (
                            <button
                              type="button"
                              aria-label={`Retirer la plage ${position + 1} du ${label.toLocaleLowerCase("fr")}`}
                              onClick={() => remove(slot.key)}
                              className="inline-flex size-11 cursor-pointer items-center justify-center rounded-md hover:bg-accent"
                            >
                              <X aria-hidden="true" className="size-5" />
                            </button>
                          ) : null}
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => add(weekday)}
                        className="-ml-2 inline-flex min-h-11 cursor-pointer items-center gap-1.5 self-start rounded-md px-2 text-sm font-semibold hover:bg-accent"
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
          <Button type="submit" size="touch" className="w-full sm:w-auto sm:self-start" isDisabled={saving} isPending={saving}>
            {saving ? "Enregistrement…" : "Enregistrer les horaires"}
          </Button>
        </div>
      )}
    </form>
  );
}
