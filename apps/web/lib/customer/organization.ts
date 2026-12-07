// Organisation du restaurateur (R30, F04, F08) : informations, membres, invitations, droits délégués.

export type OrganizationInfo = {
  id: string;
  legal_name: string;
  trade_name: string | null;
  siret: string | null;
  legal_form: string | null;
  address_line1: string | null;
  address_line2: string | null;
  postal_code: string | null;
  city: string | null;
};

export type OrganizationInput = {
  legal_name: string;
  trade_name: string;
  siret: string;
  address_line1: string;
  address_line2: string;
  postal_code: string;
  city: string;
};

export function toOrganizationInput(organization: OrganizationInfo): OrganizationInput {
  return {
    legal_name: organization.legal_name,
    trade_name: organization.trade_name ?? "",
    siret: organization.siret ?? "",
    address_line1: organization.address_line1 ?? "",
    address_line2: organization.address_line2 ?? "",
    postal_code: organization.postal_code ?? "",
    city: organization.city ?? "",
  };
}

export type Member = {
  user_id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: string;
  member_since: string;
};

export type MemberPermissions = {
  user_id: string;
  delegated_permissions: string[];
  delegable_permissions: string[];
};

export type Invitation = {
  id: string;
  email: string;
  role: string;
  status: "PENDING" | "ACCEPTED" | "DECLINED" | "CANCELLED";
  expires_at: string;
  created_at: string;
};

/** Rôles d'une organisation cliente, du plus large au plus restreint. */
export const CUSTOMER_ROLES = ["CUSTOMER_OWNER", "CUSTOMER_MANAGER", "CUSTOMER_EMPLOYEE"] as const;

/** Libellé d'une permission délégable ; à défaut, son code. */
export const PERMISSION_LABEL: Record<string, string> = {
  "equipment.manage": "Gérer les équipements",
};
