"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, LoaderCircle, Store } from "lucide-react";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toaster";
import { switchEstablishment } from "@/lib/customer/establishment-switch-actions";
import { useIsOffline } from "@/lib/offline/connection";

// Changement d'établissement du restaurateur (demande du propriétaire, 2026-12-23), en ligne seulement : le serveur
// vérifie l'accès avant de poser le choix.

export type EstablishmentOption = { id: string; name: string };

function useSwitch() {
  const router = useRouter();
  const [target, setTarget] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const change = (item: EstablishmentOption, then: () => void) => {
    setTarget(item.id);
    setMessage(null);
    startTransition(async () => {
      const result = await switchEstablishment(item.id);
      if (!result.ok) return setMessage(result.message);
      toast({ title: `Vous êtes sur « ${item.name} »` });
      then();
    });
  };
  return { router, target, pending, message, change };
}

/** Liste du menu du profil : l'établissement courant est coché, un clic se place sur un autre. */
export function EstablishmentSwitch({
  establishments,
  currentId,
  onDone,
}: {
  establishments: EstablishmentOption[];
  currentId: string | null;
  onDone: () => void;
}) {
  const offline = useIsOffline();
  const { router, target, pending, message, change } = useSwitch();
  return (
    <div role="group" aria-labelledby="establishment-switch" className="border-t border-border py-2">
      <p id="establishment-switch" className="px-4 pb-1 text-sm text-muted-foreground">
        Établissement
      </p>
      <ul className="max-h-60 overflow-y-auto">
        {establishments.map((item) => {
          const current = item.id === currentId;
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={current}
                disabled={pending || (offline && !current)}
                onClick={() => {
                  if (current) return onDone();
                  change(item, () => {
                    onDone();
                    // Une fiche ou un filtre de l'ancien établissement n'a plus de sens : retour à la liste
                    if (window.location.pathname.startsWith("/equipements")) router.push("/equipements");
                    router.refresh();
                  });
                }}
                className="flex min-h-11 w-full items-center cursor-pointer gap-3 px-4 text-left hover:bg-accent focus-visible:-outline-offset-3 disabled:opacity-60"
              >
                {pending && target === item.id ? (
                  <LoaderCircle aria-hidden="true" className="size-4 shrink-0 motion-safe:animate-spin" />
                ) : current ? (
                  <Check aria-hidden="true" className="size-5 shrink-0" />
                ) : (
                  <Store aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                )}
                <span className={current ? "min-w-0 truncate font-semibold" : "min-w-0 truncate"}>{item.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {message || offline ? (
        <p role="alert" className="px-4 pt-1 text-sm text-destructive">
          {message ?? "Hors ligne : reconnectez-vous pour changer d'établissement."}
        </p>
      ) : null}
    </div>
  );
}

/** Lien vers une bibliothèque d'un autre établissement : on propose de s'y placer, jamais de changement silencieux. */
export function SwitchToEstablishment({ establishment, href }: { establishment: EstablishmentOption; href: string }) {
  const offline = useIsOffline();
  const { router, pending, message, change } = useSwitch();
  return (
    <div className="flex max-w-xl flex-col gap-4 rounded-xl bg-muted p-4 sm:p-5">
      <p>
        Cette bibliothèque appartient à un autre établissement, « {establishment.name} ». Placez-vous dessus pour la voir.
      </p>
      <Button
        variant="outline"
        size="touch"
        className="self-start"
        isDisabled={offline || pending}
        isPending={pending}
        onPress={() =>
          change(establishment, () => {
            router.replace(href);
            router.refresh();
          })
        }
      >
        Passer sur {establishment.name}
      </Button>
      {message ? (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      ) : null}
    </div>
  );
}
