"use client";

import { useId, useState } from "react";
import { Star } from "lucide-react";

import { ReviewComment, ReviewRatings } from "@/components/reviews/stars";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { reviewRequest } from "@/lib/customer/request-actions";
import type { ReviewState } from "@/lib/customer/request-detail-server";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { cn } from "@/lib/utils";

// Avis sur l'intervention clôturée (F23) : ponctualité et efficacité/compétence (1 à 5 étoiles), commentaire
// facultatif. Par le créateur de la demande seulement, dans la semaine qui suit la clôture ; une seule fois, jamais
// modifié ; confirmé en ligne (ADR 0013). L'API décide (`allowed_actions`), l'écran affiche.

const dayFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });

/** Choix de 1 à 5 étoiles : boutons radio natifs (clavier : flèches), étoiles pleines jusqu'à la note choisie. */
function StarPicker({ legend, value, onChange }: { legend: string; value: number; onChange: (value: number) => void }) {
  const name = useId();
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="font-semibold">{legend}</legend>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <label
            key={n}
            className="flex size-11 cursor-pointer items-center justify-center rounded-md has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-ring"
          >
            <input
              type="radio"
              name={name}
              value={n}
              checked={value === n}
              onChange={() => onChange(n)}
              className="sr-only"
            />
            <span className="sr-only">
              {n} étoile{n > 1 ? "s" : ""} sur 5
            </span>
            <Star
              aria-hidden="true"
              className={cn("size-7", n <= value ? "fill-foreground text-foreground" : "text-muted-foreground")}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function RequestReview({ requestId, state, technician }: { requestId: string; state: ReviewState; technician: string }) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  const [punctuality, setPunctuality] = useState(0);
  const [competence, setCompetence] = useState(0);
  const [comment, setComment] = useState("");
  const [missing, setMissing] = useState(false);
  const [key] = useState(() => crypto.randomUUID());

  if (state.review) {
    const { review } = state;
    return (
      <div className="flex flex-col gap-3">
        <ReviewRatings punctuality={review.punctuality_rating} competence={review.competence_rating} />
        <ReviewComment comment={review.comment} hidden={review.comment_hidden} />
        <p className="text-sm text-muted-foreground">
          Avis {review.author_first_name ? `de ${review.author_first_name}, ` : ""}le{" "}
          {dayFormat.format(new Date(review.created_at))}
        </p>
      </div>
    );
  }
  if (!state.allowed_actions.includes("review")) return null;

  function submit() {
    if (!punctuality || !competence) {
      setMissing(true);
      return;
    }
    setMissing(false);
    run(
      () => reviewRequest(requestId, { punctuality_rating: punctuality, competence_rating: competence, comment }, key),
      "Merci pour votre avis",
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="max-w-prose text-muted-foreground">
        Comment s&apos;est passée l&apos;intervention de {technician} ?
        {state.deadline ? ` Vous pouvez noter jusqu'au ${dayFormat.format(new Date(state.deadline))}.` : ""} Votre avis ne
        pourra plus être modifié.
      </p>
      <StarPicker legend="Ponctualité" value={punctuality} onChange={setPunctuality} />
      <StarPicker legend="Efficacité et compétence" value={competence} onChange={setCompetence} />
      <TextField label="Commentaire" optional multiline value={comment} onChange={setComment} maxLength={1000} inputClassName="min-h-20" />
      {missing && (!punctuality || !competence) ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          Choisissez une note pour la ponctualité et pour l&apos;efficacité.
        </p>
      ) : null}
      {offline ? (
        <p role="status" className="text-sm text-muted-foreground">
          Connexion nécessaire pour envoyer votre avis.
        </p>
      ) : null}
      {message ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {message}
        </p>
      ) : null}
      <Button size="touch" className="w-full sm:w-auto sm:self-start" isDisabled={busy} isPending={pending} onPress={submit}>
        {pending ? "Envoi…" : "Envoyer mon avis"}
      </Button>
    </div>
  );
}
