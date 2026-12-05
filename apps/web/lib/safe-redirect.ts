/**
 * Adresse de retour après connexion (`/connexion?suite=…`) : uniquement un chemin du site,
 * jamais une autre origine (pas de redirection ouverte).
 */
export function safeNextPath(value: unknown, fallback = "/"): string {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//")
  )
    return fallback;
  if (value.includes("\\")) return fallback;
  try {
    const base = "https://kitchn.invalid";
    const url = new URL(value, base);
    if (url.origin !== base) return fallback;
    if (url.pathname === "/connexion") return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
