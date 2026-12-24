import Link from "next/link";

import { cn } from "@/lib/utils";

// La marque : « Kitchn » en Archivo gras, le point du i remplacé par un voyant jaune carré. Toujours posée sur l'émail
// (en-tête, menu, pied de page), où le jaune se voit. `Mark` : version réduite, pour la barre du haut sur téléphone.

const LAMP = "absolute left-1/2 -translate-x-1/2 rounded-[1px] bg-primary";

export function Wordmark({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link
      href={href}
      // « / » redirige une personne connectée (proxy.ts) : pas de préchargement de la page publique.
      prefetch={href === "/" ? false : undefined}
      className={cn("inline-flex min-h-11 items-center rounded-md font-heading text-2xl font-extrabold tracking-[-0.02em]", className)}
    >
      <span className="sr-only">Kitchn</span>
      <span aria-hidden="true" className="leading-none whitespace-nowrap">
        K
        <span className="relative">
          ı<span className={cn(LAMP, "top-[0.2em] size-[0.19em]")} />
        </span>
        tchn
      </span>
    </Link>
  );
}

export function Mark({ href, label, className }: { href: string; label: string; className?: string }) {
  return (
    <Link href={href} aria-label={label} className={cn("inline-flex size-11 shrink-0 items-center justify-center rounded-md", className)}>
      <span aria-hidden="true" className="relative flex size-9 items-center justify-center rounded-md bg-secondary font-heading text-xl font-extrabold">
        K<span className="absolute top-1.5 right-1.5 size-1.5 rounded-[1px] bg-primary" />
      </span>
    </Link>
  );
}
