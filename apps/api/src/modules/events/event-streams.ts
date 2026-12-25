import {
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { Response } from 'express';
import { EventBus, type Delivery } from '../../core/events/event-bus.js';

/** Maintien : sous les délais des intermédiaires, et preuve de vie pour le navigateur. */
export const PING_MS = 25_000;
/** Durée d'un flux : sous les 5 min de Cloud Run ; étalée, pour que les reconnexions n'arrivent pas ensemble. */
const LIFETIME_MIN_MS = 230_000;
const LIFETIME_SPREAD_MS = 40_000;
/** Un flux occupe une place de requête (80 par instance sur Cloud Run) : le reste est gardé pour les lectures. */
const DEFAULT_MAX_STREAMS = 50;
const MAX_STREAMS_PER_USER = 8;
/** Flux remplacé : s'il était encore lu (plus de 8 onglets), le navigateur ne revient qu'après ce délai. */
const REPLACED_RETRY_MS = 120_000;
/** Client qui ne lit plus : flux fermé plutôt que mémoire qui grossit. */
const MAX_BUFFERED_BYTES = 64 * 1024;

/** Pourquoi le flux est refusé, rendu dans l'en-tête `X-Realtime` : éteint, Redis injoignable, instance pleine. */
export type Refusal = 'off' | 'redis' | 'full';

type Stream = { userId: string; keys: string[]; res: Response; stop(): void };

/** Flux ouverts sur cette instance, et distribution des événements reçus. */
@Injectable()
export class EventStreams implements OnModuleInit, OnModuleDestroy {
  private readonly streams = new Set<Stream>();
  private readonly byKey = new Map<string, Set<Stream>>();
  private readonly max = Number(
    process.env.REALTIME_MAX_STREAMS ?? DEFAULT_MAX_STREAMS,
  );

  constructor(private readonly bus: EventBus) {}

  onModuleInit(): void {
    this.bus.subscribe(
      (delivery) => this.deliver(delivery),
      () => this.closeAll(),
    );
  }

  /** Avant l'arrêt du serveur HTTP, qui attend la fin des réponses en cours. */
  onModuleDestroy(): void {
    this.closeAll();
  }

  get size(): number {
    return this.streams.size;
  }

  /** Place disponible et diffusion en marche ; sinon le front garde ses relevés. */
  async refusal(userId: string): Promise<Refusal | null> {
    if (!this.bus.enabled) return 'off';
    if (!(await this.bus.whenReady())) return 'redis';
    return this.full(userId) ? 'full' : null;
  }

  /** Plus de place, sauf à remplacer un flux de la même personne. */
  private full(userId: string): boolean {
    return (
      this.streams.size >= this.max &&
      this.of(userId).length < MAX_STREAMS_PER_USER
    );
  }

  private of(userId: string): Stream[] {
    return [...this.streams].filter((stream) => stream.userId === userId);
  }

  /** Faux si la place ou la diffusion a été perdue entre-temps. */
  open(userId: string, keys: string[], res: Response): boolean {
    if (!this.bus.ready() || this.full(userId)) return false;
    // Le plus ancien laisse sa place : une page rechargée peut laisser derrière elle un flux que Cloud Run ne
    // signale pas comme abandonné ; refuser le nouveau condamnerait l'écran aux relevés.
    const own = this.of(userId);
    if (own.length >= MAX_STREAMS_PER_USER) {
      own[0].res.write(`retry: ${REPLACED_RETRY_MS}\n\n`);
      own[0].stop();
    }
    res.status(200).set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      // « no-transform » : pas de compression, qui retiendrait les événements
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    const ping = setInterval(() => this.write(stream, 'ping', '{}'), PING_MS);
    const end = setTimeout(
      () => stream.stop(),
      LIFETIME_MIN_MS + Math.random() * LIFETIME_SPREAD_MS,
    );
    const stream: Stream = {
      userId,
      keys,
      res,
      stop: () => {
        clearInterval(ping);
        clearTimeout(end);
        this.streams.delete(stream);
        for (const key of keys) {
          const set = this.byKey.get(key);
          set?.delete(stream);
          if (set?.size === 0) this.byKey.delete(key);
        }
        if (!res.writableEnded) res.end();
      },
    };
    this.streams.add(stream);
    for (const key of keys)
      this.byKey.set(key, (this.byKey.get(key) ?? new Set()).add(stream));
    res.on('close', () => stream.stop());
    res.write('retry: 1000\n');
    this.write(stream, 'ready', '{}');
    return true;
  }

  /** Une seule fois par flux, même si plusieurs de ses clés sont destinataires. */
  private deliver({ to, event }: Delivery): void {
    const targets = new Set(
      to.flatMap((key) => [...(this.byKey.get(key) ?? [])]),
    );
    const data = JSON.stringify(event);
    for (const stream of targets) this.write(stream, 'change', data);
  }

  private write(stream: Stream, event: string, data: string): void {
    if (stream.res.writableLength > MAX_BUFFERED_BYTES) return stream.stop();
    stream.res.write(`event: ${event}\ndata: ${data}\n\n`);
  }

  private closeAll(): void {
    for (const stream of [...this.streams]) stream.stop();
  }
}
