"use client";

import { Heart, MapPin, Star } from "lucide-react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { addFavoriteTechnician, removeFavoriteTechnician } from "@/lib/customer/favorite-actions";
import {
  departureText,
  formatRating,
  ratingsSummary,
  technicianPhotoSrc,
  type TechnicianCard,
} from "@/lib/customer/technician-card";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// Fiche du technicien (R03) : l'avatar de l'en-tête ouvre une demi-page (feuille du bas sur mobile) avec ses avis
// de tous ses clients (sans leur nom), sa ville de départ et la distance, et le bouton favori. Le favori est
// prévenu dès la première vague des prochaines demandes s'il est compatible et en ligne (règle de l'API).

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });

function Stars({ value, label }: { value: number; label: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      <span className="sr-only">
        {label} : {value} sur 5
      </span>
      <span aria-hidden="true" className="inline-flex">
        {[1, 2, 3, 4, 5].map((n) => (
          <Star key={n} className={n <= value ? "size-4 fill-foreground text-foreground" : "size-4 text-border"} />
        ))}
      </span>
      <span aria-hidden="true" className="text-muted-foreground">
        {label}
      </span>
    </span>
  );
}

function FavoriteButton({ card }: { card: TechnicianCard }) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  const canAdd = card.allowed_actions.includes("add_favorite");
  const canRemove = card.allowed_actions.includes("remove_favorite");
  if (!canAdd && !canRemove) {
    return card.is_favorite ? <p className="text-sm text-muted-foreground">Technicien favori de votre organisation.</p> : null;
  }
  return (
    <div className="flex flex-col gap-2">
      <Button
        variant={card.is_favorite ? "secondary" : "outline"}
        size="touch"
        isDisabled={busy}
        isPending={pending}
        aria-pressed={card.is_favorite}
        onPress={() =>
          card.is_favorite
            ? run(() => removeFavoriteTechnician(card.technician_profile_id), "Retiré de vos favoris")
            : run(() => addFavoriteTechnician(card.technician_profile_id), "Ajouté à vos favoris")
        }
      >
        <Heart aria-hidden="true" className={card.is_favorite ? "size-5 fill-current" : "size-5"} />
        {card.is_favorite ? "Favori" : "Ajouter aux favoris"}
      </Button>
      <p className="max-w-prose text-sm text-muted-foreground">
        Vos favoris sont prévenus en premier de vos prochaines demandes, s&apos;ils sont compétents et disponibles.
      </p>
      <ActionNotes offline={offline} what="changer vos favoris" message={message} />
    </div>
  );
}

export function TechnicianSheet({ card, name }: { card: TechnicianCard; name: string }) {
  const src = technicianPhotoSrc(card);
  const departure = departureText(card, card.distance_km);
  return (
    <Sheet
      label={`Voir la fiche de ${name}`}
      title={name}
      triggerLabel={`Voir la fiche de ${name}`}
      triggerClassName="shrink-0 cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      row={<Avatar firstName={card.first_name} lastName={card.last_name} src={src} size="xl" />}
    >
      <div className="flex items-center gap-4">
        <Avatar firstName={card.first_name} lastName={card.last_name} src={src} size="xl" />
        <div className="min-w-0">
          <p className="font-medium">{ratingsSummary(card.ratings)}</p>
          {departure ? (
            <p className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground">
              <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {departure}
            </p>
          ) : null}
        </div>
      </div>

      {card.ratings.count > 0 ? (
        <dl className="grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-muted p-4">
            <dt className="text-sm text-muted-foreground">Ponctualité</dt>
            <dd className="mt-1 font-heading text-2xl font-semibold tabular-nums">{formatRating(card.ratings.punctuality_average)}</dd>
          </div>
          <div className="rounded-xl bg-muted p-4">
            <dt className="text-sm text-muted-foreground">Compétence</dt>
            <dd className="mt-1 font-heading text-2xl font-semibold tabular-nums">{formatRating(card.ratings.competence_average)}</dd>
          </div>
        </dl>
      ) : null}

      <FavoriteButton card={card} />

      <section aria-labelledby="technician-reviews-title" className="flex flex-col gap-2">
        <h3 id="technician-reviews-title" className="font-heading text-lg font-semibold">
          Avis des clients
        </h3>
        {card.reviews.length === 0 ? (
          <p className="text-muted-foreground">Ce technicien n&apos;a pas encore reçu d&apos;avis.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {card.reviews.map((review) => (
              <li key={review.id} className="flex flex-col gap-1.5 py-3">
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  <Stars value={review.punctuality_rating} label="Ponctualité" />
                  <Stars value={review.competence_rating} label="Compétence" />
                </div>
                {review.comment ? <p className="max-w-prose">{review.comment}</p> : null}
                <p className="text-sm text-muted-foreground">{dateFormat.format(new Date(review.created_at))}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Sheet>
  );
}
