"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { toast } from "@/components/ui/toaster";
import { useIsOffline } from "@/lib/offline/connection";
import { addTimeOff, cancelTimeOff } from "@/lib/technician/coverage-actions";
import type { TimeOff } from "@/lib/technician/coverage";

// T05 : absences (congés, indisponibilités). Confirmées en ligne (ADR 0013) : une période se juge par rapport au
// moment présent (l'API refuse une période passée). Saisie en journées entières, heure de Paris.

const TIME_ZONE = "Europe/Paris";
const dayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "long", timeZone: TIME_ZONE });

/** Minuit à Paris pour une date AAAA-MM-JJ, en ISO 8601 avec le décalage du jour (heure d'été ou d'hiver). */
function parisMidnight(date: string): string {
  const noon = new Date(`${date}T12:00:00Z`);
  const offset =
    new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, timeZoneName: "longOffset" })
      .formatToParts(noon)
      .find((part) => part.type === "timeZoneName")
      ?.value.replace("GMT", "") || "+00:00";
  return `${date}T00:00:00${offset}`;
}

function nextDay(date: string): string {
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

function todayInParis(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date());
}

/** Période affichée : la fin enregistrée est exclusive (minuit du lendemain), on montre le dernier jour. */
function period(item: TimeOff): string {
  const first = dayFormat.format(new Date(item.starts_at));
  const last = dayFormat.format(new Date(new Date(item.ends_at).getTime() - 60_000));
  return first === last ? `le ${first}` : `du ${first} au ${last}`;
}

export function TimeOffSection({ items, locked }: { items: TimeOff[]; locked: boolean }) {
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<{ from?: string; to?: string }>({});
  const [message, setMessage] = useState<string | null>(null);

  const visible = items.filter((item) => !hidden.has(item.id));

  function create(input: { starts_at: string; ends_at: string; reason: string | null }, after?: () => void) {
    startTransition(async () => {
      const result = await addTimeOff(input);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      after?.();
      toast({ title: "Absence enregistrée", description: `Pas de proposition ${period(result.timeOff)}.` });
      router.refresh();
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setMessage(null);
    const found: typeof errors = {};
    if (!from) found.from = "Indiquez le premier jour.";
    else if (from < todayInParis()) found.from = "Choisissez aujourd'hui ou un jour à venir.";
    if (to && from && to < from) found.to = "Le dernier jour suit le premier.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    if (offline) {
      setMessage("Une absence s'enregistre avec du réseau.");
      return;
    }
    create(
      { starts_at: parisMidnight(from), ends_at: parisMidnight(nextDay(to || from)), reason: reason.trim() || null },
      () => {
        setFrom("");
        setTo("");
        setReason("");
      },
    );
  }

  function cancel(item: TimeOff) {
    if (offline) {
      toast({ tone: "error", title: "Connexion nécessaire", description: "Une absence se retire avec du réseau." });
      return;
    }
    setHidden((set) => new Set(set).add(item.id));
    startTransition(async () => {
      const result = await cancelTimeOff(item.id);
      if (!result.ok) {
        setHidden((set) => {
          const next = new Set(set);
          next.delete(item.id);
          return next;
        });
        toast({ tone: "error", title: "Absence maintenue", description: result.message });
        return;
      }
      router.refresh();
      const restorable = new Date(item.starts_at).getTime() > Date.now();
      toast({
        title: "Absence retirée",
        description: `Vous pouvez de nouveau recevoir des propositions ${period(item)}.`,
        action: restorable
          ? {
              label: "Annuler",
              onAction: () => create({ starts_at: item.starts_at, ends_at: item.ends_at, reason: item.reason }),
            }
          : undefined,
      });
    });
  }

  return (
    <section aria-labelledby="time-off-title" className="flex flex-col gap-4">
      <h2 id="time-off-title" className="text-xl font-semibold">
        Absences
      </h2>
      {visible.length === 0 ? (
        <p className="text-muted-foreground">
          Aucune absence prévue. Déclarez vos congés pour ne pas recevoir de proposition pendant ces jours.
        </p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {visible.map((item) => (
            <li key={item.id} className="flex min-h-16 items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block font-medium first-letter:uppercase">{period(item)}</span>
                {item.reason ? <span className="block text-sm text-muted-foreground">{item.reason}</span> : null}
              </span>
              {locked ? null : (
                <Button variant="ghost" size="touch" onPress={() => cancel(item)} aria-label={`Retirer l'absence ${period(item)}`}>
                  Retirer
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {locked ? null : (
        <form onSubmit={submit} className="mt-4 flex flex-col gap-4" noValidate>
          <h3 className="font-semibold">Ajouter une absence</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Premier jour"
              type="date"
              value={from}
              onChange={(value) => {
                setFrom(value);
                if (!to || to < value) setTo(value);
              }}
              errorMessage={errors.from}
            />
            <TextField label="Dernier jour" type="date" value={to} onChange={setTo} errorMessage={errors.to} />
          </div>
          <TextField label="Motif" optional placeholder="Congés, formation…" value={reason} onChange={setReason} maxLength={200} />
          {message ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {message}
            </p>
          ) : null}
          <Button type="submit" variant="outline" size="touch" className="w-full sm:w-auto" isDisabled={pending}>
            {pending ? "Enregistrement…" : "Ajouter l'absence"}
          </Button>
        </form>
      )}
    </section>
  );
}
