"use client";

import { Button } from "@/components/ui/button";

// État d'erreur de l'espace technicien : l'API ne répond pas (aucun détail technique affiché).
export default function TechnicianError({
  retry,
}: {
  error: Error;
  retry: () => void;
}) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto w-full max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">
          Page indisponible
        </h1>
        <p className="mt-2 text-muted-foreground">
          Le service ne répond pas pour le moment. Vos informations sont
          conservées : réessayez dans quelques instants.
        </p>
        <Button type="button" size="touch" className="mt-8" onPress={() => retry()}>
          Réessayer
        </Button>
      </div>
    </main>
  );
}
