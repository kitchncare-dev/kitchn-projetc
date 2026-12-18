"use client";

import { Button } from "@/components/ui/button";
import { setContactMessageHandled } from "@/lib/admin/contact-message-actions";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// Marquer un message de contact comme traité, ou le remettre dans les messages à traiter.

export function MessageStatus({ messageId, handled, canManage }: { messageId: string; handled: boolean; canManage: boolean }) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  if (!canManage) return null;
  return (
    <div className="flex flex-col gap-2">
      <Button
        variant={handled ? "ghost" : "outline"}
        size="touch"
        className="self-start"
        isDisabled={busy}
        isPending={pending}
        onPress={() =>
          run(() => setContactMessageHandled(messageId, !handled), handled ? "Message remis à traiter" : "Message traité")
        }
      >
        {handled ? "Remettre à traiter" : "Marquer comme traité"}
      </Button>
      {offline ? (
        <p role="status" className="text-sm text-muted-foreground">
          Connexion nécessaire.
        </p>
      ) : null}
      {message ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {message}
        </p>
      ) : null}
    </div>
  );
}
