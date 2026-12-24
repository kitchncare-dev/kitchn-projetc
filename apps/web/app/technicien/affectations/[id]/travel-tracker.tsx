"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useCallback, useRef, useState, useTransition } from "react";
import { KeyRound, Navigation } from "lucide-react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { Notice } from "@/components/ui/notice";
import { Plate } from "@/components/ui/plate";
import { Status } from "@/components/ui/status";
import { toast } from "@/components/ui/toaster";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { useIsOffline } from "@/lib/offline/connection";
import { arriveWithCode, confirmOnTheWay, startTravel, withdrawMission } from "@/lib/technician/mission-actions";
import type { Arrival, Assignment } from "@/lib/technician/offers";
import { usePositionTracking } from "./position-tracking";
import { START_CODE_HINT, START_CODE_PATTERN, StartCodeField, cleanStartCode } from "./start-code-field";

// T13, trajet et arrivée (F14) : « Je pars » prévient le client ; la position est ensuite envoyée chaque minute tant
// que la page est ouverte. L'arrivée est confirmée par l'API après 10 minutes sur place, ou tout de suite avec le
// code à 4 chiffres que le client donne au technicien. Confirmé en ligne (ADR 0013) : jamais mis en file.
// R24 : au départ, l'API prévoit une heure d'arrivée (trajet estimé + marge) ; une fois dépassée sans progression,
// elle demande « Êtes-vous toujours en route ? » ; sans réponse dans le délai, la mission est proposée à d'autres.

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

type Lateness = NonNullable<Assignment["lateness"]>;
type Fix = { latitude: number; longitude: number; accuracy_m?: number };

/** Position actuelle, si le téléphone la partage vite (5 s au plus) ; sinon l'API se sert de l'adresse de départ. */
function currentFix(): Promise<Fix | undefined> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy_m: Math.min(100_000, Math.round(position.coords.accuracy)),
        }),
      () => resolve(undefined),
      { timeout: 5_000, maximumAge: 120_000 },
    );
  });
}

/** Se désister avant d'arriver (R24) : confirmation, puis retour à la liste des missions. */
function WithdrawMission({ assignmentId }: { assignmentId: string }) {
  const router = useRouter();
  const { run, pending, offline, message, busy } = useOnlineAction();
  const [confirming, setConfirming] = useState(false);

  if (!confirming)
    return (
      <Button variant="destructive" className="-ml-4 self-start" onPress={() => setConfirming(true)}>
        Me désister
      </Button>
    );
  return (
    <Confirm
      title="Vous désister de cette mission ?"
      actions={
        <>
          <Button
            variant="danger"
            size="touch"
            isDisabled={busy}
            isPending={pending}
            onPress={() => run(() => withdrawMission(assignmentId), "Mission abandonnée", () => router.push("/technicien/affectations"))}
          >
            {pending ? "Envoi…" : "Me désister"}
          </Button>
          <Button variant="outline" size="touch" isDisabled={pending} onPress={() => setConfirming(false)}>
            Retour
          </Button>
        </>
      }
    >
      <p>La demande est proposée aussitôt aux autres techniciens. Aucun frais de déplacement ne vous est dû.</p>
      <ActionNotes offline={offline} what="vous désister" message={message} />
    </Confirm>
  );
}

/** « Êtes-vous toujours en route ? » (R24) : à confirmer avant l'heure indiquée. */
function LateCheck({
  assignmentId,
  replyBefore,
  onConfirmed,
}: {
  assignmentId: string;
  replyBefore: string;
  onConfirmed: (lateness: Lateness | undefined) => void;
}) {
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  function confirm() {
    setMessage(null);
    startTransition(async () => {
      const result = await confirmOnTheWay(assignmentId, await currentFix());
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      onConfirmed(result.data.lateness);
      const expected = result.data.lateness?.expected_arrival_at;
      toast({
        title: "Merci, le client est prévenu",
        description: expected ? `Nouvelle arrivée prévue vers ${timeFormat.format(new Date(expected))}.` : undefined,
      });
    });
  }

  return (
    <Notice
      tone="warning"
      role="alert"
      title="Êtes-vous toujours en route ?"
      action={
        <div className="flex flex-col gap-3">
          <ActionNotes offline={offline} what="confirmer" message={message} />
          <Button size="touch" className="w-full sm:w-auto" isDisabled={pending || offline} isPending={pending} onPress={confirm}>
            <Navigation aria-hidden="true" />
            {pending ? "Envoi…" : "Je suis toujours en route"}
          </Button>
        </div>
      }
    >
      Votre heure d&apos;arrivée prévue est dépassée. Confirmez avant {timeFormat.format(new Date(replyBefore))}, sinon la demande
      sera proposée à d&apos;autres techniciens.
    </Notice>
  );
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
        <KeyRound aria-hidden="true" />
        {pending ? "Vérification…" : "Valider mon arrivée"}
      </Button>
    </form>
  );
}

export function TravelTracker({
  assignmentId,
  initialArrival,
  initialTravelStartedAt,
  initialLateness,
  canStart,
  canSend,
  canEnterCode,
  canWithdraw,
}: {
  assignmentId: string;
  initialArrival: Arrival;
  initialTravelStartedAt: string | null;
  initialLateness?: Lateness;
  canStart: boolean;
  canSend: boolean;
  canEnterCode: boolean;
  canWithdraw: boolean;
}) {
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [arrival, setArrival] = useState(initialArrival);
  const [travelStartedAt, setTravelStartedAt] = useState(initialTravelStartedAt);
  const [lateness, setLateness] = useState(initialLateness);
  // Le statut du fronton est rendu par le serveur : la page est relue à chaque changement d'étape, pas à chaque position
  const shownStatus = useRef(initialArrival.status);
  const { geolocation, geoError, lastSentAt } = usePositionTracking(
    assignmentId,
    canSend && Boolean(travelStartedAt) && arrival.status !== "CONFIRMED",
    useCallback(
      (assignment: Assignment) => {
        setArrival(assignment.arrival);
        setLateness(assignment.lateness);
        if (assignment.arrival.status === "CONFIRMED") {
          toast({ title: "Arrivée confirmée", description: "Le client est prévenu. Vous pouvez faire le diagnostic." });
        }
        if (assignment.arrival.status !== shownStatus.current) {
          shownStatus.current = assignment.arrival.status;
          router.refresh();
        }
      },
      [router],
    ),
  );
  const codeForm = canEnterCode && arrival.status !== "CONFIRMED" ? <ArrivalCodeForm assignmentId={assignmentId} /> : null;
  const withdrawal = canWithdraw && arrival.status !== "CONFIRMED" ? <WithdrawMission assignmentId={assignmentId} /> : null;

  function start() {
    if (offline) {
      toast({ tone: "error", title: "Connexion nécessaire", description: "Le départ se signale avec du réseau." });
      return;
    }
    startTransition(async () => {
      const result = await startTravel(assignmentId, await currentFix());
      if (!result.ok) {
        toast({ tone: "error", title: "Départ non enregistré", description: result.message });
        return;
      }
      setTravelStartedAt(result.data.travel_started_at);
      setArrival(result.data.arrival);
      setLateness(result.data.lateness);
      const expected = result.data.lateness?.expected_arrival_at;
      toast({
        title: "Bonne route",
        description: expected
          ? `Le client est prévenu. Arrivée prévue vers ${timeFormat.format(new Date(expected))}.`
          : "Le client est prévenu de votre départ.",
      });
      shownStatus.current = result.data.arrival.status;
      router.refresh();
    });
  }

  if (arrival.status === "CONFIRMED") {
    return (
      <Status tone="done" className="text-base">
        {arrivalText(arrival)}
      </Status>
    );
  }

  if (!travelStartedAt) {
    return canStart ? (
      <div className="flex flex-col gap-4">
        <p>
          Indiquez votre départ : le client est prévenu et votre arrivée est confirmée après {arrival.required_minutes} minutes sur place, ou
          tout de suite avec le code du client.
        </p>
        {offline ? (
          <p role="status" className="text-sm text-muted-foreground">
            Connexion nécessaire pour signaler votre départ.
          </p>
        ) : null}
        <Button size="touch" className="w-full sm:w-auto" isDisabled={pending || offline} onPress={start}>
          <Navigation aria-hidden="true" />
          {pending ? "Envoi…" : "Je pars"}
        </Button>
        {codeForm}
        {withdrawal}
      </div>
    ) : (
      <div className="flex flex-col gap-3">
        <p className="text-muted-foreground">Le départ n&apos;est plus possible pour cette mission.</p>
        {codeForm}
        {withdrawal}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3" aria-live="polite">
        <Plate
          items={[
            { label: "Parti à", value: timeFormat.format(new Date(travelStartedAt)) },
            {
              label: "Arrivée prévue",
              value: lateness?.expected_arrival_at ? `vers ${timeFormat.format(new Date(lateness.expected_arrival_at))}` : null,
            },
            { label: "Retard", value: lateness?.late_since ? "Signalé au client" : null, wide: true },
          ]}
        />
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
      {lateness?.reply_before ? (
        <LateCheck assignmentId={assignmentId} replyBefore={lateness.reply_before} onConfirmed={setLateness} />
      ) : null}
      {codeForm}
      {withdrawal}
    </div>
  );
}
