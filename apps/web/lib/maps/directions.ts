/**
 * Lien d'itinéraire unique, ouvert par l'application de navigation de l'appareil (aucune marque imposée) :
 * lien `geo:` (Android : le téléphone propose les applications installées, ou ouvre celle choisie par défaut) ;
 * iPhone, iPad et Mac n'ont pas ce choix : `maps:` ouvre l'application de plan du système.
 * À appeler dans le navigateur (lit l'agent utilisateur).
 */
export function directionsHref(point: { latitude: number; longitude: number }, label: string): string {
  const at = `${point.latitude},${point.longitude}`;
  const agent = typeof navigator === "undefined" ? "" : navigator.userAgent;
  if (/iPhone|iPad|iPod|Macintosh/.test(agent)) return `maps://?daddr=${at}`;
  return `geo:0,0?q=${at}(${encodeURIComponent(label)})`;
}

/** Itinéraire vers une adresse postale (nos repères ont des coordonnées, une adresse non localisée n'en a pas). */
export const addressDirectionsHref = (address: string) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
