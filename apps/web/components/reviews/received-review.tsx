"use client";

import { useState } from "react";
import { Flag } from "lucide-react";

import { ReviewComment, ReviewRatings } from "@/components/reviews/stars";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { reportReview } from "@/lib/technician/review-actions";
import type { ReceivedReview } from "@/lib/technician/reviews";

// Avis reçu, vu par le technicien (F23) : notes, commentaire, date, et signalement d'un commentaire injurieux.
// Le signalement part en ligne vers l'administration, qui garde l'avis ou masque le commentaire (les notes restent).

const dayFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });

function reportText(review: ReceivedReview): string | null {
  if (!review.report) return null;
  if (review.report.resolution === "COMMENT_HIDDEN") return "Signalement accepté : le commentaire est masqué.";
  if (review.report.resolution === "KEPT") return "Signalement examiné : l'avis est conservé.";
  return `Signalé le ${dayFormat.format(new Date(review.report.created_at))}, en attente de l'administration.`;
}

export function ReceivedReviewBlock({ review }: { review: ReceivedReview }) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const status = reportText(review);
  const canReport = review.allowed_actions.includes("report");

  return (
    <div className="flex flex-col gap-3">
      <ReviewRatings punctuality={review.punctuality_rating} competence={review.competence_rating} />
      <ReviewComment comment={review.comment} hidden={review.comment_hidden} />
      <p className="text-sm text-muted-foreground">Avis du client, le {dayFormat.format(new Date(review.created_at))}</p>
      {status ? (
        <p className="text-sm text-muted-foreground" role="status">
          {status}
        </p>
      ) : null}
      {canReport && !open ? (
        <Button variant="ghost" className="self-start" onPress={() => setOpen(true)}>
          <Flag aria-hidden="true" data-icon="inline-start" />
          Signaler cet avis
        </Button>
      ) : null}
      {canReport && open ? (
        <div className="flex flex-col gap-3 border-t border-border pt-4">
          <p className="max-w-prose text-sm text-muted-foreground">
            Signalez un commentaire injurieux ou insultant. L&apos;administration le relit et peut masquer le commentaire ; les
            notes restent.
          </p>
          <TextField
            label="Motif"
            optional
            multiline
            maxLength={1000}
            inputClassName="min-h-20"
            value={reason}
            onChange={setReason}
          />
          {offline ? (
            <p role="status" className="text-sm text-muted-foreground">
              Connexion nécessaire pour signaler un avis.
            </p>
          ) : null}
          {message ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {message}
            </p>
          ) : null}
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button
              variant="outline"
              size="touch"
              isDisabled={busy}
              isPending={pending}
              onPress={() => run(() => reportReview(review.assignment_id, reason), "Avis signalé à l'administration", () => setOpen(false))}
            >
              {pending ? "Envoi…" : "Signaler"}
            </Button>
            <Button variant="ghost" size="touch" isDisabled={pending} onPress={() => setOpen(false)}>
              Annuler
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
