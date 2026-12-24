import { MediaGallery } from "@/components/media/media-gallery";
import { Notice } from "@/components/ui/notice";
import { Status } from "@/components/ui/status";
import { PHOTO_KIND_LABEL, quantityText, type Intervention, type PhotoKind } from "@/lib/intervention";
import { mediaKind } from "@/lib/media";
import { dateTimeFormat } from "@/lib/quote";

// Compte rendu d'intervention en lecture (F16) : vu par le restaurateur (R03) et par le technicien une fois
// l'intervention terminée (T13). Les photos s'ouvrent dans le lecteur de médias, servies par la route BFF donnée.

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
      <h3 className="text-lg font-bold">Photos {PHOTO_KIND_LABEL[kind].toLowerCase()}</h3>
      <MediaGallery
        className="mt-2"
        items={photos.map((photo) => ({
          src: href(photo.id),
          kind: mediaKind(photo.mime_type),
          name: photo.original_name,
          expired: photo.expired,
        }))}
      />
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
        <Status tone={done ? "done" : "progress"}>
          {done ? `Terminée le ${at(intervention.completed_at!)}` : `En cours depuis le ${at(intervention.started_at)}`}
        </Status>
        {intervention.back_in_service !== null ? (
          <p className="mt-1 font-semibold">
            {intervention.back_in_service ? "Équipement remis en service" : "Équipement non remis en service"}
          </p>
        ) : null}
      </div>
      {intervention.work_done ? <p className="whitespace-pre-line">{intervention.work_done}</p> : null}
      {intervention.remark ? (
        <Notice tone="plain">
          <span className="whitespace-pre-line">{intervention.remark}</span>
        </Notice>
      ) : null}
      {intervention.replaced_parts.length > 0 ? (
        <div>
          <h3 className="text-lg font-bold">Pièces remplacées</h3>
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
