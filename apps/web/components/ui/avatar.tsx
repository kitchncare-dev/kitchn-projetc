import Image from "next/image";

import { cn } from "@/lib/utils";

// Avatar d'une personne (technicien, compte connecté) : sa photo quand elle existe, sinon ses initiales.
// Rond (kitchn-design, section 1, « Forme ») ; le nom reste écrit à côté, l'avatar est donc décoratif.

const SIZES = {
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-12 text-base",
  xl: "size-16 text-xl",
} as const;

export type AvatarProps = {
  firstName: string;
  lastName?: string;
  /** Adresse de la photo de profil ; absente tant que la personne n'en a pas. */
  src?: string | null;
  /** Photo illisible (composant client seulement) ; les initiales, dessous, restent visibles. */
  onError?: () => void;
  size?: keyof typeof SIZES;
  className?: string;
};

export function initialsOf(firstName: string, lastName = ""): string {
  return `${firstName.trim().charAt(0)}${lastName.trim().charAt(0)}`.toUpperCase();
}

export function Avatar({ firstName, lastName = "", src, onError, size = "md", className }: AvatarProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary font-medium text-secondary-foreground select-none",
        SIZES[size],
        className,
      )}
    >
      {/* Initiales sous la photo : elles se voient pendant le chargement, hors ligne ou si la photo est illisible. */}
      {initialsOf(firstName, lastName)}
      {src ? (
        // Photo servie par l'API (adresse signée, temporaire) : pas d'optimisation par Next.js.
        <Image
          src={src}
          alt=""
          width={96}
          height={96}
          unoptimized
          onError={onError}
          className="absolute inset-0 size-full object-cover"
        />
      ) : null}
    </span>
  );
}
