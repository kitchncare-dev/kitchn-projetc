"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { SelectField } from "@/components/customer/select-field";
import { Button } from "@/components/ui/button";
import { AddressField } from "@/components/ui/address-field";
import { TextField } from "@/components/ui/field";
import { toast } from "@/components/ui/toaster";
import { createEstablishment, updateEstablishment } from "@/lib/customer/establishment-actions";
import {
  ACCESS_INSTRUCTIONS_HELP,
  ESTABLISHMENT_KIND_OPTIONS,
  isEstablishmentKind,
} from "@/lib/customer/establishment-kinds";
import type { EstablishmentInput } from "@/lib/customer/establishments";
import { useIsOffline } from "@/lib/offline/connection";

// Formulaire d'un établissement (R21) : création ou fiche. Enregistré en ligne : l'API localise l'adresse et
// refuse ce qui ne va pas (messages affichés sous les champs).

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-4 text-lg font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

export function EstablishmentForm({
  establishmentId,
  initial,
  readOnly = false,
}: {
  /** Absent : création. */
  establishmentId?: string;
  initial: EstablishmentInput;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [values, setValues] = useState(initial);
  const [message, setMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const creating = establishmentId === undefined;

  const field = (key: Exclude<keyof EstablishmentInput, "kind">) => ({
    value: values[key],
    isReadOnly: readOnly,
    errorMessage: errors[key],
    onChange: (value: string) => {
      setValues((current) => ({ ...current, [key]: value }));
      setErrors((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
    },
  });

  function submit() {
    setMessage(null);
    setErrors({});
    if (creating && !values.kind) {
      setErrors({ kind: "Choisissez le type de lieu." });
      return;
    }
    startTransition(async () => {
      if (creating) {
        const result = await createEstablishment(values);
        if (result.ok) {
          toast({ title: "Établissement créé" });
          router.push(`/etablissements/${encodeURIComponent(result.data.id)}`);
          return;
        }
        setErrors(result.fields ?? {});
        setMessage(result.message);
        return;
      }
      const result = await updateEstablishment(establishmentId, values);
      if (result.ok) {
        toast({ title: "Établissement enregistré" });
        router.refresh();
        return;
      }
      setErrors(result.fields ?? {});
      setMessage(result.message);
    });
  }

  return (
    <form
      className="flex flex-col gap-8"
      onSubmit={(event) => {
        event.preventDefault();
        if (!readOnly) submit();
      }}
    >
      <TextField label="Nom" isRequired maxLength={200} {...field("name")} />
      <SelectField
        label="Type de lieu"
        value={values.kind}
        disabled={readOnly}
        placeholder="Choisir…"
        options={ESTABLISHMENT_KIND_OPTIONS}
        error={errors.kind}
        onChange={(value) => {
          setValues((current) => ({ ...current, kind: isEstablishmentKind(value) ? value : "" }));
          setErrors((current) => {
            const next = { ...current };
            delete next.kind;
            return next;
          });
        }}
      />
      <Group title="Adresse">
        <AddressField
          isRequired
          {...field("address_line1")}
          onPick={(s) => {
            setValues((current) => ({ ...current, address_line1: s.address_line1, postal_code: s.postal_code, city: s.city }));
            setErrors((current) => {
              const next = { ...current };
              delete next.address_line1;
              delete next.postal_code;
              delete next.city;
              return next;
            });
          }}
        />
        <TextField label="Complément" optional autoComplete="address-line2" maxLength={200} {...field("address_line2")} />
        <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
          <TextField label="Code postal" isRequired autoComplete="postal-code" inputMode="numeric" maxLength={20} {...field("postal_code")} />
          <TextField label="Ville" isRequired autoComplete="address-level2" maxLength={100} {...field("city")} />
        </div>
      </Group>
      <Group title="Sur place">
        <TextField label="Contact" optional maxLength={200} {...field("contact_name")} />
        <TextField label="Téléphone" optional type="tel" autoComplete="tel" maxLength={30} {...field("contact_phone")} />
        <TextField
          label="Consignes d'accès"
          optional
          multiline
          maxLength={1000}
          inputClassName="min-h-24"
          description={ACCESS_INSTRUCTIONS_HELP}
          {...field("access_instructions")}
        />
      </Group>
      {readOnly ? null : (
        <div className="flex flex-col gap-3">
          <ActionNotes offline={offline} what="enregistrer" message={message} />
          <Button type="submit" size="touch" className="w-full sm:w-auto sm:self-start" isDisabled={pending || offline} isPending={pending}>
            {pending ? "Enregistrement…" : creating ? "Créer" : "Enregistrer"}
          </Button>
        </div>
      )}
    </form>
  );
}
