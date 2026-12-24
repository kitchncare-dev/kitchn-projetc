"use client";

import { ChevronLeft, ChevronRight, FileText, X, ZoomIn, ZoomOut } from "lucide-react";
import NextImage from "next/image";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { Button, Dialog, Heading, Modal, ModalOverlay } from "react-aria-components";

import { EXPIRED_MEDIA_MESSAGE, type MediaItem } from "@/lib/media";
import { cn } from "@/lib/utils";

// Lecteur plein écran des pièces jointes (demande du propriétaire, 2026-12-21), sur le modèle de celui de Twitter :
// fond sombre, média ajusté à l'écran ; glisser à gauche ou à droite pour passer au suivant, vers le bas pour
// fermer ; pincer, double toucher ou molette pour zoomer, puis glisser pour se déplacer dans l'image ; clavier
// sur ordinateur (flèches, Échap, + et -). Le fichier est relayé par le BFF : l'adresse du stockage n'apparaît
// jamais. Les PDF s'affichent dans un cadre sur grand écran ; sur téléphone (où les navigateurs n'affichent pas
// un PDF dans un cadre), un bouton les ouvre dans le lecteur du téléphone.

const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;
const SWIPE_DISTANCE = 70;
const CLOSE_DISTANCE = 110;

interface View {
  scale: number;
  x: number;
  y: number;
}

const RESET: View = { scale: 1, x: 0, y: 0 };

export function MediaViewer({
  items,
  index,
  onIndexChange,
  onClose,
}: {
  items: MediaItem[];
  /** Média ouvert ; null : lecteur fermé. */
  index: number | null;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  const open = index !== null && items[index] !== undefined;
  return (
    <ModalOverlay
      isOpen={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      isDismissable
      // Toujours sombre, quel que soit le thème : les couleurs viennent des variables du thème sombre
      className="dark fixed inset-0 z-50 bg-background text-foreground data-[entering]:animate-in data-[entering]:fade-in data-[entering]:duration-150 data-[exiting]:animate-out data-[exiting]:fade-out data-[exiting]:duration-150"
    >
      <Modal className="h-dvh w-full">
        <Dialog aria-label="Lecteur de pièces jointes" className="h-full outline-none">
          {open ? <Viewer items={items} index={index} onIndexChange={onIndexChange} onClose={onClose} /> : null}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

function Viewer({
  items,
  index,
  onIndexChange,
  onClose,
}: {
  items: MediaItem[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  const item = items[index] as MediaItem;
  const count = items.length;
  const isImage = item.kind === "image";
  const [view, setView] = useState<View>(RESET);
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const [gesturing, setGesturing] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; scale: number } | null>(null);
  const start = useRef<{ x: number; y: number; view: View } | null>(null);
  const lastTap = useRef<{ at: number; x: number; y: number } | null>(null);
  // Dernier état du zoom, lu par les écouteurs natifs (clavier, molette) sans les réinscrire à chaque geste
  const viewRef = useRef(view);
  useLayoutEffect(() => {
    viewRef.current = view;
  });
  const zoomed = view.scale > 1.01;

  const go = useCallback(
    (step: number) => {
      const next = index + step;
      if (next < 0 || next >= count) return;
      setView(RESET);
      setDrag({ x: 0, y: 0 });
      onIndexChange(next);
    },
    [index, count, onIndexChange],
  );

  // Médias voisins chargés d'avance : le passage au suivant est immédiat (le BFF les laisse en cache 5 minutes)
  useEffect(() => {
    for (const neighbour of [items[index - 1], items[index + 1]]) {
      if (neighbour?.kind === "image" && !neighbour.expired) {
        const image = new Image();
        image.src = neighbour.src;
      }
    }
  }, [items, index]);

  /**
   * Garde l'image agrandie dans le cadre : ses bords ne dépassent jamais ceux de l'écran. Calculé sur la taille
   * affichée de l'image (une photo en portrait sur un écran large est plus étroite que l'écran).
   */
  const clamp = useCallback((next: View): View => {
    const box = stage.current?.getBoundingClientRect();
    const scale = Math.min(MAX_SCALE, Math.max(1, next.scale));
    if (!box || scale <= 1) return RESET;
    const width = picture.current?.offsetWidth ?? box.width;
    const height = picture.current?.offsetHeight ?? box.height;
    const maxX = Math.max(0, (width * scale - box.width) / 2);
    const maxY = Math.max(0, (height * scale - box.height) / 2);
    return { scale, x: Math.min(maxX, Math.max(-maxX, next.x)), y: Math.min(maxY, Math.max(-maxY, next.y)) };
  }, []);

  /** Zoom vers un point de l'écran (doigt, curseur) : ce point reste sous le doigt. */
  const zoomAt = useCallback(
    (scale: number, clientX?: number, clientY?: number) => {
      setView((current) => {
        const box = stage.current?.getBoundingClientRect();
        if (!box || clientX === undefined || clientY === undefined) {
          return clamp({ scale, x: current.x * (scale / current.scale), y: current.y * (scale / current.scale) });
        }
        const px = clientX - (box.left + box.width / 2);
        const py = clientY - (box.top + box.height / 2);
        const ratio = scale / current.scale;
        return clamp({ scale, x: px - (px - current.x) * ratio, y: py - (py - current.y) * ratio });
      });
    },
    [clamp],
  );

  // Clavier : écouté sur la page, car le focus est sur la fenêtre (ou ses boutons), pas sur la zone du média
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("video, input, textarea")) return;
      if (event.key === "ArrowRight") go(1);
      else if (event.key === "ArrowLeft") go(-1);
      else if (isImage && (event.key === "+" || event.key === "=")) zoomAt(viewRef.current.scale * 1.5);
      else if (isImage && event.key === "-") zoomAt(viewRef.current.scale / 1.5);
      else return;
      event.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [go, zoomAt, isImage]);

  // Molette et pincement du pavé tactile (ctrl + molette) : zoom de l'image, jamais de la page.
  // Écouteur natif non passif, sinon le navigateur zoome toute la page en même temps.
  useEffect(() => {
    const element = stage.current;
    if (!element || !isImage) return;
    const onWheel = (event: globalThis.WheelEvent) => {
      event.preventDefault();
      zoomAt(viewRef.current.scale * Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.002)), event.clientX, event.clientY);
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [zoomAt, isImage]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    // Lien, bouton, lecteur vidéo, document : ils gardent leurs propres gestes
    if ((event.target as HTMLElement).closest("a, button, video, iframe")) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    setGesturing(true);
    if (pointers.current.size === 2 && isImage) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      pinch.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), scale: view.scale };
      start.current = null;
    } else if (pointers.current.size === 1) {
      start.current = { x: event.clientX, y: event.clientY, view };
    }
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      zoomAt(pinch.current.scale * (distance / pinch.current.distance), (a.x + b.x) / 2, (a.y + b.y) / 2);
      return;
    }
    const origin = start.current;
    if (!origin) return;
    const dx = event.clientX - origin.x;
    const dy = event.clientY - origin.y;
    if (origin.view.scale > 1.01) setView(clamp({ ...origin.view, x: origin.view.x + dx, y: origin.view.y + dy }));
    else setDrag(dy > 0 && dy > Math.abs(dx) ? { x: 0, y: dy } : { x: dx, y: 0 });
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.delete(event.pointerId);
    if (pointers.current.size > 0) {
      // Fin d'un pincement : le doigt restant reprend le déplacement
      const [rest] = [...pointers.current.values()];
      pinch.current = null;
      start.current = rest ? { x: rest.x, y: rest.y, view } : null;
      return;
    }
    setGesturing(false);
    const origin = start.current;
    start.current = null;
    pinch.current = null;
    if (!origin) return;
    const dx = event.clientX - origin.x;
    const dy = event.clientY - origin.y;
    if (origin.view.scale <= 1.01) {
      setDrag({ x: 0, y: 0 });
      if (event.type !== "pointercancel" && dy > CLOSE_DISTANCE && dy > Math.abs(dx)) {
        onClose();
        return;
      }
      if (event.type !== "pointercancel" && Math.abs(dx) > SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy)) {
        go(dx < 0 ? 1 : -1);
        return;
      }
    }
    // Double toucher (ou double clic) : zoom sur le point touché, ou retour à l'image entière
    if (isImage && Math.hypot(dx, dy) < 10) {
      const now = event.timeStamp;
      const previous = lastTap.current;
      if (previous && now - previous.at < 300 && Math.hypot(event.clientX - previous.x, event.clientY - previous.y) < 30) {
        lastTap.current = null;
        if (zoomed) setView(RESET);
        else zoomAt(DOUBLE_TAP_SCALE, event.clientX, event.clientY);
      } else {
        lastTap.current = { at: now, x: event.clientX, y: event.clientY };
      }
    }
  };

  const closing = Math.min(1, drag.y / 400);
  const iconButton =
    "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-muted/80 text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring data-[disabled]:cursor-default data-[disabled]:opacity-30";

  return (
    <div className="relative flex h-full flex-col" style={{ opacity: 1 - closing * 0.6 }}>
      <header className="absolute inset-x-0 top-0 z-10 flex items-center gap-3 bg-background/80 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 sm:px-4">
        <Button onPress={onClose} aria-label="Fermer" className={iconButton}>
          <X aria-hidden="true" className="size-5" />
        </Button>
        <div className="min-w-0 flex-1">
          <Heading slot="title" className="truncate text-base font-medium">
            {item.name}
          </Heading>
          {count > 1 ? (
            <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
              {index + 1} sur {count}
            </p>
          ) : null}
        </div>
        {isImage ? (
          <>
            <Button
              onPress={() => zoomAt(view.scale / 1.5)}
              isDisabled={!zoomed}
              aria-label="Dézoomer"
              className={cn(iconButton, "hidden sm:flex")}
            >
              <ZoomOut aria-hidden="true" className="size-5" />
            </Button>
            <Button
              onPress={() => zoomAt(view.scale * 1.5)}
              isDisabled={view.scale >= MAX_SCALE}
              aria-label="Zoomer"
              className={cn(iconButton, "hidden sm:flex")}
            >
              <ZoomIn aria-hidden="true" className="size-5" />
            </Button>
          </>
        ) : null}
      </header>

      <div
        ref={stage}
        className="relative flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden px-0 pt-16 pb-4 select-none sm:px-16"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div
          key={item.src}
          className={cn(
            "flex size-full items-center justify-center motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200",
            !gesturing && "motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out",
          )}
          style={{
            transform: `translate3d(${view.x + drag.x}px, ${view.y + drag.y}px, 0) scale(${view.scale * (1 - closing * 0.15)})`,
            cursor: isImage ? (zoomed ? "grab" : "zoom-in") : undefined,
          }}
        >
          <Media item={item} pictureRef={picture} />
        </div>
      </div>

      {count > 1 ? (
        <>
          {/* Sur téléphone, les images se parcourent en glissant ; les autres fichiers gardent les flèches */}
          <Button
            onPress={() => go(-1)}
            isDisabled={index === 0}
            aria-label="Précédent"
            className={cn(iconButton, "absolute top-1/2 left-3 -translate-y-1/2", isImage ? "hidden sm:flex" : "flex")}
          >
            <ChevronLeft aria-hidden="true" className="size-6" />
          </Button>
          <Button
            onPress={() => go(1)}
            isDisabled={index === count - 1}
            aria-label="Suivant"
            className={cn(iconButton, "absolute top-1/2 right-3 -translate-y-1/2", isImage ? "hidden sm:flex" : "flex")}
          >
            <ChevronRight aria-hidden="true" className="size-6" />
          </Button>
        </>
      ) : null}
    </div>
  );
}

function Media({ item, pictureRef }: { item: MediaItem; pictureRef: RefObject<HTMLImageElement | null> }) {
  const [failed, setFailed] = useState(false);
  // Un PDF s'ouvre dans un cadre, qui afficherait la réponse brute d'un refus : on demande d'abord
  const refusal = useRefusal(item.src, !item.expired && (item.kind === "pdf" || failed));
  if (item.expired) return <Unavailable item={item} message={EXPIRED_MEDIA_MESSAGE} link={false} />;
  if (refusal.message) return <Unavailable item={item} message={refusal.message} link={false} />;
  if (item.kind === "pdf" && refusal.checking) return <p role="status">Chargement du document…</p>;
  if (failed) return <Unavailable item={item} message="Ce fichier n'a pas pu être affiché ici." />;
  switch (item.kind) {
    case "image":
      return (
        // Pleine résolution, relayée par le BFF : pas d'optimisation de Next
        <NextImage
          ref={pictureRef}
          src={item.src}
          alt={item.alt ?? item.name}
          width={3000}
          height={3000}
          unoptimized
          loading="eager"
          draggable={false}
          onError={() => setFailed(true)}
          className="h-auto max-h-full w-auto max-w-full object-contain"
        />
      );
    case "video":
      return (
        <video
          src={item.src}
          poster={item.poster}
          controls
          playsInline
          preload="metadata"
          onError={() => setFailed(true)}
          className="max-h-full max-w-full"
        />
      );
    case "pdf":
      return (
        <>
          <iframe src={item.src} title={item.name} className="hidden size-full max-w-4xl rounded-xl bg-card sm:block" />
          <div className="sm:hidden">
            <Unavailable item={item} message="Les documents PDF s'ouvrent dans le lecteur de votre téléphone." />
          </div>
        </>
      );
    default:
      return <Unavailable item={item} message="Ce format ne peut pas être affiché ici." />;
  }
}

/** Raison donnée par le BFF quand il refuse un fichier (antivirus, effacé, introuvable) ; sinon rien. */
function useRefusal(src: string, enabled: boolean): { checking: boolean; message: string | null } {
  const [answer, setAnswer] = useState<{ src: string; message: string | null } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void (async () => {
      let message: string | null = null;
      try {
        const response = await fetch(src, { signal: controller.signal });
        if (response.ok) await response.body?.cancel();
        else message = ((await response.json()) as { detail?: string }).detail ?? null;
      } catch {
        // Hors ligne ou réponse illisible : l'affichage habituel prend la suite
      }
      if (!controller.signal.aborted) setAnswer({ src, message });
    })();
    return () => controller.abort();
  }, [src, enabled]);
  const current = answer?.src === src ? answer : null;
  return { checking: enabled && !current, message: current?.message ?? null };
}

function Unavailable({ item, message, link = true }: { item: MediaItem; message: string; link?: boolean }) {
  return (
    <div className="flex max-w-xs flex-col items-center gap-4 px-6 text-center">
      <FileText aria-hidden="true" className="size-10 text-muted-foreground" />
      <p>{message}</p>
      {link ? (
        <a
          href={item.src}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center rounded-full bg-muted px-5 font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          Ouvrir le fichier
        </a>
      ) : null}
    </div>
  );
}
