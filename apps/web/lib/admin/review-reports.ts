// Avis signalés par les techniciens (F23) : types de l'API d'administration.

export type ReviewResolution = "KEPT" | "COMMENT_HIDDEN";

export type AdminReviewReport = {
  id: string;
  review_id: string;
  technician_organization_id: string;
  technician_user_id: string;
  punctuality_rating: number;
  competence_rating: number;
  comment: string | null;
  comment_hidden: boolean;
  reason: string | null;
  reviewed_at: string;
  reported_at: string;
  resolution: ReviewResolution | null;
  resolved_at: string | null;
};

export const REVIEW_REPORTS_PAGE_SIZE = 20;
