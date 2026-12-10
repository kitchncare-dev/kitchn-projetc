// SIRET saisi dans un formulaire (inscriptions, R30) : chiffres seulement (espaces d'un copier-coller retirés),
// 14 au plus. Pas de `maxLength` sur le champ : il couperait un SIRET collé avec ses espaces.

export const SIRET_LENGTH = 14;

export const siretInput = (value: string) => value.replace(/\D/g, "").slice(0, SIRET_LENGTH);
