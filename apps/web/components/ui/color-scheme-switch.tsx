"use client";

import { MoonStar, Sun } from "lucide-react";

import { COLOR_SCHEMES, saveColorScheme, type ColorScheme } from "@/lib/theme/color-scheme";
import { useColorSchemeChoice } from "@/lib/theme/use-color-scheme";
import { cn } from "@/lib/utils";

import { segmentClass, segmentedClass } from "./segmented";

// Sélecteur du thème (components/ui/segmented.ts) : soleil, lune étoilée,
// « Auto » (réglage de l'appareil, par défaut) ; les libellés complets sont lus par les lecteurs d'écran. Appliqué tout de suite, gardé sur l'appareil.

const ICONS: Record<ColorScheme, typeof Sun | null> = { light: Sun, dark: MoonStar, system: null };

export function ColorSchemeSwitch({ className }: { className?: string }) {
  const choice = useColorSchemeChoice();
  return (
    <div role="group" aria-label="Thème" className={cn(segmentedClass, className)}>
      {COLOR_SCHEMES.map(({ value, label }) => {
        const Icon = ICONS[value];
        const checked = choice === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={checked}
            // « Auto » est écrit : son nom reste le texte visible
            aria-label={Icon ? label : undefined}
            title={label}
            onClick={() => saveColorScheme(value)}
            className={segmentClass(checked)}
          >
            {Icon ? <Icon aria-hidden="true" className="size-5" /> : <span>Auto</span>}
          </button>
        );
      })}
    </div>
  );
}
