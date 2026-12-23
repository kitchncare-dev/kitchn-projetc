import Link from "next/link";

import { buttonVariants } from "@/components/ui/button-variants";
import { SPARE_PARTS_PAGE_SIZE, searchSpareParts } from "@/lib/spare-parts/server";

import { LiveSearch } from "./live-search";
import { SparePartCards, SparePartCardsSkeleton } from "./spare-part-cards";
import { SparePartResults } from "./spare-part-results";
import { RetryButton } from "./retry-button";

// Recherche de pièces détachées (F31), commune aux espaces technicien et restaurateur, au fil de la frappe :
// `?q=` (nom, marque, référence), `?tri=proche` (les plus proches d'abord), `?page=`. Par défaut, les plus récentes.

export type SparePartQuery = { q: string; nearest: boolean; page: number };

/** Lit les paramètres d'URL (valeurs bornées : l'API revérifie). */
export function readSparePartQuery(params: Record<string, string | string[] | undefined>): SparePartQuery {
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const page = Number.parseInt(one(params.page), 10);
  return {
    q: one(params.q).trim().slice(0, 100),
    nearest: one(params.tri) === "proche",
    page: Number.isInteger(page) && page > 0 ? Math.min(page, 500) : 1,
  };
}

/** Paramètres d'URL de la recherche (`?q=…`), vides sans filtre ni page. */
export function sparePartQuerySuffix(query: SparePartQuery, page = query.page) {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.nearest) params.set("tri", "proche");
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
  fromEstablishment,
  cards = false,
}: {
  base: string;
  accessToken: string;
  query: SparePartQuery;
  /** Restaurateur : établissement courant, d'où les distances sont mesurées. */
  fromEstablishment?: { id: string; name: string };
  /** Vignettes avec photo, menant à la fiche `${base}/{id}` (espace technicien) ; sinon lignes à filets. */
  cards?: boolean;
}) {
  const result = await searchSpareParts(accessToken, {
    q: query.q || undefined,
    nearest: query.nearest,
    fromEstablishmentId: fromEstablishment?.id,
    page: query.page,
  });
  const pages = result ? Math.max(1, Math.ceil(result.total / SPARE_PARTS_PAGE_SIZE)) : 1;
  const from = result?.distance_from ?? null;
  const place =
    from === "ESTABLISHMENT" ? fromEstablishment?.name : from === "DEPOT" ? "votre dépôt" : "votre zone d'intervention";

  return (
    // API muette : le filtre garde son état, sinon il disparaîtrait avec les résultats
    <LiveSearch
      q={query.q}
      label="Pièce recherchée"
      nearest={{ active: query.nearest, available: from !== null || query.nearest }}
    >
      {!result ? (
        <div role="alert" className="flex flex-col gap-3">
          <p>Les pièces ne peuvent pas être chargées pour le moment.</p>
          <RetryButton />
        </div>
      ) : result.items.length === 0 ? (
        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground">
            {query.q
              ? `Aucune pièce ne correspond à « ${query.q} ». Essayez un mot plus court, ou la référence seule.`
              : "Aucune pièce proposée pour l'instant. Les services techniques des CHR y mettent les pièces de leur stock."}
          </p>
          {query.q ? (
            <Link href={base} className={buttonVariants({ variant: "ghost", className: "self-start" })}>
              Voir toutes les pièces
            </Link>
          ) : null}
        </div>
      ) : (
        <>
          <p role="status" className="text-sm text-muted-foreground tabular-nums">
            {result.total} pièce{result.total > 1 ? "s" : ""}
            {from ? ` · distances depuis ${place}` : ""}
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
    </LiveSearch>
  );
}

export function SparePartSearchSkeleton({ cards = false }: { cards?: boolean }) {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <div className="h-12 animate-pulse rounded-full bg-muted" />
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
