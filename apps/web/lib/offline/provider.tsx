"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { onlineManager, QueryCache, QueryClient } from "@tanstack/react-query";
import {
  PersistQueryClientProvider,
  persistQueryClientSave,
} from "@tanstack/react-query-persist-client";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import type { Persister } from "@tanstack/query-persist-client-core";
import { del, get, set } from "idb-keyval";

import { LiveUpdates } from "@/components/offline/live-updates";
import { Toaster, toast } from "@/components/ui/toaster";
import { SessionLostError } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import { configureOutboxRunner, loadOutbox, processOutbox } from "@/lib/offline/outbox";
import { loadMessages } from "@/lib/messages/outbox";
import { deviceStores, purgeDevice, readOwner, writeOwner } from "@/lib/offline/storage";
import { registerOutboxHandlers } from "@/lib/offline/handlers";

// Socle hors ligne d'un espace connecté (ADR 0013) : cache client persistant, file des actions, connexion,
// notifications. Placé dans le layout de l'espace, après lecture de la session : il connaît l'utilisateur.

/** 7 jours sans visite : tout ce que l'appareil garde est effacé (ADR 0013, section 3). */
export const DEVICE_DATA_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const LAST_VISIT_KEY = "last-visit";

registerOutboxHandlers();

/** Avant toute lecture : un autre utilisateur, ou une visite trop ancienne, efface tout. */
async function claimDevice(ownerId: string) {
  const { meta } = deviceStores();
  const [owner, lastVisit] = await Promise.all([readOwner(), get<number>(LAST_VISIT_KEY, meta)]);
  const expired = lastVisit !== undefined && Date.now() - lastVisit > DEVICE_DATA_MAX_AGE;
  if ((owner !== undefined && owner !== ownerId) || expired) await purgeDevice("everything");
  await Promise.all([writeOwner(ownerId), set(LAST_VISIT_KEY, Date.now(), meta)]);
}

/** Connexion, en revenant ensuite sur la page en cours (navigation fournie par le provider). */
let goToLogin: () => void = () => undefined;

function loginHref() {
  return `/connexion?suite=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}`;
}

/** Session perdue : lectures et pages effacées (les actions en attente sont gardées), puis connexion. */
async function sessionLost(client: QueryClient) {
  client.getQueryCache().clear();
  await purgeDevice("reads");
  goToLogin();
}

function makeClient(): QueryClient {
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        if (error instanceof SessionLostError) void sessionLost(client);
      },
    }),
    defaultOptions: {
      queries: {
        // Affiche le cache tout de suite, relit en arrière-plan ; hors ligne, garde le cache.
        staleTime: 30_000,
        gcTime: DEVICE_DATA_MAX_AGE,
        networkMode: "offlineFirst",
        retry: (count, error) => !(error instanceof SessionLostError) && count < 2,
      },
    },
  });
  return client;
}

function makePersister(ownerId: string): Persister {
  const store = () => deviceStores().cache;
  const base = createAsyncStoragePersister({
    storage:
      typeof window === "undefined"
        ? undefined
        : {
            getItem: (key) => get<string>(key, store()).then((value) => value ?? null),
            setItem: (key, value) => set(key, value, store()),
            removeItem: (key) => del(key, store()),
          },
    key: "queries",
    throttleTime: 1_000,
  });
  return {
    ...base,
    restoreClient: async () => {
      await claimDevice(ownerId);
      return base.restoreClient();
    },
  };
}

export function OfflineProvider({ ownerId, children }: { ownerId: string; children: ReactNode }) {
  const [client] = useState(makeClient);
  const [persister] = useState(() => makePersister(ownerId));
  const offline = useIsOffline();
  const router = useRouter();

  useEffect(() => {
    goToLogin = () => router.push(loginHref());
  }, [router]);

  // Une seule source pour l'état de la connexion : TanStack Query suit Next.js et le navigateur.
  useEffect(() => {
    onlineManager.setOnline(!offline);
    if (!offline) void processOutbox();
  }, [offline]);

  useEffect(() => {
    configureOutboxRunner({
      isOnline: () => onlineManager.isOnline(),
      onSessionLost: () => {
        toast({
          tone: "error",
          sticky: true,
          title: "Session expirée",
          description: "Reconnectez-vous : vos modifications en attente seront envoyées ensuite.",
          action: { label: "Se reconnecter", onAction: () => goToLogin() },
        });
      },
      onSucceeded: (item, handler) => {
        for (const key of handler.invalidates) void client.invalidateQueries({ queryKey: [key] });
        const message = handler.successMessage(item);
        if (message) toast({ title: message });
      },
      onFailed: (item) => {
        toast({
          tone: "error",
          sticky: true,
          title: `Non envoyé : ${item.label}`,
          description: item.error?.message,
        });
      },
    });
    return () => configureOutboxRunner(null);
  }, [client]);

  return (
    <PersistQueryClientProvider
      client={client}
      persistOptions={{ persister, maxAge: DEVICE_DATA_MAX_AGE, buster: ownerId }}
      onSuccess={async () => {
        // Les données rendues par le serveur pendant la restauration sont gardées tout de suite sur l'appareil.
        await persistQueryClientSave({ queryClient: client, persister, buster: ownerId });
        await loadMessages(ownerId).catch(() => undefined);
        await loadOutbox(ownerId);
        await processOutbox();
      }}
    >
      <LiveUpdates />
      {children}
      <Toaster />
    </PersistQueryClientProvider>
  );
}
