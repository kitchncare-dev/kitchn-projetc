"use client";

import { FileText, ImageOff, Paperclip, Play } from "lucide-react";
import NextImage from "next/image";
import { useState, type ReactNode } from "react";

import type { MediaItem } from "@/lib/media";
import { cn } from "@/lib/utils";

import { MediaViewer } from "./media-viewer";

// Pièces jointes d'un écran : vignettes des photos et vidéos (grille), puis les documents (lignes). Un clic ouvre
// le lecteur plein écran sur ce média ; on passe aux autres sans le fermer.

export function MediaGallery({ items, className }: { items: MediaItem[]; className?: string }) {
  const [open, setOpen] = useState<number | null>(null);
  if (items.length === 0) return null;
  const visual = items.map((item, index) => ({ item, index })).filter(({ item }) => item.kind === "image" || item.kind === "video");
  const files = items.map((item, index) => ({ item, index })).filter(({ item }) => item.kind !== "image" && item.kind !== "video");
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
            </li>
          ))}
        </ul>
      ) : null}
      <MediaViewer items={items} index={open} onIndexChange={setOpen} onClose={() => setOpen(null)} />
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
          <video
            src={`${item.src}#t=0.1`}
            muted
            playsInline
            preload="metadata"
            onError={() => setFailed(true)}
            className="size-full object-cover"
          />
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex size-11 items-center justify-center rounded-full bg-background/80 text-foreground">
              <Play aria-hidden="true" className="size-5 translate-x-px" />
            </span>
          </span>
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
