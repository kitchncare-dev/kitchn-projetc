// Catalogue de l'administration (A30 à A33, F07, F08) et frais de déplacement (A40, F13 B). Types et libellés.

export type Category = { id: string; parent_id: string | null; thermal_class: "HOT" | "COLD"; name: string; position: number; is_active: boolean };

export type EquipmentType = {
  id: string;
  category_id: string;
  category_name: string;
  thermal_class: "HOT" | "COLD";
  name: string;
  description: string | null;
  is_active: boolean;
};

export type AttributeDefinition = {
  id: string;
  code: string;
  label: string;
  value_type: "TEXT" | "NUMBER" | "BOOLEAN" | "ENUM";
  unit: string | null;
  allowed_values: string[] | null;
};

export type TypeAttribute = AttributeDefinition & { is_required: boolean; position: number };

export type EquipmentTypeDetail = EquipmentType & { category_path: { id: string; name: string }[]; attributes: TypeAttribute[] };

export type AdminBrand = { id: string; name: string; is_active: boolean; equipment_types: { id: string; name: string; thermal_class: string }[] };

export type TravelFeeSettings = {
  id: string;
  version: number;
  currency: string;
  base_cents: number;
  min_cents: number;
  max_cents: number;
  paris_coefficient: number;
  inner_suburbs_coefficient: number;
  outer_suburbs_coefficient: number;
  urgent_coefficient: number;
  normal_coefficient: number;
  scheduled_coefficient: number;
  zones: Record<string, string[]>;
  created_by: string | null;
  created_at: string;
};

export const VALUE_TYPE_LABEL: Record<string, string> = { TEXT: "Texte", NUMBER: "Nombre", BOOLEAN: "Oui / non", ENUM: "Liste de choix" };

/** Catégories rangées en arbre (ordre : position, puis nom), avec leur profondeur. */
export function categoryTree(categories: Category[]): (Category & { depth: number })[] {
  const byParent = new Map<string | null, Category[]>();
  for (const category of categories) byParent.set(category.parent_id, [...(byParent.get(category.parent_id) ?? []), category]);
  const out: (Category & { depth: number })[] = [];
  const walk = (parent: string | null, depth: number) => {
    const children = [...(byParent.get(parent) ?? [])].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name, "fr"));
    for (const child of children) {
      out.push({ ...child, depth });
      walk(child.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

export const FEE_ZONE_LABEL: Record<string, string> = { PARIS: "Paris", INNER_SUBURBS: "Petite couronne", OUTER_SUBURBS: "Grande couronne" };
