import { DRAFT_KIND, draftHandler } from "@/lib/customer/draft-outbox";
import {
  EQUIPMENT_ARCHIVE_KIND,
  EQUIPMENT_CREATE_KIND,
  EQUIPMENT_RESTORE_KIND,
  equipmentArchiveHandler,
  equipmentCreateHandler,
  equipmentRestoreHandler,
} from "@/lib/customer/equipment-outbox";
import {
  NOTIFICATIONS_DELETE_ALL_KIND,
  NOTIFICATIONS_READ_ALL_KIND,
  NOTIFICATION_DELETE_KIND,
  NOTIFICATION_READ_KIND,
  notificationDeleteHandler,
  notificationReadHandler,
  notificationsDeleteAllHandler,
  notificationsReadAllHandler,
} from "@/lib/customer/notifications-outbox";
import { registerOutboxHandler } from "@/lib/offline/outbox";
import {
  AVAILABILITY_KIND,
  SKILLS_KIND,
  availabilityHandler,
  skillsHandler,
} from "@/lib/technician/coverage-outbox";

// Liste fermée des actions autorisées en file (ADR 0013, section 1). Ajouter une sorte ici seulement pour une
// action « en file » : jamais pour une action qui prévient quelqu'un ou engage un prix.

let registered = false;

export function registerOutboxHandlers() {
  if (registered) return;
  registered = true;
  registerOutboxHandler(DRAFT_KIND, draftHandler);
  registerOutboxHandler(NOTIFICATION_READ_KIND, notificationReadHandler);
  registerOutboxHandler(NOTIFICATIONS_READ_ALL_KIND, notificationsReadAllHandler);
  registerOutboxHandler(NOTIFICATION_DELETE_KIND, notificationDeleteHandler);
  registerOutboxHandler(NOTIFICATIONS_DELETE_ALL_KIND, notificationsDeleteAllHandler);
  registerOutboxHandler(EQUIPMENT_CREATE_KIND, equipmentCreateHandler);
  registerOutboxHandler(EQUIPMENT_ARCHIVE_KIND, equipmentArchiveHandler);
  registerOutboxHandler(EQUIPMENT_RESTORE_KIND, equipmentRestoreHandler);
  registerOutboxHandler(SKILLS_KIND, skillsHandler);
  registerOutboxHandler(AVAILABILITY_KIND, availabilityHandler);
}
