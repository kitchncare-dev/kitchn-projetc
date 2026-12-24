"use client";

import { QueryClientContext } from "@tanstack/react-query";
import { useContext, useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { logoutEverywhere } from "@/lib/account/account-actions";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { purgeDevice } from "@/lib/offline/storage";

// « Déconnecter tous les appareils » (P12) : confirmé en deux temps, en ligne. L'API ferme toutes les sessions ;
// puis, comme « Se déconnecter », l'appareil efface ce qu'il garde (ADR 0013, section 3) et revient à la connexion.

export function LogoutAll() {
  // Absent dans l'administration, qui n'a pas de cache client
  const client = useContext(QueryClientContext);
  const { run, pending, offline, message, busy } = useOnlineAction();
  const [confirming, setConfirming] = useState(false);
  if (!confirming)
    return (
      <Button variant="destructive" className="self-start max-sm:-ml-4" onPress={() => setConfirming(true)}>
        Déconnecter tous les appareils
      </Button>
    );
  return (
    <div className="flex w-full flex-col gap-3 rounded-xl bg-muted p-4">
      <p className="font-semibold">Tous vos appareils, celui-ci compris, seront déconnectés.</p>
      <ActionNotes offline={offline} what="déconnecter vos appareils" message={message} />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="danger"
          isDisabled={busy}
          onPress={() =>
            run(logoutEverywhere, "Appareils déconnectés", () => {
              client?.clear();
              // Rechargement complet : la page en cours, relue sans session, peut déjà être introuvable (administration)
              void purgeDevice("everything").finally(() => window.location.replace("/connexion"));
            })
          }
         isPending={pending}>
          {pending ? "Déconnexion…" : "Tout déconnecter"}
        </Button>
        <Button variant="ghost" isDisabled={busy} onPress={() => setConfirming(false)}>
          Annuler
        </Button>
      </div>
    </div>
  );
}
