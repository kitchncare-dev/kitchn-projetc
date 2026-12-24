"use client";

import { cn } from "cn";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { adminTrail, type Crumb } from "@/lib/admin/sections";

// Barre de navigation de l'administration, collée en haut de chaque page (sauf le menu) : retour à la page parente,
// et chemin depuis le menu. Le retour vise la page parente et non l'historique : il marche aussi quand la page est
// ouverte par un lien direct. Une liste retrouve ses filtres et sa page. Sur ordinateur, le panneau latéral (`AdminRail`)
// remplace la barre sur une page de rubrique ; elle reste sur les pages rangées dessous (fiche, marques…).

const MENU: Crumb = { label: "Menu", href: "/admin" };
const FOCUS = "focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";

export function AdminNav({ sections }: { sections: Crumb[] }) {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  // Dernière recherche de chaque page visitée (filtres, numéro de page)
  const [searches, setSearches] = useState<Record<string, string>>({});
  if ((searches[pathname] ?? "") !== query) setSearches({ ...searches, [pathname]: query });

  if (pathname === MENU.href) return null;

  const trail = adminTrail(pathname, sections);
  const parents = [MENU, ...trail.slice(0, -1)];
  const current = trail.at(-1);
  const hrefOf = ({ href }: Crumb) => (searches[href] ? `${href}?${searches[href]}` : href);
  const parent = parents[parents.length - 1];

  return (
    <nav aria-label="Navigation de l'administration" className={cn("sticky top-0 z-10 border-b border-border bg-background", trail.length === 1 && "lg:hidden")}>
      <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-2 sm:px-6 lg:px-8">
        <Link
          href={hrefOf(parent)}
          aria-label={`Retour : ${parent.label}`}
          title={`Retour : ${parent.label}`}
          className={`inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-muted hover:bg-accent ${FOCUS}`}
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
        </Link>
        <ol className="flex min-w-0 items-center gap-1 text-sm">
          {parents.map((crumb) => (
            <li key={crumb.href} className={cn("flex shrink-0 items-center gap-1", crumb.href === MENU.href && "lg:hidden")}>
              <Link
                href={hrefOf(crumb)}
                className={`inline-flex min-h-11 items-center rounded-xl px-2 font-medium underline-offset-4 hover:underline ${FOCUS}`}
              >
                {crumb.label}
              </Link>
              {current ? <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" /> : null}
            </li>
          ))}
          {current ? (
            <li aria-current="page" className="min-w-0 truncate px-2 text-muted-foreground">
              {current.label}
            </li>
          ) : null}
        </ol>
      </div>
    </nav>
  );
}
