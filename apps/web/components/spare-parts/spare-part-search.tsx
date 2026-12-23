import Link from "next/link";

import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { TextField } from "@/components/ui/field";
import { SPARE_PARTS_PAGE_SIZE, searchSpareParts } from "@/lib/spare-parts/server";

import { SparePartCards, SparePartCardsSkeleton } from "./spare-part-cards";
import { SparePartResults } from "./spare-part-results";
import { RetryButton } from "./retry-button";

// Recherche de pièces détachées (F31), commune aux espaces technicien et restaurateur. Formulaire en GET :
// `?q=` (nom, marque, référence), `?departement=`, `?page=`. Les plus proches d'abord pour un technicien.

export type SparePartQuery = { q: string; department: string; page: number };

/** Lit les paramètres d'URL (valeurs bornées : l'API revérifie). */
export function readSparePartQuery(params: Record<string, string | string[] | undefined>): SparePartQuery {
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const department = one(params.departement).trim().toUpperCase();
  const page = Number.parseInt(one(params.page), 10);
  return {
    q: one(params.q).trim().slice(0, 100),
    department: /^(\d{2}|2A|2B|\d{3})$/.test(department) ? department : "",
    page: Number.isInteger(page) && page > 0 ? Math.min(page, 500) : 1,
  };
}

/** Paramètres d'URL de la recherche (`?q=…`), vides sans filtre ni page. */
export function sparePartQuerySuffix(query: SparePartQuery, page = query.page) {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.department) params.set("departement", query.department);
  if (page > 1) params.set("page", String(page));
  const search = params.toString();
  return search ? `?${search}` : "";
}

function href(base: string, query: SparePartQuery, page: number) {
  return `${base}${sparePartQuerySuffix(query, page)}`;
}

export async function SparePartSearch({
  base,
  accessToken,
  query,
  cards = false,
}: {
  base: string;
  accessToken: string;
  query: SparePartQuery;
  /** Vignettes avec photo, menant à la fiche `${base}/{id}` (espace technicien) ; sinon lignes à filets. */
  cards?: boolean;
}) {
  const result = await searchSpareParts(accessToken, {
    q: query.q || undefined,
    department: query.department || undefined,
    page: query.page,
  });
  const pages = result ? Math.max(1, Math.ceil(result.total / SPARE_PARTS_PAGE_SIZE)) : 1;
  const filtered = Boolean(query.q || query.department);

  return (
    <div className="flex flex-col gap-6">
      {/* Champ toujours déplié (pas la loupe repliée) : chercher est la raison d'être de la page. */}
      <form action={base} role="search" className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <TextField
          label="Pièce recherchée"
          type="search"
          name="q"
          defaultValue={query.q}
          maxLength={100}
          placeholder="Nom, marque ou référence"
          className="sm:flex-1"
        />
        <div className="flex items-end gap-3">
          <TextField
            label="Département"
            optional
            name="departement"
            defaultValue={query.department}
            maxLength={3}
            placeholder="78"
            className="w-48"
          />
          <Button type="submit" variant="outline" size="touch" className="flex-1 sm:flex-none">
            Rechercher
          </Button>
        </div>
      </form>

      {!result ? (
        <div role="alert" className="flex flex-col gap-3">
          <p>Les pièces ne peuvent pas être chargées pour le moment.</p>
          <RetryButton />
        </div>
      ) : result.items.length === 0 ? (
        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground">
            {filtered
              ? "Aucune pièce ne correspond. Essayez sans le département, ou avec la référence seule."
              : "Aucune pièce proposée pour l'instant. Les services techniques des CHR y mettent les pièces de leur stock."}
          </p>
          {filtered ? (
            <Link href={base} className={buttonVariants({ variant: "ghost", className: "self-start" })}>
              Voir toutes les pièces
            </Link>
          ) : null}
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground tabular-nums">
            {result.total} pièce{result.total > 1 ? "s" : ""}
          </p>
          {cards ? (
            <SparePartCards items={result.items} base={base} suffix={sparePartQuerySuffix(query)} />
          ) : (
            <SparePartResults items={result.items} />
          )}
        </>
      )}

      {result && pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-between gap-2">
          {query.page > 1 ? (
            <Link href={href(base, query, query.page - 1)} className={buttonVariants({ variant: "outline", size: "touch" })}>
              Précédente
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-muted-foreground tabular-nums">
            Page {query.page} sur {pages}
          </span>
          {query.page < pages ? (
            <Link href={href(base, query, query.page + 1)} className={buttonVariants({ variant: "outline", size: "touch" })}>
              Suivante
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}

export function SparePartSearchSkeleton({ cards = false }: { cards?: boolean }) {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <div className="h-12 animate-pulse rounded-md bg-muted" />
      {cards ? (
        <SparePartCardsSkeleton />
      ) : (
        <>
          <div className="h-24 animate-pulse rounded-md bg-muted" />
          <div className="h-24 animate-pulse rounded-md bg-muted" />
        </>
      )}
    </div>
  );
}
