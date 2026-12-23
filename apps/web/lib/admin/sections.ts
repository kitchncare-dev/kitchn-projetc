// Rubriques de l'administration : liste de l'accueil (A03) et barre de navigation (components/admin/admin-nav.tsx).

export const ADMIN_SECTIONS: { label: string; permission: string; href?: string }[] = [
  { label: "Indicateurs", permission: "admin:analytics.read", href: "/admin/indicateurs" },
  { label: "Utilisateurs", permission: "admin:user.read", href: "/admin/utilisateurs" },
  { label: "Organisations", permission: "admin:organization.read", href: "/admin/organisations" },
  { label: "Techniciens", permission: "admin:technician.read", href: "/admin/techniciens" },
  { label: "Catalogue", permission: "admin:catalog.manage", href: "/admin/catalogue" },
  { label: "Frais de déplacement", permission: "admin:pricing.manage", href: "/admin/tarifs" },
  { label: "Diffusion", permission: "admin:dispatch.manage", href: "/admin/diffusion" },
  { label: "Délais des devis", permission: "admin:quote.manage", href: "/admin/devis" },
  { label: "Avis signalés", permission: "admin:review.moderate", href: "/admin/avis" },
  { label: "Messages de contact", permission: "admin:contact.read", href: "/admin/contact" },
  { label: "Rôles", permission: "admin:role.read", href: "/admin/roles" },
  { label: "Journal", permission: "admin:audit.read", href: "/admin/journal" },
  { label: "Apparence", permission: "admin:appearance.manage", href: "/admin/apparence" },
];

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
