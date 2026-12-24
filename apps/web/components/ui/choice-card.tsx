import { cn } from "cn";
import type { ReactNode } from "react";

import { toggleClass } from "@/components/ui/control";

// Choix unique illustré (équipement en panne, urgence, oui ou non…) : une ligne par choix, entièrement cliquable, bouton
// radio natif. La ligne choisie prend le fond de sélection. Le parent porte `choiceListClass` : un seul bloc cerné, des
// filets entre les choix. Aucun JavaScript propre au composant.

/** Bloc qui contient les choix. */
export const choiceListClass = "flex flex-col divide-y divide-border overflow-hidden rounded-xl border-[1.5px] border-foreground";

/** Deux choix courts, côte à côte. */
export const choicePairClass = "grid grid-cols-2 divide-x divide-border overflow-hidden rounded-xl border-[1.5px] border-foreground";

export const choiceCardClass = (checked: boolean) =>
  cn(
    "flex min-h-14 cursor-pointer items-center gap-3 px-4 py-3",
    "has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-ring",
    checked ? "bg-accent font-medium" : "hover:bg-muted",
  );

export function ChoiceCard({
  name,
  value,
  checked,
  onChange,
  disabled = false,
  children,
  className,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: (value: string) => void;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn(choiceCardClass(checked), disabled && "cursor-not-allowed text-muted-foreground hover:bg-transparent", className)}>
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={() => onChange(value)}
        className={cn(toggleClass, "outline-none")}
      />
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
}
