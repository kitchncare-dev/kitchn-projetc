// Avis reçus par le technicien (F23) : types de l'API. Le technicien voit chaque avis en détail (notes,
// commentaire, date), sans le nom du client, et peut signaler un commentaire injurieux à l'administration.

export type ReviewReportState = {
  created_at: string;
  /** Décision de l'administration ; `null` tant que le signalement est en attente. */
  resolution: "KEPT" | "COMMENT_HIDDEN" | null;
};

export type ReceivedReview = {
  id: string;
  assignment_id: string;
  punctuality_rating: number;
  competence_rating: number;
  comment: string | null;
  comment_hidden: boolean;
  created_at: string;
  report: ReviewReportState | null;
  /** « report » : le technicien peut encore signaler cet avis. */
  allowed_actions: string[];
};

export type ReceivedReviewsPage = {
  items: ReceivedReview[];
  total: number;
  punctuality_average: number | null;
  competence_average: number | null;
};

export const REVIEWS_PAGE_SIZE = 20;
