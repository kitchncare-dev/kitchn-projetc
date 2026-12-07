"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { MapPin, Navigation } from "lucide-react";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toaster";
import { useIsOffline } from "@/lib/offline/connection";
import { sendPosition, startTravel } from "@/lib/technician/mission-actions";
import type { Arrival } from "@/lib/technician/offers";

// T13, trajet et arrivée (F14) : « Je pars » prévient le client ; la position est ensuite envoyée chaque minute tant
// que la page est ouverte. L'API décide seule de l'arrivée (rayon et durée sur place) : on affiche son état.
// Confirmé en ligne (ADR 0013) : une position vaut pour le moment présent, elle n'est jamais mise en file.

const SEND_EVERY_MS = 60_000;
const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

const noSubscribe = () => () => {};

type Fix = { latitude: number; longitude: number; accuracy_m?: number };

function arrivalText(arrival: Arrival): string {
  switch (arrival.status) {
    case "CONFIRMED":
      return "Arrivée confirmée : le client est prévenu.";
    case "CHECKING":
      return arrival.confirms_at
        ? `Vous êtes sur place : arrivée confirmée vers ${timeFormat.format(new Date(arrival.confirms_at))} si vous y restez.`
        : `Vous êtes sur place : arrivée confirmée après ${arrival.required_minutes} min.`;
    default:
      return arrival.last_distance_m !== null
        ? `À ${arrival.last_distance_m >= 1000 ? `${(arrival.last_distance_m / 1000).toFixed(1).replace(".", ",")} km` : `${Math.round(arrival.last_distance_m)} m`} de l'adresse.`
        : "Position pas encore reçue.";
  }
}

export function TravelTracker({
  assignmentId,
  initialArrival,
  initialTravelStartedAt,
  canStart,
  canSend,
}: {
  assignmentId: string;
  initialArrival: Arrival;
  initialTravelStartedAt: string | null;
  canStart: boolean;
  canSend: boolean;
}) {
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [arrival, setArrival] = useState(initialArrival);
  const [travelStartedAt, setTravelStartedAt] = useState(initialTravelStartedAt);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [lastSentAt, setLastSentAt] = useState<number | null>(null);
  const latest = useRef<Fix | null>(null);
  const geolocation = useSyncExternalStore(noSubscribe, () => "geolocation" in navigator, () => true);
  const tracking = canSend && geolocation && Boolean(travelStartedAt) && arrival.status !== "CONFIRMED";

  // Suivi de la position : la dernière position connue part chaque minute (et dès la première).
  useEffect(() => {
    if (!tracking) return;
    let stopped = false;
    let sentFirst = false;
    const send = async () => {
      const fix = latest.current;
      if (!fix || stopped || !navigator.onLine) return;
      const result = await sendPosition(assignmentId, fix);
      if (stopped) return;
      if (!result.ok) {
        if (result.kind !== "unavailable") setGeoError(result.message);
        return;
      }
      setLastSentAt(Date.now());
      setArrival(result.data.arrival);
      if (result.data.arrival.status === "CONFIRMED") {
        toast({ title: "Arrivée confirmée", description: "Le client est prévenu. Vous pouvez faire le diagnostic." });
        router.refresh();
      }
    };
    const watch = navigator.geolocation.watchPosition(
      (position) => {
        setGeoError(null);
        latest.current = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy_m: Math.min(100_000, Math.round(position.coords.accuracy)),
        };
        if (!sentFirst) {
          sentFirst = true;
          void send();
        }
      },
      (error) =>
        setGeoError(
          error.code === error.PERMISSION_DENIED
            ? "Autorisez la localisation pour ce site : sans elle, votre arrivée ne peut pas être confirmée."
            : "Position introuvable pour le moment. Vérifiez que la localisation est activée.",
        ),
      { enableHighAccuracy: true, maximumAge: 30_000, timeout: 30_000 },
    );
    const timer = window.setInterval(() => void send(), SEND_EVERY_MS);
    return () => {
      stopped = true;
      navigator.geolocation.clearWatch(watch);
      window.clearInterval(timer);
    };
  }, [tracking, assignmentId, router]);

  function start() {
    if (offline) {
      toast({ tone: "error", title: "Connexion nécessaire", description: "Le départ se signale avec du réseau." });
      return;
    }
    startTransition(async () => {
      const result = await startTravel(assignmentId);
      if (!result.ok) {
        toast({ tone: "error", title: "Départ non enregistré", description: result.message });
        return;
      }
      setTravelStartedAt(result.data.travel_started_at);
      setArrival(result.data.arrival);
      toast({ title: "Bonne route", description: "Le client est prévenu de votre départ." });
    });
  }

  if (arrival.status === "CONFIRMED") {
    return (
      <p className="flex items-start gap-2">
        <MapPin aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
        {arrivalText(arrival)}
      </p>
    );
  }

  if (!travelStartedAt) {
    return canStart ? (
      <div className="flex flex-col gap-3">
        <p className="text-muted-foreground">
          Indiquez votre départ : le client est prévenu et votre arrivée est confirmée automatiquement sur place.
        </p>
        {offline ? (
          <p role="status" className="text-sm text-muted-foreground">
            Connexion nécessaire pour signaler votre départ.
          </p>
        ) : null}
        <Button size="touch" className="w-full sm:w-auto" isDisabled={pending || offline} onPress={start}>
          <Navigation aria-hidden="true" data-icon="inline-start" />
          {pending ? "Envoi…" : "Je pars"}
        </Button>
      </div>
    ) : (
      <p className="text-muted-foreground">Le départ n&apos;est plus possible pour cette mission.</p>
    );
  }

  return (
    <div className="flex flex-col gap-2" aria-live="polite">
      <p className="flex items-start gap-2 font-medium">
        <Navigation aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
        En route depuis {timeFormat.format(new Date(travelStartedAt))}
      </p>
      <p>{arrivalText(arrival)}</p>
      <p className="text-sm text-muted-foreground">
        Gardez cette page ouverte : votre position part toutes les minutes
        {lastSentAt ? ` (dernier envoi à ${timeFormat.format(new Date(lastSentAt))})` : ""}.
      </p>
      {offline ? (
        <p role="status" className="text-sm text-muted-foreground">
          Pas de réseau : la position repartira dès son retour.
        </p>
      ) : null}
      {!geolocation ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          Votre téléphone ne donne pas sa position : l&apos;arrivée ne peut pas être confirmée.
        </p>
      ) : null}
      {geoError ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {geoError}
        </p>
      ) : null}
    </div>
  );
}
