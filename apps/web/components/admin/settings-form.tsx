"use client";

import { useState, type ReactNode } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { FormSection } from "@/components/ui/form-section";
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
        <FormSection key={group.title} split title={group.title} description={group.help}>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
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
        </FormSection>
      ))}
      <VersionActions
        notice={notice}
        changed={changed}
        busy={busy}
        pending={pending}
        notes={<ActionNotes offline={offline} what="enregistrer" message={message} />}
        onReset={() => {
          setValues(initial);
          setLocal({});
        }}
      />
    </form>
  );
}

/** Bas d'un formulaire de paramètres : à quoi s'applique la nouvelle version, puis enregistrer. */
export function VersionActions({
  notice,
  changed,
  busy,
  pending,
  notes,
  label = "Enregistrer une nouvelle version",
  onReset,
}: {
  notice: ReactNode;
  changed: boolean;
  busy: boolean;
  pending: boolean;
  notes: ReactNode;
  label?: string;
  onReset: () => void;
}) {
  return (
    <div className="flex flex-col gap-4 lg:border-t lg:border-border lg:pt-8 lg:pl-82">
      <p className="max-w-prose text-sm text-muted-foreground">{notice}</p>
      {notes}
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button type="submit" size="touch" isDisabled={busy || !changed} isPending={pending}>
          {pending ? "Enregistrement…" : label}
        </Button>
        {changed ? (
          <Button variant="ghost" size="touch" isDisabled={pending} onPress={onReset}>
            Annuler les changements
          </Button>
        ) : null}
      </div>
    </div>
  );
}
