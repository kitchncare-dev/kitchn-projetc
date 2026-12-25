import { Logger } from '@nestjs/common';
import { Redis, type RedisOptions } from 'ioredis';

/** Ce qui a changé (ADR 0027). Seulement un type et un identifiant : l'écran relit, l'API revérifie les droits. */
export const CHANGE_TYPES = [
  'request.changed',
  'assignment.changed',
  'conversation.changed',
  'offers.changed',
  'notifications.changed',
] as const;
export type ChangeType = (typeof CHANGE_TYPES)[number];
export type ChangeEvent = { type: ChangeType; id?: string };

/** Événement et ses destinataires : clés d'audience calculées par l'API (audience.ts). */
export type Delivery = { to: string[]; event: ChangeEvent };

/** Diffusion entre instances (API et worker). Jamais bloquante : un événement perdu retarde un écran, rien d'autre. */
export abstract class EventBus {
  /** Temps réel en service sur ce processus (REALTIME_ENABLED) ; sinon les publications sont sautées. */
  abstract readonly enabled: boolean;
  /** Reçoit les événements ; `onDown` : diffusion coupée, les flux ouverts ne valent plus rien. */
  abstract subscribe(
    onDelivery: (delivery: Delivery) => void,
    onDown: () => void,
  ): void;
  /** La réception fonctionne en ce moment. */
  abstract ready(): boolean;
  abstract publish(deliveries: Delivery[]): Promise<void>;
  close(): Promise<void> {
    return Promise.resolve();
  }
}

/** Temps réel éteint (par défaut) : le front garde ses relevés. */
export class DisabledEventBus extends EventBus {
  readonly enabled = false;
  subscribe(): void {}
  ready(): boolean {
    return false;
  }
  publish(): Promise<void> {
    return Promise.resolve();
  }
}

/** Un seul processus, sans Redis (local et tests). */
export class LocalEventBus extends EventBus {
  readonly enabled = true;
  private readonly listeners: ((delivery: Delivery) => void)[] = [];

  subscribe(onDelivery: (delivery: Delivery) => void): void {
    this.listeners.push(onDelivery);
  }
  ready(): boolean {
    return true;
  }
  publish(deliveries: Delivery[]): Promise<void> {
    for (const delivery of deliveries)
      for (const listener of this.listeners) listener(delivery);
    return Promise.resolve();
  }
}

export const EVENTS_CHANNEL = 'events';
/** Un seul avertissement par minute quand Redis ne répond pas. */
const WARN_EVERY_MS = 60_000;

/** Redis PUBLISH / SUBSCRIBE : un canal, une connexion d'écoute par instance qui a des flux. */
export class RedisEventBus extends EventBus {
  readonly enabled = true;
  private readonly logger = new Logger(RedisEventBus.name);
  private readonly publisher: Redis;
  private subscriber?: Redis;
  private subscribed = false;
  private warnedAt = 0;

  constructor(private readonly connection: RedisOptions) {
    super();
    this.publisher = new Redis({
      ...connection,
      // Redis absent : échec immédiat, l'opération métier n'attend pas
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      commandTimeout: 1_000,
    });
    this.publisher.on('error', (error) => this.warn(error));
  }

  subscribe(
    onDelivery: (delivery: Delivery) => void,
    onDown: () => void,
  ): void {
    // L'abonnement est refait à chaque connexion, pour savoir quand il est actif
    const subscriber = new Redis({
      ...this.connection,
      autoResubscribe: false,
    });
    this.subscriber = subscriber;
    subscriber.on('error', (error) => this.warn(error));
    subscriber.on('ready', () => {
      subscriber.subscribe(EVENTS_CHANNEL).then(
        () => (this.subscribed = true),
        (error: unknown) => this.warn(error),
      );
    });
    subscriber.on('close', () => {
      if (!this.subscribed) return;
      this.subscribed = false;
      onDown();
    });
    subscriber.on('message', (_channel, message) => {
      for (const delivery of JSON.parse(message) as Delivery[])
        onDelivery(delivery);
    });
  }

  ready(): boolean {
    return this.subscribed;
  }

  async publish(deliveries: Delivery[]): Promise<void> {
    try {
      await this.publisher.publish(EVENTS_CHANNEL, JSON.stringify(deliveries));
    } catch (error) {
      this.warn(error);
    }
  }

  override close(): Promise<void> {
    this.subscribed = false;
    this.publisher.disconnect();
    this.subscriber?.disconnect();
    return Promise.resolve();
  }

  private warn(error: unknown): void {
    if (Date.now() - this.warnedAt < WARN_EVERY_MS) return;
    this.warnedAt = Date.now();
    this.logger.warn(
      `Temps réel coupé, les écrans gardent leurs relevés : ${error instanceof Error ? error.message : 'erreur'}`,
    );
  }
}
