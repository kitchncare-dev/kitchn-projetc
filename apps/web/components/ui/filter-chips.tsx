import Link from "next/link";
import { cn } from "cn";

// Puces de filtre, qui s'ajoutent à une vue (les vues elles-mêmes sont des onglets, `TabLinks`) : angles des boutons,
// fond gris, la sélectionnée en encre. Sur téléphone, une seule
// rangée qui défile horizontalement (bords du conteneur compris) plutôt que quatre lignes de puces.

export type FilterChip = { key: string; label: string; href: string; current: boolean; count?: number };

export const chipClass = (current: boolean) =>
  cn(
    "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-medium whitespace-nowrap outline-none transition-[background-color,color,transform] duration-200",
    "focus-visible:ring-3 focus-visible:ring-ring/50 motion-safe:active:scale-97",
    current ? "bg-foreground text-background" : "bg-secondary text-secondary-foreground hover:bg-muted-foreground/15",
  );

export function FilterChips({ label, items }: { label: string; items: FilterChip[] }) {
  return (
    <nav aria-label={label} className="-mx-4 sm:mx-0">
      <ul className="flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible sm:px-0">
        {items.map((item) => (
          <li key={item.key}>
            <Link href={item.href} aria-current={item.current ? "page" : undefined} className={chipClass(item.current)}>
              {item.label}
              {item.count !== undefined ? <span className="tabular-nums opacity-70">{item.count}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
