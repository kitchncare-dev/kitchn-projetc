import { Module } from '@nestjs/common';
import { DispatchModule } from '../dispatch/dispatch.module.js';
import { FilesModule } from '../files/files.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { RequestsModule } from '../requests/requests.module.js';
import { MessageHoldsService } from './message-holds.service.js';
import { MessagesController } from './messages.controller.js';
import { MessagesService } from './messages.service.js';
import { TechnicianMessagesController } from './technician-messages.controller.js';

/**
 * Messagerie liée à une demande (F22) : conversation entre l'organisation cliente et celle du technicien affecté,
 * texte et photos, ouverte dès l'acceptation et après la clôture, coordonnées refusées, jamais modifiée.
 */
@Module({
  imports: [
    DispatchModule,
    FilesModule,
    NotificationsModule,
    OrganizationsModule,
    RequestsModule,
  ],
  controllers: [MessagesController, TechnicianMessagesController],
  providers: [MessagesService, MessageHoldsService],
  exports: [MessagesService, MessageHoldsService],
})
export class MessagesModule {}
