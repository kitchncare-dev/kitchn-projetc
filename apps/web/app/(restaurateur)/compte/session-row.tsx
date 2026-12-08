"use client";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { revokeSession } from "@/lib/account/account-actions";
import { deviceLabel, type Session } from "@/lib/account/account";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// Un appareil connecté (P12) : nom, dernière activité ; « Déconnecter » sauf pour cet appareil.

const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

export function SessionRow({ session }: { session: Session }) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  const label = deviceLabel(session);
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">
            {label}
            {session.current ? <span className="font-normal text-muted-foreground"> (cet appareil)</span> : null}
          </p>
          <p className="text-sm text-muted-foreground">Actif le {dateFormat.format(new Date(session.last_used_at))}</p>
        </div>
        {session.current ? null : (
          <Button
            variant="ghost"
            size="touch"
            className="shrink-0"
            aria-label={`Déconnecter ${label}`}
            isDisabled={busy}
            onPress={() => run(() => revokeSession(session.id), "Appareil déconnecté")}
           isPending={pending}>
            {pending ? "Déconnexion…" : "Déconnecter"}
          </Button>
        )}
      </div>
      <ActionNotes offline={offline} what="déconnecter cet appareil" message={message} />
    </li>
  );
}
