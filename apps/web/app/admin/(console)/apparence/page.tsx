import type { Metadata } from "next";

import { AdminBackLink } from "@/components/admin/back-link";
import { buttonVariants } from "@/components/ui/button-variants";

import { PalettePicker } from "./palette-picker";

// Apparence : essai des palettes proposées (kitchn-design, section 1). Le choix vaut pour ce navigateur seulement ;
// la palette de tout le site reste Cuivre tant qu'une autre n'est pas retenue dans globals.css.

export const metadata: Metadata = { title: "Apparence" };

export default function AppearancePage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-8 sm:pt-12">
      <div className="mx-auto w-full max-w-3xl">
        <AdminBackLink href="/admin">Administration</AdminBackLink>
        <h1 className="mt-2 text-3xl font-bold tracking-tight">Apparence</h1>
        <p className="mt-2 text-muted-foreground">Sur cet appareil seulement.</p>
        <div className="mt-8 flex flex-col gap-8">
          <PalettePicker />
          <section aria-labelledby="apercu" className="flex flex-col gap-3">
            <h2 id="apercu" className="text-xl font-semibold">
              Aperçu
            </h2>
            <div aria-hidden="true" className="flex flex-wrap gap-3">
              <span className={buttonVariants({ size: "touch" })}>Envoyer la demande</span>
              <span className={buttonVariants({ size: "touch", variant: "outline" })}>Annuler</span>
            </div>
            <p>
              Frais de déplacement <a href="#apercu" className="text-primary underline">détaillés ici</a>.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
