import { dateTimeFormat, type QuoteSlot } from "@/lib/quote";

// Créneau proposé : « mar. 8 décembre à 09:00 – 11:00 ».

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

export function slotText(slot: Pick<QuoteSlot, "starts_at" | "ends_at">): string {
  return `${dateTimeFormat.format(new Date(slot.starts_at))} – ${timeFormat.format(new Date(slot.ends_at))}`;
}
