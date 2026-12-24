"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { Avatar, type AvatarProps } from "@/components/ui/avatar";

// Avatar de la personne connectée (menu du profil, section « Photo de profil ») : une même photo partout. L'adresse ne
// change pas quand la photo est remplacée : un numéro partagé, augmenté à chaque envoi, la fait relire à tous les
// endroits à la fois.

let version = 0;
const listeners = new Set<() => void>();

/** La photo vient de changer : tous les avatars de la personne la relisent. */
export function refreshMyPhoto() {
  version += 1;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function MyAvatar({ hasPhoto, ...props }: Omit<AvatarProps, "src" | "onError"> & { hasPhoto: boolean }) {
  const current = useSyncExternalStore(subscribe, () => version, () => 0);
  const pathname = usePathname();
  const failed = useRef(false);
  // Numéro de la photo illisible : elle est retirée (sinon, icône d'image cassée sur les initiales).
  const [unreadable, setUnreadable] = useState<number | null>(null);

  // Photo pas encore lisible (analyse antivirus, réseau) : initiales, puis nouvel essai à la page suivante.
  useEffect(() => {
    if (!failed.current) return;
    failed.current = false;
    refreshMyPhoto();
  }, [pathname]);

  return (
    <Avatar
      {...props}
      src={hasPhoto && unreadable !== current ? `/bff/technicien/photo?v=${current}` : null}
      onError={() => {
        failed.current = true;
        setUnreadable(current);
      }}
    />
  );
}
