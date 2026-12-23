"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";

/** Bloc de l'équipe que l'API n'a pas pu fournir : message et relecture de la page. */
export function TeamUnavailable({ what }: { what: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div role="alert" className="flex flex-col items-start gap-3">
      <p className="font-medium">{what} ne peuvent pas être affichées pour le moment.</p>
      <p className="text-muted-foreground">Le service ne répond pas. Réessayez dans quelques instants.</p>
      <Button variant="outline" isPending={pending} onPress={() => startTransition(() => router.refresh())}>
        Réessayer
      </Button>
    </div>
  );
}
