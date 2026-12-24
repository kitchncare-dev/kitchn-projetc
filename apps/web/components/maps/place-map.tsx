"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import { useEffect, useRef, useState } from "react";
import type { Map as MapLibreMap } from "maplibre-gl";

import { LOCALE, styleFor } from "@/components/technician/mission-map-canvas";
import { isDarkApplied } from "@/lib/theme/color-scheme";
import { useDarkMode } from "@/lib/theme/use-color-scheme";

// Petite carte d'un seul lieu (fond OpenFreeMap, ADR 0015), par exemple le lieu de retrait d'une pièce (F31).
// Repère cuivre au lieu exact ; ni rotation ni inclinaison ; deux doigts pour la déplacer (la page défile).
// Si la carte ne peut pas s'afficher (WebGL absent, fond injoignable), le bloc disparaît : l'adresse reste écrite.

function pin() {
  const element = document.createElement("span");
  element.setAttribute("role", "img");
  element.setAttribute("aria-label", "Lieu de retrait");
  element.className = "block size-5 rounded-full border-4 border-background bg-primary shadow-float";
  return element;
}

export function PlaceMap({ latitude, longitude, label }: { latitude: number; longitude: number; label: string }) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const style = useRef<string | null>(null);
  const dark = useDarkMode();
  const [created, setCreated] = useState(false);
  const [failed, setFailed] = useState(false);
  const start = useRef({ latitude, longitude });

  useEffect(() => {
    let disposed = false;
    void import("maplibre-gl").then((maplibre) => {
      if (disposed || !container.current) return;
      maplibre.setWorkerUrl(`/vendor/maplibre-gl-worker-${maplibre.getVersion()}.mjs`);
      try {
        const at: [number, number] = [start.current.longitude, start.current.latitude];
        const instance = new maplibre.Map({
          container: container.current,
          style: (style.current = styleFor(isDarkApplied())),
          center: at,
          zoom: 15,
          locale: { ...LOCALE, "Map.Title": `Carte : ${label}` },
          attributionControl: { compact: true },
          cooperativeGestures: true,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          maxPitch: 0,
        });
        instance.touchZoomRotate.disableRotation();
        instance.keyboard.disableRotation();
        instance.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-right");
        instance.on("error", () => {
          if (!disposed) setFailed(true);
        });
        new maplibre.Marker({ element: pin() }).setLngLat(at).addTo(instance);
        map.current = instance;
        setCreated(true);
      } catch {
        setFailed(true);
      }
    });
    return () => {
      disposed = true;
      map.current?.remove();
      map.current = null;
    };
  }, [label]);

  // Changement de thème : nouveau fond, le repère reste en place
  useEffect(() => {
    const next = styleFor(dark);
    if (!created || !map.current || style.current === next) return;
    style.current = next;
    map.current.setStyle(next);
  }, [dark, created]);

  if (failed) return null;
  return <div ref={container} className="h-56 w-full overflow-hidden rounded-xl bg-muted sm:h-72" />;
}
