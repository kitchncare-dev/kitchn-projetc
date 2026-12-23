import Link from "next/link";
import { cn } from "cn";

// Deux parties de « Pièces » pour le service technique d'un CHR (demande du propriétaire, 2026-12-23) : trouver une pièce,
// ou gérer les siennes. Les autres techniciens ne proposent pas de pièces : ils n'ont que la recherche.

const TABS = [
  { key: "find", href: "/technicien/pieces", label: "Trouver une pièce" },
  { key: "manage", href: "/technicien/pieces/gerer", label: "Gérer mes pièces" },
] as const;

export function PartsTabs({ current }: { current: (typeof TABS)[number]["key"] }) {
  return (
    <nav aria-label="Pièces détachées" className="w-full sm:max-w-md">
      <ul className="flex rounded-full bg-muted p-1">
        {TABS.map((tab) => (
          <li key={tab.key} className="flex-1">
            <Link
              href={tab.href}
              aria-current={tab.key === current ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center justify-center rounded-full px-3 text-center text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                tab.key === current ? "bg-background text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
