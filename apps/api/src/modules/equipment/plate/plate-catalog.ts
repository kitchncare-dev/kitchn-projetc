export interface Named {
  id: string;
  name: string;
}

/** Minuscules sans accents, mots séparés par un seul espace, entourés d'espaces. */
function normalize(value: string): string {
  const words = value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return ` ${words} `;
}

/**
 * Élément du catalogue dont le nom est écrit en entier sur la plaque : celui de la première ligne concernée, le plus
 * long s'il y en a plusieurs (« Bonnet Thirode » avant « Bonnet »). Les noms de moins de trois caractères, trop
 * faciles à trouver par hasard, sont ignorés.
 */
export function findName(lines: string[], names: Named[]): Named | null {
  const candidates = names
    .map((item) => ({ item, key: normalize(item.name) }))
    .filter(({ key }) => key.trim().length >= 3)
    .sort((a, b) => b.key.length - a.key.length);
  for (const line of lines) {
    const words = normalize(line);
    const found = candidates.find(({ key }) => words.includes(key));
    if (found) return found.item;
  }
  return null;
}
