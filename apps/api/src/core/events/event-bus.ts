import { Logger } from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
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
  /**
   * Attend que la réception fonctionne, après l'avoir vérifiée. Sur Cloud Run, l'API est gelée entre deux requêtes :
   * la connexion à Redis peut finir de s'ouvrir, ou se révéler morte, seulement pendant cette requête.
   */
  whenReady(): Promise<boolean> {
    return Promise.resolve(this.ready());
  }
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
/** Sans nouvelle de Redis depuis ce délai, la connexion d'écoute est vérifiée. */
const CHECK_EVERY_MS = 25_000;
const CHECK_TIMEOUT_MS = 1_500;
/** Ouverture d'un flux : attente au plus de la réception (le front laisse 10 s à l'API). */
const READY_TIMEOUT_MS = 5_000;
/** Publication : attente au plus d'une nouvelle connexion avant le second essai. */
const RECONNECT_TIMEOUT_MS = 2_000;

async function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Délai dépassé')), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Redis PUBLISH / SUBSCRIBE : un canal, une connexion d'écoute par instance qui a des flux. */
export class RedisEventBus extends EventBus {
  readonly enabled = true;
  private readonly logger = new Logger(RedisEventBus.name);
  private readonly publisher: Redis;
  private subscriber?: Redis;
  private subscribed = false;
  private warnedAt = 0;
  private heardAt = 0;
  private closed = false;
  private check?: Promise<void>;
  private checkTimer?: NodeJS.Timeout;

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
        () => {
          this.subscribed = true;
          this.heardAt = Date.now();
        },
        (error: unknown) => this.warn(error),
      );
    });
    subscriber.on('close', () => {
      if (!this.subscribed) return;
      this.subscribed = false;
      onDown();
    });
    subscriber.on('message', (_channel, message) => {
      this.heardAt = Date.now();
      for (const delivery of JSON.parse(message) as Delivery[])
        onDelivery(delivery);
    });
    this.checkTimer = setInterval(() => void this.verify(), CHECK_EVERY_MS);
    this.checkTimer.unref();
  }

  ready(): boolean {
    return this.subscribed;
  }

  override async whenReady(): Promise<boolean> {
    if (Date.now() - this.heardAt > CHECK_EVERY_MS) await this.verify();
    const end = Date.now() + READY_TIMEOUT_MS;
    while (!this.subscribed && Date.now() < end) await sleep(50);
    return this.subscribed;
  }

  /** Connexion d'écoute muette (gel de l'instance, coupure du réseau) : refermée, elle se rouvre d'elle-même. */
  private verify(): Promise<void> {
    this.check ??= (async () => {
      const subscriber = this.subscriber;
      if (!subscriber || !this.subscribed) return;
      try {
        await within(subscriber.ping(), CHECK_TIMEOUT_MS);
        this.heardAt = Date.now();
      } catch (error) {
        this.warn(error);
        if (this.subscribed) subscriber.disconnect(true);
        // La fermeture est annoncée juste après (« close ») : l'attente qui suit vise la nouvelle connexion
        const end = Date.now() + 500;
        while (this.subscribed && Date.now() < end) await sleep(10);
      }
    })().finally(() => (this.check = undefined));
    return this.check;
  }

  async publish(deliveries: Delivery[]): Promise<void> {
    const message = JSON.stringify(deliveries);
    try {
      await this.publisher.publish(EVENTS_CHANNEL, message);
    } catch (error) {
      this.warn(error);
      // En arrière-plan : l'opération métier n'attend pas. Un doublon éventuel fait seulement relire deux fois.
      void this.publishAgain(message);
    }
  }

  private async publishAgain(message: string): Promise<void> {
    if (this.closed) return;
    // Connexion ouverte mais muette : sans cela, chaque annonce se perdrait jusqu'à ce que le système la ferme
    if (this.publisher.status === 'ready') this.publisher.disconnect(true);
    const end = Date.now() + RECONNECT_TIMEOUT_MS;
    do await sleep(50);
    while (this.publisher.status !== 'ready' && Date.now() < end);
    if (this.closed || this.publisher.status !== 'ready') return;
    try {
      await this.publisher.publish(EVENTS_CHANNEL, message);
    } catch (error) {
      this.warn(error);
    }
  }

  override close(): Promise<void> {
    this.closed = true;
    this.subscribed = false;
    clearInterval(this.checkTimer);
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
