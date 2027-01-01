import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
} from '@nestjs/common';
import { DatabaseModule } from './core/database/database.module.js';
import { EventsModule } from './core/events/events.module.js';
import { IdempotencyModule } from './core/idempotency/idempotency.module.js';
import { RequestContextMiddleware } from './core/database/request-context.js';
import { HealthModule } from './health/health.module.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AppearanceModule } from './modules/appearance/appearance.module.js';
import { TechniciansModule } from './modules/technicians/technicians.module.js';
import { TechnicianTeamModule } from './modules/technicians/technician-team.module.js';
import { EquipmentModule } from './modules/equipment/equipment.module.js';
import { PlateReadingsModule } from './modules/equipment/plate/plate-readings.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { LegalModule } from './modules/legal/legal.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { AddressesModule } from './modules/geocoding/addresses.module.js';
import { AnalyticsModule } from './modules/analytics/analytics.module.js';
import { ContactModule } from './modules/contact/contact.module.js';
import { OrganizationsModule } from './modules/organizations/organizations.module.js';
import { PermissionsModule } from './modules/permissions/permissions.module.js';
import { DispatchModule } from './modules/dispatch/dispatch.module.js';
import { QuotesModule } from './modules/quotes/quotes.module.js';
import { InterventionsModule } from './modules/interventions/interventions.module.js';
import { MessagesModule } from './modules/messages/messages.module.js';
import { TrackingModule } from './modules/tracking/tracking.module.js';
import { EventStreamModule } from './modules/events/event-stream.module.js';
import { ReviewsModule } from './modules/reviews/reviews.module.js';
import { ClientTechniciansModule } from './modules/client-technicians/client-technicians.module.js';
import { SparePartsModule } from './modules/spare-parts/spare-parts.module.js';
import { FinancesModule } from './modules/finances/finances.module.js';
import { ScheduleModule } from './modules/schedule/schedule.module.js';
import { PricingModule } from './modules/pricing/pricing.module.js';
import { RequestsModule } from './modules/requests/requests.module.js';
import { UsersModule } from './modules/users/users.module.js';

/** Module racine : importe le transversal (core) puis un module par domaine (docs/architecture/vue-ensemble.md). */
@Module({
  imports: [
    DatabaseModule,
    EventsModule,
    IdempotencyModule,
    HealthModule,
    AuthModule,
    UsersModule,
    LegalModule,
    PermissionsModule,
    OrganizationsModule,
    AddressesModule,
    AnalyticsModule,
    ContactModule,
    AuditModule,
    AdminModule,
    AppearanceModule,
    CatalogModule,
    EquipmentModule,
    PlateReadingsModule,
    TechniciansModule,
    TechnicianTeamModule,
    NotificationsModule,
    PricingModule,
    RequestsModule,
    DispatchModule,
    QuotesModule,
    InterventionsModule,
    MessagesModule,
    TrackingModule,
    EventStreamModule,
    ReviewsModule,
    ClientTechniciansModule,
    SparePartsModule,
    FinancesModule,
    ScheduleModule,
  ],
})
export class AppModule implements NestModule {
  /** Contexte de requête (utilisateur pour la Row-Level Security) ouvert avant les gardes. */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware).forRoutes('*');
  }
}
