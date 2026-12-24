import { Star } from "lucide-react";

import { cn } from "@/lib/utils";

// Note de 1 à 5 étoiles en lecture (F23) : restaurateur (R03), technicien (avis reçus) et administration.

export function Stars({ value, label }: { value: number; label: string }) {
  return (
    <span role="img" aria-label={`${label} : ${value} sur 5`} className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          aria-hidden="true"
          className={cn("size-5", n <= value ? "fill-foreground text-foreground" : "text-muted-foreground")}
        />
      ))}
    </span>
  );
}

/** Les deux notes d'un avis, chacune avec son libellé. */
export function ReviewRatings({ punctuality, competence }: { punctuality: number; competence: number }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:gap-8">
      <div className="flex flex-col gap-1">
        <Stars value={punctuality} label="Ponctualité" />
        <span className="text-sm text-muted-foreground">Ponctualité</span>
      </div>
      <div className="flex flex-col gap-1">
        <Stars value={competence} label="Efficacité et compétence" />
        <span className="text-sm text-muted-foreground">Efficacité et compétence</span>
      </div>
    </div>
  );
}

/** Commentaire d'un avis ; masqué par l'administration après un signalement, il n'est plus montré. */
export function ReviewComment({ comment, hidden }: { comment: string | null; hidden: boolean }) {
  if (hidden) return <p className="text-sm text-muted-foreground italic">Commentaire masqué par l&apos;administration.</p>;
  if (!comment) return null;
  return <p className="max-w-prose border-l-2 border-border pl-3 whitespace-pre-line">{comment}</p>;
}
