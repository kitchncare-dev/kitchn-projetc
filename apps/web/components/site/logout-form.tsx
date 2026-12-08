"use client";

import { useContext, type ReactNode } from "react";
import { QueryClientContext } from "@tanstack/react-query";

import { logout } from "@/lib/auth/logout";
import { purgeDevice } from "@/lib/offline/storage";

// « Se déconnecter » (ADR 0013, section 3) : efface d'abord ce que l'appareil garde (cache, actions en
// attente, pages du service worker), puis ferme la session côté serveur.

export function LogoutForm({ children }: { children: ReactNode }) {
  const client = useContext(QueryClientContext);
  return (
    <form
      action={async () => {
        client?.clear();
        await purgeDevice("everything");
        await logout();
      }}
    >
      {children}
    </form>
  );
}
