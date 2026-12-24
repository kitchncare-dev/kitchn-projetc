"use client";

import { cn } from "cn";
import { MapPin } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ComboBox, ListBox, ListBoxItem, Popover, type Key } from "react-aria-components";

import { FieldDescription, FieldError, Input, Label } from "@/components/ui/field";
import { ADDRESS_BFF_PATH, ADDRESS_MIN_CHARS, type AddressSuggestion } from "@/lib/address/types";

// Champ « Numéro et rue » avec suggestions d'adresses (ADR 0017). Les adresses arrivent de l'API (service de l'État)
// 300 ms après la dernière frappe, à partir de 3 caractères ; choisir une suggestion remplit aussi le code postal et
// la ville (onPick). La saisie libre reste possible : l'API vérifie l'adresse à l'enregistrement et refuse celle
// qu'elle ne trouve pas. Hors ligne, aucune suggestion : on saisit, la vérification se fait à l'envoi.

const DEBOUNCE_MS = 300;
/** Saisies déjà cherchées pendant la visite : revenir en arrière ne refait pas d'appel. */
const cache = new Map<string, AddressSuggestion[]>();

export function AddressField({
  label = "Numéro et rue",
  name,
  value,
  onChange,
  onPick,
  errorMessage,
  description = "Commencez à taper, puis choisissez votre adresse dans la liste.",
  isRequired,
  isReadOnly,
  optional,
  className,
}: {
  label?: string;
  /** Nom du champ dans un formulaire envoyé (FormData) : la saisie est envoyée telle quelle. */
  name?: string;
  value: string;
  onChange: (value: string) => void;
  onPick: (suggestion: AddressSuggestion) => void;
  errorMessage?: string;
  description?: string;
  isRequired?: boolean;
  isReadOnly?: boolean;
  /** Mention « (facultatif) » ajoutée au libellé. */
  optional?: boolean;
  className?: string;
}) {
  const [items, setItems] = useState<AddressSuggestion[]>([]);
  // Ne cherche qu'après une frappe de la personne (pas sur la valeur initiale d'une fiche ni après un choix)
  const typed = useRef(false);

  useEffect(() => {
    const q = value.trim();
    if (!typed.current || isReadOnly || q.length < ADDRESS_MIN_CHARS) return;
    const key = q.toLowerCase();
    const known = cache.get(key);
    if (known) {
      const id = window.setTimeout(() => setItems(known), 0);
      return () => window.clearTimeout(id);
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    const controller = new AbortController();
    const id = window.setTimeout(async () => {
      try {
        const response = await fetch(`${ADDRESS_BFF_PATH}?${new URLSearchParams({ q })}`, { signal: controller.signal });
        if (!response.ok) return;
        const found = ((await response.json()) as { items?: AddressSuggestion[] }).items ?? [];
        cache.set(key, found);
        setItems(found);
      } catch {
        // Recherche abandonnée ou réseau coupé : on garde la saisie libre
      }
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(id);
      controller.abort();
    };
  }, [value, isReadOnly]);

  function pick(key: Key | null) {
    const chosen = items.find((s) => s.label === key);
    if (!chosen) return;
    typed.current = false;
    setItems([]);
    onPick(chosen);
  }

  return (
    <ComboBox
      data-slot="field"
      className={cn("flex flex-col gap-2", className)}
      items={items}
      inputValue={value}
      onInputChange={(next) => {
        // La sélection d'une suggestion repasse par ici avec son libellé complet : c'est pick() qui remplit
        if (items.some((s) => s.label === next)) return;
        typed.current = true;
        if (next.trim().length < ADDRESS_MIN_CHARS) setItems([]);
        onChange(next);
      }}
      selectedKey={null}
      onSelectionChange={pick}
      name={name}
      formValue="text"
      allowsCustomValue
      // Les adresses arrivent après la frappe : la liste s'ouvre vide, puis se remplit (cachée tant qu'elle est vide)
      allowsEmptyCollection
      menuTrigger="input"
      isRequired={isRequired}
      isReadOnly={isReadOnly}
      isInvalid={Boolean(errorMessage)}
      validationBehavior="aria"
    >
      <Label>
        {label}
        {optional ? <span className="font-normal text-muted-foreground"> (facultatif)</span> : null}
      </Label>
      <Input autoComplete="address-line1" maxLength={200} />
      {description && !isReadOnly ? <FieldDescription>{description}</FieldDescription> : null}
      <FieldError>{errorMessage}</FieldError>
      <Popover
        placement="bottom start"
        offset={6}
        className={cn(
          "w-(--trigger-width) overflow-hidden rounded-xl border-[1.5px] border-foreground bg-popover shadow-float outline-none",
          items.length === 0 && "hidden",
        )}
      >
        <ListBox<AddressSuggestion> className="max-h-80 divide-y divide-border overflow-auto outline-none">
          {(s) => (
            <ListBoxItem
              id={s.label}
              textValue={s.label}
              className="flex min-h-12 cursor-default items-center gap-3 px-4 py-2 outline-none data-focused:bg-accent data-hovered:bg-accent"
            >
              <MapPin aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0">
                <span className="block truncate font-medium">{s.address_line1}</span>
                <span className="block truncate text-sm text-muted-foreground">
                  {s.postal_code} {s.city}
                </span>
              </span>
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
    </ComboBox>
  );
}
