"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Map as MapLibreMap, Marker, Popup } from "maplibre-gl";

import type { MapCenter, MissionMap, MissionMapPoint } from "@/lib/technician/mission-map";
import { cn } from "@/lib/utils";

// Fond de carte de la mini-carte du technicien (ADR 0015) : OpenFreeMap, style sombre, en 2D (ni rotation ni
// inclinaison), affiché par MapLibre GL, chargé seulement dans le navigateur.
// Sans légende ni surbrillance (demande du propriétaire, 2026-12-17) : les formes parlent d'elles-mêmes.
//   - maison : point de départ du technicien ; flèche : sa position actuelle (si partagée) ;
//   - rond : proposition en attente ; carré : mission acceptée ; cuivre dans sa zone, gris en dehors.
// Les points sont des boutons HTML (44 px, accessibles au clavier) ; en choisir un ouvre une bulle attachée au
// point, dont le contenu est fourni par le parent.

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
  "Popup.Close": "Fermer",
};

const kmFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

// Tracés des icônes lucide « House » et « Navigation » (même famille que le reste de l'interface)
const HOUSE = [
  "M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8",
  "M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
];
const ARROW = ["M3 11 22 2 13 21 11 13 3 11z"];

/** Repère du technicien : pastille claire portant une icône (maison ou flèche). */
function badge(paths: string[], name: string) {
  const element = document.createElement("span");
  element.className = "flex size-9 items-center justify-center rounded-full bg-foreground text-background shadow-md";
  element.setAttribute("role", "img");
  element.setAttribute("aria-label", name);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "size-5");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  element.append(svg);
  return element;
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

const samePlace = (a: MapCenter | null, b: MapCenter | null) =>
  !!a && !!b && a.latitude === b.latitude && a.longitude === b.longitude;

export function MissionMapCanvas({
  data,
  size,
  offline,
  selectedId,
  onSelect,
  popup,
}: {
  data: MissionMap;
  size: "large" | "full";
  offline: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Contenu de la bulle du point choisi */
  popup: (point: MissionMapPoint) => ReactNode;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const library = useRef<typeof import("maplibre-gl") | null>(null);
  const markers = useRef<{ marker: Marker; point: MissionMapPoint; dot: HTMLSpanElement }[]>([]);
  const people = useRef<Marker[]>([]);
  const bubble = useRef<Popup | null>(null);
  const framed = useRef<string | null>(null);
  // Dernier cadrage voulu, repris quand le bloc change de taille tant que le technicien n'a pas bougé la carte
  const frameBounds = useRef<import("maplibre-gl").LngLatBounds | null>(null);
  const moved = useRef(false);
  const select = useRef(onSelect);
  // Réglages de création : la carte est créée une seule fois (le plein écran crée sa propre carte)
  const start = useRef(data.center);
  const fullscreen = useRef(size === "full");
  const [created, setCreated] = useState(false);
  const [failure, setFailure] = useState<"webgl" | "tiles" | null>(null);
  // Nœud de la bulle, rempli par un portail React (créé seulement dans le navigateur)
  const [bubbleNode] = useState(() => (typeof document === "undefined" ? null : document.createElement("div")));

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
          // En plein écran, la carte prend tous les gestes (pas de page à faire défiler derrière)
          cooperativeGestures: !fullscreen.current,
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

  // Repères du technicien, points et cadrage, à chaque nouvelle lecture
  useEffect(() => {
    const instance = map.current;
    const maplibre = library.current;
    const center = data.center;
    if (!instance || !maplibre || !center) return;

    // Le technicien d'abord : ses missions au même endroit restent visibles et cliquables au-dessus
    for (const marker of people.current) marker.remove();
    people.current = [];
    const home = data.start;
    if (home)
      people.current.push(
        new maplibre.Marker({ element: badge(HOUSE, "Votre point de départ") })
          .setLngLat([home.longitude, home.latitude])
          .addTo(instance),
      );
    if (center.source === "POSITION" && !samePlace(center, home))
      people.current.push(
        new maplibre.Marker({ element: badge(ARROW, "Votre position") })
          .setLngLat([center.longitude, center.latitude])
          .addTo(instance),
      );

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
      if (home) bounds.extend([home.longitude, home.latitude]);
      for (const point of data.points) bounds.extend([point.longitude, point.latitude]);
      frameBounds.current = bounds;
      moved.current = false;
      instance.fitBounds(bounds, { padding: 56, maxZoom: 13, duration: 0 });
    }
  }, [data, created]);

  // Point choisi : mis en avant, et bulle attachée au point
  useEffect(() => {
    for (const { marker, point, dot } of markers.current) {
      const isSelected = point.id === selectedId;
      dot.setAttribute("class", markerClass(point, isSelected));
      const element = marker.getElement();
      element.setAttribute("aria-pressed", String(isSelected));
      element.classList.toggle("z-10", isSelected);
    }

    const instance = map.current;
    const maplibre = library.current;
    // Bulle précédente retirée sans prévenir le parent (sinon il désélectionnerait le nouveau point)
    const previous = bubble.current;
    bubble.current = null;
    previous?.remove();
    const point = data.points.find((item) => item.id === selectedId);
    if (!instance || !maplibre || !point || !bubbleNode) return;
    const next = new maplibre.Popup({
      closeButton: false,
      closeOnClick: true,
      offset: 18,
      maxWidth: "18rem",
      className: "kitchn-popup",
    })
      .setLngLat([point.longitude, point.latitude])
      .setDOMContent(bubbleNode)
      .addTo(instance);
    next.on("close", () => {
      if (bubble.current === next) {
        bubble.current = null;
        select.current(null);
      }
    });
    bubble.current = next;
  }, [selectedId, data, created, bubbleNode]);

  const selected = data.points.find((point) => point.id === selectedId) ?? null;

  if (failure === "webgl")
    return (
      <p className="max-w-prose text-muted-foreground" role="status">
        Votre navigateur ne peut pas afficher la carte. Les propositions restent dans la liste.
      </p>
    );

  return (
    <div className={cn("flex flex-col gap-2", size === "full" && "min-h-0 flex-1")}>
      {/* Carte sombre (demande du propriétaire) : la classe dark donne aux repères et à la bulle les couleurs du thème sombre */}
      <div
        className={cn(
          "dark w-full overflow-hidden bg-background text-foreground",
          size === "full" ? "min-h-0 flex-1" : "rounded-xl",
        )}
      >
        <div ref={container} className={cn("w-full", size === "full" ? "h-full" : "h-96")} />
      </div>
      {offline || failure === "tiles" ? (
        <p className={cn("text-sm text-muted-foreground", size === "full" && "px-4 pb-4")} role="status">
          Fond de carte indisponible {offline ? "hors ligne" : "pour le moment"} : les points restent placés.
        </p>
      ) : null}
      {selected && bubbleNode ? createPortal(popup(selected), bubbleNode) : null}
    </div>
  );
}
