import { CardLink, CardMeta, CardTitle } from "@/components/ui/card-list";
import {
  KIND_LABEL,
  dayKey,
  dayLabel,
  itemHref,
  timeRange,
  type ScheduleItem,
  type ScheduleSide,
} from "@/lib/schedule/types";

/** Un rendez-vous : équipement, nature et heure (avec le jour si demandé), établissement. */
export function ScheduleCard({ side, item, withDay }: { side: ScheduleSide; item: ScheduleItem; withDay?: boolean }) {
  const when = timeRange(item);
  return (
    <li>
      <CardLink href={itemHref(side, item)}>
        <CardTitle>{item.equipment_name}</CardTitle>
        <CardMeta className="tabular-nums">
          <span className="font-medium text-foreground">
            {withDay ? `${dayLabel(dayKey(item.starts_at))}, ${when}` : when}
          </span>
          {" · "}
          {KIND_LABEL[item.kind]}
        </CardMeta>
        {item.establishment_name || item.city ? (
          <CardMeta>{[item.establishment_name, item.city].filter(Boolean).join(" · ")}</CardMeta>
        ) : null}
      </CardLink>
    </li>
  );
}
