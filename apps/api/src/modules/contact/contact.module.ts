import { Module } from '@nestjs/common';
import { AdminContactController } from './admin-contact.controller.js';
import { ContactController } from './contact.controller.js';
import { ContactService } from './contact.service.js';

/** Page « Nous contacter » : messages déposés sans compte, suivis par l'administration. */
@Module({
  controllers: [ContactController, AdminContactController],
  providers: [ContactService],
})
export class ContactModule {}
