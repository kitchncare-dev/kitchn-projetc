// Organisation active et espace qui en découle (docs/web/espaces.md, « Organisation active »).
// Rien n'est décidé ici sur les droits : l'API refuse de toute façon ce qui n'est pas permis.
// Le cookie `kitchn_org` n'est qu'une préférence, revérifiée contre la liste renvoyée par l'API.

export type OrganizationType = "CUSTOMER" | "TECHNICIAN";

type Organization = { id: string; type: string };

/** Accueil de chaque espace. */
export const SPACE_HOME: Record<OrganizationType, string> = {
  CUSTOMER: "/accueil",
  TECHNICIAN: "/technicien",
};

export const WELCOME = "/bienvenue";
export const CHOOSE_SPACE = "/choisir-un-espace";
/** Premier mot de passe d'un technicien ajouté par son équipe : avant toute autre page (R14). */
export const FIRST_PASSWORD = "/premier-mot-de-passe";

/** Identifiant du cookie s'il désigne encore une organisation de la personne, sinon `null` (cookie ignoré). */
export function validActiveId(
  organizations: Organization[],
  cookieValue: string | undefined,
): string | null {
  if (!cookieValue) return null;
  return organizations.some((item) => item.id === cookieValue) ? cookieValue : null;
}

/** Organisation active : celle du cookie s'il est valable, sinon la seule organisation ; `null` s'il faut choisir. */
export function activeOrganization<T extends Organization>(
  organizations: T[],
  activeId: string | null,
): T | null {
  const fromCookie = activeId ? organizations.find((item) => item.id === activeId) : undefined;
  if (fromCookie) return fromCookie;
  return organizations.length === 1 ? organizations[0] : null;
}

/** Où va une personne connectée sans adresse de retour : son espace, le choix d'un espace, ou les premiers pas. */
export function homeOf(organizations: Organization[], activeId: string | null): string {
  if (organizations.length === 0) return WELCOME;
  const active = activeOrganization(organizations, activeId);
  if (!active) return CHOOSE_SPACE;
  return SPACE_HOME[active.type as OrganizationType] ?? CHOOSE_SPACE;
}

export type SpaceAccess<T> =
  | { kind: "ok"; organization: T }
  | { kind: "choose" }
  | { kind: "none" };

/**
 * Organisation avec laquelle afficher un espace : l'organisation active si elle est du bon type ; sinon la seule
 * organisation de ce type ; plusieurs : il faut choisir (`/choisir-un-espace`) ; aucune : l'espace n'existe pas.
 */
export function spaceAccess<T extends Organization>(
  organizations: T[],
  activeId: string | null,
  type: OrganizationType,
): SpaceAccess<T> {
  const ofType = organizations.filter((item) => item.type === type);
  const active = ofType.find((item) => item.id === activeId);
  if (active) return { kind: "ok", organization: active };
  if (ofType.length === 1) return { kind: "ok", organization: ofType[0] };
  return ofType.length === 0 ? { kind: "none" } : { kind: "choose" };
}

/** Espace d'une adresse du site ; `null` pour une page commune ou publique. */
export function spaceOfPath(path: string): OrganizationType | null {
  const pathname = path.split(/[?#]/)[0];
  const under = (prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);
  if (under("/technicien")) return "TECHNICIAN";
  const customer = ["/accueil", "/planning", "/pieces", "/finances", "/demandes", "/equipements", "/etablissements", "/organisation"];
  return customer.some(under) ? "CUSTOMER" : null;
}
