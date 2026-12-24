"use client";

import { Notice } from "@/components/ui/notice";
import type { OnlineStatus } from "@/lib/technician/coverage";
import { useOnlineStatus } from "@/lib/technician/online-store";

// T10 : hors ligne (hors horaires, pause), le technicien voit les demandes en cours sans être prévenu, et passe en
// ligne pour en accepter une (2026-12-10). Suit l'interrupteur de l'en-tête.

export function OnlineNote({ initial }: { initial: OnlineStatus | null }) {
  const status = useOnlineStatus(initial);
  if (!status || status.online) return null;
  return (
    <Notice tone="plain" role="status" title="Vous êtes hors ligne">
      Vous voyez les demandes en cours, sans en être prévenu. Passez en ligne pour en accepter une.
    </Notice>
  );
}
