import { DRAFT_KIND, draftHandler } from "@/lib/customer/draft-outbox";
import {
  NOTIFICATIONS_READ_ALL_KIND,
  NOTIFICATION_READ_KIND,
  notificationReadHandler,
  notificationsReadAllHandler,
} from "@/lib/customer/notifications-outbox";
import { registerOutboxHandler } from "@/lib/offline/outbox";

// Liste fermée des actions autorisées en file (ADR 0013, section 1). Ajouter une sorte ici seulement pour une
// action « en file » : jamais pour une action qui prévient quelqu'un ou engage un prix.

let registered = false;

export function registerOutboxHandlers() {
  if (registered) return;
  registered = true;
  registerOutboxHandler(DRAFT_KIND, draftHandler);
  registerOutboxHandler(NOTIFICATION_READ_KIND, notificationReadHandler);
  registerOutboxHandler(NOTIFICATIONS_READ_ALL_KIND, notificationsReadAllHandler);
}
