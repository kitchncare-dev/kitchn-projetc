"use client";

import { cn } from "cn";
import { Search, X } from "lucide-react";
import {
  Button as ButtonPrimitive,
  Input as InputPrimitive,
  Label as LabelPrimitive,
  SearchField as SearchFieldPrimitive,
  Text,
  type SearchFieldProps,
} from "react-aria-components";

// Barre de recherche en pilule : loupe à gauche, bouton d'effacement rond à droite (Échap efface aussi).
// Le libellé reste lu par les lecteurs d'écran ; il n'est affiché que si `showLabel`.

export function SearchField({
  label,
  placeholder,
  description,
  showLabel = false,
  className,
  ...props
}: Omit<SearchFieldProps, "className" | "children"> & {
  label: string;
  placeholder?: string;
  description?: string;
  showLabel?: boolean;
  className?: string;
}) {
  return (
    <SearchFieldPrimitive className={cn("group/search flex flex-col gap-2", className)} {...props}>
      <LabelPrimitive className={showLabel ? "text-sm font-medium" : "sr-only"}>{label}</LabelPrimitive>
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within/search:text-foreground"
        />
        <InputPrimitive
          placeholder={placeholder ?? label}
          className={cn(
            "block h-12 w-full min-w-0 rounded-full border border-input bg-card pr-12 pl-12 text-base text-foreground outline-none transition-[border-color,box-shadow] duration-200",
            "placeholder:text-muted-foreground data-hovered:border-foreground/60",
            "data-focused:border-ring data-focused:ring-4 data-focused:ring-ring/20",
            "[&::-webkit-search-cancel-button]:hidden",
          )}
        />
        <ButtonPrimitive
          aria-label="Effacer la recherche"
          className="absolute top-1/2 right-0.5 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground outline-none transition-[background-color,color,opacity] hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 group-data-empty/search:pointer-events-none group-data-empty/search:opacity-0"
        >
          <X aria-hidden="true" className="size-4" />
        </ButtonPrimitive>
      </div>
      {description ? (
        <Text slot="description" className="text-sm text-muted-foreground">
          {description}
        </Text>
      ) : null}
    </SearchFieldPrimitive>
  );
}
