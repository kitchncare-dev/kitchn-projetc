"use client";

import { cn } from "cn";
import { Search, X } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import {
  Button as ButtonPrimitive,
  Input as InputPrimitive,
  Label as LabelPrimitive,
  SearchField as SearchFieldPrimitive,
  Text,
  type SearchFieldProps,
} from "react-aria-components";

import { controlClass } from "@/components/ui/control";

// Recherche repliée (demande du propriétaire, 2026-12-21) : une loupe carrée, au fond inox ; un clic déplie la barre
// et place le curseur dedans. La barre se replie quand elle perd le focus en restant vide, ou par Échap sur une
// barre vide (Échap efface d'abord le texte). Une recherche déjà remplie (paramètre d'URL, filtre en cours) reste
// dépliée. Le champ reste dans le formulaire même replié : sa valeur (vide) est toujours envoyée.

export function SearchField({
  label,
  placeholder,
  description,
  showLabel = false,
  alwaysOpen = false,
  className,
  value,
  defaultValue,
  onChange,
  ...props
}: Omit<SearchFieldProps, "className" | "children"> & {
  label: string;
  placeholder?: string;
  description?: string;
  showLabel?: boolean;
  /** Barre toujours dépliée : chercher est la raison d'être de la page. */
  alwaysOpen?: boolean;
  className?: string;
}) {
  const [text, setText] = useState(value ?? defaultValue ?? "");
  const [unfolded, setUnfolded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const current = value ?? text;
  // Une recherche remplie (y compris une valeur imposée de l'extérieur) reste toujours dépliée
  const open = alwaysOpen || unfolded || current !== "";

  const collapse = (refocus: boolean) => {
    setUnfolded(false);
    if (refocus) requestAnimationFrame(() => toggleRef.current?.focus());
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape" && current === "" && !alwaysOpen) collapse(true);
  };

  return (
    <SearchFieldPrimitive
      className={cn("group/search flex flex-col gap-2", className)}
      value={value}
      defaultValue={defaultValue}
      onChange={(next) => {
        setText(next);
        onChange?.(next);
      }}
      {...props}
    >
      <LabelPrimitive className={showLabel ? "text-sm font-medium" : "sr-only"}>{label}</LabelPrimitive>
      <div className="flex items-center">
        <button
          ref={toggleRef}
          type="button"
          aria-label={label}
          aria-expanded={open}
          hidden={open}
          onClick={() => {
            setUnfolded(true);
            requestAnimationFrame(() => inputRef.current?.focus());
          }}
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md bg-secondary text-foreground transition-colors duration-100 hover:bg-accent"
        >
          <Search aria-hidden="true" className="size-5" />
        </button>
        <div
          hidden={!open}
          className="relative w-full motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-left-2 motion-safe:duration-200"
        >
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within/search:text-foreground"
          />
          <InputPrimitive
            ref={inputRef}
            enterKeyHint="search"
            placeholder={placeholder ?? label}
            onKeyDown={onKeyDown}
            // Ouverte au focus : effacer le texte ne la replie pas sous le curseur
            onFocus={() => setUnfolded(true)}
            onBlur={() => {
              if (current === "") collapse(false);
            }}
            className={cn(controlClass, "pr-12 pl-12", "[&::-webkit-search-cancel-button]:hidden")}
          />
          <ButtonPrimitive
            aria-label="Effacer la recherche"
            className="absolute top-1/2 right-1 flex size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:text-foreground group-data-empty/search:pointer-events-none group-data-empty/search:opacity-0"
          >
            <X aria-hidden="true" className="size-4" />
          </ButtonPrimitive>
        </div>
      </div>
      {description ? (
        <Text slot="description" className="text-sm text-muted-foreground">
          {description}
        </Text>
      ) : null}
    </SearchFieldPrimitive>
  );
}
