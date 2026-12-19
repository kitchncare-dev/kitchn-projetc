"use client";

import { BrokenCoffeeMachine } from "@/components/site/error-illustrations";
import { ErrorScene } from "@/components/site/error-scene";
import { Button } from "@/components/ui/button";

// État d'erreur de l'espace technicien : l'API ne répond pas (aucun détail technique affiché).
export default function TechnicianError({ retry }: { error: Error; retry: () => void }) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <ErrorScene
        code="Service indisponible"
        title="Pour une fois, c'est nous qui sommes en panne"
        illustration={<BrokenCoffeeMachine className="w-full" />}
        actions={
          <Button type="button" size="touch" onPress={() => retry()}>
            Réessayer
          </Button>
        }
      >
        <p>
          Le service ne répond pas pour le moment. Vos informations sont conservées : réessayez dans quelques instants.
        </p>
      </ErrorScene>
    </main>
  );
}
