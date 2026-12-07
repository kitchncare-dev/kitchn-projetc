"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { toast } from "@/components/ui/toaster";
import type { ActionFailure } from "@/lib/offline/outbox";
import { useIsOffline } from "@/lib/offline/connection";

// Action confirmée en ligne (ADR 0013) : jamais mise en file. Succès : message bref et page relue (l'API dit le
// nouvel état). Échec : message de l'API sous les boutons ; un conflit (statut déjà changé) relit aussi la page.

export function useOnlineAction() {
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  function run(action: () => Promise<{ ok: true } | ActionFailure>, success: string, after?: () => void) {
    setMessage(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        toast({ title: success });
        after?.();
        router.refresh();
        return;
      }
      setMessage(result.message);
      if (result.kind === "conflict") router.refresh();
    });
  }

  return { run, pending, offline, message, busy: pending || offline };
}
