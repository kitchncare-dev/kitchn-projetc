import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { AnnounceInterceptor } from './announce.interceptor.js';
import { EventStreams } from './event-streams.js';
import { EventsController } from './events.controller.js';
import { EventsService } from './events.service.js';

/** Temps réel côté API (ADR 0027) : flux des personnes connectées et annonce des écritures. Jamais dans le worker. */
@Module({
  imports: [OrganizationsModule],
  controllers: [EventsController],
  providers: [
    EventStreams,
    EventsService,
    { provide: APP_INTERCEPTOR, useClass: AnnounceInterceptor },
  ],
})
export class EventStreamModule {}
