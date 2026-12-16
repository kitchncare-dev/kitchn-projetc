"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { MissionMapCanvas } from "@/components/technician/mission-map-canvas";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { URGENCY_LABEL } from "@/lib/customer/requests";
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
import { dateTimeFormat } from "@/lib/technician/offers";
import { cn } from "@/lib/utils";

// Mini-carte « Autour de vous » (T00, T10) : fond OpenFreeMap sombre en 2D (ADR 0015), le technicien (sa position
// s'il la partage, sinon son point de départ), sa zone en surbrillance, ses propositions en attente (ronds) et ses
// missions acceptées (carrés), à leur position exacte. Choisir un point affiche la mission sous la carte.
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

export function MissionMap({
  ownerId,
  initial,
  size = "compact",
}: {
  ownerId: string;
  initial: MissionMapData | null;
  size?: "compact" | "large";
}) {
  const offline = useIsOffline();
  const [position, setPosition] = useState<MapPosition | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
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
  const titleId = `carte-${size}`;

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={titleId} className="text-xl font-semibold">
          Autour de vous
        </h2>
        <ZoneSwitch
          value={locating ? "POSITION" : effectiveZone}
          disabled={locating || (offline && !position)}
          onChange={(next) => void chooseZone(next)}
        />
      </div>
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
          <MapSkeleton size={size} />
        )
      ) : !data.center ? (
        <p className="max-w-prose text-muted-foreground">
          Point de départ non localisé.{" "}
          <Link href="/technicien/zone" className="font-medium text-primary underline underline-offset-4">
            Vérifier ma zone
          </Link>
        </p>
      ) : (
        <MapBody
          data={data}
          size={size}
          offline={offline}
          selectedId={selectedId}
          onSelect={(id) => setSelectedId((current) => (current === id ? null : id))}
        />
      )}

      {data && (offline || (query.isError && !query.isFetching)) ? (
        <p className="text-sm text-muted-foreground" role="status">
          {offline ? "Hors ligne" : "Mise à jour impossible pour le moment"} : carte du{" "}
          {dateTimeFormat.format(new Date(query.dataUpdatedAt))}.
        </p>
      ) : null}
    </section>
  );
}

function MapBody({
  data,
  size,
  offline,
  selectedId,
  onSelect,
}: {
  data: MissionMapData;
  size: "compact" | "large";
  offline: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const selected = data.points.find((point) => point.id === selectedId) ?? null;
  return (
    <div className="flex flex-col gap-4">
      <MissionMapCanvas data={data} size={size} offline={offline} selectedId={selectedId} onSelect={onSelect} />
      {selected || data.points.length === 0 || data.unlocated_count > 0 ? (
        <div className="border-t pt-4" aria-live="polite">
          {selected ? (
            <SelectedPoint point={selected} />
          ) : data.points.length === 0 ? (
            <p className="text-muted-foreground">Aucune proposition ni mission pour le moment.</p>
          ) : null}
          {data.unlocated_count > 0 ? (
            <p className={cn("text-sm text-muted-foreground", selected || data.points.length === 0 ? "mt-2" : null)}>
              {data.unlocated_count === 1 ? "1 mission hors carte (adresse non localisée)" : `${data.unlocated_count} missions hors carte (adresse non localisée)`}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function SelectedPoint({ point }: { point: MissionMapPoint }) {
  const facts = [
    point.city,
    point.distance_km !== null ? `${kmFormat.format(point.distance_km)}\u00a0km` : null,
    point.in_zone === null ? null : point.in_zone ? "Dans votre zone" : "Hors de votre zone",
    URGENCY_LABEL[point.urgency],
    point.scheduled_for ? dateTimeFormat.format(new Date(point.scheduled_for)) : null,
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium text-muted-foreground">
          {point.kind === "OFFER" ? "Proposition en attente" : "Mission acceptée"}
        </p>
        <p className="font-medium">{point.equipment}</p>
        <p className="text-sm text-muted-foreground tabular-nums">{facts.join(" · ")}</p>
      </div>
      <Link href={pointHref(point)} className={cn(buttonVariants({ variant: "outline" }), "h-11 w-fit px-4")}>
        {point.kind === "OFFER" ? "Voir la proposition" : "Ouvrir la mission"}
      </Link>
    </div>
  );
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

function MapSkeleton({ size }: { size: "compact" | "large" }) {
  return <div aria-hidden="true" className={cn("w-full animate-pulse rounded-xl bg-muted", size === "large" ? "h-96" : "h-80")} />;
}
