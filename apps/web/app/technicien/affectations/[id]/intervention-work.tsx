"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { Camera, LoaderCircle, Plus, X } from "lucide-react";

import { ActionNotes } from "@/components/customer/action-notes";
import { MediaThumbnail } from "@/components/media/media-gallery";
import { MediaViewer } from "@/components/media/media-viewer";
import { Button } from "@/components/ui/button";
import { choiceCardClass } from "@/components/ui/choice-card";
import { TextField } from "@/components/ui/field";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { PHOTO_KIND_LABEL, type Intervention, type PhotoKind, type ReportInput } from "@/lib/intervention";
import { mediaKind, type MediaItem } from "@/lib/media";
import {
  addInterventionPhoto,
  closeWithReport,
  completeIntervention,
  removeInterventionPhoto,
  saveInterventionReport,
  startIntervention,
} from "@/lib/technician/intervention-actions";
import type { Assignment, ScheduledStart } from "@/lib/technician/offers";
import { toast } from "@/components/ui/toaster";
import { usePositionTracking } from "./position-tracking";
import { START_CODE_HINT, START_CODE_PATTERN, StartCodeField, cleanStartCode } from "./start-code-field";
import { compressPhoto } from "@/lib/photo-compression";

// T13, intervention (F16) : démarrage, photos avant / après, compte rendu, fin ; ou clôture avec le seul rapport.
// Tout se confirme en ligne (ADR 0013) : la fin prévient le client et déclenche le paiement. L'API décide.

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

function presenceText(presence: ScheduledStart | null, requiredMinutes: number): string {
  switch (presence?.status) {
    case "CONFIRMED":
      return "Présence sur place confirmée : vous pouvez démarrer sans code tant que vous restez sur place.";
    case "CHECKING":
      return presence.confirms_at
        ? `Vous êtes sur place : démarrage sans code possible vers ${timeFormat.format(new Date(presence.confirms_at))} si vous y restez.`
        : `Vous êtes sur place : démarrage sans code possible après ${requiredMinutes} min.`;
    default:
      return `Sans code, restez ${requiredMinutes} minutes sur place : gardez cette page ouverte, votre position part toutes les minutes.`;
  }
}

/**
 * Démarrer : réparation immédiate sans condition ; créneau planifié avec le code à 4 chiffres du client, ou après
 * quelques minutes sur place (l'API compte la présence à partir des positions envoyées).
 */
export function StartIntervention({
  assignmentId,
  scheduled,
  initialPresence,
  canSendPosition,
  requiredMinutes,
}: {
  assignmentId: string;
  scheduled: boolean;
  initialPresence: ScheduledStart | null;
  canSendPosition: boolean;
  requiredMinutes: number;
}) {
  const { run, pending, offline, message, fields, busy } = useOnlineAction();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [presence, setPresence] = useState(initialPresence);
  const lastStatus = useRef(initialPresence?.status);
  const presenceConfirmed = presence?.status === "CONFIRMED";
  const needsCode = scheduled && !presenceConfirmed;
  // La position continue de partir après la présence acquise : l'API exige d'être encore sur place pour démarrer sans code
  const { geolocation, geoError } = usePositionTracking(
    assignmentId,
    scheduled && canSendPosition,
    useCallback((assignment: Assignment) => {
      const next = assignment.scheduled_start;
      if (next?.status === "CONFIRMED" && lastStatus.current !== "CONFIRMED")
        toast({ title: "Présence confirmée", description: "Vous pouvez démarrer l'intervention sans code." });
      lastStatus.current = next?.status;
      setPresence(next);
    }, []),
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const value = cleanStartCode(code);
    if ((needsCode || value) && !START_CODE_PATTERN.test(value)) {
      setError(START_CODE_HINT);
      return;
    }
    setError(undefined);
    run(() => startIntervention(assignmentId, scheduled && value ? value : undefined), "Intervention démarrée");
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      {scheduled ? (
        <StartCodeField
          label={needsCode ? "Code de démarrage" : "Code de démarrage (facultatif)"}
          description="Demandez-le au client : il le voit dans le suivi de sa demande."
          value={code}
          onChange={setCode}
          errorMessage={error ?? fields.start_code}
        />
      ) : null}
      {scheduled ? (
        <div className="flex flex-col gap-2" aria-live="polite">
          <p className={presenceConfirmed ? "font-medium" : "text-sm text-muted-foreground"}>
            {presenceText(presence, requiredMinutes)}
          </p>
          {/* Pas une erreur : le code du client suffit pour démarrer. Information discrète, pas d'alerte rouge. */}
          {!geolocation || geoError ? (
            <p role="status" className="text-sm text-muted-foreground">
              {geoError ?? "Votre téléphone ne donne pas sa position : saisissez le code donné par le client."}
            </p>
          ) : null}
        </div>
      ) : null}
      <ActionNotes offline={offline} what="démarrer" message={message} />
      <Button type="submit" size="touch" className="w-full sm:w-auto" isDisabled={busy} isPending={pending}>
        {pending ? "Démarrage…" : "Démarrer l'intervention"}
      </Button>
    </form>
  );
}

type PartRow = { key: string; label: string; reference: string; quantity: string };

const newKey = () => crypto.randomUUID();

function toInput(workDone: string, backInService: boolean | null, remark: string, parts: PartRow[]) {
  return {
    work_done: workDone.trim(),
    back_in_service: backInService,
    remark: remark.trim() || undefined,
    replaced_parts: parts
      .filter((part) => part.label.trim() || part.reference.trim())
      .map((part) => ({
        label: part.label.trim(),
        reference: part.reference.trim() || undefined,
        quantity: Number(part.quantity.replace(",", ".")),
      })),
  };
}

/** Photos, compte rendu et fin d'une intervention démarrée. */
export function InterventionWork({
  assignmentId,
  intervention,
  quoteParts,
}: {
  assignmentId: string;
  intervention: Intervention;
  /** Pièces du devis, proposées tant que le compte rendu n'a jamais été enregistré. */
  quoteParts: { label: string; quantity: number }[];
}) {
  const action = useOnlineAction();
  const { run, pending, offline, message, busy } = action;
  const can = (name: string) => intervention.allowed_actions.includes(name);

  const neverSaved = intervention.work_done === null;
  const initialParts: PartRow[] = (
    neverSaved
      ? quoteParts.map((part) => ({ label: part.label, reference: "", quantity: String(part.quantity) }))
      : intervention.replaced_parts.map((part) => ({
          label: part.label,
          reference: part.reference ?? "",
          quantity: String(part.quantity),
        }))
  ).map((part) => ({ ...part, quantity: part.quantity.replace(".", ","), key: newKey() }));

  const [workDone, setWorkDone] = useState(intervention.work_done ?? "");
  const [backInService, setBackInService] = useState<boolean | null>(intervention.back_in_service);
  const [remark, setRemark] = useState(intervention.remark ?? "");
  const [parts, setParts] = useState<PartRow[]>(initialParts);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [confirming, setConfirming] = useState(false);
  const [saved, setSaved] = useState(() =>
    JSON.stringify(
      toInput(intervention.work_done ?? "", intervention.back_in_service, intervention.remark ?? "", neverSaved ? [] : initialParts),
    ),
  );
  const completeKey = useRef<string | null>(null);

  const current = toInput(workDone, backInService, remark, parts);
  const dirty = JSON.stringify(current) !== saved;

  function validate(): ReportInput | null {
    const found: Record<string, string> = {};
    if (!current.work_done) found.work_done = "Décrivez les travaux faits.";
    if (current.back_in_service === null) found.back_in_service = "Indiquez si l'équipement fonctionne.";
    parts.forEach((part) => {
      if (!part.label.trim() && !part.reference.trim()) return;
      if (!part.label.trim()) found[`label-${part.key}`] = "Nommez la pièce.";
      const quantity = Number(part.quantity.replace(",", "."));
      if (!(quantity > 0)) found[`quantity-${part.key}`] = "Quantité supérieure à 0.";
    });
    setErrors(found);
    if (Object.keys(found).length > 0 || current.back_in_service === null) return null;
    return { ...current, back_in_service: current.back_in_service };
  }

  function save(event?: FormEvent) {
    event?.preventDefault();
    if (busy) return;
    const input = validate();
    if (!input) return;
    const snapshot = JSON.stringify(current);
    run(() => saveInterventionReport(assignmentId, input), "Compte rendu enregistré", () => setSaved(snapshot));
  }

  function complete() {
    if (busy) return;
    const input = validate();
    if (!input) {
      setConfirming(false);
      return;
    }
    completeKey.current ??= crypto.randomUUID();
    const key = completeKey.current;
    const mustSave = dirty;
    const snapshot = JSON.stringify(current);
    run(
      async () => {
        if (mustSave) {
          const result = await saveInterventionReport(assignmentId, input);
          if (!result.ok) return result;
          setSaved(snapshot);
        }
        return completeIntervention(assignmentId, key);
      },
      "Intervention terminée",
      () => setConfirming(false),
    );
  }

  const setPart = (key: string, patch: Partial<PartRow>) =>
    setParts((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  return (
    <div className="flex flex-col gap-8">
      <InterventionPhotos assignmentId={assignmentId} intervention={intervention} />

      <form onSubmit={save} className="flex flex-col gap-6" noValidate>
        <h3 className="text-lg font-semibold">Compte rendu</h3>
        <TextField
          multiline
          label="Travaux faits"
          description="En termes simples : le client le lira."
          value={workDone}
          onChange={setWorkDone}
          maxLength={4000}
          errorMessage={errors.work_done ?? action.fields.work_done}
        />

        <fieldset className="flex flex-col gap-2" aria-describedby={errors.back_in_service ? "service-error" : undefined}>
          <legend className="mb-2 font-medium">L&apos;équipement fonctionne-t-il ?</legend>
          {[
            { value: true, label: "Oui, remis en service" },
            { value: false, label: "Non, pas encore" },
          ].map((option) => (
            <label key={option.label} className={choiceCardClass(backInService === option.value)}>
              <input
                type="radio"
                name="back-in-service"
                className="size-5 accent-primary"
                checked={backInService === option.value}
                onChange={() => setBackInService(option.value)}
              />
              {option.label}
            </label>
          ))}
          {errors.back_in_service ? (
            <p id="service-error" role="alert" className="text-sm text-destructive">
              {errors.back_in_service}
            </p>
          ) : null}
        </fieldset>

        <fieldset className="flex min-w-0 flex-col gap-3">
          <legend className="mb-2 font-medium">Pièces remplacées</legend>
          {parts.length === 0 ? <p className="text-sm text-muted-foreground">Aucune pièce.</p> : null}
          <ul className="flex flex-col divide-y divide-border border-y border-border empty:hidden">
            {parts.map((part, index) => (
              <li key={part.key} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start">
                <TextField
                  label={`Pièce ${index + 1}`}
                  className="min-w-0 flex-1"
                  value={part.label}
                  onChange={(label) => setPart(part.key, { label })}
                  maxLength={200}
                  errorMessage={errors[`label-${part.key}`]}
                />
                <div className="flex items-start gap-3">
                  <TextField
                    label="Référence"
                    optional
                    className="min-w-0 flex-1 sm:w-32 sm:flex-none"
                    value={part.reference}
                    onChange={(reference) => setPart(part.key, { reference })}
                    maxLength={100}
                  />
                  <TextField
                    label="Qté"
                    className="w-20"
                    inputMode="decimal"
                    value={part.quantity}
                    onChange={(quantity) => setPart(part.key, { quantity })}
                    errorMessage={errors[`quantity-${part.key}`]}
                  />
                  <Button
                    variant="ghost"
                    size="touch"
                    className="mt-7 shrink-0 px-3"
                    aria-label={`Retirer la pièce ${index + 1}`}
                    onPress={() => setParts((rows) => rows.filter((row) => row.key !== part.key))}
                  >
                    <X aria-hidden="true" className="size-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <Button
            variant="ghost"
            size="touch"
            className="-ml-4 self-start"
            onPress={() => setParts((rows) => [...rows, { key: newKey(), label: "", reference: "", quantity: "1" }])}
          >
            <Plus aria-hidden="true" className="size-4" />
            Ajouter une pièce
          </Button>
        </fieldset>

        <TextField
          multiline
          optional
          label="Remarque"
          description="Réserve, conseil d'utilisation, suite à prévoir."
          value={remark}
          onChange={setRemark}
          maxLength={1000}
          errorMessage={action.fields.remark}
        />

        <ActionNotes offline={offline} what="enregistrer ou terminer" message={message} />

        {confirming ? (
          <div className="flex flex-col gap-3 border-l-2 border-primary pl-4">
            <p className="font-medium">Terminer l&apos;intervention ?</p>
            <p className="text-sm text-muted-foreground">
              La demande est clôturée et le client reçoit le compte rendu. Il ne sera plus modifiable.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button size="touch" isDisabled={busy} onPress={complete} isPending={pending}>
                {pending ? "Envoi…" : "Confirmer la fin"}
              </Button>
              <Button variant="outline" size="touch" isDisabled={pending} onPress={() => setConfirming(false)}>
                Annuler
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              size="touch"
              isDisabled={busy}
              onPress={() => {
                if (validate()) setConfirming(true);
              }}
            >
              Terminer l&apos;intervention
            </Button>
            {can("save_report") ? (
              <Button type="submit" variant="outline" size="touch" isDisabled={busy || !dirty} isPending={pending}>
                {pending ? "Enregistrement…" : dirty ? "Enregistrer" : "Enregistré"}
              </Button>
            ) : null}
          </div>
        )}
      </form>
    </div>
  );
}

/** Photos avant / après : ajout (une à la fois, 10 Mo au plus) et retrait tant que l'intervention n'est pas finie. */
function InterventionPhotos({ assignmentId, intervention }: { assignmentId: string; intervention: Intervention }) {
  const { run, offline, message, busy, pending } = useOnlineAction();
  const [uploading, setUploading] = useState<{ kind: PhotoKind; name: string } | null>(null);
  const inputs = { BEFORE: useRef<HTMLInputElement>(null), AFTER: useRef<HTMLInputElement>(null) };
  const canAdd = intervention.allowed_actions.includes("add_photo");
  const canRemove = intervention.allowed_actions.includes("remove_photo");
  const [viewing, setViewing] = useState<{ kind: PhotoKind; index: number } | null>(null);
  const mediaOf = (photo: Intervention["photos"][number]): MediaItem => ({
    src: `/bff/technicien/missions/${encodeURIComponent(assignmentId)}/photos/${encodeURIComponent(photo.id)}`,
    kind: mediaKind(photo.mime_type),
    name: photo.original_name,
    expired: photo.expired,
  });
  const viewed = viewing ? intervention.photos.filter((photo) => photo.kind === viewing.kind).map(mediaOf) : [];

  function add(kind: PhotoKind, file: File) {
    const key = crypto.randomUUID();
    setUploading({ kind, name: file.name });
    // Compression dans l'action : la vignette d'envoi et l'indicateur la couvrent
    run(async () => {
      const data = new FormData();
      data.set("file", await compressPhoto(file));
      return addInterventionPhoto(assignmentId, kind, data, key);
    }, "Photo ajoutée", () => {
      const input = inputs[kind].current;
      if (input) input.value = "";
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <MediaViewer
        items={viewed}
        index={viewing ? Math.min(viewing.index, viewed.length - 1) : null}
        onIndexChange={(index) => setViewing((current) => (current ? { ...current, index } : current))}
        onClose={() => setViewing(null)}
      />
      {(["BEFORE", "AFTER"] as const).map((kind) => {
        const photos = intervention.photos.filter((photo) => photo.kind === kind);
        const title = `Photos ${PHOTO_KIND_LABEL[kind].toLowerCase()}`;
        return (
          <div key={kind} className="flex flex-col gap-2">
            <h3 className="text-lg font-semibold">{title}</h3>
            {photos.length === 0 && !(pending && uploading?.kind === kind) ? (
              <p className="text-sm text-muted-foreground">
                {kind === "BEFORE" ? "L'état trouvé en arrivant." : "Le travail terminé."}
              </p>
            ) : (
              <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {photos.map((photo, index) => (
                  <li key={photo.id} className="relative motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95">
                    <MediaThumbnail item={mediaOf(photo)} onOpen={() => setViewing({ kind, index })} />
                    {canRemove ? (
                      <button
                        type="button"
                        aria-label={`Retirer ${photo.original_name}`}
                        disabled={busy}
                        onClick={() => run(() => removeInterventionPhoto(assignmentId, photo.id), "Photo retirée")}
                        className="absolute top-1 right-1 flex size-11 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50"
                      >
                        <span className="flex size-8 items-center justify-center rounded-full bg-background/90 text-destructive shadow-md">
                          <X aria-hidden="true" className="size-4" />
                        </span>
                      </button>
                    ) : null}
                  </li>
                ))}
                {pending && uploading?.kind === kind ? (
                  <li
                    role="status"
                    aria-label={`Envoi de ${uploading.name}`}
                    className="flex aspect-square items-center justify-center rounded-xl bg-muted text-muted-foreground"
                  >
                    <LoaderCircle aria-hidden="true" className="size-5 motion-safe:animate-spin" />
                  </li>
                ) : null}
              </ul>
            )}
            {canAdd ? (
              <>
                <input
                  ref={inputs[kind]}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) add(kind, file);
                  }}
                />
                <Button
                  variant="outline"
                  size="touch"
                  className="self-start"
                  isDisabled={busy}
                  isPending={pending && uploading?.kind === kind}
                  onPress={() => inputs[kind].current?.click()}
                >
                  {pending && uploading?.kind === kind ? null : <Camera aria-hidden="true" data-icon="inline-start" />}
                  Ajouter une photo {PHOTO_KIND_LABEL[kind].toLowerCase()}
                </Button>
              </>
            ) : null}
          </div>
        );
      })}
      <ActionNotes offline={offline} what="envoyer une photo" message={message} />
    </div>
  );
}

/** Sans devis, devis refusé ou expiré : clôturer la mission avec le seul rapport de diagnostic. */
export function CloseWithReport({ assignmentId }: { assignmentId: string }) {
  const router = useRouter();
  const { run, pending, offline, message, busy } = useOnlineAction();
  const [confirming, setConfirming] = useState(false);
  const key = useRef<string | null>(null);

  function close() {
    key.current ??= crypto.randomUUID();
    const idempotencyKey = key.current;
    run(() => closeWithReport(assignmentId, idempotencyKey), "Mission clôturée", () =>
      router.replace("/technicien/affectations"),
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <ActionNotes offline={offline} what="clôturer" message={message} />
      {confirming ? (
        <div className="flex flex-col gap-3 border-l-2 border-primary pl-4">
          <p className="font-medium">Clôturer avec le rapport ?</p>
          <p className="text-sm text-muted-foreground">
            La demande est terminée et le client garde votre rapport de diagnostic.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button size="touch" isDisabled={busy} onPress={close} isPending={pending}>
              {pending ? "Envoi…" : "Confirmer la clôture"}
            </Button>
            <Button variant="outline" size="touch" isDisabled={pending} onPress={() => setConfirming(false)}>
              Annuler
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="outline" size="touch" className="w-full sm:w-auto" isDisabled={busy} onPress={() => setConfirming(true)}>
          Clôturer avec le rapport
        </Button>
      )}
    </div>
  );
}
