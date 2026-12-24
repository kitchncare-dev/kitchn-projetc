import type { ReactNode } from "react";

/**
 * Outils d'une liste : filtres (ou nombre de résultats) à gauche, recherche repliée à droite, sur une seule ligne.
 * Sous 1024 px, la recherche dépliée prend sa propre ligne sous les filtres.
 */
export function ListTools({ children, search }: { children?: ReactNode; search?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 lg:flex-nowrap lg:gap-6">
      <div className="min-w-0 flex-1 max-sm:overflow-hidden">{children}</div>
      {search ? (
        <div className="min-w-0 has-[[aria-expanded=true]]:basis-full lg:max-w-xl lg:has-[[aria-expanded=true]]:flex-1 lg:has-[[aria-expanded=true]]:basis-auto">
          {search}
        </div>
      ) : null}
    </div>
  );
}
