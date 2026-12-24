import Link from "next/link";

import { buttonVariants } from "@/components/ui/button-variants";
import { FilterChips } from "@/components/ui/filter-chips";

// Filtres secondaires (puces) et pagination des listes de l'administration (A10, A12) : tout passe par l'adresse.

export function FilterLinks({ label, options }: { label: string; options: { label: string; href: string; current: boolean }[] }) {
  return <FilterChips label={label} items={options.map((option) => ({ ...option, key: option.href }))} />;
}

export function Pager({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-2">
      {page > 1 ? (
        <Link href={href(page - 1)} className={buttonVariants({ variant: "outline", size: "touch" })}>
          Précédente
        </Link>
      ) : (
        <span />
      )}
      <span className="text-sm text-muted-foreground">
        Page {page} sur {pages}
      </span>
      {page < pages ? (
        <Link href={href(page + 1)} className={buttonVariants({ variant: "outline", size: "touch" })}>
          Suivante
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
