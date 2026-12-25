"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { toast } from "@/components/ui/toaster";
import { publishUnread, type Tracking, type TrackingPace } from "@/lib/customer/tracking";
import { bffGet, SessionLostError } from "@/lib/offline/bff";
import { useAdaptivePolling } from "@/lib/offline/use-adaptive-polling";

// R03 : la page suit d'elle-même l'avancement de la demande (F14 à F16). Le navigateur relit une empreinte courte
// de l'état (/bff/demandes/{id}/etat) et ne relit toute la page que si elle a changé : technicien trouvé, en route,
// arrivé, devis reçu, clôture. La même relecture donne les messages non lus à la ligne « Messages ». Rien n'est
// décidé ici : l'état et le rythme viennent de l'API. Avec le temps réel (ADR 0027), la relecture suit les
// événements ; sans lui, les écarts ci-dessous.

/**
 * Écart entre deux relectures, selon le rythme conseillé par l'API. Recherche : voir l'acceptation tout de suite.
 * Départ, arrivée ou devis attendus : 10 s. Rien d'imminent : l'écart s'allonge jusqu'à 30 s. Demande clôturée :
 * seulement les messages, tant que la conversation est ouverte.
 */
const EVERY: Record<TrackingPace, { baseMs: number; maxMs: number }> = {
  SEARCH: { baseMs: 4_000, maxMs: 4_000 },
  ACTIVE: { baseMs: 10_000, maxMs: 10_000 },
  IDLE: { baseMs: 10_000, maxMs: 30_000 },
  FINAL: { baseMs: 15_000, maxMs: 30_000 },
};

// Les messages sont relus par la messagerie elle-même (use-conversation.ts)
const LIVE_TYPES = ["request.changed"] as const;

/**
 * Relit l'état de la demande (page visible et en ligne) et relit la page quand il change ; annonce le technicien
 * trouvé. Toujours rendu, pour voir le changement de statut d'une lecture à l'autre.
 */
export function SearchWatch({
  requestId,
  status,
  technician,
  messaging,
}: {
  requestId: string;
  status: string;
  technician: string | null;
  /** Conversation ouverte : la pastille des messages non lus reste suivie après la clôture. */
  messaging: boolean;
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

  const enabled = status !== "DRAFT" && status !== "CANCELLED" && (status !== "COMPLETED" || messaging);
  const [pace, setPace] = useState<TrackingPace | null>(null);
  const known = useRef<string | null>(null);
  const unread = useRef<number | null>(null);

  useAdaptivePolling(
    async (signal) => {
      const startedAt = Date.now();
      let state: Tracking;
      try {
        state = await bffGet<Tracking>(`/bff/demandes/${encodeURIComponent(requestId)}/etat`, signal);
      } catch (cause) {
        if (cause instanceof SessionLostError) router.refresh(); // la page relue redirige vers la connexion
        throw cause;
      }
      // Premier tour : la page affichée date du rendu ; un statut différent suffit à la relire.
      const changed = known.current === null ? state.status !== status : state.fingerprint !== known.current;
      const newMessages = unread.current !== null && unread.current !== state.unread_count;
      known.current = state.fingerprint;
      unread.current = state.unread_count;
      publishUnread(requestId, state.unread_count, startedAt);
      setPace(state.pace);
      if (changed) router.refresh();
      return changed || newMessages;
    },
    { enabled, ...EVERY[pace ?? (status === "SUBMITTED" ? "SEARCH" : "ACTIVE")], liveTypes: LIVE_TYPES, liveId: requestId },
  );

  return null;
}
