"use client";

import { MoonStar, Sun } from "lucide-react";

import { COLOR_SCHEMES, saveColorScheme, type ColorScheme } from "@/lib/theme/color-scheme";
import { useColorSchemeChoice } from "@/lib/theme/use-color-scheme";
import { cn } from "@/lib/utils";

// Sélecteur à onglets du thème (kitchn-design : pilules côte à côte dans un fond `bg-muted`) : soleil, lune étoilée,
// « Auto » (réglage de l'appareil, par défaut) ; les libellés complets sont lus par les lecteurs d'écran. Appliqué tout de suite, gardé sur l'appareil.

const ICONS: Record<ColorScheme, typeof Sun | null> = { light: Sun, dark: MoonStar, system: null };

export function ColorSchemeSwitch({ className }: { className?: string }) {
  const choice = useColorSchemeChoice();
  return (
    <div role="group" aria-label="Thème" className={cn("flex rounded-xl bg-muted p-1", className)}>
      {COLOR_SCHEMES.map(({ value, label }) => {
        const Icon = ICONS[value];
        const checked = choice === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={checked}
            aria-label={label}
            title={label}
            onClick={() => saveColorScheme(value)}
            className={cn(
              "flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              checked ? "bg-background text-foreground dark:bg-input/40" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {Icon ? <Icon aria-hidden="true" className="size-5" /> : <span aria-hidden="true">Auto</span>}
          </button>
        );
      })}
    </div>
  );
}
