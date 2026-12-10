"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { toast } from "@/components/ui/toaster";

// R03, recherche d'un technicien (F14) : relecture de la page pour basculer d'elle-même quand un technicien accepte
// (écran d'attente : components/customer/search-radar.tsx). Rien n'est décidé ici : le statut vient de l'API.

/** Relecture pendant la recherche : assez souvent pour voir l'acceptation, sans charger l'API (page visible seulement). */
const REFRESH_EVERY_MS = 10_000;

/**
 * Relit la page pendant la recherche (page visible et en ligne) et annonce le technicien trouvé. Toujours rendu,
 * pour voir le changement de statut d'une lecture à l'autre.
 */
export function SearchWatch({ status, technician }: { status: string; technician: string | null }) {
  const router = useRouter();
  const previous = useRef(status);
  const searching = status === "SUBMITTED";

  useEffect(() => {
    if (previous.current === "SUBMITTED" && status !== "SUBMITTED") {
      if (technician)
        toast({ title: "Technicien trouvé", description: `${technician} a accepté votre demande.` });
      else if (status === "NO_TECHNICIAN")
        toast({ tone: "error", title: "Aucun technicien disponible", description: "Aucun technicien n'a accepté pour le moment." });
    }
    previous.current = status;
  }, [status, technician]);

  useEffect(() => {
    if (!searching) return;
    const refresh = () => {
      if (document.visibilityState === "visible" && navigator.onLine) router.refresh();
    };
    const timer = window.setInterval(refresh, REFRESH_EVERY_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [searching, router]);

  return null;
}
