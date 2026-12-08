"use client";

import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import type { TravelFeeSettings } from "@/lib/admin/catalog";
import { updateTravelFees } from "@/lib/admin/catalog-actions";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// A40 : nouvelle version des frais de déplacement (F13 B). Montants saisis en euros, envoyés en centimes ;
// coefficients en pourcentage (100 = ×1). Les bornes et la cohérence (minimum ≤ maximum) sont vérifiées par l'API.

const AMOUNTS = [
  { key: "base_cents", label: "Montant de base" },
  { key: "min_cents", label: "Minimum" },
  { key: "max_cents", label: "Maximum" },
] as const;

const ZONES = [
  { key: "paris_coefficient", label: "Paris" },
  { key: "inner_suburbs_coefficient", label: "Petite couronne" },
  { key: "outer_suburbs_coefficient", label: "Grande couronne" },
] as const;

const URGENCIES = [
  { key: "urgent_coefficient", label: "Urgent" },
  { key: "normal_coefficient", label: "Normal" },
  { key: "scheduled_coefficient", label: "Planifié" },
] as const;

type Key = (typeof AMOUNTS | typeof ZONES | typeof URGENCIES)[number]["key"];

const euros = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

/** « 12,5 » ou « 12.50 » → 1250 ; null si la saisie n'est pas un montant. */
function toCents(value: string): number | null {
  const normalized = value.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
}

function toPercent(value: string): number | null {
  const normalized = value.trim();
  return /^\d+$/.test(normalized) ? Number(normalized) : null;
}

export function FeeForm({ current }: { current: TravelFeeSettings }) {
  const { run, pending, offline, message, fields, busy } = useOnlineAction();
  const initial = Object.fromEntries([
    ...AMOUNTS.map(({ key }) => [key, euros(current[key])]),
    ...[...ZONES, ...URGENCIES].map(({ key }) => [key, String(current[key])]),
  ]) as Record<Key, string>;
  const [values, setValues] = useState(initial);
  const [local, setLocal] = useState<Partial<Record<Key, string>>>({});
  const changed = (Object.keys(initial) as Key[]).some((key) => values[key] !== initial[key]);
  const set = (key: Key) => (value: string) => {
    setValues((previous) => ({ ...previous, [key]: value }));
    setLocal((previous) => ({ ...previous, [key]: undefined }));
  };
  const errorOf = (key: Key) => local[key] ?? fields[key];

  const submit = () => {
    const payload: Record<string, number> = {};
    const errors: Partial<Record<Key, string>> = {};
    for (const { key } of AMOUNTS) {
      const cents = toCents(values[key]);
      if (cents === null) errors[key] = "Saisissez un montant en euros, par exemple 25,00.";
      else payload[key] = cents;
    }
    for (const { key } of [...ZONES, ...URGENCIES]) {
      const percent = toPercent(values[key]);
      if (percent === null) errors[key] = "Saisissez un nombre entier, par exemple 100.";
      else payload[key] = percent;
    }
    setLocal(errors);
    if (Object.keys(errors).length > 0) return;
    run(() => updateTravelFees(payload), "Nouvelle version enregistrée");
  };

  const group = (title: string, help: string, items: readonly { key: Key; label: string }[], unit: "€" | "%") => (
    <fieldset className="flex flex-col gap-4">
      <legend className="text-lg font-semibold">{title}</legend>
      <p className="text-sm text-muted-foreground">{help}</p>
      <div className="grid gap-4 sm:grid-cols-3">
        {items.map(({ key, label }) => (
          <TextField
            key={key}
            label={`${label} (${unit})`}
            isRequired
            inputMode={unit === "€" ? "decimal" : "numeric"}
            value={values[key]}
            onChange={set(key)}
            errorMessage={errorOf(key)}
          />
        ))}
      </div>
    </fieldset>
  );

  return (
    <form
      className="flex flex-col gap-8"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {group("Montants", "Entre 0,01 € et 1 000,00 €. Le minimum ne peut dépasser le maximum.", AMOUNTS, "€")}
      {group("Coefficient par zone", "En pourcentage, de 50 à 300 : 100 applique le montant tel quel.", ZONES, "%")}
      {group("Coefficient par urgence", "En pourcentage, de 50 à 300.", URGENCIES, "%")}
      <p className="text-sm text-muted-foreground">
        L&apos;enregistrement crée une nouvelle version. Elle s&apos;applique aux demandes envoyées ensuite ; les demandes déjà envoyées gardent leurs frais.
      </p>
      <ActionNotes offline={offline} what="enregistrer" message={message} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" size="touch" isDisabled={busy || !changed} isPending={pending}>
          {pending ? "Enregistrement…" : "Enregistrer une nouvelle version"}
        </Button>
        {changed ? (
          <Button
            variant="ghost"
            size="touch"
            isDisabled={pending}
            onPress={() => {
              setValues(initial);
              setLocal({});
            }}
          >
            Annuler les changements
          </Button>
        ) : null}
      </div>
    </form>
  );
}
