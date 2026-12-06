import { LogOut } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { LogoutForm } from "@/components/site/logout-form";
import { cn } from "@/lib/utils";

import { Wordmark } from "./site-chrome";

/** En-tête d'un espace connecté : logo vers l'accueil de l'espace, nom de l'organisation, déconnexion. */
export function SpaceHeader({
  home,
  organization,
}: {
  home: string;
  organization: string;
}) {
  return (
    <header className="border-b border-border">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:bg-background focus:px-3 focus:py-2"
      >
        Aller au contenu
      </a>
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-2 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-baseline gap-3">
          <Wordmark href={home} />
          <span className="hidden truncate text-sm text-muted-foreground sm:inline">
            {organization}
          </span>
        </div>
        <LogoutForm>
          <button
            type="submit"
            className={cn(
              buttonVariants({ variant: "ghost", size: "lg" }),
              "min-h-11 px-3 text-base",
            )}
          >
            <LogOut aria-hidden="true" data-icon="inline-start" />
            Se déconnecter
          </button>
        </LogoutForm>
      </div>
    </header>
  );
}
