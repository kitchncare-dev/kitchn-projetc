"use client";

import { useState, useTransition } from "react";

import { toast } from "@/components/ui/toaster";
import { useIsOffline } from "@/lib/offline/connection";
import { setOnlineStatus } from "@/lib/technician/online-actions";
import { cn } from "@/lib/utils";

// Interrupteur « En ligne / Hors ligne » de l'en-tête (F14). Confirmé en ligne : l'état affiché est celui que
// l'API a enregistré, jamais une supposition (ADR 0013).

export function OnlineToggle({ initial }: { initial: boolean }) {
  const [online, setOnline] = useState(initial);
  const [pending, startTransition] = useTransition();
  const offline = useIsOffline();

  function toggle() {
    if (pending) return;
    if (offline) {
      toast({
        tone: "error",
        title: "Connexion nécessaire",
        description: "Votre statut se change quand votre téléphone a du réseau.",
      });
      return;
    }
    const next = !online;
    startTransition(async () => {
      const result = await setOnlineStatus(next);
      if (!result.ok) {
        toast({ tone: "error", title: "Statut inchangé", description: result.message });
        return;
      }
      setOnline(result.online);
      toast({
        title: result.online ? "Vous êtes en ligne" : "Vous êtes hors ligne",
        description: result.online
          ? "Vous êtes prévenu de chaque nouvelle proposition."
          : "Les propositions restent dans votre liste, sans notification (sauf urgence restée sans technicien).",
      });
    });
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={online}
      aria-busy={pending || undefined}
      onClick={toggle}
      className={cn(
        "inline-flex min-h-11 items-center gap-2 rounded-md px-2 text-sm font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        pending && "opacity-60",
      )}
    >
      {/* Interrupteur visible : le libellé reste « En ligne », l'état se lit sur le curseur (et aria-checked). */}
      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors",
          online ? "border-primary bg-primary" : "border-border bg-muted",
        )}
      >
        <span
          className={cn(
            "absolute size-4 rounded-full bg-background shadow-sm transition-transform",
            online ? "translate-x-5" : "translate-x-1",
          )}
        />
      </span>
      En ligne
    </button>
  );
}
