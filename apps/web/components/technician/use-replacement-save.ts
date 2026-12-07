"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";

import { toast } from "@/components/ui/toaster";
import { useIsOffline } from "@/lib/offline/connection";
import { outboxStore, type ActionFailure } from "@/lib/offline/outbox";
import { dropQueued, queueReplacement, queuedVersion } from "@/lib/technician/coverage-outbox";

// Enregistrement d'un remplacement complet (compétences, horaires) : envoyé tout de suite avec du réseau, gardé
// sur l'appareil sinon (ADR 0013). Une version en attente s'affiche à la place de celle du serveur.

type Options<V> = {
  kind: string;
  ownerId: string;
  label: string;
  success: string;
  send: (variables: V) => Promise<{ ok: true } | ActionFailure>;
};

export function useReplacementSave<V>({ kind, ownerId, label, success, send }: Options<V>) {
  const router = useRouter();
  const offline = useIsOffline();
  const items = useSyncExternalStore(outboxStore.subscribe, outboxStore.getSnapshot, outboxStore.getServerSnapshot);
  const queued = queuedVersion<V>(items, kind, ownerId);
  const [saving, setSaving] = useState(false);

  async function keep(variables: V) {
    await queueReplacement(kind, ownerId, variables, label);
    toast({ tone: "info", title: "Gardé sur cet appareil", description: "Envoyé dès le retour du réseau." });
  }

  /** Renvoie l'échec à afficher dans le formulaire, ou `null` (enregistré ou gardé en file). */
  async function save(variables: V): Promise<ActionFailure | null> {
    if (saving) return null;
    setSaving(true);
    try {
      if (offline) {
        await keep(variables);
        return null;
      }
      // Une version plus ancienne encore en file (ou refusée) ne doit pas repartir après celle-ci.
      await dropQueued(kind, ownerId);
      const result = await send(variables);
      if (result.ok) {
        toast({ title: success });
        router.refresh();
        return null;
      }
      if (result.kind === "unavailable") {
        await keep(variables);
        return null;
      }
      if (result.kind === "session") toast({ tone: "error", title: "Session expirée", description: result.message, sticky: true });
      return result;
    } finally {
      setSaving(false);
    }
  }

  return { save, saving, queued: queued ? { variables: queued.variables, failed: queued.status === "failed", error: queued.error?.message } : null };
}
