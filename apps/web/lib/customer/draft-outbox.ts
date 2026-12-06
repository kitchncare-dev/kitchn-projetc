import {
  prepareRequest,
  uploadRequestPhoto,
  type PrepareInput,
} from "@/lib/customer/new-request-actions";
import { REQUESTS_KEY } from "@/lib/customer/requests";
import type { OutboxHandler } from "@/lib/offline/outbox";
import { pendingFiles } from "@/lib/offline/storage";

// Brouillon de demande enregistré hors ligne (R02, ADR 0013) : action « en file ». Au retour du réseau :
// équipement express si besoin, brouillon (créé, ou modifié pour un brouillon repris), puis chaque photo.
// L'envoi de la demande n'est jamais mis en file : il se confirme en ligne, depuis le brouillon.

export const DRAFT_KIND = "request-draft";

export type QueuedPhoto = { fileId: string; name: string; type: string; key: string };

export type DraftVariables = PrepareInput & { photos: QueuedPhoto[] };

type DraftProgress = { equipmentId?: string; requestId?: string; photosDone?: string[] };

export const draftHandler: OutboxHandler = {
  invalidates: [REQUESTS_KEY],
  successMessage: (item) => `Brouillon enregistré : ${item.label}. Envoyez-le depuis « Mes demandes ».`,
  async run({ item, saveProgress }) {
    const variables = item.variables as DraftVariables;
    const progress = item.progress as DraftProgress;
    const prepared = await prepareRequest({
      ...variables,
      equipmentId: progress.equipmentId ?? variables.equipmentId,
      requestId: progress.requestId ?? variables.requestId,
    });
    if (prepared.equipmentId || prepared.requestId)
      await saveProgress({
        equipmentId: prepared.equipmentId ?? undefined,
        requestId: prepared.requestId ?? undefined,
      });
    if (!prepared.ok) return prepared;

    const done = new Set(progress.photosDone ?? []);
    for (const photo of variables.photos) {
      if (done.has(photo.fileId)) continue;
      const blob = await pendingFiles.get(photo.fileId);
      if (blob) {
        const body = new FormData();
        body.set("file", new File([blob], photo.name, { type: photo.type }), photo.name);
        const uploaded = await uploadRequestPhoto(prepared.requestId, body, photo.key);
        if (!uploaded.ok) return uploaded;
      }
      done.add(photo.fileId);
      await saveProgress({ photosDone: [...done] });
    }
    return { ok: true };
  },
};
