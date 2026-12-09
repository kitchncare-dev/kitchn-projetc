import { ImageIcon } from "lucide-react";

import { PHOTO_KIND_LABEL, quantityText, type Intervention, type PhotoKind } from "@/lib/intervention";
import { dateTimeFormat } from "@/lib/quote";

// Compte rendu d'intervention en lecture (F16) : vu par le restaurateur (R03) et par le technicien une fois
// l'intervention terminée (T13). Les photos s'ouvrent par la route BFF donnée (lien temporaire de l'API).

const at = (iso: string) => dateTimeFormat.format(new Date(iso));

export function PhotoLinks({
  intervention,
  kind,
  href,
}: {
  intervention: Intervention;
  kind: PhotoKind;
  href: (photoId: string) => string;
}) {
  const photos = intervention.photos.filter((photo) => photo.kind === kind);
  if (photos.length === 0) return null;
  return (
    <div>
      <h3 className="text-lg font-semibold">Photos {PHOTO_KIND_LABEL[kind].toLowerCase()}</h3>
      <ul className="flex flex-col">
        {photos.map((photo) => (
          <li key={photo.id}>
            <a
              href={href(photo.id)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <ImageIcon aria-hidden="true" className="size-4" />
              {photo.original_name}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function InterventionReport({
  intervention,
  photoHref,
}: {
  intervention: Intervention;
  photoHref: (photoId: string) => string;
}) {
  const done = intervention.status === "COMPLETED" && intervention.completed_at;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="font-medium text-primary">
          {done ? `Terminée le ${at(intervention.completed_at!)}` : `En cours depuis le ${at(intervention.started_at)}`}
        </p>
        {intervention.back_in_service !== null ? (
          <p className="text-sm text-muted-foreground">
            {intervention.back_in_service ? "Équipement remis en service" : "Équipement non remis en service"}
          </p>
        ) : null}
      </div>
      {intervention.work_done ? <p className="whitespace-pre-line">{intervention.work_done}</p> : null}
      {intervention.remark ? (
        <p className="border-l-2 border-border pl-3 text-sm whitespace-pre-line">{intervention.remark}</p>
      ) : null}
      {intervention.replaced_parts.length > 0 ? (
        <div>
          <h3 className="text-lg font-semibold">Pièces remplacées</h3>
          <ul className="divide-y divide-border border-y border-border">
            {intervention.replaced_parts.map((part, index) => (
              <li key={index} className="flex items-start justify-between gap-4 py-3">
                <span className="min-w-0">
                  <span className="block">{part.label}</span>
                  {part.reference ? (
                    <span className="block text-sm text-muted-foreground">Réf. {part.reference}</span>
                  ) : null}
                </span>
                <span className="shrink-0 tabular-nums">× {quantityText(part.quantity)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <PhotoLinks intervention={intervention} kind="BEFORE" href={photoHref} />
      <PhotoLinks intervention={intervention} kind="AFTER" href={photoHref} />
    </div>
  );
}
