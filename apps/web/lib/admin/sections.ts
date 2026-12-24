// Rubriques de l'administration, rangées en trois groupes : panneau latéral sur ordinateur (components/admin/admin-rail.tsx),
// menu de l'accueil (A03) et barre de navigation (components/admin/admin-nav.tsx).

export type SectionGroup = "Suivi" | "Comptes" | "Réglages";
export type AdminSection = { label: string; permission: string; href: string; group: SectionGroup };

export const ADMIN_SECTIONS: AdminSection[] = [
  { group: "Suivi", label: "Indicateurs", permission: "admin:analytics.read", href: "/admin/indicateurs" },
  { group: "Suivi", label: "Avis signalés", permission: "admin:review.moderate", href: "/admin/avis" },
  { group: "Suivi", label: "Messages de contact", permission: "admin:contact.read", href: "/admin/contact" },
  { group: "Suivi", label: "Journal", permission: "admin:audit.read", href: "/admin/journal" },
  { group: "Comptes", label: "Techniciens", permission: "admin:technician.read", href: "/admin/techniciens" },
  { group: "Comptes", label: "Utilisateurs", permission: "admin:user.read", href: "/admin/utilisateurs" },
  { group: "Comptes", label: "Organisations", permission: "admin:organization.read", href: "/admin/organisations" },
  { group: "Comptes", label: "Rôles", permission: "admin:role.read", href: "/admin/roles" },
  { group: "Réglages", label: "Catalogue", permission: "admin:catalog.manage", href: "/admin/catalogue" },
  { group: "Réglages", label: "Frais de déplacement", permission: "admin:pricing.manage", href: "/admin/tarifs" },
  { group: "Réglages", label: "Diffusion", permission: "admin:dispatch.manage", href: "/admin/diffusion" },
  { group: "Réglages", label: "Délais des devis", permission: "admin:quote.manage", href: "/admin/devis" },
  { group: "Réglages", label: "Apparence", permission: "admin:appearance.manage", href: "/admin/apparence" },
];

/** Rubriques par groupe, dans l'ordre ; un groupe sans rubrique permise n'apparaît pas. */
export function groupSections<T extends { group: SectionGroup }>(sections: T[]): { group: SectionGroup; items: T[] }[] {
  return (["Suivi", "Comptes", "Réglages"] as const)
    .map((group) => ({ group, items: sections.filter((section) => section.group === group) }))
    .filter(({ items }) => items.length > 0);
}

export type Crumb = { label: string; href: string };

const ACCOUNT_PAGES: Crumb[] = [
  { label: "Mon compte", href: "/admin/compte" },
  { label: "Second facteur", href: "/admin/securite" },
];

/** Pages rangées sous une rubrique. `[^/]+` : la fiche d'un élément. */
const SUB_PAGES: { pattern: RegExp; parent: string; label: string }[] = [
  { pattern: /^\/admin\/utilisateurs\/[^/]+$/, parent: "/admin/utilisateurs", label: "Compte" },
  { pattern: /^\/admin\/organisations\/[^/]+$/, parent: "/admin/organisations", label: "Organisation" },
  { pattern: /^\/admin\/techniciens\/[^/]+$/, parent: "/admin/techniciens", label: "Dossier" },
  { pattern: /^\/admin\/justificatifs$/, parent: "/admin/techniciens", label: "Justificatifs" },
  { pattern: /^\/admin\/catalogue\/marques$/, parent: "/admin/catalogue", label: "Marques" },
  { pattern: /^\/admin\/catalogue\/caracteristiques$/, parent: "/admin/catalogue", label: "Caractéristiques" },
  { pattern: /^\/admin\/catalogue\/types\/[^/]+$/, parent: "/admin/catalogue", label: "Type d'équipement" },
];

/**
 * Chemin d'une page depuis le menu, sans le menu lui-même. `sections` : rubriques permises (le nom d'une rubrique
 * interdite ne s'affiche pas). Page inconnue : chemin vide, il reste le retour au menu.
 */
export function adminTrail(pathname: string, sections: Crumb[]): Crumb[] {
  const top = [...sections, ...ACCOUNT_PAGES].find((page) => page.href === pathname);
  if (top) return [top];
  const page = SUB_PAGES.find(({ pattern }) => pattern.test(pathname));
  const parent = page && sections.find((section) => section.href === page.parent);
  return page && parent ? [parent, { label: page.label, href: pathname }] : [];
}
