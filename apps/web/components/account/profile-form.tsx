"use client";

import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { updateProfile } from "@/lib/account/account-actions";
import type { ProfileInput } from "@/lib/account/account";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { formatPhone } from "@/lib/phone";

// Profil (P12) : prénom, nom, téléphone. Confirmé en ligne.

export function ProfileForm({ initial }: { initial: ProfileInput }) {
  const { run, pending, offline, message, fields, busy } = useOnlineAction();
  const [values, setValues] = useState({ ...initial, phone: formatPhone(initial.phone) });
  const field = (key: keyof ProfileInput) => ({
    value: values[key],
    errorMessage: fields[key],
    onChange: (value: string) => setValues((current) => ({ ...current, [key]: value })),
  });
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => updateProfile(values), "Profil enregistré");
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Prénom" isRequired autoComplete="given-name" maxLength={100} {...field("first_name")} />
        <TextField label="Nom" isRequired autoComplete="family-name" maxLength={100} {...field("last_name")} />
      </div>
      <TextField
        label="Téléphone"
        optional
        type="tel"
        autoComplete="tel"
        maxLength={30}
        {...field("phone")}
        onBlur={() => setValues((current) => ({ ...current, phone: formatPhone(current.phone) }))}
      />
      <ActionNotes offline={offline} what="enregistrer" message={message} />
      <Button type="submit" size="touch" className="w-full sm:w-auto sm:self-start" isDisabled={busy} isPending={pending}>
        {pending ? "Enregistrement…" : "Enregistrer"}
      </Button>
    </form>
  );
}
