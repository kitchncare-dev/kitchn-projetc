import Link from "next/link";

import { buttonVariants } from "@/components/ui/button-variants";
import { CardLink, CardList, CardMeta, CardTitle, cardClass } from "@/components/ui/card-list";
import { EquipmentIcon } from "@/components/ui/equipment-icon";
import { HISTORY_PAGE_SIZE, OUTCOME_LABEL, type MissionHistoryPage } from "@/lib/technician/offers";
import { cn } from "@/lib/utils";

// T12, onglet « Historique » : missions terminées, de la plus récente à la plus ancienne (lecture en ligne).

const dayFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Paris",
});

export function HistoryList({ page, data }: { page: number; data: MissionHistoryPage }) {
  const pages = Math.max(1, Math.ceil(data.total / HISTORY_PAGE_SIZE));
  if (data.items.length === 0)
    return (
      <div className={cn(cardClass, "py-8 sm:p-8")}>
        <h2 className="text-xl font-semibold">Aucune mission terminée</h2>
        <p className="mt-2 max-w-prose text-muted-foreground">
          Les missions que vous clôturez restent consultables ici : rapport, devis, compte rendu et messages.
        </p>
      </div>
    );
  return (
    <>
      <CardList>
        {data.items.map((item) => (
          <li key={item.id}>
            <CardLink href={`/technicien/affectations/${item.id}`} lead={<EquipmentIcon name={item.equipment_name} />}>
              <CardTitle>{item.equipment_name}</CardTitle>
              <CardMeta className="tabular-nums">
                <span className="font-medium text-foreground">{dayFormat.format(new Date(item.completed_at))}</span>
                {" · "}
                {OUTCOME_LABEL[item.outcome]}
              </CardMeta>
              <CardMeta>{[item.place.name, item.place.city].filter(Boolean).join(" · ")}</CardMeta>
            </CardLink>
          </li>
        ))}
      </CardList>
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
