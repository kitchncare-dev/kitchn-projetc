import Link from "next/link";
import type { ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { Fronton, PageBody, RowsSkeleton } from "@/components/ui/fronton";
import { SPARE_PARTS_PAGE_SIZE, searchSpareParts } from "@/lib/spare-parts/server";

import { LiveSearch } from "./live-search";
import { SparePartCards, SparePartCardsSkeleton } from "./spare-part-cards";
import { SparePartResults } from "./spare-part-results";
import { RetryButton } from "./retry-button";

// Recherche de pièces détachées (F31), commune aux espaces technicien et restaurateur, au fil de la frappe :
// `?q=` (nom, marque, référence), `?tri=proche` (les plus proches d'abord), `?page=`. Par défaut, les plus récentes.

const TITLE = "Pièces détachées";
const META = "Proposées par les services techniques des CHR. On appelle, on vient chercher.";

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
  tabs,
}: {
  base: string;
  accessToken: string;
  query: SparePartQuery;
  /** Restaurateur : établissement courant, d'où les distances sont mesurées. */
  fromEstablishment?: { id: string; name: string };
  /** Vignettes avec photo, menant à la fiche `${base}/{id}` (espace technicien) ; sinon lignes à filets. */
  cards?: boolean;
  /** Onglets du fronton (service technique d'un CHR). */
  tabs?: ReactNode;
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
    from === "ESTABLISHMENT" ? fromEstablishment?.name : from === "DEPOT" ? "votre dépôt" : "votre zone d’intervention";

  return (
    // API muette : le filtre garde son état, sinon il disparaîtrait avec les résultats
    <LiveSearch
      q={query.q}
      label="Pièce recherchée"
      head={{ title: TITLE, meta: META, tabs }}
      nearest={{ active: query.nearest, available: from !== null || query.nearest }}
    >
      {!result ? (
        <EmptyState title="Pièces indisponibles" action={<RetryButton />}>
          Le chargement a échoué. Réessayez dans un instant.
        </EmptyState>
      ) : result.items.length === 0 ? (
        <EmptyState
          title={query.q ? `Aucune pièce pour « ${query.q} »` : "Aucune pièce proposée"}
          action={
            query.q ? (
              <Link href={base} className={buttonVariants({ variant: "outline" })}>
                Voir toutes les pièces
              </Link>
            ) : undefined
          }
        >
          {query.q
            ? "Essayez un mot plus court, ou la référence seule."
            : "Les services techniques des CHR mettent ici les pièces de leur stock."}
        </EmptyState>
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
            <Link href={href(base, query, query.page - 1)} className={buttonVariants({ variant: "outline" })}>
              Précédente
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-muted-foreground tabular-nums">
            Page {query.page} sur {pages}
          </span>
          {query.page < pages ? (
            <Link href={href(base, query, query.page + 1)} className={buttonVariants({ variant: "outline" })}>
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

export function SparePartSearchSkeleton({ cards = false, tabs = false }: { cards?: boolean; tabs?: boolean }) {
  return (
    <>
      <Fronton title={TITLE} meta={META} tabs={tabs ? <div aria-hidden="true" className="h-11" /> : undefined}>
        <div aria-hidden="true" className="h-13 max-w-2xl animate-pulse rounded-md bg-muted" />
      </Fronton>
      <PageBody>{cards ? <SparePartCardsSkeleton /> : <RowsSkeleton />}</PageBody>
    </>
  );
}
