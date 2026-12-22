"use client";

import { FileText, FileX, ImageOff, LoaderCircle, Paperclip, Play, VideoOff } from "lucide-react";
import NextImage from "next/image";
import { useState, type ReactNode } from "react";

import {
  EXPIRED_MEDIA_MESSAGE,
  FAILED_VIDEO_MESSAGE,
  PROCESSING_VIDEO_MESSAGE,
  formatDuration,
  isViewable,
  type MediaItem,
} from "@/lib/media";
import { cn } from "@/lib/utils";

import { MediaViewer } from "./media-viewer";

// Pièces jointes d'un écran : vignettes des photos et vidéos (grille), puis les documents (lignes). Un clic ouvre
// le lecteur plein écran sur ce média ; on passe aux autres sans le fermer. Un média expiré (rétention, ADR 0025)
// reste à sa place, inerte, sans requête, et n'entre pas dans le lecteur ; de même une vidéo en préparation ou
// illisible (ADR 0026).

export function MediaGallery({ items, className }: { items: MediaItem[]; className?: string }) {
  const [open, setOpen] = useState<number | null>(null);
  if (items.length === 0) return null;
  const viewable = items.filter(isViewable);
  const entries = items.map((item) => ({ item, index: viewable.indexOf(item) }));
  const visual = entries.filter(({ item }) => item.kind === "image" || item.kind === "video");
  const files = entries.filter(({ item }) => item.kind !== "image" && item.kind !== "video");
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {visual.length > 0 ? (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {visual.map(({ item, index }) => (
            <li key={item.src}>
              <MediaThumbnail item={item} onOpen={() => setOpen(index)} />
            </li>
          ))}
        </ul>
      ) : null}
      {files.length > 0 ? (
        <ul className="flex flex-col">
          {files.map(({ item, index }) => (
            <li key={item.src}>
              {item.expired ? (
                <span className="inline-flex min-h-11 max-w-full items-center gap-2 text-sm text-muted-foreground">
                  <FileX aria-hidden="true" className="size-4 shrink-0" />
                  <span className="truncate">{item.name}</span>
                  <span className="shrink-0">· expiré</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setOpen(index)}
                  className="inline-flex min-h-11 max-w-full cursor-pointer items-center gap-2 rounded-md text-left text-sm font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {item.kind === "pdf" ? (
                    <FileText aria-hidden="true" className="size-4 shrink-0" />
                  ) : (
                    <Paperclip aria-hidden="true" className="size-4 shrink-0" />
                  )}
                  <span className="truncate">{item.name}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      <MediaViewer items={viewable} index={open} onIndexChange={setOpen} onClose={() => setOpen(null)} />
    </div>
  );
}

/** Ligne ou lien d'un fichier (document d'équipement, justificatif) : le clic l'ouvre dans le lecteur, sur place. */
export function MediaLink({ item, className, children }: { item: MediaItem; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cn("cursor-pointer text-left", className)}>
        {children}
      </button>
      <MediaViewer items={[item]} index={open ? 0 : null} onIndexChange={() => undefined} onClose={() => setOpen(false)} />
    </>
  );
}

/** Une seule photo mise en avant (photo d'accès…), avec une légende ; un clic l'ouvre dans le lecteur. */
export function MediaPhoto({
  item,
  caption,
  width = 384,
  height = 256,
}: {
  item: MediaItem;
  caption?: string;
  width?: number;
  height?: number;
}) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Afficher ${item.name} en plein écran`}
        className="block w-full max-w-sm cursor-zoom-in self-start overflow-hidden rounded-xl border border-border text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {failed ? (
          <span className="flex h-32 items-center justify-center bg-muted text-muted-foreground">
            <ImageOff aria-hidden="true" className="size-6" />
          </span>
        ) : (
          <NextImage
            src={item.src}
            alt={item.alt ?? item.name}
            width={width}
            height={height}
            unoptimized
            onError={() => setFailed(true)}
            className="max-h-64 w-full bg-muted object-cover"
          />
        )}
        {caption ? <span className="block px-3 py-2 text-sm font-medium">{caption}</span> : null}
      </button>
      <MediaViewer items={[item]} index={open ? 0 : null} onIndexChange={() => undefined} onClose={() => setOpen(false)} />
    </>
  );
}

/** Vignette carrée d'une photo ou d'une vidéo ; bouton qui ouvre le lecteur. */
export function MediaThumbnail({
  item,
  onOpen,
  className,
}: {
  item: MediaItem;
  onOpen: () => void;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (item.expired) return <ExpiredTile item={item} className={className} />;
  if (item.state) return <PendingVideoTile item={item} className={className} />;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Afficher ${item.name} en plein écran`}
      className={cn(
        "group relative block aspect-square w-full cursor-zoom-in overflow-hidden rounded-xl bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none",
        className,
      )}
    >
      {failed ? (
        <span className="flex size-full items-center justify-center text-muted-foreground">
          <ImageOff aria-hidden="true" className="size-6" />
        </span>
      ) : item.kind === "video" ? (
        <>
          {item.poster ? (
            // Aperçu JPEG produit à la conversion : la vignette ne télécharge rien de la vidéo
            <NextImage
              src={item.poster}
              alt=""
              width={320}
              height={320}
              unoptimized
              loading="lazy"
              onError={() => setFailed(true)}
              className="size-full object-cover"
            />
          ) : (
            <video
              src={`${item.src}#t=0.1`}
              muted
              playsInline
              preload="metadata"
              onError={() => setFailed(true)}
              className="size-full object-cover"
            />
          )}
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex size-11 items-center justify-center rounded-full bg-background/80 text-foreground">
              <Play aria-hidden="true" className="size-5 translate-x-px" />
            </span>
          </span>
          {item.durationMs ? (
            <span className="absolute right-1.5 bottom-1.5 rounded-full bg-background/80 px-2 text-sm font-medium tabular-nums">
              {formatDuration(item.durationMs)}
            </span>
          ) : null}
        </>
      ) : (
        <NextImage
          src={item.src}
          alt={item.alt ?? item.name}
          width={320}
          height={320}
          unoptimized
          loading="lazy"
          onError={() => setFailed(true)}
          className="size-full object-cover transition-transform duration-200 motion-safe:group-hover:scale-105"
        />
      )}
    </button>
  );
}

/** Emplacement d'une photo ou d'une vidéo effacée à l'échéance de sa rétention (ADR 0025) : inerte, sans requête. */
export function ExpiredTile({ item, className }: { item: MediaItem; className?: string }) {
  return (
    <span
      role="img"
      aria-label={`${item.name} : ${EXPIRED_MEDIA_MESSAGE}`}
      title={EXPIRED_MEDIA_MESSAGE}
      className={cn(
        "flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-xl bg-muted px-2 text-center text-sm text-muted-foreground",
        className,
      )}
    >
      <ImageOff aria-hidden="true" className="size-5" />
      Média expiré
    </span>
  );
}

/** Vidéo pas encore lisible (ADR 0026) : en préparation (conversion de quelques minutes) ou illisible. Inerte. */
export function PendingVideoTile({ item, className }: { item: MediaItem; className?: string }) {
  const failed = item.state === "failed";
  const message = failed ? FAILED_VIDEO_MESSAGE : PROCESSING_VIDEO_MESSAGE;
  return (
    <span
      role="img"
      aria-label={`${item.name} : ${message}`}
      title={message}
      className={cn(
        "flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-xl bg-muted px-2 text-center text-sm text-muted-foreground",
        className,
      )}
    >
      {failed ? (
        <VideoOff aria-hidden="true" className="size-5" />
      ) : (
        <LoaderCircle aria-hidden="true" className="size-5 motion-safe:animate-spin" />
      )}
      {failed ? "Vidéo illisible" : "Vidéo en préparation"}
    </span>
  );
}
