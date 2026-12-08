"use client";

import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import type { SettingGroup } from "@/lib/admin/settings";
import type { ActionFailure } from "@/lib/offline/outbox";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// Formulaire d'une nouvelle version de paramètres entiers (A41, A42). Une saisie qui n'est pas un entier est
// signalée sur le champ ; les bornes et la cohérence sont vérifiées par l'API (erreur sur le champ ou sous le bouton).

export function SettingsForm({
  groups,
  current,
  save,
  notice,
}: {
  groups: SettingGroup[];
  current: Record<string, unknown>;
  save: (input: Record<string, number>) => Promise<{ ok: true } | ActionFailure>;
  /** Phrase rappelée avant d'enregistrer : à quoi s'applique la nouvelle version. */
  notice: string;
}) {
  const { run, clear, pending, offline, message, fields, busy } = useOnlineAction();
  const keys = groups.flatMap((group) => group.fields.map((field) => field.key));
  const initial = Object.fromEntries(keys.map((key) => [key, String(current[key])]));
  const [values, setValues] = useState(initial);
  const [local, setLocal] = useState<Record<string, string | undefined>>({});
  const changed = keys.some((key) => values[key] !== initial[key]);

  const submit = () => {
    const payload: Record<string, number> = {};
    const errors: Record<string, string> = {};
    for (const key of keys) {
      const value = values[key].trim();
      if (/^\d+$/.test(value)) payload[key] = Number(value);
      else errors[key] = "Saisissez un nombre entier.";
    }
    setLocal(errors);
    if (Object.keys(errors).length > 0) clear();
    else run(() => save(payload), "Nouvelle version enregistrée");
  };

  return (
    <form
      className="flex flex-col gap-8"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {groups.map((group) => (
        <fieldset key={group.title} className="flex flex-col gap-4">
          <legend className="text-lg font-semibold">{group.title}</legend>
          {group.help ? <p className="text-sm text-muted-foreground">{group.help}</p> : null}
          <div className="grid gap-4 sm:grid-cols-3">
            {group.fields.map((field) => (
              <TextField
                key={field.key}
                label={`${field.label} (${field.unit})`}
                isRequired
                inputMode="numeric"
                value={values[field.key]}
                onChange={(value) => {
                  setValues((previous) => ({ ...previous, [field.key]: value }));
                  setLocal((previous) => ({ ...previous, [field.key]: undefined }));
                }}
                errorMessage={local[field.key] ?? fields[field.key]}
              />
            ))}
          </div>
        </fieldset>
      ))}
      <p className="text-sm text-muted-foreground">{notice}</p>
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
