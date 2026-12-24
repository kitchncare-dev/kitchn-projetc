import Link from "next/link";

import { buttonVariants } from "@/components/ui/button-variants";
import { pageWidth } from "@/components/ui/fronton";
import { cn } from "@/lib/utils";

import { Wordmark } from "./wordmark";

// En-tête et pied de page des pages publiques (P01 à P06), émaillés : ils encadrent le corps blanc de la page.

export function SiteHeader({ showLogin = true }: { showLogin?: boolean }) {
  return (
    <header className="on-enamel border-b border-border">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-30 focus:bg-background focus:px-3 focus:py-2"
      >
        Aller au contenu
      </a>
      <div className={cn(pageWidth, "flex h-15 items-center justify-between gap-4 md:h-16")}>
        <Wordmark />
        {showLogin ? (
          <Link href="/connexion" className={buttonVariants({ variant: "secondary" })}>
            Se connecter
          </Link>
        ) : null}
      </div>
    </header>
  );
}

const FOOTER_LINKS = [
  { href: "/connexion", label: "Se connecter" },
  { href: "/inscription", label: "Créer un compte" },
  { href: "/contact", label: "Nous contacter" },
];

export function SiteFooter() {
  return (
    <footer className="on-enamel">
      <div className={cn(pageWidth, "flex flex-col gap-6 py-8 sm:flex-row sm:items-end sm:justify-between")}>
        <div>
          <Wordmark />
          <p className="text-sm text-muted-foreground">La maintenance des équipements de cuisine professionnelle.</p>
        </div>
        <nav aria-label="Liens du pied de page" className="flex flex-wrap gap-x-6 text-sm font-medium">
          {FOOTER_LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="inline-flex min-h-11 items-center hover:underline">
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
