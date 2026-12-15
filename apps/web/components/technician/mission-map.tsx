"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { LocateFixed, MapPin } from "lucide-react";

import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { URGENCY_LABEL } from "@/lib/customer/requests";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import {
  mapScaleKm,
  missionMapBffPath,
  missionMapKey,
  pointHref,
  projectPoint,
  type MapPosition,
  type MissionMap as MissionMapData,
  type MissionMapPoint,
} from "@/lib/technician/mission-map";
import { dateTimeFormat } from "@/lib/technician/offers";
import { cn } from "@/lib/utils";

// Mini-carte « Autour de vous » (T00, T10) : un radar dessiné, sans fond de carte (aucun fournisseur choisi,
// ADR 0009). Le technicien au centre (sa position s'il la partage, sinon son point de départ), le cercle de sa zone,
// ses propositions en attente (points cuivre) et ses missions acceptées (carrés encre), à leur position exacte.
// Toucher un point affiche la mission sous la carte, avec le lien pour l'ouvrir.

const kmFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
/** Les points restent à l'intérieur du disque, même posés au bord. */
const INSET = 0.9;

function positionKey(position: MapPosition | null) {
  return position ? `${position.latitude.toFixed(2)},${position.longitude.toFixed(2)}` : "zone";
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
        <Radar
          data={data}
          size={size}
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

function Radar({
  data,
  size,
  selectedId,
  onSelect,
}: {
  data: MissionMapData;
  size: "compact" | "large";
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const center = data.center!;
  const scale = mapScaleKm(data);
  const rings = [0.5, 1];
  const zone = data.radius_km ? Math.min(1, data.radius_km / scale) * INSET * 100 : null;
  const selected = data.points.find((point) => point.id === selectedId) ?? null;
  const offers = data.points.filter((point) => point.kind === "OFFER").length;
  const missions = data.points.length - offers;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Centrée sur {center.source === "POSITION" ? "votre position" : "votre point de départ"}
        {data.radius_km ? ` · votre zone : ${data.radius_km} km` : ""} · distances à vol d&apos;oiseau.
      </p>
      <div className={cn("relative mx-auto aspect-square w-full", size === "large" ? "max-w-md" : "max-w-xs")}>
        <svg viewBox="-100 -100 200 200" className="absolute inset-0 size-full" aria-hidden="true">
          <circle r={INSET * 100} className="fill-muted" />
          <line x1={-INSET * 100} x2={INSET * 100} y1={0} y2={0} className="stroke-border" strokeWidth={0.6} />
          <line y1={-INSET * 100} y2={INSET * 100} x1={0} x2={0} className="stroke-border" strokeWidth={0.6} />
          {rings.map((ring) => (
            <circle key={ring} r={ring * INSET * 100} className="fill-none stroke-border" strokeWidth={0.8} />
          ))}
          {zone ? (
            <circle r={zone} className="fill-none stroke-muted-foreground" strokeWidth={0.8} strokeDasharray="3 3" />
          ) : null}
          {rings.map((ring) => (
            <text
              key={`label-${ring}`}
              x={2}
              y={-ring * INSET * 100 + 7}
              className="fill-muted-foreground stroke-muted tabular-nums"
              strokeWidth={2.5}
              paintOrder="stroke"
              fontSize={6.5}
            >
              {kmFormat.format(ring * scale)} km
            </text>
          ))}
          <text x={0} y={-INSET * 100 - 3} textAnchor="middle" className="fill-muted-foreground" fontSize={6.5}>
            N
          </text>
        </svg>
        <span
          className="absolute top-1/2 left-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground ring-4 ring-foreground/15"
          aria-hidden="true"
        />
        <span className="sr-only">Vous êtes au centre de la carte.</span>
        <ul aria-label="Missions sur la carte">
          {data.points.map((point) => {
            const { x, y, outside } = projectPoint(center, point, scale);
            const isSelected = point.id === selectedId;
            return (
              <li key={`${point.kind}-${point.id}`}>
                <button
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={`${point.kind === "OFFER" ? "Proposition" : "Mission acceptée"} : ${point.equipment}, ${point.city}${
                    point.distance_km !== null ? `, ${kmFormat.format(point.distance_km)} km` : ""
                  }${outside ? ", hors de l'échelle" : ""}`}
                  onClick={() => onSelect(point.id)}
                  className="absolute flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  style={{ left: `${50 + x * INSET * 50}%`, top: `${50 + y * INSET * 50}%` }}
                >
                  <Marker point={point} outside={outside} selected={isSelected} />
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground" aria-label="Légende">
        <li className="flex items-center gap-2">
          <span className="size-3 rounded-full bg-primary" aria-hidden="true" />
          {offers > 1 ? `${offers} propositions` : offers === 1 ? "1 proposition" : "Propositions"}
        </li>
        <li className="flex items-center gap-2">
          <span className="size-3 rounded-xs bg-foreground" aria-hidden="true" />
          {missions > 1 ? `${missions} missions acceptées` : missions === 1 ? "1 mission acceptée" : "Missions acceptées"}
        </li>
      </ul>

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

function Marker({ point, outside, selected }: { point: MissionMapPoint; outside: boolean; selected: boolean }) {
  const shape = point.kind === "OFFER" ? "rounded-full" : "rounded-sm";
  const filled = point.kind === "OFFER" ? "bg-primary" : "bg-foreground";
  const hollow = point.kind === "OFFER" ? "border-2 border-primary bg-background" : "border-2 border-foreground bg-background";
  return (
    <span
      aria-hidden="true"
      className={cn(
        "block transition-transform motion-reduce:transition-none",
        shape,
        outside ? hollow : filled,
        selected ? "size-5 ring-2 ring-foreground ring-offset-2 ring-offset-muted" : "size-4 ring-2 ring-background",
      )}
    />
  );
}

function SelectedPoint({ point }: { point: MissionMapPoint }) {
  const facts = [
    point.city,
    point.distance_km !== null ? `${kmFormat.format(point.distance_km)} km` : null,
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
      <svg
        viewBox="-100 -100 200 200"
        className={cn("mx-auto aspect-square w-full animate-pulse", size === "large" ? "max-w-md" : "max-w-xs")}
      >
        <circle r={INSET * 100} className="fill-muted" />
      </svg>
    </div>
  );
}
