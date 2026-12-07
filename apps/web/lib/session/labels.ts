// Libellés des organisations et des rôles renvoyés par l'API (glossaire : docs/produit/glossaire.md).

export const SPACE_LABELS: Record<string, string> = {
  CUSTOMER: "Espace restaurateur",
  TECHNICIAN: "Espace technicien",
};

export const ROLE_LABELS: Record<string, string> = {
  CUSTOMER_OWNER: "Propriétaire",
  CUSTOMER_MANAGER: "Responsable",
  CUSTOMER_EMPLOYEE: "Employé",
  TECHNICIAN_OWNER: "Propriétaire",
  TECHNICIAN_MEMBER: "Technicien",
};

export const roleLabel = (role: string) => ROLE_LABELS[role] ?? "Membre";
