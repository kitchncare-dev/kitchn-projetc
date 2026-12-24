"use client";

import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { AddressField } from "@/components/ui/address-field";
import { TextField } from "@/components/ui/field";
import { updateOrganization } from "@/lib/customer/organization-actions";
import type { OrganizationInput } from "@/lib/customer/organization";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { siretInput } from "@/lib/siret";

// Informations de l'organisation (R30) : modifiables avec `organization.update`, sinon en lecture seule.

export function OrganizationForm({ initial, readOnly }: { initial: OrganizationInput; readOnly: boolean }) {
  const { run, pending, offline, message, fields, busy } = useOnlineAction();
  const [values, setValues] = useState(initial);
  const field = (key: keyof OrganizationInput) => ({
    value: values[key],
    isReadOnly: readOnly,
    errorMessage: fields[key],
    onChange: (value: string) => setValues((current) => ({ ...current, [key]: value })),
  });
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!readOnly) run(() => updateOrganization(values), "Informations enregistrées");
      }}
    >
      <TextField label="Raison sociale" isRequired maxLength={200} {...field("legal_name")} />
      <TextField label="Nom commercial" optional maxLength={200} {...field("trade_name")} />
      <TextField
        label="SIRET"
        optional
        description="14 chiffres"
        inputMode="numeric"
        {...field("siret")}
        onChange={(value) => setValues((current) => ({ ...current, siret: siretInput(value) }))}
      />
      <AddressField
        optional
        {...field("address_line1")}
        onPick={(suggestion) =>
          setValues((current) => ({
            ...current,
            address_line1: suggestion.address_line1,
            postal_code: suggestion.postal_code,
            city: suggestion.city,
          }))
        }
      />
      <TextField label="Complément" optional autoComplete="address-line2" maxLength={200} {...field("address_line2")} />
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-end gap-3">
        <TextField label="Code postal" optional autoComplete="postal-code" inputMode="numeric" maxLength={20} {...field("postal_code")} />
        <TextField label="Ville" optional autoComplete="address-level2" maxLength={100} {...field("city")} />
      </div>
      {readOnly ? null : (
        <>
          <ActionNotes offline={offline} what="enregistrer" message={message} />
          <Button type="submit" size="touch" className="w-full sm:w-auto sm:self-start" isDisabled={busy} isPending={pending}>
            {pending ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </>
      )}
    </form>
  );
}
