import { formatKm } from "@/lib/text-format";

// Fiche d'un technicien vue par le restaurateur qu'il a servi (R03) et favoris de l'organisation (R30).
// L'API ne donne que la ville de départ et une distance : jamais l'adresse ni la position du technicien.

export type TechnicianRatings = {
  count: number;
  punctuality_average: number | null;
  competence_average: number | null;
};

export type TechnicianSummary = {
  technician_profile_id: string;
  first_name: string;
  last_name: string;
  has_photo: boolean;
  departure: { city: string; postal_code: string } | null;
  ratings: TechnicianRatings;
};

export type TechnicianPublicReview = {
  id: string;
  punctuality_rating: number;
  competence_rating: number;
  comment: string | null;
  created_at: string;
};

export type TechnicianCard = TechnicianSummary & {
  distance_km: number | null;
  reviews: TechnicianPublicReview[];
  is_favorite: boolean;
  allowed_actions: string[];
};

export type FavoriteTechnician = TechnicianSummary & { added_at: string };

/** Adresse de la photo (route BFF, redirige vers un lien temporaire) ; null : initiales. */
export function technicianPhotoSrc(summary: Pick<TechnicianSummary, "technician_profile_id" | "has_photo">): string | null {
  return summary.has_photo ? `/bff/techniciens/${encodeURIComponent(summary.technician_profile_id)}/photo` : null;
}

const decimal = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function formatRating(value: number | null): string {
  return value === null ? "–" : decimal.format(value);
}

/** Moyenne des deux notes (ponctualité, compétence), pour un résumé d'une ligne. */
export function overallRating(ratings: TechnicianRatings): number | null {
  if (ratings.punctuality_average === null || ratings.competence_average === null) return null;
  return Math.round(((ratings.punctuality_average + ratings.competence_average) / 2) * 10) / 10;
}

export function ratingsSummary(ratings: TechnicianRatings): string {
  if (ratings.count === 0) return "Pas encore d'avis";
  const overall = overallRating(ratings);
  return `${formatRating(overall)} sur 5 · ${ratings.count} avis`;
}

export function departureText(summary: TechnicianSummary, distanceKm?: number | null): string | null {
  if (!summary.departure) return null;
  const place = `${summary.departure.city} (${summary.departure.postal_code})`;
  return distanceKm === null || distanceKm === undefined
    ? `Part de ${place}`
    : `Part de ${place}, à ${formatKm(distanceKm)} de l'établissement`;
}
