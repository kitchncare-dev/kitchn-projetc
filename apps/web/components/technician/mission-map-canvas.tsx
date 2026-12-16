"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import { useEffect, useRef, useState } from "react";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";

import type { MapPosition, MissionMap, MissionMapPoint } from "@/lib/technician/mission-map";
import { cn } from "@/lib/utils";

// Fond de carte de la mini-carte du technicien (ADR 0015) : OpenFreeMap, style sombre, en 2D (ni rotation ni
// inclinaison), affiché par MapLibre GL, chargé seulement dans le navigateur. Les points sont des boutons HTML
// (44 px, accessibles au clavier) ; le reste de l'écran (détail du point choisi) est géré par le parent.
// Pas de cercle tracé (demande du propriétaire, 2026-12-16) : la couleur dit si le point est dans la zone, calculée par
// l'API autour du centre (position actuelle si elle est partagée) : cuivre dans la zone, gris neutre en dehors.

const STYLE_URL = "https://tiles.openfreemap.org/styles/dark";

/** Textes des contrôles en français (vouvoiement). */
const LOCALE: Record<string, string> = {
  "AttributionControl.ToggleAttribution": "Afficher les sources de la carte",
  "AttributionControl.MapFeedback": "Signaler une erreur de carte",
  "CooperativeGesturesHandler.MacHelpText": "Utilisez ⌘ + molette pour zoomer",
  "CooperativeGesturesHandler.WindowsHelpText": "Utilisez Ctrl + molette pour zoomer",
  "CooperativeGesturesHandler.MobileHelpText": "Utilisez deux doigts pour déplacer la carte",
  "Map.Title": "Carte des missions autour de vous",
  "Marker.Title": "Repère",
  "NavigationControl.ZoomIn": "Zoomer",
  "NavigationControl.ZoomOut": "Dézoomer",
  "LogoControl.Title": "Logo MapLibre",
};

const kmFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

/** Cercle de la zone (rayon en km), en polygone de 64 côtés : sert seulement au cadrage quand il n'y a aucun point. */
function circle(center: MapPosition, radiusKm: number): GeoJSON.Feature<GeoJSON.Polygon> {
  const latKm = 110.574;
  const lngKm = 111.32 * Math.cos((center.latitude * Math.PI) / 180);
  const ring: [number, number][] = [];
  for (let i = 0; i <= 64; i++) {
    const angle = (i / 64) * 2 * Math.PI;
    ring.push([center.longitude + (radiusKm * Math.cos(angle)) / lngKm, center.latitude + (radiusKm * Math.sin(angle)) / latKm]);
  }
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } };
}

function label(point: MissionMapPoint) {
  const distance = point.distance_km !== null ? `, ${kmFormat.format(point.distance_km)} km` : "";
  const zone = point.in_zone === null ? "" : point.in_zone ? ", dans votre zone" : ", hors de votre zone";
  return `${point.kind === "OFFER" ? "Proposition" : "Mission acceptée"} : ${point.equipment}, ${point.city}${distance}${zone}`;
}

/** Forme : rond pour une proposition, carré pour une mission acceptée ; couleur : dans la zone ou non. */
function markerClass(point: MissionMapPoint, selected: boolean) {
  return cn(
    "block",
    point.kind === "OFFER" ? "rounded-full" : "rounded-xs",
    point.in_zone === false ? "bg-muted-foreground" : "bg-primary",
    selected ? "size-5 ring-2 ring-foreground ring-offset-2 ring-offset-background" : "size-4 ring-2 ring-background",
  );
}

export function MissionMapCanvas({
  data,
  size,
  offline,
  selectedId,
  onSelect,
}: {
  data: MissionMap;
  size: "compact" | "large";
  offline: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const library = useRef<typeof import("maplibre-gl") | null>(null);
  const markers = useRef<{ marker: Marker; point: MissionMapPoint; dot: HTMLSpanElement }[]>([]);
  const self = useRef<Marker | null>(null);
  const framed = useRef<string | null>(null);
  // Dernier cadrage voulu, repris quand le bloc change de taille tant que le technicien n'a pas bougé la carte
  const frameBounds = useRef<import("maplibre-gl").LngLatBounds | null>(null);
  const moved = useRef(false);
  const select = useRef(onSelect);
  // Centre de départ : la carte est créée une seule fois, le recadrage suit ensuite les données
  const start = useRef(data.center);
  // Carte créée : les points peuvent être posés
  const [created, setCreated] = useState(false);
  const [failure, setFailure] = useState<"webgl" | "tiles" | null>(null);

  useEffect(() => {
    select.current = onSelect;
  }, [onSelect]);

  // Création de la carte, une fois ; MapLibre n'est chargé qu'à ce moment (bibliothèque lourde)
  useEffect(() => {
    let disposed = false;
    void import("maplibre-gl").then((maplibre) => {
      if (disposed || !container.current) return;
      maplibre.setWorkerUrl(`/vendor/maplibre-gl-worker-${maplibre.getVersion()}.mjs`);
      library.current = maplibre;
      try {
        const instance = new maplibre.Map({
          container: container.current,
          style: STYLE_URL,
          center: start.current ? [start.current.longitude, start.current.latitude] : [2.35, 46.6],
          zoom: 10,
          locale: LOCALE,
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
          if (!disposed) setFailure((current) => current ?? "tiles");
        });
        // La carte suit la taille de son bloc (mise en page, rotation du téléphone), pas seulement celle de la fenêtre
        const observer = new ResizeObserver(() => {
          instance.resize();
          if (!moved.current && frameBounds.current)
            instance.fitBounds(frameBounds.current, { padding: 56, maxZoom: 13, duration: 0 });
        });
        instance.on("dragstart", () => {
          moved.current = true;
        });
        instance.on("zoomstart", (event) => {
          if (event.originalEvent) moved.current = true;
        });
        observer.observe(container.current);
        instance.once("remove", () => observer.disconnect());
        map.current = instance;
        setCreated(true);
      } catch {
        setFailure("webgl");
      }
    });
    return () => {
      disposed = true;
      for (const { marker } of markers.current) marker.remove();
      markers.current = [];
      map.current?.remove();
      map.current = null;
    };
  }, []);

  // Points, position du technicien, zone et cadrage, à chaque nouvelle lecture
  useEffect(() => {
    const instance = map.current;
    const maplibre = library.current;
    const center = data.center;
    if (!instance || !maplibre || !center) return;

    // Le technicien d'abord : ses missions au même endroit restent visibles et cliquables au-dessus
    self.current?.remove();
    const me = document.createElement("span");
    me.className = "block size-3 rounded-full bg-foreground ring-8 ring-foreground/20";
    me.setAttribute("aria-hidden", "true");
    self.current = new maplibre.Marker({ element: me }).setLngLat([center.longitude, center.latitude]).addTo(instance);

    for (const { marker } of markers.current) marker.remove();
    markers.current = data.points.map((point) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className =
        "flex size-11 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring";
      button.setAttribute("aria-label", label(point));
      button.setAttribute("aria-pressed", "false");
      const dot = document.createElement("span");
      dot.setAttribute("aria-hidden", "true");
      dot.className = markerClass(point, false);
      button.append(dot);
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        select.current(point.id);
      });
      const marker = new maplibre.Marker({ element: button }).setLngLat([point.longitude, point.latitude]).addTo(instance);
      return { marker, point, dot };
    });



    // Cadrage au premier affichage et quand on passe du point de départ à la position (ou l'inverse) ; quand la
    // position bouge, seulement si le technicien n'a pas déplacé la carte lui-même
    const frame = `${center.source}:${center.latitude},${center.longitude}`;
    const sourceChanged = !framed.current?.startsWith(`${center.source}:`);
    if (framed.current !== frame && (sourceChanged || !moved.current)) {
      framed.current = frame;
      const bounds = new maplibre.LngLatBounds([center.longitude, center.latitude], [center.longitude, center.latitude]);
      for (const point of data.points) bounds.extend([point.longitude, point.latitude]);
      if (data.points.length === 0 && data.radius_km)
        for (const [lng, lat] of circle(center, data.radius_km).geometry.coordinates[0]) bounds.extend([lng, lat]);
      frameBounds.current = bounds;
      moved.current = false;
      instance.fitBounds(bounds, { padding: 56, maxZoom: 13, duration: 0 });
    }
  }, [data, created]);

  // Point choisi : mis en avant
  useEffect(() => {
    for (const { marker, point, dot } of markers.current) {
      const selected = point.id === selectedId;
      dot.setAttribute("class", markerClass(point, selected));
      const element = marker.getElement();
      element.setAttribute("aria-pressed", String(selected));
      element.classList.toggle("z-10", selected);
    }
  }, [selectedId, data, created]);

  const offers = data.points.filter((point) => point.kind === "OFFER").length;
  const missions = data.points.length - offers;

  if (failure === "webgl")
    return (
      <p className="max-w-prose text-muted-foreground" role="status">
        Votre navigateur ne peut pas afficher la carte. Les propositions restent dans la liste.
      </p>
    );

  return (
    <div className="flex flex-col gap-2">
      {/* Carte sombre (demande du propriétaire) : la classe dark donne aux points et à la légende les couleurs du thème sombre */}
      <div className="dark flex w-full flex-col overflow-hidden rounded-xl bg-background text-foreground">
        <div ref={container} className={cn("w-full", size === "large" ? "h-96" : "h-80")} />
        <ul className="flex flex-wrap gap-x-5 gap-y-1 border-t px-4 py-3 text-sm" aria-label="Légende">
          <li className="flex items-center gap-2">
            <span className="size-3 rounded-full bg-foreground ring-4 ring-foreground/20" aria-hidden="true" />
            Vous
          </li>
          <li className="flex items-center gap-2">
            <span className="size-3 rounded-full bg-primary" aria-hidden="true" />
            Dans votre zone
          </li>
          <li className="flex items-center gap-2">
            <span className="size-3 rounded-full bg-muted-foreground" aria-hidden="true" />
            Hors zone
          </li>
          <li className="flex items-center gap-2">
            <span className="size-3 rounded-full border-2 border-foreground" aria-hidden="true" />
            {offers > 1 ? `${offers} propositions` : offers === 1 ? "1 proposition" : "Propositions"}
          </li>
          <li className="flex items-center gap-2">
            <span className="size-3 rounded-xs border-2 border-foreground" aria-hidden="true" />
            {missions > 1 ? `${missions} missions acceptées` : missions === 1 ? "1 mission acceptée" : "Missions acceptées"}
          </li>
        </ul>
      </div>
      {offline || failure === "tiles" ? (
        <p className="text-sm text-muted-foreground" role="status">
          Fond de carte indisponible {offline ? "hors ligne" : "pour le moment"} : les points restent placés.
        </p>
      ) : null}
    </div>
  );
}
