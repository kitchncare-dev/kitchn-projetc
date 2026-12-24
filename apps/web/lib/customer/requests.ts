// Demandes d'intervention du restaurateur (R01) : types, libellés et clés du cache, partagés entre le serveur
// (premier rendu, route /bff/demandes) et le navigateur (cache client).

export const REQUESTS_PAGE_SIZE = 20;

export type Urgency = "URGENT" | "NORMAL" | "SCHEDULED";

export type ServiceRequestSummary = {
  id: string;
  establishment: { id: string; name: string };
  equipment: { id: string; display_name: string };
  urgency: Urgency;
  scheduled_for: string | null;
  status: string;
  submitted_at: string | null;
  /** Clôture (terminée ou annulée) ; null tant que la demande est ouverte. */
  closed_at: string | null;
  allowed_actions: string[];
  created_at: string;
};

export type RequestsPage = {
  items: ServiceRequestSummary[];
  total: number;
  /** Vue « Clôturées » : demandes que l'utilisateur peut encore noter, avec la fin du délai. */
  reviewable?: Record<string, string>;
  /** Heure de lecture côté serveur (ms) : la plus récente des deux copies (serveur, cache) l'emporte. */
  fetchedAt: number;
};

// Libellés des statuts de l'API (REQUEST_STATUSES), dans l'ordre des filtres.
export const REQUEST_STATUSES: { value: string; label: string; filter: string }[] = [
  { value: "SUBMITTED", label: "Recherche d’un technicien", filter: "En recherche" },
  { value: "ASSIGNED", label: "Technicien trouvé", filter: "Technicien trouvé" },
  { value: "NO_TECHNICIAN", label: "Aucun technicien disponible", filter: "Sans technicien" },
  { value: "COMPLETED", label: "Terminée", filter: "Terminées" },
  { value: "DRAFT", label: "Brouillon", filter: "Brouillons" },
  { value: "CANCELLED", label: "Annulée", filter: "Annulées" },
];

/** Libellé de chaque statut, y compris ceux qui ne servent pas de filtre (IN_PROGRESS). */
export const REQUEST_STATUS_LABEL: Record<string, string> = {
  ...Object.fromEntries(REQUEST_STATUSES.map((item) => [item.value, item.label])),
  IN_PROGRESS: "Technicien sur place",
};

export const URGENCY_LABEL: Record<Urgency, string> = {
  URGENT: "Urgente",
  NORMAL: "Normale",
  SCHEDULED: "Planifiée",
};

/**
 * Vues de R01 (2026-12-18) : « En cours » par défaut (recherche d'un technicien, technicien trouvé, sur place,
 * sans technicien), « Clôturées » (terminées ou annulées, la dernière clôturée d'abord, bouton « Noter »),
 * « Brouillons ».
 */
export type RequestsView = "en-cours" | "cloturees" | "brouillons";

export const REQUEST_VIEWS: { value: RequestsView; label: string }[] = [
  { value: "en-cours", label: "En cours" },
  { value: "cloturees", label: "Clôturées" },
  { value: "brouillons", label: "Brouillons" },
];

/** Vue reconnue ; « En cours » par défaut. */
export function parseView(value: string | null | undefined): RequestsView {
  return REQUEST_VIEWS.find((item) => item.value === value)?.value ?? "en-cours";
}

/** Paramètres de l'API pour une vue. */
export function viewQuery(view: RequestsView): Record<string, string> {
  if (view === "cloturees") return { phase: "CLOSED" };
  if (view === "brouillons") return { status: "DRAFT" };
  return { phase: "ACTIVE" };
}

/** Adresse d'une vue de la liste (page 1 sans paramètre). */
export function viewHref(view: RequestsView, page = 1): string {
  const params = new URLSearchParams();
  if (view !== "en-cours") params.set("vue", view);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/demandes?${query}` : "/demandes";
}

export function parsePage(value: string | null | undefined): number {
  return Math.max(1, Math.floor(Number(value)) || 1);
}

/** Clé du cache client d'une page de la liste. Toutes les listes commencent par REQUESTS_KEY. */
export const REQUESTS_KEY = "service-requests";

/** Retire une demande supprimée de toutes les pages de liste gardées sur l'appareil (affichage immédiat). */
export function withoutRequest(page: RequestsPage | undefined, requestId: string): RequestsPage | undefined {
  if (!page || !page.items.some((item) => item.id === requestId)) return page;
  return { ...page, items: page.items.filter((item) => item.id !== requestId), total: Math.max(0, page.total - 1) };
}
export const requestsKey = (organizationId: string, view: RequestsView, page: number) =>
  [REQUESTS_KEY, organizationId, view, page] as const;

/** Adresse de la route /bff de la liste (l'organisation vient de la session, jamais du navigateur). */
export function requestsBffPath(view: RequestsView, page: number): string {
  return `/bff${viewHref(view, page)}`;
}
