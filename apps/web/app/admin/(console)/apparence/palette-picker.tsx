"use client";

import { useSyncExternalStore } from "react";

import { ChoiceCard } from "@/components/ui/choice-card";
import { DEFAULT_PALETTE, PALETTE_COOKIE, PALETTES, isPaletteId, type PaletteId } from "@/lib/theme/palettes";

// Choix de la palette pour ce navigateur : appliqué tout de suite (attribut de <html>) et gardé un an (cookie).

const ONE_YEAR = 60 * 60 * 24 * 365;

// La palette en cours est l'attribut de <html> : on l'observe plutôt que de la recopier dans un état.
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-palette"] });
  return () => observer.disconnect();
}

function readPalette(): PaletteId {
  const value = document.documentElement.getAttribute("data-palette");
  return isPaletteId(value) ? value : DEFAULT_PALETTE;
}

export function PalettePicker() {
  const current = useSyncExternalStore(subscribe, readPalette, () => DEFAULT_PALETTE);

  function choose(value: string) {
    if (!isPaletteId(value)) return;
    if (value === DEFAULT_PALETTE) {
      document.documentElement.removeAttribute("data-palette");
      document.cookie = `${PALETTE_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
    } else {
      document.documentElement.setAttribute("data-palette", value);
      document.cookie = `${PALETTE_COOKIE}=${value}; Path=/; Max-Age=${ONE_YEAR}; SameSite=Lax`;
    }
  }

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="sr-only">Palette</legend>
      {PALETTES.map((palette) => (
        <ChoiceCard key={palette.id} name="palette" value={palette.id} checked={current === palette.id} onChange={choose}>
          <span className="flex items-center gap-4">
            <span aria-hidden="true" className="flex shrink-0 overflow-hidden rounded-full border border-border">
              {palette.swatches.map((color, index) => (
                <span key={index} className="size-6" style={{ backgroundColor: color }} />
              ))}
            </span>
            <span className="min-w-0">
              <span className="block font-medium">{palette.name}</span>
              <span className="block text-sm text-muted-foreground">{palette.description}</span>
            </span>
          </span>
        </ChoiceCard>
      ))}
    </fieldset>
  );
}
