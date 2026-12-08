"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toaster";
import { useIsOffline } from "@/lib/offline/connection";
import { acceptOffer, declineOffer } from "@/lib/technician/offer-actions";

// T11 : réponse à une proposition. Confirmée en ligne (ADR 0013) : accepter engage les frais de déplacement et
// prévient le client ; le premier technicien qui accepte obtient la demande. Décliner se confirme en deux temps.

export function OfferResponse({ offerId, canAccept, canDecline }: { offerId: string; canAccept: boolean; canDecline: boolean }) {
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [confirmDecline, setConfirmDecline] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Même clé à chaque nouvel essai de la même acceptation : jamais deux affectations après une réponse perdue.
  const key = useRef<string | null>(null);

  function accept() {
    setMessage(null);
    key.current ??= crypto.randomUUID();
    const idempotencyKey = key.current;
    startTransition(async () => {
      const result = await acceptOffer(offerId, idempotencyKey);
      if (result.ok) {
        toast({ title: "Demande acceptée", description: "Le client est prévenu. Vous trouvez l'adresse dans la mission." });
        router.push(result.assignmentId ? `/technicien/affectations/${result.assignmentId}` : "/technicien/affectations");
        return;
      }
      if (result.taken) {
        toast({ tone: "info", title: "Trop tard", description: "Un autre technicien a accepté cette demande avant vous." });
        router.refresh();
        return;
      }
      setMessage(result.message);
    });
  }

  function decline() {
    setMessage(null);
    startTransition(async () => {
      const result = await declineOffer(offerId);
      if (result.ok) {
        toast({ title: "Proposition déclinée" });
        router.push("/technicien/propositions");
        return;
      }
      if (result.taken) {
        router.refresh();
        return;
      }
      setMessage(result.message);
    });
  }

  if (!canAccept && !canDecline) return null;

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-6">
      {offline ? (
        <p role="status" className="text-sm text-muted-foreground">
          Hors ligne : la réponse à une proposition se fait avec du réseau.
        </p>
      ) : null}
      {message ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {message}
        </p>
      ) : null}
      {confirmDecline ? (
        <div className="flex flex-col gap-3">
          <p className="font-medium">Décliner cette proposition ?</p>
          <p className="text-sm text-muted-foreground">Elle ne vous sera plus proposée.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button variant="destructive" size="touch" isDisabled={pending || offline} onPress={decline} isPending={pending}>
              {pending ? "Envoi…" : "Décliner"}
            </Button>
            <Button variant="outline" size="touch" isDisabled={pending} onPress={() => setConfirmDecline(false)}>
              Garder la proposition
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row">
          {canAccept ? (
            <Button size="touch" className="sm:min-w-48" isDisabled={pending || offline} onPress={accept} isPending={pending}>
              {pending ? "Acceptation…" : "Accepter la demande"}
            </Button>
          ) : null}
          {canDecline ? (
            <Button variant="outline" size="touch" isDisabled={pending || offline} onPress={() => setConfirmDecline(true)}>
              Décliner
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
