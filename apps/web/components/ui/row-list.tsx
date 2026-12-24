import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

// Listes d'objets (docs/web/identite-visuelle.md, section 7) : une ligne par objet, séparée par un filet, cliquable en
// entier. À gauche ce qui le fait reconnaître (voyant, pictogramme), au centre son nom et son état, à droite la donnée
// clé. Sur téléphone, les lignes vont d'un bord à l'autre de l'écran. Pas de carte autour d'une ligne.

/** Liste de lignes. */
export function RowList({ className, ...props }: ComponentProps<"ul">) {
  return <ul className={cn("-mx-4 divide-y divide-border border-y border-border sm:mx-0", className)} {...props} />;
}

/** Marges d'une ligne, sans lien. */
export const rowClass = "flex items-center gap-3 px-4 py-3.5 sm:gap-4 sm:px-3";

/** Ligne cliquable (lien ou bouton). */
export const rowLinkClass = cn(
  rowClass,
  "group/row min-h-16 w-full cursor-pointer text-left transition-colors duration-100 hover:bg-muted active:bg-accent focus-visible:-outline-offset-3",
);

export function RowTitle({ className, ...props }: ComponentProps<"span">) {
  return <span className={cn("block leading-snug font-semibold text-pretty", className)} {...props} />;
}

export function RowMeta({ className, ...props }: ComponentProps<"span">) {
  return <span className={cn("block text-sm text-muted-foreground", className)} {...props} />;
}

/**
 * Précisions séparées par un point médian (« Brasserie Oberkampf · Prévue sam. 26 déc. »). Chacune reste entière : la
 * ligne se coupe entre deux précisions, et le point qui se trouverait en début de ligne est masqué.
 */
export function RowMetaItems({ items }: { items: (string | null | undefined | false)[] }) {
  return (
    <span className="block overflow-hidden text-sm text-muted-foreground">
      <span className="-ml-3 flex flex-wrap">
        {items.filter(Boolean).map((item, index) => (
          <span key={index} className="relative max-w-full pl-3 before:absolute before:left-1 before:content-['·']">
            {item}
          </span>
        ))}
      </span>
    </span>
  );
}

/** Indice de navigation, inutile sur téléphone où toute la ligne se touche. */
export function RowChevron() {
  return <ChevronRight aria-hidden="true" className="hidden size-5 shrink-0 text-muted-foreground group-hover/row:text-foreground sm:block" />;
}

/** Contenu d'une ligne : tête, corps, donnée clé. */
export function RowContent({ lead, trail, children }: { lead?: ReactNode; trail?: ReactNode; children: ReactNode }) {
  return (
    <>
      {lead}
      <span className="flex min-w-0 flex-1 flex-col gap-1">{children}</span>
      {trail ? <span className="shrink-0 self-start text-right text-sm tabular-nums">{trail}</span> : null}
    </>
  );
}

/** Ligne vers une page. */
export function RowLink({
  href,
  lead,
  trail,
  children,
  className,
  ...props
}: { href: string; lead?: ReactNode; trail?: ReactNode; children: ReactNode; className?: string } & Omit<
  ComponentProps<typeof Link>,
  "href" | "className" | "children"
>) {
  return (
    <Link href={href} className={cn(rowLinkClass, className)} {...props}>
      <RowContent lead={lead} trail={trail}>
        {children}
      </RowContent>
      <RowChevron />
    </Link>
  );
}
