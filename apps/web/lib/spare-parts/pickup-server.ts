import "server-only";

import { fetchEstablishments } from "@/lib/customer/establishments-server";
import type { MyOrganization, SessionContext } from "@/lib/session/context";
import { fetchOwnSpareParts, fetchSparePartIntegration } from "@/lib/spare-parts/server";
import { samePlace, type PickupPlace, type PickupValues } from "@/lib/spare-parts/types";

// Lieux de retrait et contact proposés à la saisie d'une pièce (demande du propriétaire, 2026-12-23) : rien à ressaisir
// d'une pièce à l'autre. Lieux : l'adresse du service technique, les établissements des organisations clientes de la
// personne (un CHR a souvent les deux), les valeurs d'import, la dernière pièce. Par défaut : celui de la dernière
// pièce, sinon des imports, sinon le premier de la liste. L'API contrôle ce qui est enregistré.

async function establishmentPlaces(session: SessionContext): Promise<PickupPlace[]> {
  const customers = session.organizations.filter(
    (item) => item.type === "CUSTOMER" && item.permissions.includes("establishment.read"),
  );
  const pages = await Promise.all(
    customers.map((item) => fetchEstablishments(session.accessToken, item.id, false).catch(() => null)),
  );
  return pages.flatMap((page) =>
    (page?.items ?? []).map((item) => ({
      id: item.id,
      label: item.name,
      address_line1: item.address_line1,
      postal_code: item.postal_code,
      city: item.city,
      contact_name: item.contact_name ?? "",
      contact_phone: item.contact_phone ?? "",
    })),
  );
}

export async function fetchPickup(
  session: SessionContext,
  organization: MyOrganization,
): Promise<{ places: PickupPlace[]; defaults: PickupValues }> {
  const [own, integration, establishments] = await Promise.all([
    fetchOwnSpareParts(session.accessToken, organization.id, { limit: 1 }),
    fetchSparePartIntegration(session.accessToken, organization.id),
    establishmentPlaces(session),
  ]);
  const last = own?.items[0];
  const settings = integration?.settings;
  const candidates: PickupPlace[] = [
    {
      id: "organization",
      label: organization.trade_name ?? organization.legal_name,
      address_line1: organization.address_line1 ?? "",
      postal_code: organization.postal_code ?? "",
      city: organization.city ?? "",
      contact_name: "",
      contact_phone: "",
    },
    ...establishments,
    ...(settings ? [{ ...settings, id: "import", label: "Lieu de vos imports" }] : []),
    ...(last ? [{ ...last, id: "last", label: "Lieu de votre dernière pièce" }] : []),
  ].map(({ id, label, address_line1, postal_code, city, contact_name, contact_phone }) => ({
    id,
    label,
    address_line1,
    postal_code,
    city,
    contact_name,
    contact_phone,
  }));
  const places = candidates.filter(
    (place, index) =>
      place.address_line1 !== "" &&
      place.postal_code !== "" &&
      candidates.findIndex((other) => samePlace(other, place)) === index,
  );
  const known = last ?? settings;
  const place = known ?? places[0];
  return {
    places,
    defaults: {
      address_line1: place?.address_line1 ?? "",
      postal_code: place?.postal_code ?? "",
      city: place?.city ?? "",
      contact_name: known?.contact_name || place?.contact_name || `${session.me.first_name} ${session.me.last_name}`,
      contact_phone: known?.contact_phone || place?.contact_phone || session.me.phone || "",
    },
  };
}
