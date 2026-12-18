import Link from "next/link";

import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

// En-tête et pied de page des pages publiques (P01 à P06).

export function Wordmark({
  className,
  href = "/",
}: {
  className?: string;
  href?: string;
}) {
  return (
    <Link
      href={href}
      // « / » redirige une personne connectée (proxy.ts) : pas de préchargement de la page publique.
      prefetch={href === "/" ? false : undefined}
      className={cn(
        "inline-flex min-h-11 items-center font-heading text-xl font-semibold tracking-tight",
        className,
      )}
    >
      Kitchn
    </Link>
  );
}

export function SiteHeader({ showLogin = true }: { showLogin?: boolean }) {
  return (
    <header className="border-b border-border">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:bg-background focus:px-3 focus:py-2"
      >
        Aller au contenu
      </a>
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-2 sm:px-8">
        <Wordmark />
        {showLogin ? (
          <Link
            href="/connexion"
            className={cn(
              buttonVariants({ variant: "ghost", size: "lg" }),
              "min-h-11 px-3 text-base",
            )}
          >
            Se connecter
          </Link>
        ) : null}
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <p>
          Kitchn, la maintenance des équipements de cuisine professionnelle.
        </p>
        <nav aria-label="Liens du pied de page" className="flex flex-wrap gap-x-6">
          <Link
            href="/connexion"
            className="inline-flex min-h-11 items-center hover:text-foreground hover:underline"
          >
            Se connecter
          </Link>
          <Link
            href="/inscription"
            className="inline-flex min-h-11 items-center hover:text-foreground hover:underline"
          >
            Créer un compte
          </Link>
          <Link
            href="/contact"
            className="inline-flex min-h-11 items-center hover:text-foreground hover:underline"
          >
            Nous contacter
          </Link>
        </nav>
      </div>
    </footer>
  );
}
