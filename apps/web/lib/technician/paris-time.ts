// Dates saisies à l'heure de Paris, envoyées en ISO 8601 avec le décalage du jour (heure d'été ou d'hiver).

export const TIME_ZONE = "Europe/Paris";

function offsetOn(date: string): string {
  const noon = new Date(`${date}T12:00:00Z`);
  return (
    new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, timeZoneName: "longOffset" })
      .formatToParts(noon)
      .find((part) => part.type === "timeZoneName")
      ?.value.replace("GMT", "") || "+00:00"
  );
}

/** `2027-01-15` et `09:30` → `2027-01-15T09:30:00+01:00`. */
export function parisDateTime(date: string, time: string): string {
  return `${date}T${time}:00${offsetOn(date)}`;
}

/** Jour (AAAA-MM-JJ) à Paris, décalé de `days` jours. */
export function parisDay(days = 0): string {
  const day = new Date(Date.now() + days * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(day);
}
