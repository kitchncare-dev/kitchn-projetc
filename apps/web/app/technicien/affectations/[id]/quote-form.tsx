"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, useTransition, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { Plus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TextField } from "@/components/ui/field";
import { toast } from "@/components/ui/toaster";
import { useIsOffline } from "@/lib/offline/connection";
import { proposeQuoteSlots, submitQuote, type QuoteInput } from "@/lib/technician/mission-actions";
import { LINE_KIND_LABEL, type QuoteLineKind } from "@/lib/technician/offers";
import { parisDateTime, parisDay } from "@/lib/technician/paris-time";

// T13, devis (F15) : lignes (pièces, main-d'œuvre), créneaux proposés et intervention immédiate. Confirmé en
// ligne : il engage un prix et lance le délai de choix du client. Les totaux sont calculés par l'API et montrés
// après l'envoi. Le brouillon reste sur cet appareil (saisie longue, sur place, parfois sans réseau).

const MAX_LINES = 30;
const MAX_SLOTS = 5;
const VAT_RATES = [
  { bp: 2000, label: "20 %" },
  { bp: 1000, label: "10 %" },
  { bp: 550, label: "5,5 %" },
  { bp: 0, label: "0 %" },
];

type Line = { key: string; kind: QuoteLineKind; label: string; quantity: string; price: string; vat: number };
type Slot = { key: string; date: string; start: string; end: string };
type Draft = { lines: Line[]; slots: Slot[]; immediate: boolean; note: string };

let counter = 0;
const nextKey = () => `k${Date.now().toString(36)}${++counter}`;
const emptyLine = (kind: QuoteLineKind): Line => ({ key: nextKey(), kind, label: "", quantity: "1", price: "", vat: 2000 });
const emptySlot = (): Slot => ({ key: nextKey(), date: parisDay(1), start: "08:00", end: "12:00" });

/** « 45,50 » → 4550 centimes ; `null` si illisible. */
function toCents(value: string): number | null {
  const normalized = value.replace(/\s|€/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
}

function toQuantity(value: string): number | null {
  const normalized = value.replace(",", ".").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const quantity = Number(normalized);
  return quantity >= 0.01 && quantity <= 9999 ? quantity : null;
}

/** Créneaux saisis → format de l'API (heure de Paris) ; les erreurs vont dans `found`. */
function slotsOut(slots: Slot[], found: Record<string, string>) {
  return slots.map((slot) => {
    if (!slot.date || !slot.start || !slot.end) found[`slot-${slot.key}`] = "Indiquez le jour et les heures.";
    else if (slot.end <= slot.start) found[`slot-${slot.key}`] = "La fin suit le début.";
    return { starts_at: parisDateTime(slot.date, slot.start), ends_at: parisDateTime(slot.date, slot.end) };
  });
}

const storageKey = (assignmentId: string) => `kitchn:devis:${assignmentId}`;

function readDraft(assignmentId: string): Draft | null {
  try {
    const raw = window.localStorage.getItem(storageKey(assignmentId));
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

function writeDraft(assignmentId: string, draft: Draft | null) {
  try {
    if (draft) window.localStorage.setItem(storageKey(assignmentId), JSON.stringify(draft));
    else window.localStorage.removeItem(storageKey(assignmentId));
  } catch {
    // stockage indisponible (navigation privée) : le brouillon n'est simplement pas gardé
  }
}

type QuoteFormProps = {
  assignmentId: string;
  /** Nouvelle version d'un devis rouvert : mêmes lignes proposées, nouveaux créneaux. */
  revise: boolean;
  initialLines?: { kind: QuoteLineKind; label: string; quantity: number; unit_price_cents: number; vat_rate_bp: number }[];
};

const noSubscribe = () => () => {};

/** Rendu dans le navigateur seulement : le brouillon et les dates par défaut dépendent de l'appareil. */
export function QuoteForm(props: QuoteFormProps) {
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  if (!mounted) return <div aria-hidden="true" className="h-96 animate-pulse rounded-md bg-muted" />;
  return <QuoteFormBody {...props} />;
}

function QuoteFormBody({ assignmentId, revise, initialLines }: QuoteFormProps) {
  const draft = useState(() => (revise ? null : readDraft(assignmentId)))[0];
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [lines, setLines] = useState<Line[]>(() =>
    draft
      ? draft.lines
      : initialLines?.length
      ? initialLines.map((line, index) => ({
          key: `initiale-${index}`,
          kind: line.kind,
          label: line.label,
          quantity: String(line.quantity).replace(".", ","),
          price: (line.unit_price_cents / 100).toFixed(2).replace(".", ","),
          vat: line.vat_rate_bp,
        }))
      : [{ key: "initiale-0", kind: "LABOR", label: "Main-d'œuvre", quantity: "1", price: "", vat: 2000 }],
  );
  const [slots, setSlots] = useState<Slot[]>(() => draft?.slots ?? [emptySlot()]);
  const [immediate, setImmediate] = useState(draft?.immediate ?? !revise);
  const [note, setNote] = useState(draft?.note ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);

  // Le brouillon est gardé sur l'appareil à chaque modification (pas pour une nouvelle version).
  useEffect(() => {
    if (!revise) writeDraft(assignmentId, { lines, slots, immediate, note });
  }, [assignmentId, revise, lines, slots, immediate, note]);

  const updateLine = (key: string, change: Partial<Line>) =>
    setLines((all) => all.map((line) => (line.key === key ? { ...line, ...change } : line)));
  function build(): QuoteInput | null {
    const found: Record<string, string> = {};
    const outLines: QuoteInput["lines"] = [];
    lines.forEach((line, index) => {
      const quantity = toQuantity(line.quantity);
      const cents = toCents(line.price);
      if (!line.label.trim()) found[`line-${line.key}-label`] = "Indiquez le libellé.";
      if (quantity === null) found[`line-${line.key}-quantity`] = "Quantité de 0,01 à 9 999.";
      if (cents === null) found[`line-${line.key}-price`] = "Prix en euros, par exemple 45,50.";
      if (line.label.trim() && quantity !== null && cents !== null)
        outLines[index] = { kind: line.kind, label: line.label.trim(), quantity, unit_price_cents: cents, vat_rate_bp: line.vat };
    });
    // « Tout de suite » coché : pas de créneau maintenant (proposés plus tard si le client planifie)
    const withSlots = revise || !immediate;
    const outSlots = slotsOut(withSlots ? slots : [], found);
    if (lines.length === 0) found.lines = "Ajoutez au moins une ligne.";
    if (withSlots && slots.length === 0) found.slots = "Proposez au moins un créneau.";
    setErrors(found);
    if (Object.keys(found).length > 0) return null;
    return {
      lines: outLines,
      slots: outSlots,
      immediate_available: !revise && immediate,
      ...(note.trim() ? { note: note.trim() } : {}),
    };
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setMessage(null);
    const input = build();
    if (!input) {
      setMessage("Vérifiez les champs signalés.");
      return;
    }
    if (offline) {
      setMessage("Le devis s'envoie avec du réseau. Il reste enregistré sur cet appareil en attendant.");
      return;
    }
    startTransition(async () => {
      const result = await submitQuote(assignmentId, input, revise);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      writeDraft(assignmentId, null);
      toast({
        title: revise ? "Nouvelle version envoyée" : "Devis envoyé",
        description: "Le client est prévenu et choisit dans le délai prévu.",
      });
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-8" noValidate>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 font-semibold">Lignes du devis</legend>
        <ul className="divide-y divide-border border-y border-border">
          {lines.map((line, index) => (
            <li key={line.key} className="flex flex-col gap-3 py-4">
              <div className="flex items-center justify-between gap-2">
                <label className="sr-only" htmlFor={`${line.key}-kind`}>
                  Nature de la ligne {index + 1}
                </label>
                <select
                  id={`${line.key}-kind`}
                  value={line.kind}
                  onChange={(event) => updateLine(line.key, { kind: event.target.value as QuoteLineKind })}
                  className="min-h-11 rounded-full border border-input bg-card px-4 text-base outline-none transition-[border-color,box-shadow] duration-200 hover:border-foreground/60 focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/20"
                >
                  {(Object.keys(LINE_KIND_LABEL) as QuoteLineKind[]).map((kind) => (
                    <option key={kind} value={kind}>
                      {LINE_KIND_LABEL[kind]}
                    </option>
                  ))}
                </select>
                {lines.length > 1 ? (
                  <button
                    type="button"
                    aria-label={`Retirer la ligne ${index + 1}`}
                    onClick={() => setLines((all) => all.filter((other) => other.key !== line.key))}
                    className="inline-flex size-11 items-center justify-center rounded-md hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                ) : null}
              </div>
              <TextField
                label="Libellé"
                value={line.label}
                onChange={(value) => updateLine(line.key, { label: value })}
                maxLength={200}
                errorMessage={errors[`line-${line.key}-label`]}
              />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <TextField
                  label="Quantité"
                  inputMode="decimal"
                  value={line.quantity}
                  onChange={(value) => updateLine(line.key, { quantity: value })}
                  errorMessage={errors[`line-${line.key}-quantity`]}
                />
                <TextField
                  label="Prix unitaire HT (€)"
                  inputMode="decimal"
                  value={line.price}
                  onChange={(value) => updateLine(line.key, { price: value })}
                  errorMessage={errors[`line-${line.key}-price`]}
                />
                <div className="col-span-2 flex flex-col gap-2 sm:col-span-1">
                  <label htmlFor={`${line.key}-vat`} className="text-sm font-medium">
                    TVA
                  </label>
                  <select
                    id={`${line.key}-vat`}
                    value={line.vat}
                    onChange={(event) => updateLine(line.key, { vat: Number(event.target.value) })}
                    className="min-h-11 rounded-full border border-input bg-card px-4 text-base outline-none transition-[border-color,box-shadow] duration-200 hover:border-foreground/60 focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/20"
                  >
                    {VAT_RATES.map((rate) => (
                      <option key={rate.bp} value={rate.bp}>
                        {rate.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </li>
          ))}
        </ul>
        {lines.length < MAX_LINES ? (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="touch" onPress={() => setLines((all) => [...all, emptyLine("PART")])}>
              <Plus aria-hidden="true" data-icon="inline-start" />
              Ajouter une pièce
            </Button>
            <Button type="button" variant="ghost" size="touch" onPress={() => setLines((all) => [...all, emptyLine("LABOR")])}>
              <Plus aria-hidden="true" data-icon="inline-start" />
              Ajouter de la main-d&apos;œuvre
            </Button>
          </div>
        ) : null}
        {errors.lines ? <p className="text-sm text-destructive">{errors.lines}</p> : null}
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 font-semibold">Quand pouvez-vous intervenir ?</legend>
        {revise ? null : (
          <Checkbox isSelected={immediate} onChange={setImmediate}>
            <span className="font-medium">Tout de suite, pendant cette visite</span>
            <span className="block text-sm text-muted-foreground">Le client peut accepter et vous réparez sur place.</span>
          </Checkbox>
        )}
        {immediate && !revise ? (
          <p className="text-sm text-muted-foreground">
            S&apos;il préfère planifier la réparation, vous lui proposerez vos créneaux ensuite, depuis cette mission.
          </p>
        ) : (
          <SlotsEditor slots={slots} setSlots={setSlots} errors={errors} />
        )}
      </fieldset>

      <TextField
        multiline
        label="Message au client"
        optional
        value={note}
        onChange={setNote}
        maxLength={2000}
      />

      <div className="flex flex-col gap-3">
        {message ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {message}
          </p>
        ) : null}
        {offline ? (
          <p role="status" className="text-sm text-muted-foreground">
            Connexion nécessaire pour envoyer le devis. Il reste enregistré sur cet appareil en attendant.
          </p>
        ) : null}
        <Button type="submit" size="touch" className="w-full sm:w-auto" isDisabled={pending || offline} isPending={pending}>
          {pending ? "Envoi…" : revise ? "Envoyer la nouvelle version" : "Envoyer le devis"}
        </Button>
      </div>
    </form>
  );
}

const fieldClass =
  "min-h-11 rounded-full border border-input bg-card px-4 text-base outline-none transition-[border-color,box-shadow] duration-200 hover:border-foreground/60 focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/20";

/** Créneaux proposés au client (heure de Paris), communs au devis et aux créneaux proposés après coup. */
function SlotsEditor({
  slots,
  setSlots,
  errors,
}: {
  slots: Slot[];
  setSlots: Dispatch<SetStateAction<Slot[]>>;
  errors: Record<string, string>;
}) {
  const updateSlot = (key: string, change: Partial<Slot>) =>
    setSlots((all) => all.map((slot) => (slot.key === key ? { ...slot, ...change } : slot)));
  return (
    <>
      <p className="text-sm text-muted-foreground">Créneaux proposés au client, heure de Paris (12 h au plus chacun, dans les 90 jours).</p>
      <ul className="flex flex-col gap-3">
        {slots.map((slot, index) => (
          <li key={slot.key} className="flex flex-col gap-1">
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex flex-col gap-2">
                <label htmlFor={`${slot.key}-date`} className="text-sm font-medium">
                  Créneau {index + 1}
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
      {slots.length < MAX_SLOTS ? (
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

/**
 * Devis envoyé avec « tout de suite » et sans créneau : le client a choisi de planifier, le technicien propose
 * ses créneaux (prix inchangé). Confirmé en ligne : le client est prévenu.
 */
export function ProposeSlotsForm({ assignmentId }: { assignmentId: string }) {
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  if (!mounted) return <div aria-hidden="true" className="h-40 animate-pulse rounded-md bg-muted" />;
  return <ProposeSlotsBody assignmentId={assignmentId} />;
}

function ProposeSlotsBody({ assignmentId }: { assignmentId: string }) {
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [slots, setSlots] = useState<Slot[]>(() => [emptySlot()]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setMessage(null);
    const found: Record<string, string> = {};
    const out = slotsOut(slots, found);
    if (slots.length === 0) found.slots = "Proposez au moins un créneau.";
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setMessage("Vérifiez les créneaux signalés.");
      return;
    }
    startTransition(async () => {
      const result = await proposeQuoteSlots(assignmentId, out);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      toast({ title: "Créneaux envoyés", description: "Le client est prévenu et choisit l'un d'eux." });
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 font-semibold">Vos créneaux pour la réparation</legend>
        <SlotsEditor slots={slots} setSlots={setSlots} errors={errors} />
      </fieldset>
      {message ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {message}
        </p>
      ) : null}
      {offline ? (
        <p role="status" className="text-sm text-muted-foreground">
          Connexion nécessaire pour envoyer les créneaux.
        </p>
      ) : null}
      <Button type="submit" size="touch" className="w-full sm:w-auto" isDisabled={pending || offline} isPending={pending}>
        {pending ? "Envoi…" : "Envoyer les créneaux"}
      </Button>
    </form>
  );
}
