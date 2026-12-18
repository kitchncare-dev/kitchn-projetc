"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { AddressField } from "@/components/ui/address-field";
import { TextField } from "@/components/ui/field";
import { toast } from "@/components/ui/toaster";
import { useIsOffline } from "@/lib/offline/connection";
import { saveServiceArea } from "@/lib/technician/coverage-actions";
import type { ServiceArea } from "@/lib/technician/coverage";
import { cn } from "@/lib/utils";

// T04 : zone d'intervention. Confirmée en ligne (ADR 0013) : l'API localise l'adresse de départ et dit tout de
// suite si elle la trouve ; adresses proposées pendant la saisie (ADR 0017).

const RADII = [10, 20, 30, 50, 100];
const DEFAULT_RADIUS = 30;

type Errors = Partial<Record<"address_line1" | "postal_code" | "city" | "radius_km" | "department_codes", string>>;

export function ZoneForm({ area, locked }: { area: ServiceArea | null; locked: boolean }) {
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [line1, setLine1] = useState(area?.address_line1 ?? "");
  const [line2, setLine2] = useState(area?.address_line2 ?? "");
  const [postalCode, setPostalCode] = useState(area?.postal_code ?? "");
  const [city, setCity] = useState(area?.city ?? "");
  const [radius, setRadius] = useState(String(area?.radius_km ?? DEFAULT_RADIUS));
  const [departments, setDepartments] = useState((area?.department_codes ?? []).join(", "));
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<string | null>(null);

  function validate(): Errors {
    const found: Errors = {};
    if (!line1.trim()) found.address_line1 = "Indiquez le numéro et la rue.";
    if (!/^\d{5}$/.test(postalCode.trim())) found.postal_code = "Le code postal compte 5 chiffres.";
    if (!city.trim()) found.city = "Indiquez la ville.";
    const km = Number(radius);
    if (!Number.isInteger(km) || km < 1 || km > 200) found.radius_km = "Le rayon va de 1 à 200 km.";
    return found;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || locked) return;
    setMessage(null);
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    if (offline) {
      setMessage("Votre zone s'enregistre avec du réseau : l'adresse doit être retrouvée sur la carte.");
      return;
    }
    startTransition(async () => {
      const result = await saveServiceArea({
        address_line1: line1.trim(),
        address_line2: line2.trim() || null,
        postal_code: postalCode.trim(),
        city: city.trim(),
        radius_km: Number(radius),
        department_codes: departments
          .split(/[\s,;]+/)
          .map((code) => code.trim().toUpperCase())
          .filter(Boolean)
          .map((code) => (/^\d$/.test(code) ? `0${code}` : code)),
      });
      if (result.ok) {
        toast({ title: "Zone enregistrée", description: `${city.trim()}, ${radius} km autour.` });
        router.refresh();
        return;
      }
      setErrors((result.fields ?? {}) as Errors);
      setMessage(result.message);
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-8" noValidate>
      <fieldset className="flex flex-col gap-4" disabled={locked}>
        <legend className="mb-2 text-xl font-semibold">Adresse de départ</legend>
        <p className="-mt-2 text-sm text-muted-foreground">
          Votre atelier ou votre domicile. Elle n&apos;est jamais montrée aux clients.
        </p>
        <AddressField
          value={line1}
          onChange={setLine1}
          onPick={(suggestion) => {
            setLine1(suggestion.address_line1);
            setPostalCode(suggestion.postal_code);
            setCity(suggestion.city);
            setErrors({});
          }}
          errorMessage={errors.address_line1}
          isReadOnly={locked}
        />
        <TextField
          label="Complément"
          optional
          autoComplete="address-line2"
          value={line2}
          onChange={setLine2}
          isDisabled={locked}
        />
        <div className="grid grid-cols-[8rem_1fr] gap-4">
          <TextField
            label="Code postal"
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={5}
            value={postalCode}
            onChange={setPostalCode}
            errorMessage={errors.postal_code}
            isDisabled={locked}
          />
          <TextField
            label="Ville"
            autoComplete="address-level2"
            value={city}
            onChange={setCity}
            errorMessage={errors.city}
            isDisabled={locked}
          />
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-3" disabled={locked}>
        <legend className="mb-2 text-xl font-semibold">Distance</legend>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Rayons courants">
          {RADII.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={radius === String(value)}
              onClick={() => setRadius(String(value))}
              className={cn(
                "min-h-11 rounded-md border px-4 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                radius === String(value)
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-input hover:bg-accent",
              )}
            >
              {value} km
            </button>
          ))}
        </div>
        <TextField
          label="Rayon en kilomètres"
          inputMode="numeric"
          className="max-w-48"
          value={radius}
          onChange={(value) => setRadius(value.replace(/\D/g, "").slice(0, 3))}
          errorMessage={errors.radius_km}
          isDisabled={locked}
        />
        <TextField
          label="Départements couverts en entier"
          optional
          description="En plus du rayon, par exemple : 69, 01, 2A"
          value={departments}
          onChange={setDepartments}
          errorMessage={errors.department_codes}
          isDisabled={locked}
        />
      </fieldset>

      {locked ? null : (
        <div className="flex flex-col gap-3">
          {message ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {message}
            </p>
          ) : null}
{offline ? (
            <p role="status" className="text-sm text-muted-foreground">
              Connexion nécessaire pour enregistrer la zone : l&apos;adresse doit être localisée.
            </p>
          ) : null}
          <Button type="submit" size="touch" className="w-full sm:w-auto" isDisabled={pending || offline} isPending={pending}>
            {pending ? "Localisation de l'adresse…" : "Enregistrer"}
          </Button>
        </div>
      )}
    </form>
  );
}
