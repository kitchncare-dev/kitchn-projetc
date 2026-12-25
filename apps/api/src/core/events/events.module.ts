import {
  Global,
  Injectable,
  Logger,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { resolveRedisOptions } from '../queue/redis-config.js';
import { ChangePublisher } from './change-publisher.js';
import {
  DisabledEventBus,
  EventBus,
  LocalEventBus,
  RedisEventBus,
} from './event-bus.js';

/** Temps réel (ADR 0027) : éteint sans REALTIME_ENABLED=true, posée par Terraform sur l'API et le worker. */
export function createEventBus(env: NodeJS.ProcessEnv = process.env): EventBus {
  const logger = new Logger('TempsReel');
  if (env.REALTIME_ENABLED !== 'true') {
    logger.log('Temps réel éteint (REALTIME_ENABLED)');
    return new DisabledEventBus();
  }
  const connection = resolveRedisOptions(env);
  logger.log(`Temps réel allumé (${connection ? 'Redis' : 'local'})`);
  return connection ? new RedisEventBus(connection) : new LocalEventBus();
}

@Injectable()
class EventBusShutdown implements OnApplicationShutdown {
  constructor(private readonly bus: EventBus) {}
  onApplicationShutdown(): Promise<void> {
    return this.bus.close();
  }
}

/** Annonce des changements, commune à l'API et au worker. Le flux HTTP est dans modules/events (API seule). */
@Global()
@Module({
  providers: [
    { provide: EventBus, useFactory: () => createEventBus() },
    ChangePublisher,
    EventBusShutdown,
  ],
  exports: [EventBus, ChangePublisher],
})
export class EventsModule {}
