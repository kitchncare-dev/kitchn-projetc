"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { toast } from "@/components/ui/toaster";

// R03 : la page suit d'elle-même l'avancement de la demande (F14 à F16). Le navigateur relit une empreinte courte
// de l'état (/bff/demandes/{id}/etat) et ne relit toute la page que si elle a changé : technicien trouvé, en route,
// arrivé, devis reçu, clôture. Rien n'est décidé ici : l'état vient de l'API. Temps réel par relecture, en
// attendant un canal poussé (docs/architecture/decisions, temps réel).

/** Pendant la recherche : assez souvent pour voir l'acceptation tout de suite. */
const SEARCH_EVERY_MS = 4_000;
/** Technicien affecté, intervention en cours : départ, arrivée, devis. */
const ACTIVE_EVERY_MS = 10_000;
/** Plus rien ne change : brouillon, demande clôturée ou annulée. */
const FINAL = new Set(["DRAFT", "COMPLETED", "CANCELLED"]);

/**
 * Relit l'état de la demande (page visible et en ligne) et relit la page quand il change ; annonce le technicien
 * trouvé. Toujours rendu, pour voir le changement de statut d'une lecture à l'autre.
 */
export function SearchWatch({
  requestId,
  status,
  technician,
}: {
  requestId: string;
  status: string;
  technician: string | null;
}) {
  const router = useRouter();
  const previous = useRef(status);

  useEffect(() => {
    if (previous.current === "SUBMITTED" && status !== "SUBMITTED") {
      if (technician)
        toast({ title: "Technicien trouvé", description: `${technician} a accepté votre demande.` });
      else if (status === "NO_TECHNICIAN")
        toast({
          tone: "error",
          title: "Aucun technicien disponible",
          description: "Aucun technicien n'a accepté pour le moment.",
        });
    }
    previous.current = status;
  }, [status, technician]);

  useEffect(() => {
    if (FINAL.has(status)) return;
    const every = status === "SUBMITTED" ? SEARCH_EVERY_MS : ACTIVE_EVERY_MS;
    let known: string | null = null;
    let busy = false;
    let controller = new AbortController();

    async function check() {
      if (busy || document.visibilityState !== "visible" || !navigator.onLine) return;
      busy = true;
      controller = new AbortController();
      try {
        const response = await fetch(`/bff/demandes/${encodeURIComponent(requestId)}/etat`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.status === 401) {
          router.refresh(); // la session a expiré : la page relue redirige vers la connexion
          return;
        }
        if (!response.ok) return;
        const state = (await response.json()) as { status: string; fingerprint: string };
        // Premier tour : la page affichée date du rendu ; un statut différent suffit à la relire.
        const changed = known === null ? state.status !== status : state.fingerprint !== known;
        if (changed) router.refresh();
        const fingerprint = state.fingerprint;
        known = fingerprint;
      } catch {
        // Réseau coupé ou relecture abandonnée : on réessaie au prochain tour.
      } finally {
        busy = false;
      }
    }

    void check();
    const timer = window.setInterval(() => void check(), every);
    const onReturn = () => void check();
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    window.addEventListener("online", onReturn);
    window.addEventListener("pageshow", onReturn);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("online", onReturn);
      window.removeEventListener("pageshow", onReturn);
    };
  }, [requestId, status, router]);

  return null;
}
