import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "cn";
import type { ComponentProps, ReactNode } from "react";

// Listes en cartes légères (choix du propriétaire, 2026-12-08, exception à la règle « lignes à filets ») :
// chaque objet (demande, équipement, mission…) est un bloc net `rounded-xl`, filet fin, sans ombre, cliquable en entier.
// Jamais de carte dans une carte : à l'intérieur, les sous-listes restent en lignes à filets.

/** Classes d'une carte d'objet (conteneur, sans lien). */
export const cardClass = "rounded-xl border border-border bg-card p-4 sm:p-5";

/** Classes d'une carte cliquable : bord plus marqué au survol, enfoncement léger à l'appui, focus visible. */
export const cardLinkClass = cn(
  cardClass,
  "group/card flex items-center gap-4 outline-none transition-[border-color,background-color,transform] duration-200 ease-out",
  "hover:border-input hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/50 motion-safe:active:scale-99",
);

/** Liste de cartes, apparition douce au chargement. */
export function CardList({ className, ...props }: ComponentProps<"ul">) {
  return (
    <ul
      className={cn(
        "flex flex-col gap-3 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300",
        className,
      )}
      {...props}
    />
  );
}

/** Titre d'une carte : nettement au-dessus de ses informations. */
export function CardTitle({ className, ...props }: ComponentProps<"p">) {
  return <p className={cn("font-heading text-lg leading-snug font-semibold text-balance", className)} {...props} />;
}

/** Informations d'une carte : petites, grises, séparées par des points. */
export function CardMeta({ className, ...props }: ComponentProps<"p">) {
  return <p className={cn("text-sm text-muted-foreground", className)} {...props} />;
}

/** Carte cliquable vers une page : dessin éventuel (`lead`), contenu, flèche à droite. */
export function CardLink({
  href,
  lead,
  children,
  className,
  ...props
}: { href: string; lead?: ReactNode; children: ReactNode; className?: string } & Omit<ComponentProps<typeof Link>, "href" | "className" | "children">) {
  return (
    <Link href={href} className={cn(cardLinkClass, className)} {...props}>
      {lead}
      <div className="flex min-w-0 flex-1 flex-col gap-2">{children}</div>
      <ChevronRight
        aria-hidden="true"
        className="size-5 shrink-0 text-muted-foreground transition-transform duration-200 group-hover/card:translate-x-0.5 group-hover/card:text-foreground"
      />
    </Link>
  );
}
