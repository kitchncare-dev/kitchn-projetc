"use client";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";

/** Relit la page (API indisponible au chargement). */
export function RetryButton() {
  const router = useRouter();
  return (
    <Button variant="outline" className="self-start" onPress={() => router.refresh()}>
      Réessayer
    </Button>
  );
}
