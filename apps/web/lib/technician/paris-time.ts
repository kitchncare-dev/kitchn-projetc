// Dates saisies à l'heure de Paris, envoyées en ISO 8601 avec le décalage du jour (heure d'été ou d'hiver).

export const TIME_ZONE = "Europe/Paris";

function offsetAt(instant: Date): string {
  return (
    new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, timeZoneName: "longOffset" })
      .formatToParts(instant)
      .find((part) => part.type === "timeZoneName")
      ?.value.replace("GMT", "") || "+00:00"
  );
}

/** `2027-01-15` et `09:30` → `2027-01-15T09:30:00+01:00`. */
export function parisDateTime(date: string, time: string): string {
  // Décalage au moment saisi, et non à midi : ils diffèrent les jours de changement d'heure
  const local = `${date}T${time}:00`;
  const guess = new Date(`${local}${offsetAt(new Date(`${local}Z`))}`);
  return `${local}${offsetAt(guess)}`;
}

/** Lendemain d'un jour (AAAA-MM-JJ). */
export function nextDay(date: string): string {
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

/** Jour (AAAA-MM-JJ) à Paris, décalé de `days` jours. */
export function parisDay(days = 0): string {
  const day = new Date(Date.now() + days * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(day);
}
