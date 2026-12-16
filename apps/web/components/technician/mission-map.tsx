"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { LocateFixed, MapPin } from "lucide-react";

import { MissionMapCanvas } from "@/components/technician/mission-map-canvas";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { URGENCY_LABEL } from "@/lib/customer/requests";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import {
  missionMapBffPath,
  missionMapKey,
  pointHref,
  type MapPosition,
  type MissionMap as MissionMapData,
  type MissionMapPoint,
} from "@/lib/technician/mission-map";
import { dateTimeFormat } from "@/lib/technician/offers";
import { cn } from "@/lib/utils";

// Mini-carte « Autour de vous » (T00, T10) : fond OpenFreeMap sombre en 2D (ADR 0015), le technicien (sa position
// s'il la partage, sinon son point de départ), le cercle de sa zone, ses propositions en attente (points cuivre) et
// ses missions acceptées (carrés clairs), à leur position exacte. Choisir un point affiche la mission sous la carte.

const kmFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

function positionKey(position: MapPosition | null) {
  return position ? `${position.latitude.toFixed(3)},${position.longitude.toFixed(3)}` : "zone";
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

  const query = useQuery({
    queryKey: [...missionMapKey(ownerId), positionKey(position)],
    queryFn: ({ signal }) => bffGet<MissionMapData>(missionMapBffPath(position), signal),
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

  // Position active : la zone suit le technicien. Nouvelle lecture (zone recalculée par l'API autour de lui) dès
  // qu'il s'est déplacé d'au moins 500 m ; arrêt du suivi en revenant au point de départ.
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

  async function centerOnMe() {
    setLocating(true);
    setGeoError(false);
    try {
      setPosition(await locate());
    } catch {
      setGeoError(true);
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
        {position ? (
          <Button variant="ghost" className="h-11 px-4" onPress={() => setPosition(null)}>
            <MapPin aria-hidden="true" />
            Mon point de départ
          </Button>
        ) : (
          <Button variant="secondary" className="h-11 px-4" onPress={centerOnMe} isDisabled={locating || offline}>
            <LocateFixed aria-hidden="true" />
            {locating ? "Localisation…" : "Ma position"}
          </Button>
        )}
      </div>
      {geoError ? (
        <p className="text-sm text-destructive" role="alert">
          Position indisponible. Autorisez la localisation pour ce site, ou gardez la carte centrée sur votre point de départ.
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
          Votre point de départ n&apos;est pas encore localisé.{" "}
          <Link href="/technicien/zone" className="font-medium text-primary underline underline-offset-4">
            Vérifier ma zone
          </Link>{" "}
          ou utilisez votre position.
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
  const center = data.center!;
  const selected = data.points.find((point) => point.id === selectedId) ?? null;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Centrée sur {center.source === "POSITION" ? "votre position (la zone vous suit)" : "votre point de départ"}
        {data.radius_km ? ` · votre zone : ${data.radius_km}\u00a0km` : ""} · distances à vol d&apos;oiseau.
      </p>
      <MissionMapCanvas data={data} size={size} offline={offline} selectedId={selectedId} onSelect={onSelect} />
      <div className="border-t pt-4" aria-live="polite">
        {selected ? (
          <SelectedPoint point={selected} />
        ) : data.points.length === 0 ? (
          <p className="max-w-prose text-muted-foreground">
            Aucune proposition ni mission autour de vous pour le moment. Les nouvelles demandes apparaîtront ici.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">Sélectionnez un point pour voir la mission.</p>
        )}
        {data.unlocated_count > 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            {data.unlocated_count === 1
              ? "1 mission sans adresse localisée n'est pas sur la carte."
              : `${data.unlocated_count} missions sans adresse localisée ne sont pas sur la carte.`}
          </p>
        ) : null}
      </div>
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

function MapSkeleton({ size }: { size: "compact" | "large" }) {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <div className="h-4 w-2/3 animate-pulse rounded-md bg-muted" />
      <div className={cn("w-full animate-pulse rounded-xl bg-muted", size === "large" ? "h-96" : "h-80")} />
    </div>
  );
}
