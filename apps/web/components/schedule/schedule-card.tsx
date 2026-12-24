import { RowLink, RowMeta, RowTitle } from "@/components/ui/row-list";
import { KIND_LABEL, dayKey, itemHref, timeRange, type ScheduleItem, type ScheduleSide } from "@/lib/schedule/types";

const weekdayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "short", timeZone: "Europe/Paris" });
const dayNumberFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", timeZone: "Europe/Paris" });
const longFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" });
const monthFormat = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "Europe/Paris" });

/** Le jour, en tête de ligne, comme sur un éphéméride mural. */
export function DayBlock({ date }: { date: string }) {
  const value = new Date(date);
  const today = dayKey(value) === dayKey(new Date());
  return (
    <span className="flex w-12 shrink-0 flex-col items-center rounded-md border-[1.5px] border-foreground py-1 leading-none">
      <span className="sr-only">{longFormat.format(value)}</span>
      <span aria-hidden="true" className="text-xs font-medium">
        {today ? "auj." : weekdayFormat.format(value)}
      </span>
      <span aria-hidden="true" className="font-heading text-2xl font-extrabold">
        {dayNumberFormat.format(value)}
      </span>
      <span aria-hidden="true" className="text-xs text-muted-foreground">
        {monthFormat.format(value)}
      </span>
    </span>
  );
}

/** Un rendez-vous : équipement, nature et heure (avec le jour si demandé), établissement. */
export function ScheduleCard({ side, item, withDay }: { side: ScheduleSide; item: ScheduleItem; withDay?: boolean }) {
  return (
    <li>
      <RowLink
        href={itemHref(side, item)}
        lead={
          withDay ? (
            <DayBlock date={item.starts_at} />
          ) : null
        }
      >
        <RowTitle>{item.equipment_name}</RowTitle>
        <RowMeta>
          <span className="font-semibold text-foreground">{timeRange(item)}</span>
          {" · "}
          {KIND_LABEL[item.kind]}
        </RowMeta>
        {item.establishment_name || item.city ? (
          <RowMeta>{[item.establishment_name, item.city].filter(Boolean).join(" · ")}</RowMeta>
        ) : null}
      </RowLink>
    </li>
  );
}
