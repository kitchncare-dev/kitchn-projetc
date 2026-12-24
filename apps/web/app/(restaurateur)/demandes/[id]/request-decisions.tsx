"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { sendRequest, uploadRequestPhoto } from "@/lib/customer/new-request-actions";
import {
  acceptPriceIncrease,
  cancelRequest,
  declinePriceIncrease,
  deleteRequest,
  relaunchRequest,
} from "@/lib/customer/request-actions";
import { toast } from "@/components/ui/toaster";
import { useIsOffline } from "@/lib/offline/connection";
import { formatCents } from "@/lib/quote";

import { useOnlineAction } from "@/lib/customer/use-online-action";
import { REQUESTS_KEY, withoutRequest, type RequestsPage } from "@/lib/customer/requests";
import { compressPhoto } from "@/lib/photo-compression";

// Décisions sur la demande elle-même (R03) : envoi d'un brouillon, photo, hausse des frais, annulation.
// Toutes confirmées en ligne (ADR 0013) ; les boutons restent visibles mais inactifs hors ligne.

function Failure({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="text-sm font-medium text-destructive">
      {message}
    </p>
  ) : null;
}

function OfflineNote({ offline, what }: { offline: boolean; what: string }) {
  return offline ? (
    <p role="status" className="text-sm text-muted-foreground">
      Connexion nécessaire pour {what}.
    </p>
  ) : null;
}

/** Brouillon : envoyer aux techniciens, ajouter une photo. */
export function DraftActions({ requestId, canSubmit, canAddPhoto }: { requestId: string; canSubmit: boolean; canAddPhoto: boolean }) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  // Même clé à chaque nouvel essai du même envoi ou de la même photo (ADR 0013).
  const submitKey = useRef<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // Action en cours, pour n'animer que le bouton concerné.
  const [action, setAction] = useState<"submit" | "photo" | null>(null);

  function submit() {
    setAction("submit");
    submitKey.current ??= crypto.randomUUID();
    const key = submitKey.current;
    run(() => sendRequest(requestId, key), "Demande envoyée");
  }

  function addPhoto(file: File) {
    setAction("photo");
    const key = crypto.randomUUID();
    // Compression dans l'action : l'indicateur d'envoi la couvre
    run(async () => {
      const data = new FormData();
      data.set("file", await compressPhoto(file));
      return uploadRequestPhoto(requestId, data, key);
    }, "Photo ajoutée", () => {
      if (fileInput.current) fileInput.current.value = "";
    });
  }

  if (!canSubmit && !canAddPhoto) return null;
  return (
    <div className="flex flex-col gap-3">
      <OfflineNote offline={offline} what="envoyer la demande" />
      <Failure message={message} />
      <div className="flex flex-col gap-2 sm:flex-row">
        {canSubmit ? (
          <Button size="touch" isDisabled={busy} onPress={submit} isPending={pending && action === "submit"}>
            {pending && action === "submit" ? "Envoi…" : "Envoyer"}
          </Button>
        ) : null}
        {canAddPhoto ? (
          <>
            <input
              ref={fileInput}
              type="file"
              accept="image/*,application/pdf"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) addPhoto(file);
              }}
            />
            <Button
              variant="outline"
              size="touch"
              isDisabled={busy}
              isPending={pending && action === "photo"}
              onPress={() => fileInput.current?.click()}
            >
              {pending && action === "photo" ? "Envoi de la photo…" : "Ajouter une photo"}
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}

/** Relance plus chère proposée (urgence sans réponse) : accepter les nouveaux frais ou garder le prix. */
export function PriceIncreaseDecision({
  requestId,
  currentFee,
  newFee,
  currency,
}: {
  requestId: string;
  currentFee: number | null;
  newFee: number | null;
  currency: string;
}) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  return (
    <div className="flex flex-col gap-3">
      <OfflineNote offline={offline} what="répondre" />
      <Failure message={message} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button size="touch" isDisabled={busy} onPress={() => run(() => acceptPriceIncrease(requestId), "Nouveaux frais acceptés")} isPending={pending}>
          {pending ? "Envoi…" : newFee !== null ? `Accepter ${formatCents(newFee, currency)}` : "Accepter"}
        </Button>
        <Button variant="outline" size="touch" isDisabled={busy} onPress={() => run(() => declinePriceIncrease(requestId), "Prix actuel conservé")}>
          {currentFee !== null ? `Garder ${formatCents(currentFee, currency)}` : "Garder le prix actuel"}
        </Button>
      </div>
    </div>
  );
}

/** Annulation, confirmée en deux temps avec un motif facultatif. */
export function CancelRequest({ requestId, free = false }: { requestId: string; free?: boolean }) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");

  if (!confirming)
    return (
      <Button variant="ghost" size="touch" className="-ml-4 self-start px-4 text-destructive" onPress={() => setConfirming(true)}>
        Annuler la demande
      </Button>
    );
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <p className="font-medium">Annuler cette demande ?</p>
      {free ? (
        <p className="text-sm text-muted-foreground">
          Le technicien n&apos;est pas arrivé à l&apos;heure prévue : l&apos;annulation est sans frais. Il est prévenu.
        </p>
      ) : null}
      <TextField label="Motif" optional multiline value={reason} onChange={setReason} maxLength={1000} inputClassName="min-h-20" />
      <OfflineNote offline={offline} what="annuler" />
      <Failure message={message} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button
          variant="destructive"
          size="touch"
          isDisabled={busy}
          onPress={() => run(() => cancelRequest(requestId, reason), "Demande annulée", () => setConfirming(false))}
         isPending={pending}>
          {pending ? "Annulation…" : "Annuler la demande"}
        </Button>
        <Button variant="outline" size="touch" isDisabled={pending} onPress={() => setConfirming(false)}>
          Retour
        </Button>
      </div>
    </div>
  );
}

/**
 * Aucun technicien : relancer la recherche (nouvelle recherche depuis les plus proches, frais recalculés au
 * barème du moment, affichés sur le bouton). Confirmée en ligne : elle prévient des techniciens (ADR 0013).
 */
export function RelaunchRequest({
  requestId,
  newFee,
  currency,
  secondary,
}: {
  requestId: string;
  newFee: number | null;
  currency: string;
  /** Une relance plus chère est aussi proposée : ce bouton passe au second plan. */
  secondary: boolean;
}) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  // Même clé à chaque nouvel essai : jamais deux relances après une réponse perdue.
  const key = useRef<string | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <OfflineNote offline={offline} what="relancer la demande" />
      <Failure message={message} />
      <Button
        variant={secondary ? "outline" : "default"}
        size="touch"
        className="sm:self-start"
        isDisabled={busy}
        isPending={pending}
        onPress={() => {
          key.current ??= crypto.randomUUID();
          const idempotencyKey = key.current;
          run(() => relaunchRequest(requestId, idempotencyKey), "Recherche relancée");
        }}
      >
        {pending ? "Relance…" : newFee !== null ? `Relancer la recherche (${formatCents(newFee, currency)})` : "Relancer la recherche"}
      </Button>
    </div>
  );
}

/**
 * Suppression d'un brouillon ou d'une demande sans technicien, confirmée en deux temps : la demande disparaît de
 * la liste (l'équipement est libéré pour une nouvelle demande). Retour à la liste ensuite.
 */
export function DeleteRequest({ requestId, draft }: { requestId: string; draft: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const what = draft ? "le brouillon" : "la demande";

  function remove() {
    setMessage(null);
    startTransition(async () => {
      const result = await deleteRequest(requestId);
      if (result.ok) {
        toast({ title: draft ? "Brouillon supprimé" : "Demande supprimée" });
        queryClient.setQueriesData<RequestsPage>({ queryKey: [REQUESTS_KEY] }, (page) => withoutRequest(page, requestId));
        router.replace("/demandes");
        return;
      }
      setMessage(result.message);
      if (result.kind === "conflict") router.refresh();
    });
  }

  if (!confirming)
    return (
      <Button variant="ghost" size="touch" className="-ml-4 self-start px-4 text-destructive" onPress={() => setConfirming(true)}>
        Supprimer {what}
      </Button>
    );
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <p className="font-medium">Supprimer {what} ?</p>
      <p className="text-sm text-muted-foreground">
        Elle disparaît de vos demandes. Vous pourrez en créer une nouvelle pour cet équipement.
      </p>
      <OfflineNote offline={offline} what="supprimer" />
      <Failure message={message} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button variant="destructive" size="touch" isDisabled={pending || offline} isPending={pending} onPress={remove}>
          {pending ? "Suppression…" : `Supprimer ${what}`}
        </Button>
        <Button variant="outline" size="touch" isDisabled={pending} onPress={() => setConfirming(false)}>
          Garder
        </Button>
      </div>
    </div>
  );
}
