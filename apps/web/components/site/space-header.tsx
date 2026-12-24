import { LogOut } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { LogoutForm } from "@/components/site/logout-form";

import { Wordmark } from "./wordmark";

/** En-tête d'un espace connecté : logo vers l'accueil de l'espace, nom de l'organisation, déconnexion. */
export function SpaceHeader({
  home,
  organization,
}: {
  home: string;
  organization: string;
}) {
  return (
    <header className="on-enamel border-b border-border">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:bg-background focus:px-3 focus:py-2"
      >
        Aller au contenu
      </a>
      <div className="mx-auto flex h-15 w-full max-w-page items-center justify-between gap-4 px-4 sm:px-6 md:h-16 lg:px-8">
        <div className="flex min-w-0 items-baseline gap-4">
          <Wordmark href={home} />
          <span className="hidden truncate text-sm text-muted-foreground sm:inline">
            {organization}
          </span>
        </div>
        <LogoutForm>
          <button
            type="submit"
            className={buttonVariants({ variant: "ghost", size: "sm", className: "min-h-11" })}
          >
            <LogOut aria-hidden="true" />
            Se déconnecter
          </button>
        </LogoutForm>
      </div>
    </header>
  );
}
