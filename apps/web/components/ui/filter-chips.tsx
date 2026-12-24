import { cn } from "cn";
import Link from "next/link";

// Filtres d'une liste, sous le fronton : puces rectangulaires, la sélectionnée pleine à l'encre. Sur téléphone, une
// seule rangée qui défile horizontalement (bords du conteneur compris). Pour changer de vue, préférer les onglets du
// fronton (`TabLinks`).

export type FilterChip = { key: string; label: string; href: string; current: boolean; count?: number };

export const chipClass = (current: boolean) =>
  cn(
    "inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-md border px-3.5 text-sm font-semibold whitespace-nowrap transition-colors duration-100",
    current ? "border-foreground bg-foreground text-background" : "border-input bg-background text-foreground hover:border-foreground hover:bg-muted",
  );

export function FilterChips({ label, items }: { label: string; items: FilterChip[] }) {
  return (
    <nav aria-label={label} className="-mx-4 sm:mx-0">
      <ul className="flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible sm:px-0">
        {items.map((item) => (
          <li key={item.key}>
            <Link href={item.href} aria-current={item.current ? "page" : undefined} className={chipClass(item.current)}>
              {item.label}
              {item.count !== undefined ? <span className="font-normal tabular-nums">{item.count}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
