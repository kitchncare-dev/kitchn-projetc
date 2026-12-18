"use client";

import { Monitor, Moon, Sun } from "lucide-react";

import { COLOR_SCHEMES, saveColorScheme, type ColorScheme } from "@/lib/theme/color-scheme";
import { useColorSchemeChoice } from "@/lib/theme/use-color-scheme";
import { cn } from "@/lib/utils";

// Sélecteur à onglets du thème (kitchn-design : pilules côte à côte dans un fond `bg-muted`) : clair, sombre,
// automatique (réglage de l'appareil). Appliqué tout de suite, gardé sur l'appareil.

const ICONS: Record<ColorScheme, typeof Sun> = { light: Sun, dark: Moon, system: Monitor };

export function ColorSchemeSwitch({ className }: { className?: string }) {
  const choice = useColorSchemeChoice();
  return (
    <div role="group" aria-label="Thème" className={cn("flex rounded-full bg-muted p-1", className)}>
      {COLOR_SCHEMES.map(({ value, label }) => {
        const Icon = ICONS[value];
        const checked = choice === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={checked}
            onClick={() => saveColorScheme(value)}
            className={cn(
              "flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              checked ? "bg-background text-foreground " : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon aria-hidden="true" className="size-4" />
            {label}
          </button>
        );
      })}
    </div>
  );
}
