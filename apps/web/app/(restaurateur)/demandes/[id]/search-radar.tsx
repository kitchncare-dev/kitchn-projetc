"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { MapPin } from "lucide-react";

import { toast } from "@/components/ui/toaster";

import { Countdown } from "./countdown";

// R03, recherche d'un technicien (F14) : écran d'attente animé tant que la demande est diffusée, et relecture de
// la page pour basculer d'elle-même quand un technicien accepte. Rien n'est décidé ici : vague, échéance et statut
// viennent de l'API. Le radar est le seul mouvement de la page ; il s'arrête si `prefers-reduced-motion`.

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

/** Relecture pendant la recherche : assez souvent pour voir l'acceptation, sans charger l'API (page visible seulement). */
const REFRESH_EVERY_MS = 10_000;

export function SearchRadar({
  establishment,
  roundEndsAt,
  priceIncreased,
}: {
  establishment: string;
  roundEndsAt: string | null;
  priceIncreased: boolean;
}) {
  return (
    <section aria-labelledby="search-title" className="flex flex-col items-center gap-4 text-center sm:gap-5">
      <div aria-hidden="true" className="radar relative flex aspect-square w-full max-w-44 items-center sm:max-w-64 justify-center">
        {/* Repères fixes, puis ondes qui partent du lieu de la demande */}
        <span className="absolute inset-0 rounded-full border border-border" />
        <span className="absolute inset-[18%] rounded-full border border-border" />
        <span className="absolute inset-[36%] rounded-full border border-border" />
        <span className="radar-wave absolute inset-0 rounded-full border-2 border-primary" />
        <span className="radar-wave absolute inset-0 rounded-full border-2 border-primary [animation-delay:1s]" />
        <span className="radar-wave absolute inset-0 rounded-full border-2 border-primary [animation-delay:2s]" />
        <span className="relative flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md">
          <MapPin className="size-6" />
        </span>
      </div>
      <div className="flex max-w-prose flex-col gap-2" role="status" aria-live="polite">
        <h2 id="search-title" className="text-xl font-semibold text-balance">
          Les techniciens qualifiés autour de {establishment} sont prévenus
        </h2>
        <p className="text-muted-foreground">Le premier qui accepte intervient. Cette page se met à jour toute seule.</p>
        {roundEndsAt ? (
          <p className="text-sm text-muted-foreground tabular-nums">
            Réponses attendues jusqu&apos;à {timeFormat.format(new Date(roundEndsAt))} · reste{" "}
            <Countdown deadline={roundEndsAt} />
          </p>
        ) : null}
        {priceIncreased ? (
          <p className="text-sm text-muted-foreground">Frais de déplacement relevés : la recherche est élargie.</p>
        ) : null}
      </div>
    </section>
  );
}

/**
 * Relit la page pendant la recherche (page visible et en ligne) et annonce le technicien trouvé. Toujours rendu,
 * pour voir le changement de statut d'une lecture à l'autre.
 */
export function SearchWatch({ status, technician }: { status: string; technician: string | null }) {
  const router = useRouter();
  const previous = useRef(status);
  const searching = status === "SUBMITTED";

  useEffect(() => {
    if (previous.current === "SUBMITTED" && status !== "SUBMITTED") {
      if (technician)
        toast({ title: "Technicien trouvé", description: `${technician} a accepté votre demande.` });
      else if (status === "NO_TECHNICIAN")
        toast({ tone: "error", title: "Aucun technicien disponible", description: "Aucun technicien n'a accepté pour le moment." });
    }
    previous.current = status;
  }, [status, technician]);

  useEffect(() => {
    if (!searching) return;
    const refresh = () => {
      if (document.visibilityState === "visible" && navigator.onLine) router.refresh();
    };
    const timer = window.setInterval(refresh, REFRESH_EVERY_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [searching, router]);

  return null;
}
