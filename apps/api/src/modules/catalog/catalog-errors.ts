import { HttpStatus } from '@nestjs/common';
import { ApiException } from '../../core/errors/api-exceptions.js';

export const CatalogErrors = {
  categoryNotFound: () =>
    new ApiException(
      HttpStatus.NOT_FOUND,
      'Catégorie introuvable',
      'category_not_found',
    ),
  categoryInactive: () =>
    new ApiException(
      HttpStatus.CONFLICT,
      'Cette catégorie est désactivée',
      'category_inactive',
    ),
  categoryNameTaken: () =>
    new ApiException(
      HttpStatus.CONFLICT,
      'Une catégorie porte déjà ce nom à cet endroit',
      'category_name_taken',
    ),
  rootCategoryLocked: () =>
    new ApiException(
      HttpStatus.CONFLICT,
      'Les catégories Chaud et Froid ne se modifient pas',
      'root_category_locked',
    ),
  typeNotFound: () =>
    new ApiException(
      HttpStatus.NOT_FOUND,
      'Type d’équipement introuvable',
      'equipment_type_not_found',
    ),
  typeNameTaken: () =>
    new ApiException(
      HttpStatus.CONFLICT,
      'Un type porte déjà ce nom dans cette catégorie',
      'equipment_type_name_taken',
    ),
  thermalClassMismatch: () =>
    new ApiException(
      HttpStatus.CONFLICT,
      'Un type ne change pas de classe thermique (Chaud / Froid)',
      'thermal_class_mismatch',
    ),
  attributeNotFound: () =>
    new ApiException(
      HttpStatus.NOT_FOUND,
      'Caractéristique introuvable',
      'attribute_definition_not_found',
    ),
  attributeCodeTaken: () =>
    new ApiException(
      HttpStatus.CONFLICT,
      'Une caractéristique utilise déjà ce code',
      'attribute_code_taken',
    ),
  invalidAttributeDefinition: (detail: string) =>
    new ApiException(
      HttpStatus.UNPROCESSABLE_ENTITY,
      detail,
      'invalid_attribute_definition',
    ),
  unknownAttributeDefinition: () =>
    new ApiException(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'Caractéristique inconnue, ou présente deux fois',
      'unknown_attribute_definition',
    ),
};
