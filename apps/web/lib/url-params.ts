/** Adresse de la page sans le paramètre `key` (les autres filtres sont gardés). */
export function withoutParam(path: string, params: Record<string, string | string[] | undefined>, key: string): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (name === key || value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) query.append(name, item);
  }
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}
