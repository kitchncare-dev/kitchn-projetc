import { HttpStatus } from '@nestjs/common';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type {
  DatePrecisionValue,
  EquipmentFieldsDto,
  ThermalClassValue,
  YesNoUnknownValue,
} from './dto/equipment.dto.js';

/** État normalisé d'un équipement (valeurs telles qu'en base), avant ou après une modification. */
export interface EquipmentState {
  equipmentTypeId: string | null;
  customTypeName: string | null;
  /** Classe thermique demandée (contrôlée et complétée par le service selon le type) */
  thermalClass: ThermalClassValue | null;
  name: string | null;
  brandId: string | null;
  customBrandName: string | null;
  model: string | null;
  serialNumber: string | null;
  purchaseDate: Date | null;
  purchaseDatePrecision: DatePrecisionValue | null;
  purchaseCondition: 'NEW' | 'USED' | null;
  warrantyStatus: YesNoUnknownValue;
  warrantyEndDate: Date | null;
  powerKw: number | null;
  knownIssues: YesNoUnknownValue;
  issueFrequency: 'ONCE' | 'SEVERAL' | 'FREQUENT' | null;
  replacedParts: string | null;
  description: string | null;
  locationInEstablishment: string | null;
  attributes: Record<string, unknown>;
}

export const EMPTY_STATE: EquipmentState = {
  equipmentTypeId: null,
  customTypeName: null,
  thermalClass: null,
  name: null,
  brandId: null,
  customBrandName: null,
  model: null,
  serialNumber: null,
  purchaseDate: null,
  purchaseDatePrecision: null,
  purchaseCondition: null,
  warrantyStatus: 'UNKNOWN',
  warrantyEndDate: null,
  powerKw: null,
  knownIssues: 'UNKNOWN',
  issueFrequency: null,
  replacedParts: null,
  description: null,
  locationInEstablishment: null,
  attributes: {},
};

/** Correspondance champ d'état → champ de l'API (pour l'historique des modifications). */
export const FIELD_NAMES: Record<keyof EquipmentState, string> = {
  equipmentTypeId: 'equipment_type_id',
  customTypeName: 'custom_type_name',
  thermalClass: 'thermal_class',
  name: 'name',
  brandId: 'brand_id',
  customBrandName: 'custom_brand_name',
  model: 'model',
  serialNumber: 'serial_number',
  purchaseDate: 'purchase_date',
  purchaseDatePrecision: 'purchase_date_precision',
  purchaseCondition: 'purchase_condition',
  warrantyStatus: 'warranty_status',
  warrantyEndDate: 'warranty_end_date',
  powerKw: 'power_kw',
  knownIssues: 'known_issues',
  issueFrequency: 'issue_frequency',
  replacedParts: 'replaced_parts',
  description: 'description',
  locationInEstablishment: 'location_in_establishment',
  attributes: 'attributes',
};

const invalid = (detail: string, code: string) =>
  new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, detail, code);

/** Date AAAA-MM-JJ réelle (pas de 30 février), à minuit UTC. */
export function parseDate(value: string, field: string): Date {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw invalid(`${field} n’est pas une date valide`, 'invalid_date');
  }
  return date;
}

/** Date approximative : le 1er du mois (MONTH) ou le 1er janvier (YEAR). */
export function truncateDate(date: Date, precision: DatePrecisionValue): Date {
  if (precision === 'DAY') return date;
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      precision === 'YEAR' ? 0 : date.getUTCMonth(),
      1,
    ),
  );
}

export function formatDate(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

/** Choisit la nouvelle valeur si le champ est fourni (null = effacer), sinon garde l'actuelle. */
function pick<T>(provided: T | undefined, current: T): T {
  return provided === undefined ? current : provided;
}

/**
 * Applique une saisie (création ou modification partielle) à l'état actuel et contrôle la cohérence
 * des champs entre eux. Les contrôles qui demandent le catalogue (type, marque, caractéristiques, classe
 * thermique d'un type) sont faits ensuite par le service.
 *
 * Choisir un type du catalogue efface le type personnalisé (et inversement), de même pour la marque.
 * Passer la garantie ou les problèmes à autre chose que YES efface les détails qui en dépendent.
 */
export function mergeEquipmentFields(
  current: EquipmentState,
  input: EquipmentFieldsDto,
  today: Date = new Date(),
): EquipmentState {
  // Type du catalogue OU type personnalisé
  let equipmentTypeId = pick(input.equipment_type_id, current.equipmentTypeId);
  let customTypeName = pick(input.custom_type_name, current.customTypeName);
  if (input.equipment_type_id && input.custom_type_name === undefined)
    customTypeName = null;
  if (input.custom_type_name && input.equipment_type_id === undefined)
    equipmentTypeId = null;
  if (equipmentTypeId && customTypeName)
    throw invalid(
      'Choisir un type du catalogue ou saisir un type, pas les deux',
      'equipment_type_conflict',
    );
  if (!equipmentTypeId && !customTypeName)
    throw invalid(
      'Le type de produit est obligatoire (du catalogue, ou saisi avec « Autre »)',
      'equipment_type_required',
    );

  // Marque de la liste OU marque libre (ou aucune)
  let brandId = pick(input.brand_id, current.brandId);
  let customBrandName = pick(input.custom_brand_name, current.customBrandName);
  if (input.brand_id && input.custom_brand_name === undefined)
    customBrandName = null;
  if (input.custom_brand_name && input.brand_id === undefined) brandId = null;
  if (brandId && customBrandName)
    throw invalid(
      'Choisir une marque de la liste ou en saisir une, pas les deux',
      'brand_conflict',
    );

  // Date d'achat, éventuellement approximative
  let purchaseDate =
    input.purchase_date === undefined
      ? current.purchaseDate
      : input.purchase_date === null
        ? null
        : parseDate(input.purchase_date, 'purchase_date');
  let purchaseDatePrecision: DatePrecisionValue | null = null;
  if (purchaseDate) {
    purchaseDatePrecision =
      input.purchase_date_precision ??
      (input.purchase_date !== undefined
        ? 'DAY'
        : (current.purchaseDatePrecision ?? 'DAY'));
    purchaseDate = truncateDate(purchaseDate, purchaseDatePrecision);
    if (purchaseDate.getTime() > today.getTime())
      throw invalid(
        'La date d’achat ne peut pas être dans le futur',
        'purchase_date_in_future',
      );
  }

  // Garantie : date de fin seulement si sous garantie
  const warrantyStatus = pick(input.warranty_status, current.warrantyStatus);
  let warrantyEndDate =
    input.warranty_end_date === undefined
      ? current.warrantyEndDate
      : input.warranty_end_date === null
        ? null
        : parseDate(input.warranty_end_date, 'warranty_end_date');
  if (warrantyStatus !== 'YES') {
    if (input.warranty_end_date)
      throw invalid(
        'Une date de fin de garantie demande warranty_status = YES',
        'warranty_end_date_without_warranty',
      );
    warrantyEndDate = null;
  }

  // Problèmes rencontrés : détails seulement si oui
  const knownIssues = pick(input.known_issues, current.knownIssues);
  let issueFrequency = pick(input.issue_frequency, current.issueFrequency);
  let replacedParts = pick(input.replaced_parts, current.replacedParts);
  if (knownIssues !== 'YES') {
    if (input.issue_frequency || input.replaced_parts)
      throw invalid(
        'La fréquence et les pièces changées demandent known_issues = YES',
        'issue_details_without_issue',
      );
    issueFrequency = null;
    replacedParts = null;
  }

  return {
    equipmentTypeId,
    customTypeName,
    thermalClass: input.thermal_class ?? current.thermalClass,
    name: pick(input.name, current.name),
    brandId,
    customBrandName,
    model: pick(input.model, current.model),
    serialNumber: pick(input.serial_number, current.serialNumber),
    purchaseDate,
    purchaseDatePrecision,
    purchaseCondition: pick(
      input.purchase_condition,
      current.purchaseCondition,
    ),
    warrantyStatus,
    warrantyEndDate,
    powerKw: pick(input.power_kw, current.powerKw),
    knownIssues,
    issueFrequency,
    replacedParts,
    description: pick(input.description, current.description),
    locationInEstablishment: pick(
      input.location_in_establishment,
      current.locationInEstablishment,
    ),
    attributes: input.attributes ?? current.attributes,
  };
}

function comparable(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return JSON.stringify(value ?? null);
}

/** Champs (noms de l'API) dont la valeur change entre deux états. */
export function changedFields(
  before: EquipmentState,
  after: EquipmentState,
): string[] {
  return (Object.keys(FIELD_NAMES) as (keyof EquipmentState)[])
    .filter((key) => comparable(before[key]) !== comparable(after[key]))
    .map((key) => FIELD_NAMES[key]);
}
