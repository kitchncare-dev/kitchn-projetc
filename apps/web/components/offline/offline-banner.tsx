"use client";

import { useSyncExternalStore } from "react";
import { CircleAlert, CloudOff, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useIsOffline } from "@/lib/offline/connection";
import { discardQueued, outboxStore, retryQueued } from "@/lib/offline/outbox";

// Bandeau de connexion de l'espace (ADR 0013, section 4) : hors ligne, envois en attente, envois refusés.

export function useOutbox() {
  return useSyncExternalStore(
    outboxStore.subscribe,
    outboxStore.getSnapshot,
    outboxStore.getServerSnapshot,
  );
}

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? "s" : ""}`;

export function OfflineBanner() {
  const offline = useIsOffline();
  const items = useOutbox();
  const waiting = items.filter((item) => item.status !== "failed").length;
  const failed = items.filter((item) => item.status === "failed");

  if (!offline && waiting === 0 && failed.length === 0) return null;

  return (
    <div className="border-b border-border bg-muted">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-3 px-4 py-3 sm:px-6">
        {offline ? (
          <p role="status" className="flex items-start gap-2">
            <CloudOff aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <span>
              <span className="block font-medium">Hors ligne</span>
              <span className="block text-sm text-muted-foreground">
                Ce que vous avez déjà consulté reste lisible.
                {waiting > 0
                  ? ` ${plural(waiting, "modification")} en attente : envoi au retour du réseau.`
                  : " Vos modifications seront envoyées au retour du réseau."}
              </span>
            </span>
          </p>
        ) : waiting > 0 ? (
          <p role="status" className="flex items-center gap-2 text-sm">
            <RefreshCw aria-hidden="true" className="size-4 shrink-0" />
            Envoi de {plural(waiting, "modification")} en attente
          </p>
        ) : null}
        {failed.length > 0 ? (
          <ul className="flex flex-col divide-y divide-border">
            {failed.map((item) => (
              <li key={item.id} className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex items-start gap-2 text-sm">
                  <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
                  <span>
                    <span className="block font-medium">Non envoyé : {item.label}</span>
                    {item.error ? <span className="block text-muted-foreground">{item.error.message}</span> : null}
                  </span>
                </p>
                <div className="flex gap-2">
                  <Button variant="outline" size="lg" className="min-h-11" onPress={() => void retryQueued(item.id)}>
                    Réessayer
                  </Button>
                  <Button variant="ghost" size="lg" className="min-h-11" onPress={() => void discardQueued(item.id)}>
                    Supprimer
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
