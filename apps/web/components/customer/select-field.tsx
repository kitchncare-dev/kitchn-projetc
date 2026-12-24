"use client";

import { useId } from "react";
import { ChevronDown } from "lucide-react";

import { controlClass } from "@/components/ui/control";

// Liste déroulante native (meilleure sur téléphone), au style des champs du thème, avec libellé et erreur.

// Même apparence que les autres champs ; flèche dessinée par-dessus (`SelectChevron`), la native est masquée.
export const selectClass = `${controlClass} cursor-pointer appearance-none pr-11`;

/** Flèche d'une liste déroulante : à placer dans un parent `relative` avec le `select`. */
export function SelectChevron() {
  return (
    <ChevronDown
      aria-hidden="true"
      className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-muted-foreground"
    />
  );
}

export function SelectField({
  label,
  name,
  value,
  onChange,
  options,
  placeholder,
  error,
  disabled,
}: {
  label: string;
  /** Nom du champ, pour un formulaire envoyé par action serveur. */
  name?: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  error?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          name={name}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={selectClass}
        >
          {placeholder ? <option value="">{placeholder}</option> : null}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <SelectChevron />
      </div>
      {error ? (
        <p id={`${id}-error`} className="text-sm font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
