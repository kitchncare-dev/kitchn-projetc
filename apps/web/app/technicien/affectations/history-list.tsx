import Link from "next/link";

import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { EquipmentIcon } from "@/components/ui/equipment-icon";
import { RowLink, RowList, RowMeta, RowTitle } from "@/components/ui/row-list";
import { Status } from "@/components/ui/status";
import { HISTORY_PAGE_SIZE, OUTCOME_LABEL, type MissionHistoryPage } from "@/lib/technician/offers";

// T12, onglet « Historique » : missions terminées, de la plus récente à la plus ancienne (lecture en ligne).

const dayFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "2-digit",
  timeZone: "Europe/Paris",
});

export function HistoryList({ page, data }: { page: number; data: MissionHistoryPage }) {
  const pages = Math.max(1, Math.ceil(data.total / HISTORY_PAGE_SIZE));
  if (data.items.length === 0)
    return (
      <EmptyState title="Aucune mission terminée">
        Les missions que vous clôturez restent consultables ici : rapport, devis, compte rendu et messages.
      </EmptyState>
    );
  return (
    <>
      <RowList>
        {data.items.map((item) => (
          <li key={item.id}>
            <RowLink
              href={`/technicien/affectations/${item.id}`}
              lead={<EquipmentIcon name={item.equipment_name} />}
              trail={
                <time dateTime={item.completed_at} className="text-muted-foreground">
                  {dayFormat.format(new Date(item.completed_at))}
                </time>
              }
            >
              <RowTitle>{item.equipment_name}</RowTitle>
              <Status tone="done">{OUTCOME_LABEL[item.outcome]}</Status>
              <RowMeta>{[item.place.name, item.place.city].filter(Boolean).join(", ")}</RowMeta>
            </RowLink>
          </li>
        ))}
      </RowList>
      {pages > 1 ? (
        <nav aria-label="Pages de l'historique" className="flex items-center justify-between gap-3">
          {page > 1 ? (
            <Link
              href={`/technicien/affectations?onglet=historique&page=${page - 1}`}
              className={buttonVariants({ variant: "outline", size: "touch" })}
            >
              Plus récentes
            </Link>
          ) : (
            <span />
          )}
          <p className="text-sm text-muted-foreground tabular-nums">
            Page {page} sur {pages}
          </p>
          {page < pages ? (
            <Link
              href={`/technicien/affectations?onglet=historique&page=${page + 1}`}
              className={buttonVariants({ variant: "outline", size: "touch" })}
            >
              Plus anciennes
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </>
  );
}
