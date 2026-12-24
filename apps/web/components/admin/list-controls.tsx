import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { SearchField } from "@/components/ui/search-field";

// Outils des listes de l'administration : filtres et recherche sur une ligne, pagination. Tout passe par l'adresse.

/** Filtres à gauche, recherche à droite ; dépliée sur téléphone, la recherche prend sa propre ligne. */
export function ListTools({ children, search }: { children?: ReactNode; search?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 lg:flex-nowrap lg:gap-6">
      <div className="min-w-0 flex-1 max-sm:overflow-hidden">{children}</div>
      {search}
    </div>
  );
}

/** Recherche repliée derrière sa loupe ; « Rechercher » n'apparaît qu'avec la barre. */
export function ListSearch({
  action,
  label = "Rechercher",
  placeholder,
  value,
  hidden = {},
}: {
  action: string;
  label?: string;
  placeholder: string;
  value: string;
  /** Filtres en cours, à garder dans l'adresse. */
  hidden?: Record<string, string | null | undefined>;
}) {
  return (
    <form action={action} className="group/form flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center has-[[aria-expanded=true]]:basis-full lg:max-w-xl lg:has-[[aria-expanded=true]]:flex-1 lg:has-[[aria-expanded=true]]:basis-auto">
      {Object.entries(hidden).map(([name, current]) => (current ? <input key={name} type="hidden" name={name} value={current} /> : null))}
      <SearchField label={label} name="q" defaultValue={value} maxLength={100} placeholder={placeholder} className="sm:flex-1" />
      <Button type="submit" variant="secondary" size="touch" className="hidden group-has-[[aria-expanded=true]]/form:inline-flex">
        Rechercher
      </Button>
    </form>
  );
}

export function Pager({
  page,
  pages,
  href,
  previous = "Précédente",
  next = "Suivante",
}: {
  page: number;
  pages: number;
  href: (page: number) => string;
  previous?: string;
  next?: string;
}) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-2">
      {page > 1 ? (
        <Link href={href(page - 1)} className={buttonVariants({ variant: "outline" })}>
          {previous}
        </Link>
      ) : (
        <span />
      )}
      <span className="text-sm text-muted-foreground tabular-nums">
        Page {page} sur {pages}
      </span>
      {page < pages ? (
        <Link href={href(page + 1)} className={buttonVariants({ variant: "outline" })}>
          {next}
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
