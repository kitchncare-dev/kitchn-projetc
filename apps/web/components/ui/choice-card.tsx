import { cn } from "cn";
import type { ReactNode } from "react";

// Choix unique présenté en cartes sélectionnables (équipement en panne, urgence, oui / non…) : bouton radio natif,
// toute la carte cliquable. Carte choisie : fond teinté et filet double de la couleur d'action, pour se voir aussi avec
// la palette Encre, où le filet seul se confondait avec une bordure ordinaire. Aucun JavaScript propre au composant.

export const choiceCardClass = (checked: boolean) =>
  cn(
    "flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 transition-[border-color,background-color,transform] duration-200",
    "has-focus-visible:ring-3 has-focus-visible:ring-ring/50 motion-safe:active:scale-99",
    checked ? "border-primary bg-accent font-medium ring-1 ring-primary ring-inset" : "border-border bg-card hover:border-input",
  );

export function ChoiceCard({
  name,
  value,
  checked,
  onChange,
  children,
  className,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: (value: string) => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn(choiceCardClass(checked), className)}>
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={() => onChange(value)}
        className="size-5 shrink-0 accent-primary outline-none"
      />
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
}
