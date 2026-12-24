import type { ReactNode } from "react";

import { KitchenLine } from "@/components/site/kitchen-line";
import { SiteFooter, SiteHeader } from "@/components/site/site-chrome";

// Pages d'entrée (connexion, inscription, mot de passe, premiers pas) : une question à la fois, sans carte flottante.
// Sur téléphone, le fronton est en haut comme partout. Sur ordinateur, il passe à gauche, sur toute la hauteur, avec la
// ligne de cuisine posée en bas ; le formulaire est à droite.

export function EntryMain({
  back,
  title,
  intro,
  children,
}: {
  back?: ReactNode;
  title: ReactNode;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main id="contenu" className="flex flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <header className="on-enamel">
        <div className="flex flex-col lg:sticky lg:top-0 lg:h-[calc(100svh-4rem)] lg:max-h-200">
          <div
            className={`flex flex-col gap-2 px-4 pb-6 sm:px-6 sm:pb-8 lg:gap-4 lg:pr-12 lg:pl-[max(2rem,calc((100vw-70rem)/2+2rem))] ${back ? "pt-1 sm:pt-3 lg:pt-8" : "pt-6 sm:pt-10 lg:pt-20"}`}
          >
            {back}
            <h1 className="text-3xl font-bold text-balance break-words lg:text-4xl">{title}</h1>
            {intro ? <div className="flex max-w-prose flex-col gap-3 text-muted-foreground">{intro}</div> : null}
          </div>
          <KitchenLine className="mt-auto hidden h-56 w-full shrink-0 border-b border-border lg:block [@media(max-height:44rem)]:lg:hidden" />
        </div>
      </header>
      <div className="flex w-full flex-1 flex-col px-4 py-7 sm:px-6 sm:py-10 lg:px-16 lg:py-20">
        <div className="flex w-full max-w-lg flex-col gap-8">{children}</div>
      </div>
    </main>
  );
}

/** Page d'entrée publique : avec l'en-tête et le pied de page du site. */
export function EntryPage({ showLogin = true, ...props }: { showLogin?: boolean } & Parameters<typeof EntryMain>[0]) {
  return (
    <>
      <SiteHeader showLogin={showLogin} />
      <EntryMain {...props} />
      <SiteFooter />
    </>
  );
}

/** Titre en attente des données. */
export function EntryTitleSkeleton() {
  return (
    <span className="block">
      <span className="sr-only">Chargement</span>
      <span aria-hidden="true" className="block h-8 w-60 animate-pulse rounded-md bg-muted" />
    </span>
  );
}

/** Lien d'à côté, sous le formulaire (« Déjà un compte ? »). */
export function EntryAside({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground">{children}</p>;
}
