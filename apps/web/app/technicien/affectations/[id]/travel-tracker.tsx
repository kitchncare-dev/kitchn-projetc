"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition, type FormEvent } from "react";
import { KeyRound, MapPin, Navigation } from "lucide-react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toaster";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { useIsOffline } from "@/lib/offline/connection";
import { arriveWithCode, startTravel } from "@/lib/technician/mission-actions";
import type { Arrival, Assignment } from "@/lib/technician/offers";
import { usePositionTracking } from "./position-tracking";
import { START_CODE_HINT, START_CODE_PATTERN, StartCodeField, cleanStartCode } from "./start-code-field";

// T13, trajet et arrivée (F14) : « Je pars » prévient le client ; la position est ensuite envoyée chaque minute tant
// que la page est ouverte. L'arrivée est confirmée par l'API après 10 minutes sur place, ou tout de suite avec le
// code à 4 chiffres que le client donne au technicien. Confirmé en ligne (ADR 0013) : jamais mis en file.

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

function arrivalText(arrival: Arrival): string {
  switch (arrival.status) {
    case "CONFIRMED":
      return arrival.method === "CODE"
        ? "Arrivée confirmée par le code du client : il est prévenu."
        : "Arrivée confirmée : le client est prévenu.";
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

/** Arrivée validée tout de suite par le code du client, sans attendre les minutes sur place. */
function ArrivalCodeForm({ assignmentId }: { assignmentId: string }) {
  const { run, pending, offline, message, fields, busy } = useOnlineAction();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | undefined>();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const value = cleanStartCode(code);
    if (!START_CODE_PATTERN.test(value)) {
      setError(START_CODE_HINT);
      return;
    }
    setError(undefined);
    run(() => arriveWithCode(assignmentId, value), "Arrivée confirmée", () => setCode(""));
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 border-t border-border pt-4" noValidate>
      <StartCodeField
        label="Code du client"
        description="Déjà sur place ? Le client voit ce code dans le suivi de sa demande."
        value={code}
        onChange={setCode}
        errorMessage={error ?? fields.code}
      />
      <ActionNotes offline={offline} what="valider votre arrivée" message={message} />
      <Button type="submit" variant="outline" size="touch" className="w-full sm:w-auto" isDisabled={busy} isPending={pending}>
        <KeyRound aria-hidden="true" data-icon="inline-start" />
        {pending ? "Vérification…" : "Valider mon arrivée"}
      </Button>
    </form>
  );
}

export function TravelTracker({
  assignmentId,
  initialArrival,
  initialTravelStartedAt,
  canStart,
  canSend,
  canEnterCode,
}: {
  assignmentId: string;
  initialArrival: Arrival;
  initialTravelStartedAt: string | null;
  canStart: boolean;
  canSend: boolean;
  canEnterCode: boolean;
}) {
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [arrival, setArrival] = useState(initialArrival);
  const [travelStartedAt, setTravelStartedAt] = useState(initialTravelStartedAt);
  const { geolocation, geoError, lastSentAt } = usePositionTracking(
    assignmentId,
    canSend && Boolean(travelStartedAt) && arrival.status !== "CONFIRMED",
    useCallback(
      (assignment: Assignment) => {
        setArrival(assignment.arrival);
        if (assignment.arrival.status === "CONFIRMED") {
          toast({ title: "Arrivée confirmée", description: "Le client est prévenu. Vous pouvez faire le diagnostic." });
          router.refresh();
        }
      },
      [router],
    ),
  );
  const codeForm = canEnterCode && arrival.status !== "CONFIRMED" ? <ArrivalCodeForm assignmentId={assignmentId} /> : null;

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
          Indiquez votre départ : le client est prévenu et votre arrivée est confirmée après {arrival.required_minutes} minutes sur place, ou
          tout de suite avec le code du client.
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
        {codeForm}
      </div>
    ) : (
      <div className="flex flex-col gap-3">
        <p className="text-muted-foreground">Le départ n&apos;est plus possible pour cette mission.</p>
        {codeForm}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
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
            Votre téléphone ne donne pas sa position : saisissez le code donné par le client.
          </p>
        ) : null}
        {geoError ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {geoError}
          </p>
        ) : null}
      </div>
      {codeForm}
    </div>
  );
}
