import {
  archiveEquipment,
  createEquipment,
  restoreEquipment,
  type NewEquipmentInput,
} from "@/lib/customer/equipment-actions";
import { EQUIPMENT_KEY } from "@/lib/customer/equipment";
import type { OutboxHandler, OutboxItem } from "@/lib/offline/outbox";
import { doneAfter, recordDone } from "@/lib/offline/recent";

// Actions sur les équipements mises en file (R10, R11, ADR 0013). L'interface les applique tout de suite :
// un équipement archivé quitte la liste, un ajout apparaît « En attente d'envoi ».

export const EQUIPMENT_CREATE_KIND = "equipment-create";
export const EQUIPMENT_ARCHIVE_KIND = "equipment-archive";
export const EQUIPMENT_RESTORE_KIND = "equipment-restore";

export type ArchiveVariables = { equipmentId: string };

const entity = (id: string) => `equipment:${id}`;

export const equipmentCreateHandler: OutboxHandler = {
  invalidates: [EQUIPMENT_KEY],
  successMessage: (item) => `Équipement ajouté : ${item.label}`,
  async run({ item }) {
    const result = await createEquipment(item.variables as NewEquipmentInput);
    return result.ok ? { ok: true } : result;
  },
};

function archiveHandler(kind: string, run: (id: string) => ReturnType<typeof archiveEquipment>): OutboxHandler {
  return {
    invalidates: [EQUIPMENT_KEY],
    // Confirmé au moment du geste (avec « Annuler ») : pas de seconde notification à l'envoi.
    successMessage: () => null,
    async run({ item }) {
      const { equipmentId } = item.variables as ArchiveVariables;
      const result = await run(equipmentId);
      if (result.ok) recordDone(entity(equipmentId), kind);
      return result;
    },
  };
}

export const equipmentArchiveHandler = archiveHandler(EQUIPMENT_ARCHIVE_KIND, archiveEquipment);
export const equipmentRestoreHandler = archiveHandler(EQUIPMENT_RESTORE_KIND, restoreEquipment);

/** Archivé pour l'interface : état lu, puis actions envoyées depuis la lecture, puis actions en file. */
export function isArchivedNow(
  item: { id: string; archived_at: string | null },
  outbox: OutboxItem[],
  fetchedAt: number,
): boolean {
  let archived = item.archived_at !== null;
  const done = doneAfter(entity(item.id), fetchedAt);
  if (done) archived = done === EQUIPMENT_ARCHIVE_KIND;
  for (const queued of outbox) {
    if (queued.status === "failed") continue;
    if (queued.kind !== EQUIPMENT_ARCHIVE_KIND && queued.kind !== EQUIPMENT_RESTORE_KIND) continue;
    if ((queued.variables as ArchiveVariables).equipmentId !== item.id) continue;
    archived = queued.kind === EQUIPMENT_ARCHIVE_KIND;
  }
  return archived;
}
