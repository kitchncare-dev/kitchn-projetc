"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { Camera, LoaderCircle, MessageSquare, Play, RotateCcw, Video, X } from "lucide-react";
import { cn } from "cn";

import { ExpiredTile, PendingVideoTile } from "@/components/media/media-gallery";
import { MediaViewer } from "@/components/media/media-viewer";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { TextField } from "@/components/ui/field";
import { MediaPicker } from "@/components/ui/media-picker";
import { formatDuration, isViewable, storedMediaItem, type MediaItem } from "@/lib/media";
import { bffGet, SessionLostError } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import { useAdaptivePolling } from "@/lib/offline/use-adaptive-polling";
import { compressPhoto } from "@/lib/photo-compression";
import {
  MESSAGE_MAX_LENGTH,
  MESSAGE_PHOTO_MAX_BYTES,
  type Conversation as ConversationData,
  type Message,
  type MessageSide,
  type SendResult,
} from "@/lib/messages/types";
import { videoCapabilities } from "@/lib/video-actions";
import { checkVideo, uploadVideo, type VideoCapabilities, type VideoTarget } from "@/lib/video-upload";

// Messagerie liée à une demande (F22), commune à R03 (restaurateur) et T13 (technicien). Messagerie ouverte,
// seuls les nouveaux messages sont relus, toutes les 5 secondes pendant un échange, puis jusqu'à 15 secondes quand
// rien n'arrive ; avec le temps réel, dès qu'un message est annoncé (ADR 0027). Un envoi prévient l'autre côté : il se confirme en ligne, jamais mis en file
// (ADR 0013). Le message apparaît tout de suite, marqué « Envoi… », puis « Non envoyé » avec Réessayer en cas
// d'échec. L'API décide si l'on peut écrire (allowed_actions) ; un message n'est jamais modifié.
// Vidéo (ADR 0026, 45 s) : déposée directement au stockage avec sa progression, puis convertie en quelques minutes ;
// la relecture périodique fait passer la bulle de « Vidéo en préparation » à la vidéo lisible.

const POLL_MS = 5_000;
const POLL_MAX_MS = 15_000;
const LIVE_TYPES = ["conversation.changed"] as const;
const COUNTER_FROM = MESSAGE_MAX_LENGTH - 200;

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
const dayFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" });
const dayKey = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" });

function when(iso: string): string {
  const date = new Date(iso);
  const time = timeFormat.format(date);
  return dayKey.format(date) === dayKey.format(new Date()) ? time : `${dayFormat.format(date)}, ${time}`;
}

type Pending = {
  key: string;
  body: string;
  photo: File | null;
  video: File | null;
  /** Part de la vidéo déjà déposée, de 0 à 1. */
  progress?: number;
  status: "sending" | "failed";
  error?: string;
};

export type ConversationProps = {
  /** Conversation lue par le serveur au chargement de la page. */
  initial: ConversationData;
  /** Côté de la personne connectée : ses messages et ceux de son équipe s'alignent à droite. */
  viewerSide: MessageSide;
  /** Qui lit de l'autre côté, pour les textes (« le technicien », « le restaurant »). */
  counterpart: string;
  /** Route /bff de lecture de la conversation ; la photo d'un message est à `${href}/{id}`. */
  href: string;
  /** Identifiant annoncé par le temps réel : la demande (restaurateur) ou l'affectation (technicien). */
  liveId: string;
  /** Action serveur d'envoi (confirmée en ligne). */
  send: (formData: FormData, key: string) => Promise<SendResult>;
  /** Messagerie à l'écran (plein écran) : les messages reçus sont lus ; appelé après chaque lecture enregistrée. */
  onRead?: () => void;
  /** Conversation où l'on peut envoyer une vidéo (ADR 0026) ; sans elle, photos seulement. */
  videoTarget?: VideoTarget;
};

export function Conversation({ initial, viewerSide, counterpart, href, liveId, send, onRead, videoTarget }: ConversationProps) {
  const photoHref = (messageId: string) => `${href}/${encodeURIComponent(messageId)}`;
  const [data, setData] = useState(initial);
  const [pending, setPending] = useState<Pending[]>([]);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const offline = useIsOffline();
  const canSend = data.allowed_actions.includes("send_message");
  // Vidéos disponibles (bucket et job configurés) : demandé une fois, en ligne, si l'on peut écrire
  const [videos, setVideos] = useState<VideoCapabilities | null>(null);
  useEffect(() => {
    if (!canSend || !videoTarget || offline || videos) return;
    let active = true;
    void videoCapabilities().then((capabilities) => {
      if (active && capabilities?.enabled) setVideos(capabilities);
    });
    return () => {
      active = false;
    };
  }, [canSend, videoTarget, offline, videos]);

  // Dernier message reçu du serveur (pas ceux que l'on vient d'envoyer) : la relecture repart de là
  const cursor = useRef(initial.items.at(-1)?.id);
  /** Relit la conversation, ou seulement la suite ; renvoie `true` si quelque chose a changé. */
  const refresh = useCallback(
    async (signal?: AbortSignal, onlyNew = false): Promise<boolean> => {
      try {
        const after = onlyNew ? cursor.current : undefined;
        const next = await bffGet<ConversationData>(after ? `${href}?apres=${encodeURIComponent(after)}` : href, signal);
        const before = cursor.current;
        cursor.current = next.items.at(-1)?.id ?? before;
        setData((current) => merge(current, next));
        setRefreshError(null);
        return cursor.current !== before;
      } catch (cause) {
        if (signal?.aborted) return false;
        setRefreshError(
          cause instanceof SessionLostError
            ? "Votre session a expiré : rechargez la page pour voir les nouveaux messages."
            : "Nouveaux messages indisponibles pour le moment.",
        );
        return false;
      }
    },
    [href],
  );

  // Une vidéo en préparation change d'état sans nouveau message : la conversation entière est relue jusque-là
  const converting = data.items.some((message) => ["PENDING", "PROCESSING"].includes(message.photo?.status ?? ""));
  const wake = useAdaptivePolling((signal) => refresh(signal, !converting), {
    enabled: data.open && !offline,
    baseMs: POLL_MS,
    maxMs: POLL_MAX_MS,
    // La fin d'une conversion n'est pas annoncée : on garde le relevé jusque-là
    liveTypes: converting ? undefined : LIVE_TYPES,
    liveId,
  });

  // La messagerie est à l'écran : les messages de l'autre côté sont lus (à l'ouverture, puis à chaque arrivée).
  // Sans réseau, rien n'est envoyé : la pastille reviendra à la prochaine lecture de la conversation.
  const received = data.items.filter((message) => message.author_side !== viewerSide).length;
  useEffect(() => {
    if (offline) return;
    const controller = new AbortController();
    fetch(`${href}/read`, { method: "POST", signal: controller.signal })
      .then((response) => {
        if (response.ok) onRead?.();
      })
      .catch(() => {});
    return () => controller.abort();
  }, [href, received, offline, onRead]);

  async function deliver(item: Pending) {
    wake();
    setPending((list) =>
      list.map((p) => (p.key === item.key ? { ...item, status: "sending", progress: 0, error: undefined } : p)),
    );
    let result: SendResult;
    try {
      if (item.video && videoTarget) {
        const uploaded = await uploadVideo<Message>(videoTarget, item.video, {
          body: item.body,
          key: item.key,
          onProgress: (ratio) =>
            setPending((list) => list.map((p) => (p.key === item.key ? { ...p, progress: ratio } : p))),
        });
        result = uploaded.ok
          ? { ok: true, message: uploaded.result }
          : { ok: false, kind: uploaded.kind, message: uploaded.message };
      } else {
        const form = new FormData();
        if (item.body) form.set("body", item.body);
        if (item.photo) form.set("file", item.photo, item.photo.name);
        result = await send(form, item.key);
      }
    } catch {
      result = { ok: false, kind: "unavailable", message: "Le message n'est pas parti. Vérifiez la connexion, puis réessayez." };
    }
    if (result.ok) {
      const message = result.message;
      setPending((list) => list.filter((p) => p.key !== item.key));
      setData((current) =>
        current.items.some((m) => m.id === message.id)
          ? current
          : { ...current, items: [...current.items, message], total: current.total + 1 },
      );
      return;
    }
    setPending((list) => list.map((p) => (p.key === item.key ? { ...item, status: "failed", error: result.message } : p)));
    // Conversation fermée entre-temps (désistement) : relire pour passer en lecture seule
    if (result.kind === "conflict") void refresh();
  }

  return (
    // Écrire, c'est attendre une réponse : la relecture revient à son écart court
    <div className="flex min-h-0 flex-1 flex-col gap-3" onInput={wake}>
      {data.open ? (
        <p className="shrink-0 text-sm text-muted-foreground">
          Échangez avec {counterpart}, même après l&apos;intervention. Liens, e-mails et numéros de téléphone ne
          sont pas acceptés : les échanges restent ici.
        </p>
      ) : data.items.length ? (
        <p className="shrink-0 text-sm text-muted-foreground">Conversation terminée : les messages restent consultables.</p>
      ) : null}
      <MessageList
        items={data.items}
        total={data.total}
        pending={pending}
        viewerSide={viewerSide}
        counterpart={counterpart}
        photoHref={photoHref}
        onRetry={(item) => void deliver(item)}
        onDiscard={(key) => setPending((list) => list.filter((p) => p.key !== key))}
      />
      {refreshError && data.open ? (
        <p role="status" className="flex shrink-0 flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
          {refreshError}
          <button
            type="button"
            onClick={() => void refresh()}
            className="min-h-11 rounded-md font-medium text-foreground underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            Réessayer
          </button>
        </p>
      ) : null}
      {canSend ? (
        <Composer
          offline={offline}
          counterpart={counterpart}
          videos={videos}
          onSend={(body, photo, video) => {
            const item: Pending = { key: crypto.randomUUID(), body, photo, video, status: "sending" };
            setPending((list) => [...list, item]);
            void deliver(item);
          }}
        />
      ) : !data.open && data.items.length === 0 ? (
        <p className="shrink-0 text-sm text-muted-foreground">
          La conversation s&apos;ouvre quand un technicien accepte la demande.
        </p>
      ) : null}
    </div>
  );
}

/**
 * Copie à l'écran complétée par une relecture, entière ou partielle : un message n'est jamais modifié ni supprimé,
 * seul l'état de son média change. Rien de neuf : même objet, l'écran n'est pas redessiné.
 */
function merge(current: ConversationData, next: ConversationData): ConversationData {
  const known = new Map(current.items.map((message) => [message.id, message]));
  let changed = next.open !== current.open || next.total !== current.total;
  if (next.allowed_actions.join() !== current.allowed_actions.join()) changed = true;
  for (const message of next.items) {
    const previous = known.get(message.id);
    if (previous && JSON.stringify(previous) === JSON.stringify(message)) continue;
    known.set(message.id, message);
    changed = true;
  }
  if (!changed) return current;
  const items = [...known.values()].sort(
    (a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
  );
  return { ...next, items };
}

/** Première lecture impossible (API injoignable) : le bloc reste visible, avec un moyen de réessayer. */
export function ConversationUnavailable() {
  const router = useRouter();
  return (
    <div id="conversation" className="scroll-mt-20">
      <Panel id="conversation-title" title="Messages">
        <p role="status" className="text-sm text-muted-foreground">
          Messages indisponibles pour le moment.
        </p>
        <Button variant="outline" size="touch" className="self-start" onPress={() => router.refresh()}>
          Réessayer
        </Button>
      </Panel>
    </div>
  );
}

function MessageList({
  items,
  total,
  pending,
  viewerSide,
  counterpart,
  photoHref,
  onRetry,
  onDiscard,
}: {
  items: Message[];
  total: number;
  pending: Pending[];
  viewerSide: MessageSide;
  counterpart: string;
  photoHref: (messageId: string) => string;
  onRetry: (item: Pending) => void;
  onDiscard: (key: string) => void;
}) {
  const scroller = useRef<HTMLOListElement>(null);
  // Photo ouverte dans le lecteur, retenue par l'identifiant du message : la liste change pendant l'actualisation
  const [openPhoto, setOpenPhoto] = useState<string | null>(null);
  // Photos et vidéos lisibles ; un média effacé par la rétention (ADR 0025), une vidéo en préparation ou illisible
  // (ADR 0026) restent à leur place, inertes
  const mediaOf = (message: Message): MediaItem | null =>
    message.photo
      ? storedMediaItem(
          photoHref(message.id),
          message.photo,
          `${message.photo.mime_type.startsWith("video/") ? "Vidéo" : "Photo"} de ${message.mine ? "vous" : message.author_first_name}, ${when(message.created_at)}`,
        )
      : null;
  const entries = items.flatMap((message) => {
    const item = mediaOf(message);
    return item && isViewable(item) ? [{ message, item }] : [];
  });
  const photos = entries.map((entry) => entry.message);
  const media: MediaItem[] = entries.map((entry) => entry.item);
  const openIndex = openPhoto === null ? -1 : photos.findIndex((message) => message.id === openPhoto);
  const count = items.length + pending.length;
  const last = items.at(-1)?.id;
  // Un échec d'envoi ajoute un message sous la bulle : il doit rester visible
  const pendingState = pending.map((p) => p.status).join();

  // Nouveau message : la liste descend en bas, sauf si la personne relit plus haut
  const stick = useRef(true);
  useLayoutEffect(() => {
    const element = scroller.current;
    if (element && stick.current) element.scrollTop = element.scrollHeight;
  }, [count, last, pendingState]);

  if (count === 0)
    return (
      <div className="min-h-0 flex-1">
        <div className="flex flex-col items-start gap-2 rounded-xl bg-muted p-4">
          <MessageSquare aria-hidden="true" className="size-5 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Aucun message pour l&apos;instant. Écrivez à {counterpart} pour préciser un accès, un horaire ou envoyer une
            photo.
          </p>
        </div>
      </div>
    );

  return (
    <>
      <MediaViewer
        items={media}
        index={openIndex >= 0 ? openIndex : null}
        onIndexChange={(index) => setOpenPhoto(photos[index]?.id ?? null)}
        onClose={() => setOpenPhoto(null)}
      />
      <ol
        ref={scroller}
        role="log"
        aria-label="Messages"
        aria-live="polite"
        tabIndex={0}
        onScroll={(event) => {
          const element = event.currentTarget;
          stick.current = element.scrollHeight - element.scrollTop - element.clientHeight < 48;
        }}
        className="-mx-1 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-1 py-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {total > items.length ? (
          <li className="text-center text-sm text-muted-foreground">
            Seuls les {items.length} derniers messages sont affichés.
          </li>
        ) : null}
        {items.map((message, index) => {
          const ours = message.author_side === viewerSide;
          const previous = items[index - 1];
          const grouped =
            previous !== undefined &&
            previous.author_side === message.author_side &&
            previous.author_first_name === message.author_first_name &&
            new Date(message.created_at).getTime() - new Date(previous.created_at).getTime() < 5 * 60_000;
          return (
            <Bubble
              key={message.id}
              ours={ours}
              meta={grouped ? null : `${message.mine ? "Vous" : message.author_first_name} · ${when(message.created_at)}`}
              body={message.body}
              photo={
                message.photo?.expired ? (
                  <ExpiredTile
                    item={{ src: photoHref(message.id), kind: "image", name: "Photo", expired: true }}
                    className="w-40"
                  />
                ) : message.photo && mediaOf(message)?.state ? (
                  <PendingVideoTile item={mediaOf(message) as MediaItem} className="w-40" />
                ) : message.photo && mediaOf(message)?.kind === "video" ? (
                  <VideoBubble
                    item={mediaOf(message) as MediaItem}
                    label={`Lire en plein écran la vidéo envoyée par ${message.mine ? "vous" : message.author_first_name}`}
                    onOpen={() => setOpenPhoto(message.id)}
                  />
                ) : message.photo ? (
                  <button
                    type="button"
                    onClick={() => setOpenPhoto(message.id)}
                    aria-label={`Afficher en plein écran la photo envoyée par ${message.mine ? "vous" : message.author_first_name}`}
                    className="block cursor-zoom-in overflow-hidden rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <Image
                      src={photoHref(message.id)}
                      alt={`Photo envoyée par ${message.mine ? "vous" : message.author_first_name}`}
                      width={240}
                      height={180}
                      unoptimized
                      loading="lazy"
                      className="h-auto max-h-60 w-60 max-w-full bg-muted object-cover"
                    />
                  </button>
                ) : null
              }
            />
          );
        })}
        {pending.map((item) => (
          <Bubble
            key={item.key}
            ours
            meta={item.status === "sending" ? "Envoi…" : null}
            body={item.body || null}
            dimmed={item.status === "sending"}
            photo={
              item.photo ? (
                <span className="flex items-center gap-2 text-sm">
                  <Camera aria-hidden="true" className="size-4 shrink-0" />
                  <span className="truncate">{item.photo.name}</span>
                </span>
              ) : item.video ? (
                <span className="flex items-center gap-2 text-sm tabular-nums">
                  <Video aria-hidden="true" className="size-4 shrink-0" />
                  <span className="truncate">{item.video.name}</span>
                  {item.status === "sending" ? (
                    <span className="shrink-0">· {Math.round((item.progress ?? 0) * 100)} %</span>
                  ) : null}
                </span>
              ) : null
            }
            footer={
              item.status === "failed" ? (
                <div role="alert" className="flex flex-col items-end gap-1 text-sm">
                  <p className="font-medium text-destructive">Non envoyé : {item.error}</p>
                  <div className="flex gap-3">
                    <Button variant="ghost" className="min-h-11" onPress={() => onDiscard(item.key)}>
                      Supprimer
                    </Button>
                    <Button variant="outline" className="min-h-11" onPress={() => onRetry(item)}>
                      <RotateCcw aria-hidden="true" data-icon="inline-start" />
                      Réessayer
                    </Button>
                  </div>
                </div>
              ) : null
            }
          />
        ))}
      </ol>
    </>
  );
}

function Bubble({
  ours,
  meta,
  body,
  photo,
  footer,
  dimmed,
}: {
  ours: boolean;
  meta: string | null;
  body: string | null;
  photo: ReactNode;
  footer?: ReactNode;
  dimmed?: boolean;
}) {
  return (
    <li className={cn("flex max-w-5/6 flex-col gap-1", ours ? "items-end self-end" : "items-start self-start")}>
      {meta ? <p className="px-1 text-sm text-muted-foreground tabular-nums">{meta}</p> : null}
      <div
        className={cn(
          "flex flex-col gap-2 rounded-xl px-4 py-3 transition-opacity",
          ours ? "bg-foreground text-background" : "bg-muted text-foreground",
          dimmed && "opacity-60",
        )}
      >
        {photo}
        {body ? <p className="break-words whitespace-pre-line">{body}</p> : null}
      </div>
      {footer}
    </li>
  );
}

/** Vidéo lisible dans une bulle : aperçu, bouton lecture et durée ; le clic l'ouvre dans le lecteur plein écran. */
function VideoBubble({ item, label, onOpen }: { item: MediaItem; label: string; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={label}
      className="relative block w-60 max-w-full cursor-pointer overflow-hidden rounded-md bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      {item.poster ? (
        <Image
          src={item.poster}
          alt=""
          width={240}
          height={180}
          unoptimized
          loading="lazy"
          className="h-auto max-h-60 w-60 max-w-full object-cover"
        />
      ) : (
        <span className="block h-36 w-60 max-w-full" />
      )}
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex size-11 items-center justify-center rounded-full bg-background/80 text-foreground">
          <Play aria-hidden="true" className="size-5 translate-x-px" />
        </span>
      </span>
      {item.durationMs ? (
        <span className="absolute right-1.5 bottom-1.5 rounded-full bg-background/80 px-2 text-sm font-medium text-foreground tabular-nums">
          {formatDuration(item.durationMs)}
        </span>
      ) : null}
    </button>
  );
}

function Composer({
  offline,
  counterpart,
  videos,
  onSend,
}: {
  offline: boolean;
  counterpart: string;
  /** Vidéos disponibles (sinon, pas de bouton « Vidéo »). */
  videos: VideoCapabilities | null;
  onSend: (body: string, photo: File | null, video: File | null) => void;
}) {
  const [body, setBody] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [video, setVideo] = useState<File | null>(null);
  // Photo en cours de compression : l'envoi attend, sinon le message partirait sans elle
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const empty = body.trim() === "" && !photo && !video;

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (empty || offline || preparing) return;
    if (body.length > MESSAGE_MAX_LENGTH) {
      setError(`${MESSAGE_MAX_LENGTH} caractères au plus.`);
      return;
    }
    onSend(body.trim(), photo, video);
    setBody("");
    setPhoto(null);
    setVideo(null);
    setError(null);
  }

  /** Vidéo choisie : format, taille et durée (45 s) vérifiés avant l'envoi. */
  async function pickVideo(file: File | undefined) {
    if (!file || !videos) return;
    setPreparing(true);
    try {
      const refused = await checkVideo(file, videos);
      setError(refused);
      setVideo(refused ? null : file);
    } finally {
      setPreparing(false);
    }
  }

  function pick(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Seules les photos sont acceptées : JPEG, PNG, WebP ou HEIC.");
      return;
    }
    if (file.size > MESSAGE_PHOTO_MAX_BYTES) {
      setError("Photo trop lourde : 10 Mo au plus.");
      return;
    }
    setError(null);
    setPhoto(file);
  }

  return (
    <form onSubmit={submit} className="flex shrink-0 flex-col gap-3 border-t border-border pt-3">
      <TextField
        label="Votre message"
        multiline
        value={body}
        onChange={(value) => {
          setBody(value);
          if (error && value.length <= MESSAGE_MAX_LENGTH) setError(null);
        }}
        onKeyDown={(event: KeyboardEvent) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) submit();
        }}
        placeholder={`Votre message pour ${counterpart}`}
        inputClassName="min-h-24"
        errorMessage={error ?? undefined}
        description={
          body.length >= COUNTER_FROM ? `${body.length} / ${MESSAGE_MAX_LENGTH} caractères` : undefined
        }
      />
      {preparing ? (
        <p role="status" className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle aria-hidden="true" className="size-4 motion-safe:animate-spin" />
          Préparation…
        </p>
      ) : null}
      {video ? (
        <p className="flex min-h-11 items-center gap-2 self-start rounded-xl bg-muted py-1 pr-1 pl-4 text-sm">
          <Video aria-hidden="true" className="size-4 shrink-0" />
          <span className="max-w-48 truncate">{video.name}</span>
          <Button variant="ghost" size="icon" className="size-11" aria-label="Retirer la vidéo" onPress={() => setVideo(null)}>
            <X aria-hidden="true" />
          </Button>
        </p>
      ) : null}
      {photo ? (
        <p className="flex min-h-11 items-center gap-2 self-start rounded-xl bg-muted py-1 pr-1 pl-4 text-sm">
          <Camera aria-hidden="true" className="size-4 shrink-0" />
          <span className="max-w-48 truncate">{photo.name}</span>
          <Button variant="ghost" size="icon" className="size-11" aria-label="Retirer la photo" onPress={() => setPhoto(null)}>
            <X aria-hidden="true" />
          </Button>
        </p>
      ) : null}
      {offline ? (
        <p role="status" className="text-sm text-muted-foreground">
          Hors ligne : reconnectez-vous pour envoyer un message.
        </p>
      ) : null}
      {/* Trois boutons ne tiennent pas sur 360 px : « Envoyer » passe alors à la ligne, sur toute la largeur. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <MediaPicker
            onFiles={([file]) => {
              setPreparing(true);
              void compressPhoto(file)
                .then(pick)
                .finally(() => setPreparing(false));
            }}
          >
            {(open) => (
              <Button variant="outline" size="touch" onPress={open} isDisabled={Boolean(photo) || Boolean(video) || preparing}>
                <Camera aria-hidden="true" data-icon="inline-start" />
                Photo
              </Button>
            )}
          </MediaPicker>
          {videos ? (
            <MediaPicker
              kind="video"
              hint={`${videos.maxDurationS} secondes au plus.`}
              onFiles={([file]) => void pickVideo(file)}
            >
              {(open) => (
                <Button
                  variant="outline"
                  size="touch"
                  onPress={open}
                  isDisabled={Boolean(photo) || Boolean(video) || preparing || offline}
                >
                  <Video aria-hidden="true" data-icon="inline-start" />
                  Vidéo
                </Button>
              )}
            </MediaPicker>
          ) : null}
        </div>
        <Button type="submit" size="touch" className="grow sm:grow-0" isDisabled={empty || offline || preparing}>
          Envoyer
        </Button>
      </div>
    </form>
  );
}
