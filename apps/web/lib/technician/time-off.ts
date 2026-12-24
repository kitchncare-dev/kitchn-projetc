import type { TimeOff } from "./coverage";
import { TIME_ZONE, nextDay, parisDateTime } from "./paris-time";

// Indisponibilités (F11, F21) : textes et découpage par jour, à l'heure de Paris. La fin enregistrée est exclusive.

const dayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "long", timeZone: TIME_ZONE });
const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });

type Period = Pick<TimeOff, "starts_at" | "ends_at">;

const isMidnight = (date: Date) => timeFormat.format(date) === "00:00";

/** « le lun. 4 janvier », « du lun. 4 janvier au ven. 8 janvier », « le lun. 4 janvier de 14:00 à 18:00 ». */
export function timeOffPeriod(item: Period): string {
  const start = new Date(item.starts_at);
  const end = new Date(item.ends_at);
  const first = dayFormat.format(start);
  const last = dayFormat.format(new Date(end.getTime() - 60_000));
  const wholeDays = isMidnight(start) && isMidnight(end);
  if (first === last)
    return wholeDays ? `le ${first}` : `le ${first} de ${timeFormat.format(start)} à ${timeFormat.format(end)}`;
  return wholeDays
    ? `du ${first} au ${last}`
    : `du ${first} à ${timeFormat.format(start)} au ${dayFormat.format(end)} à ${timeFormat.format(end)}`;
}

export type DayBlock = { item: TimeOff; allDay: boolean; severalDays: boolean; label: string };

/** Indisponibilités qui touchent un jour (AAAA-MM-JJ), avec leurs heures ce jour-là. */
export function blocksOn(key: string, items: TimeOff[]): DayBlock[] {
  const dayStart = new Date(parisDateTime(key, "00:00")).getTime();
  const dayEnd = new Date(parisDateTime(nextDay(key), "00:00")).getTime();
  return items.flatMap((item) => {
    const start = new Date(item.starts_at).getTime();
    const end = new Date(item.ends_at).getTime();
    if (start >= dayEnd || end <= dayStart) return [];
    const before = start <= dayStart;
    const after = end >= dayEnd;
    const from = timeFormat.format(start);
    const to = timeFormat.format(end);
    return [
      {
        item,
        allDay: before && after,
        severalDays: start < dayStart || end > dayEnd,
        label: before && after ? "Toute la journée" : before ? `Jusqu’à ${to}` : after ? `À partir de ${from}` : `${from} – ${to}`,
      },
    ];
  });
}
