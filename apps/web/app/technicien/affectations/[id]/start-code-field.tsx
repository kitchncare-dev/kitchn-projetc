"use client";

import { TextField } from "@/components/ui/field";
import { START_CODE_LENGTH } from "@/lib/technician/offers";

// Code de démarrage à 4 chiffres donné par le client (F14, F16) : saisie seule, l'API le vérifie.

export const START_CODE_PATTERN = new RegExp(`^\\d{${START_CODE_LENGTH}}$`);
export const START_CODE_HINT = `Saisissez les ${START_CODE_LENGTH} chiffres donnés par le client.`;

/** Valeur saisie sans espaces. */
export const cleanStartCode = (value: string) => value.replace(/\s/g, "");

export function StartCodeField({
  label,
  description,
  value,
  onChange,
  errorMessage,
}: {
  label: string;
  description: string;
  value: string;
  onChange: (value: string) => void;
  errorMessage?: string;
}) {
  return (
    <TextField
      label={label}
      description={description}
      value={value}
      onChange={onChange}
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={START_CODE_LENGTH + 1}
      inputClassName="h-15 max-w-44 border-[1.5px] border-foreground text-center font-heading text-3xl font-extrabold tracking-[0.3em]"
      errorMessage={errorMessage}
    />
  );
}
