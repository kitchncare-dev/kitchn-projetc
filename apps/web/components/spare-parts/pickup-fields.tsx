"use client";

import { useId, useState } from "react";

import { AddressField } from "@/components/ui/address-field";
import { Button } from "@/components/ui/button";
import { ChoiceCard, choiceListClass } from "@/components/ui/choice-card";
import { TextField } from "@/components/ui/field";
import { samePlace, type PickupPlace, type PickupValues } from "@/lib/spare-parts/types";

// Lieu de retrait et contact d'une pièce (F31), déjà remplis : un choix entre plusieurs adresses, ou l'unique adresse,
// et « Modifier » pour changer l'adresse, la personne ou le téléphone. Champs ouverts d'office s'il manque quelque chose.

type Field = keyof PickupValues;
const FIELDS: Field[] = ["address_line1", "postal_code", "city", "contact_name", "contact_phone"];

export function PickupFields({
  places,
  values,
  errors,
  onChange,
}: {
  places: PickupPlace[];
  values: PickupValues;
  errors: Partial<Record<string, string>>;
  onChange: (values: Partial<PickupValues>) => void;
}) {
  const name = useId();
  const [editing, setEditing] = useState(() => FIELDS.some((field) => values[field].trim() === ""));
  const open = editing || FIELDS.some((field) => errors[field]);
  const chosen = places.find((place) => samePlace(place, values));

  return (
    <fieldset className="flex min-w-0 flex-col gap-4">
      <legend className="mb-3 font-heading text-lg font-bold">Retrait et contact</legend>
      {places.length > 1 ? (
        <div className={choiceListClass}>
          {places.map((place) => (
            <ChoiceCard
              key={place.id}
              name={name}
              value={place.id}
              checked={chosen?.id === place.id}
              onChange={() =>
                onChange({
                  address_line1: place.address_line1,
                  postal_code: place.postal_code,
                  city: place.city,
                  // Contact propre à cet établissement, s'il est complet ; sinon le contact déjà rempli reste
                  ...(place.contact_name && place.contact_phone
                    ? { contact_name: place.contact_name, contact_phone: place.contact_phone }
                    : {}),
                })
              }
            >
              <span className="block font-semibold">{place.label}</span>
              <span className="block text-sm font-normal text-muted-foreground">
                {place.address_line1}, {place.postal_code} {place.city}
              </span>
            </ChoiceCard>
          ))}
        </div>
      ) : null}
      {open ? (
        <>
          <AddressField
            label="Lieu de retrait"
            value={values.address_line1}
            onChange={(value) => onChange({ address_line1: value })}
            onPick={(suggestion) =>
              onChange({
                address_line1: suggestion.address_line1,
                postal_code: suggestion.postal_code,
                city: suggestion.city,
              })
            }
            errorMessage={errors.address_line1}
            description="Seule la ville est montrée dans la recherche ; l’adresse l’est avec les coordonnées."
            isRequired
          />
          <div className="grid grid-cols-[8rem_1fr] gap-4">
            <TextField
              label="Code postal"
              isRequired
              inputMode="numeric"
              maxLength={5}
              value={values.postal_code}
              onChange={(value) => onChange({ postal_code: value })}
              errorMessage={errors.postal_code}
            />
            <TextField
              label="Ville"
              isRequired
              maxLength={100}
              value={values.city}
              onChange={(value) => onChange({ city: value })}
              errorMessage={errors.city}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Personne à appeler"
              isRequired
              maxLength={100}
              value={values.contact_name}
              onChange={(value) => onChange({ contact_name: value })}
              errorMessage={errors.contact_name}
            />
            <TextField
              label="Téléphone"
              isRequired
              type="tel"
              inputMode="tel"
              maxLength={30}
              value={values.contact_phone}
              onChange={(value) => onChange({ contact_phone: value })}
              errorMessage={errors.contact_phone}
            />
          </div>
        </>
      ) : (
        <div className="flex items-start justify-between gap-3 rounded-xl bg-muted py-2 pr-2 pl-4">
          <div className="min-w-0 py-2 text-sm">
            {places.length > 1 && chosen ? null : (
              <p>
                {values.address_line1}, {values.postal_code} {values.city}
              </p>
            )}
            <p className="text-muted-foreground tabular-nums">
              {values.contact_name} · {values.contact_phone}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            className="shrink-0"
            aria-label="Modifier le lieu de retrait et le contact"
            onPress={() => setEditing(true)}
          >
            Modifier
          </Button>
        </div>
      )}
    </fieldset>
  );
}
