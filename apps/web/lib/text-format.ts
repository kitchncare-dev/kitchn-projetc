// Écriture des nombres et des unités, partagée par tous les écrans : une même valeur s'écrit partout pareil.

const oneDecimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

/** Distance donnée par l'API : « 4,5 km », « moins de 1 km » (jamais « 0 km »). */
export function formatKm(km: number): string {
  return km < 1 ? "moins de 1\u00a0km" : `${oneDecimal.format(km)}\u00a0km`;
}

/** Garde un nombre et son unité sur la même ligne dans un texte reçu de l'API (« 49,00 € », « 11 h 30 »). */
export function keepUnits(text: string): string {
  return text.replace(/(\d)\s(?=(?:€|%|km|min|h)(?![\p{L}\d]))/gu, "$1\u00a0").replace(/(\d\u00a0h)\s(?=\d)/g, "$1\u00a0");
}
