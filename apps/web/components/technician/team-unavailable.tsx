"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

/** Bloc de l'équipe que l'API n'a pas pu fournir : message et relecture de la page. */
export function TeamUnavailable({ what }: { what: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <EmptyState
      title={`${what} : affichage impossible`}
      action={
        <Button variant="outline" isPending={pending} onPress={() => startTransition(() => router.refresh())}>
          Réessayer
        </Button>
      }
    >
      Le service ne répond pas. Réessayez dans quelques instants.
    </EmptyState>
  );
}
