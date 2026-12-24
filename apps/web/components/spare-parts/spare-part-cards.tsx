import Image from "next/image";
import Link from "next/link";
import { Package } from "lucide-react";

import { CONDITION_LABEL, type SparePart } from "@/lib/spare-parts/types";

// Résultats en vignettes (espace technicien, F31), comme les planches d'un catalogue : photo, nom, état, prix, distance. Toute la vignette mène à
// la fiche de la pièce ; `suffix` y garde la recherche en cours, pour revenir aux mêmes résultats.

const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const km = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

export function SparePartPhoto({ part, size }: { part: SparePart; size: "card" | "detail" }) {
  if (!part.has_photo)
    return (
      <div
        aria-hidden="true"
        className={
          size === "card"
            ? "flex aspect-square w-full items-center justify-center rounded-xl bg-muted text-muted-foreground"
            : "flex aspect-[4/3] w-full items-center justify-center rounded-xl bg-muted text-muted-foreground"
        }
      >
        <Package className={size === "card" ? "size-10" : "size-16"} />
      </div>
    );
  return (
    <Image
      src={`/bff/pieces/${part.id}/photo`}
      alt={`Photo : ${part.name}`}
      width={size === "card" ? 320 : 960}
      height={size === "card" ? 320 : 720}
      unoptimized
      className={
        size === "card"
          ? "aspect-square w-full rounded-xl bg-muted object-cover"
          : "aspect-[4/3] w-full rounded-xl bg-muted object-cover"
      }
    />
  );
}

export function SparePartCards({ items, base, suffix }: { items: SparePart[]; base: string; suffix: string }) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4">
      {items.map((part) => (
        <li key={part.id} className="flex">
          <Link
            href={`${base}/${part.id}${suffix}`}
            className="group/part flex w-full flex-col gap-3 rounded-xl"
          >
            <SparePartPhoto part={part} size="card" />
            <div className="flex flex-1 flex-col gap-0.5">
              <p className="line-clamp-2 leading-snug font-semibold underline-offset-4 group-hover/part:underline">{part.name}</p>
              <p className="line-clamp-1 text-sm text-muted-foreground">
                {[part.brand, CONDITION_LABEL[part.condition], `${part.quantity} en stock`].filter(Boolean).join(" · ")}
              </p>
              <p className="mt-auto pt-2 font-heading text-xl font-bold tabular-nums">
                {part.price_cents !== null ? (
                  euros.format(part.price_cents / 100)
                ) : (
                  <span className="font-sans text-sm font-normal text-muted-foreground">Prix à demander</span>
                )}
              </p>
              <p className="line-clamp-1 text-sm text-muted-foreground tabular-nums">
                {part.place.city}
                {part.distance_km !== null ? `, à ${km.format(part.distance_km)} km` : ""}
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function SparePartCardsSkeleton() {
  return (
    <div aria-hidden="true" className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4">
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="flex flex-col gap-3">
          <div className="aspect-square animate-pulse rounded-xl bg-muted" />
          <div className="h-4 w-3/4 animate-pulse rounded-md bg-muted" />
          <div className="h-5 w-16 animate-pulse rounded-md bg-muted" />
        </div>
      ))}
    </div>
  );
}
