"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Map as MapIcon, Maximize2, Navigation, X } from "lucide-react";

import { MissionMapCanvas } from "@/components/technician/mission-map-canvas";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import {
  missionMapBffPath,
  missionMapKey,
  parseMapZone,
  pointHref,
  type MapPosition,
  type MapZone,
  type MissionMap as MissionMapData,
  type MissionMapPoint,
} from "@/lib/technician/mission-map";
import { formatCents } from "@/lib/quote";
import { dateTimeFormat } from "@/lib/technician/offers";
import { cn } from "@/lib/utils";

// Carte « Autour de vous » (T10, onglet « En attente ») : fond OpenFreeMap sombre en 2D (ADR 0015), le technicien
// (épingle à maison : point de départ ; point à halo : position actuelle), ses propositions en attente (ronds) et ses missions
// acceptées (carrés), à leur position exacte. « Agrandir » l'ouvre en plein écran. Choisir un point ouvre une bulle :
// montant perçu, distance, « Voir » et « Y aller » (lien unique : l'appareil choisit l'application de navigation). Sans légende (2026-12-17).
// La zone suit la position, ou reste fixée sur le point de départ (choix gardé sur l'appareil) : le technicien qui
// s'est déjà éloigné ne se voit pas proposer des missions encore plus loin de chez lui.

const kmFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

function positionKey(position: MapPosition | null) {
  return position ? `${position.latitude.toFixed(3)},${position.longitude.toFixed(3)}` : "zone";
}

/** Choix de la zone gardé sur l'appareil (confort, pas une donnée métier). */
const ZONE_STORAGE = "kitchn_carte_zone";

function storedZone(): MapZone {
  try {
    return parseMapZone(window.localStorage.getItem(ZONE_STORAGE));
  } catch {
    return "POSITION";
  }
}

function storeZone(zone: MapZone) {
  try {
    window.localStorage.setItem(ZONE_STORAGE, zone);
  } catch {
    // Stockage indisponible (navigation privée) : le choix vaut pour cette page seulement
  }
}

/** Déplacement minimal avant de recalculer la zone autour du technicien. */
const FOLLOW_MIN_M = 500;

/** Distance approchée en mètres (projection plane locale, suffisante à cette échelle). */
function metres(a: MapPosition, b: MapPosition) {
  const dLat = (b.latitude - a.latitude) * 110_574;
  const dLng = (b.longitude - a.longitude) * 111_320 * Math.cos((a.latitude * Math.PI) / 180);
  return Math.hypot(dLat, dLng);
}

function locate(): Promise<MapPosition> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("unavailable"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (fix) => resolve({ latitude: fix.coords.latitude, longitude: fix.coords.longitude }),
      reject,
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  });
}

/**
 * `collapsible` : la carte est repliée derrière « Afficher la carte » (page Propositions, où la liste passe d'abord :
 * sur mobile, 380 px de carte au-dessus d'une liste vide repoussaient l'essentiel hors de l'écran).
 */
export function MissionMap({
  ownerId,
  initial,
  collapsible = false,
}: {
  ownerId: string;
  initial: MissionMapData | null;
  collapsible?: boolean;
}) {
  const [open, setOpen] = useState(!collapsible);
  const offline = useIsOffline();
  const [position, setPosition] = useState<MapPosition | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  // Lu au premier rendu : sans position (rendu serveur compris), l'affichage est le même quel que soit ce choix
  const [zone, setZone] = useState<MapZone>(() => (typeof window === "undefined" ? "POSITION" : storedZone()));
  // Sans position, la zone est forcément sur le point de départ
  const effectiveZone: MapZone = position ? zone : "START";

  const query = useQuery({
    queryKey: [...missionMapKey(ownerId), positionKey(position), effectiveZone],
    queryFn: ({ signal }) => bffGet<MissionMapData>(missionMapBffPath(position, zone), signal),
    initialData: position ? undefined : (initial ?? undefined),
    initialDataUpdatedAt: position ? undefined : initial?.fetchedAt,
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });

  // Position déjà autorisée sur cet appareil : la carte se centre d'elle-même, sans rien demander
  useEffect(() => {
    let cancelled = false;
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((status) => {
        if (status.state !== "granted" || cancelled) return;
        return locate().then((fix) => {
          if (!cancelled) setPosition(fix);
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Position active : le technicien (et la zone, si elle le suit) est relu dès qu'il s'est déplacé d'au moins 500 m
  const following = position !== null;
  useEffect(() => {
    if (!following || !("geolocation" in navigator)) return;
    const watch = navigator.geolocation.watchPosition(
      (fix) => {
        const next = { latitude: fix.coords.latitude, longitude: fix.coords.longitude };
        setPosition((current) => (current === null || metres(current, next) < FOLLOW_MIN_M ? current : next));
      },
      () => undefined,
      { enableHighAccuracy: false, maximumAge: 60_000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [following]);

  async function chooseZone(next: MapZone) {
    setZone(next);
    storeZone(next);
    setGeoError(false);
    if (next === "START" || position) return;
    setLocating(true);
    try {
      setPosition(await locate());
    } catch {
      setGeoError(true);
      setZone("START");
    } finally {
      setLocating(false);
    }
  }

  const data = query.data;
  const titleId = "carte-autour";
  const zoneSwitch = (
    <ZoneSwitch
      value={locating ? "POSITION" : effectiveZone}
      disabled={locating || (offline && !position)}
      onChange={(next) => void chooseZone(next)}
    />
  );
  const ready = data && data.center ? data : null;
  const canvas = (full: boolean) =>
    ready ? (
      <MissionMapCanvas
        data={ready}
        size={full ? "full" : "large"}
        offline={offline}
        selectedId={selectedId}
        onSelect={setSelectedId}
        popup={(point) => <PointBubble key={point.id} point={point} />}
      />
    ) : null;

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={titleId} className="text-xl font-semibold">
          Autour de vous
        </h2>
        {!open ? (
          <Button variant="outline" size="touch" onPress={() => setOpen(true)}>
            <MapIcon aria-hidden="true" />
            Afficher la carte
          </Button>
        ) : (
        <div className="flex flex-wrap items-center gap-3">
          {zoneSwitch}
          {ready ? (
            <Button variant="secondary" className="h-11 px-4" onPress={() => setExpanded(true)}>
              <Maximize2 aria-hidden="true" />
              Agrandir
            </Button>
          ) : null}
        </div>
        )}
      </div>
      {!open ? (
        data?.points.length ? (
          <p className="text-sm text-muted-foreground">
            {data.points.length === 1 ? "1 point sur la carte" : `${data.points.length} points sur la carte`}
          </p>
        ) : null
      ) : (
      <>
      {geoError ? (
        <p className="text-sm text-destructive" role="alert">
          Position indisponible : autorisez la localisation pour ce site.
        </p>
      ) : null}

      {!data ? (
        query.isError ? (
          <div className="flex flex-col items-start gap-3" role="alert">
            <p className="text-muted-foreground">Carte indisponible pour le moment.</p>
            <Button variant="outline" className="h-11 px-4" onPress={() => void query.refetch()}>
              Réessayer
            </Button>
          </div>
        ) : (
          <MapSkeleton />
        )
      ) : !data.center ? (
        <p className="max-w-prose text-muted-foreground">
          Point de départ non localisé.{" "}
          <Link href="/technicien/zone" className="font-medium text-primary underline underline-offset-4">
            Vérifier ma zone
          </Link>
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {/* Une seule carte à la fois : la carte en ligne laisse sa place pendant le plein écran */}
          {expanded ? <MapSkeleton /> : canvas(false)}
          {data.points.length === 0 ? <p className="text-muted-foreground">Aucune proposition ni mission pour le moment.</p> : null}
          {data.unlocated_count > 0 ? (
            <p className="text-sm text-muted-foreground">
              {data.unlocated_count === 1
                ? "1 mission hors carte (adresse non localisée)"
                : `${data.unlocated_count} missions hors carte (adresse non localisée)`}
            </p>
          ) : null}
        </div>
      )}

      {data && (offline || (query.isError && !query.isFetching)) ? (
        <p className="text-sm text-muted-foreground" role="status">
          {offline ? "Hors ligne" : "Mise à jour impossible pour le moment"} : carte du{" "}
          {dateTimeFormat.format(new Date(query.dataUpdatedAt))}.
        </p>
      ) : null}
      </>
      )}

      {expanded && ready ? (
        <FullscreenMap onClose={() => setExpanded(false)} controls={zoneSwitch}>
          {canvas(true)}
        </FullscreenMap>
      ) : null}
    </section>
  );
}

/** Carte en plein écran, au-dessus de la page ; Échap ou « Fermer » la referme. */
function FullscreenMap({ onClose, controls, children }: { onClose: () => void; controls: ReactNode; children: ReactNode }) {
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Carte autour de vous" className="fixed inset-0 z-50 flex flex-col bg-background">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        {controls}
        <Button variant="secondary" aria-label="Fermer la carte" className="size-11 shrink-0 p-0" onPress={onClose} autoFocus>
          <X aria-hidden="true" />
        </Button>
      </div>
      {children}
    </div>,
    document.body,
  );
}

/** Bulle d'un point : montant perçu et distance, puis « Voir » et « Y aller ». */
function PointBubble({ point }: { point: MissionMapPoint }) {
  const facts = [
    point.technician_fee_cents !== null ? formatCents(point.technician_fee_cents) : null,
    point.distance_km !== null ? `${kmFormat.format(point.distance_km)}\u00a0km` : null,
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <p className="font-medium">{point.equipment}</p>
        <p className="text-sm text-muted-foreground tabular-nums">
          {point.city}
          {facts.length ? ` · ${facts.join(" · ")}` : ""}
        </p>
      </div>
      <div className="flex gap-2">
        <Link href={pointHref(point)} className={cn(buttonVariants({ variant: "outline" }), "h-11 flex-1 px-4")}>
          Voir
        </Link>
        <a href={directionHref(point)} className={cn(buttonVariants({ variant: "default" }), "h-11 flex-1 gap-2 px-4")}>
          <Navigation aria-hidden="true" className="size-4" />Y aller
        </a>
      </div>
    </div>
  );
}

/**
 * Lien d'itinéraire unique, ouvert par l'application de navigation de l'appareil (aucune marque imposée) :
 * lien `geo:` (Android : le téléphone propose les applications installées, ou ouvre celle choisie par défaut) ;
 * iPhone, iPad et Mac n'ont pas ce choix : `maps:` ouvre l'application de plan du système.
 */
function directionHref(point: MissionMapPoint) {
  const at = `${point.latitude},${point.longitude}`;
  const agent = typeof navigator === "undefined" ? "" : navigator.userAgent;
  if (/iPhone|iPad|iPod|Macintosh/.test(agent)) return `maps://?daddr=${at}`;
  return `geo:0,0?q=${at}(${encodeURIComponent(point.equipment)})`;
}

const ZONE_CHOICES: { value: MapZone; label: string }[] = [
  { value: "START", label: "Point de départ" },
  { value: "POSITION", label: "Ma position" },
];

/** Sélecteur « Zone » : pilules côte à côte dans un fond gris (kitchn-design, sélecteur à onglets). */
function ZoneSwitch({ value, disabled, onChange }: { value: MapZone; disabled: boolean; onChange: (zone: MapZone) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span id="carte-zone" className="text-sm font-medium text-muted-foreground">
        Zone
      </span>
      <div role="group" aria-labelledby="carte-zone" className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
        {ZONE_CHOICES.map((choice) => {
          const checked = choice.value === value;
          return (
            <button
              key={choice.value}
              type="button"
              aria-pressed={checked}
              disabled={disabled}
              onClick={() => {
                if (!checked) onChange(choice.value);
              }}
              className={cn(
                "flex min-h-11 items-center justify-center rounded-full px-3 text-sm font-medium whitespace-nowrap transition-[background-color,color,box-shadow] duration-200 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed sm:px-4",
                checked ? "bg-card text-foreground ring-1 ring-border" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {choice.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}


function MapSkeleton() {
  return <div aria-hidden="true" className="h-96 w-full animate-pulse rounded-xl bg-muted" />;
}
