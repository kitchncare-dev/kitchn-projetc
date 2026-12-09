"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { sendPosition } from "@/lib/technician/mission-actions";
import type { Assignment } from "@/lib/technician/offers";

// Envoi de la position (F14, F16) : la dernière position connue part dès la première, puis chaque minute, tant que
// `active` est vrai et que la page est ouverte. Sert à l'arrivée et à la présence avant un démarrage planifié.
// Confirmé en ligne (ADR 0013) : une position vaut pour le moment présent, elle n'est jamais mise en file.

const SEND_EVERY_MS = 60_000;
const noSubscribe = () => () => {};

type Fix = { latitude: number; longitude: number; accuracy_m?: number };

export function usePositionTracking(
  assignmentId: string,
  active: boolean,
  onAssignment: (assignment: Assignment) => void,
) {
  const [geoError, setGeoError] = useState<string | null>(null);
  const [lastSentAt, setLastSentAt] = useState<number | null>(null);
  const latest = useRef<Fix | null>(null);
  const callback = useRef(onAssignment);
  const geolocation = useSyncExternalStore(noSubscribe, () => "geolocation" in navigator, () => true);
  const tracking = active && geolocation;

  useEffect(() => {
    callback.current = onAssignment;
  }, [onAssignment]);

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
      callback.current(result.data);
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
            ? "Autorisez la localisation pour ce site, ou saisissez le code donné par le client."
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
  }, [tracking, assignmentId]);

  return { geolocation, geoError, lastSentAt };
}
