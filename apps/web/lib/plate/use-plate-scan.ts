"use client";

import { useEffect, useRef, useState } from "react";

import { useIsOffline } from "@/lib/offline/connection";
import { compressPhoto } from "@/lib/photo-compression";
import { DOCUMENT_MAX_BYTES } from "@/lib/technician/documents";

import { PlateReadError, readPlate, type PlateRead } from "./read-plate";

// Scan d'une plaque pendant que la personne continue (F32, ADR 0030) : l'ajout et la fiche partagent cet état.

export type PlateScan = {
  /** Photo prête à joindre à la fiche. */
  photo: File | null;
  status: "idle" | "reading" | "read" | "empty" | "offline" | "unavailable" | "limit" | "invalid";
  scan: (file: File, onRead: (read: PlateRead) => void) => void;
  clear: () => void;
};

export function usePlateScan(): PlateScan {
  const offline = useIsOffline();
  const [photo, setPhoto] = useState<File | null>(null);
  const [status, setStatus] = useState<PlateScan["status"]>("idle");
  const running = useRef<AbortController | null>(null);

  useEffect(() => () => running.current?.abort(), []);

  function clear() {
    running.current?.abort();
    setPhoto(null);
    setStatus("idle");
  }

  async function run(file: File, signal: AbortSignal, onRead: (read: PlateRead) => void) {
    const compressed = await compressPhoto(file);
    if (signal.aborted) return;
    if (compressed.size > DOCUMENT_MAX_BYTES || (file.type && !file.type.startsWith("image/"))) return setStatus("invalid");
    setPhoto(compressed);
    try {
      const result = await readPlate(compressed, { online: !offline && navigator.onLine, signal, onRead });
      if (!signal.aborted) setStatus(result);
    } catch (cause) {
      if (signal.aborted) return;
      setStatus(cause instanceof PlateReadError && cause.code === "too_many_requests" ? "limit" : "unavailable");
    }
  }

  function scan(file: File, onRead: (read: PlateRead) => void) {
    clear();
    const controller = new AbortController();
    running.current = controller;
    setStatus("reading");
    void run(file, controller.signal, onRead);
  }

  return { photo, status, scan, clear };
}
