import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../core/database/prisma.service.js';
import type { MailMessage } from './mailer.js';
import { OutboxCipher } from './outbox-crypto.js';

/** Retard au-delà duquel un e-mail en attente est considéré comme perdu par Redis et remis en file. */
export const OUTBOX_STALE_AFTER_MS = 5 * 60_000;
/** Nombre d'e-mails remis en file par balayage. */
export const OUTBOX_SWEEP_LIMIT = 200;

/** E-mail en attente, prêt à envoyer. */
export interface PendingEmail {
  message: MailMessage;
  attempts: number;
}

const ERROR_MAX_LENGTH = 300;

/** Le contenu ne se déchiffre pas (clé changée ou ligne altérée) : l'e-mail ne pourra jamais partir. */
export class OutboxUnreadableError extends Error {
  constructor() {
    super('Contenu de la boîte d’envoi illisible');
    this.name = 'OutboxUnreadableError';
  }
}

/**
 * Boîte d'envoi des e-mails (ADR 0024, couche 1c), table app.outbound_emails.
 * L'e-mail y est écrit avant d'entrer dans la file Redis ; le contenu (destinataire compris) est chiffré, et
 * effacé dès l'envoi ou l'échec définitif. Garantie « au moins une fois » : un plantage entre l'envoi et
 * l'enregistrement peut, rarement, envoyer l'e-mail deux fois.
 */
@Injectable()
export class MailOutbox {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: OutboxCipher,
  ) {}

  /** Écrit l'e-mail et renvoie son identifiant (utilisé comme identifiant de tâche BullMQ). */
  async create(message: MailMessage): Promise<string> {
    const id = randomUUID();
    await this.prisma.client.outboundEmail.create({
      data: {
        id,
        category: message.category.slice(0, 64),
        payload: this.cipher.encrypt(message, id),
      },
    });
    return id;
  }

  /** E-mail encore à envoyer, ou null (déjà envoyé, en échec définitif, ou inconnu). */
  async load(id: string): Promise<PendingEmail | null> {
    const row = await this.prisma.client.outboundEmail.findUnique({
      where: { id },
      select: { status: true, payload: true, attempts: true },
    });
    if (!row || row.status !== 'PENDING' || !row.payload) return null;
    let message: MailMessage;
    try {
      message = this.cipher.decrypt(row.payload, id);
    } catch {
      throw new OutboxUnreadableError();
    }
    return { message, attempts: row.attempts };
  }

  async markSent(id: string): Promise<void> {
    await this.prisma.client.outboundEmail.updateMany({
      where: { id, status: 'PENDING' },
      data: {
        status: 'SENT',
        payload: null,
        sentAt: new Date(),
        lastError: null,
        attempts: { increment: 1 },
      },
    });
  }

  /** Essai manqué : le prochain est attendu à `nextAttemptAt` (le balayage n'intervient qu'au-delà). */
  async markRetry(
    id: string,
    nextAttemptAt: Date,
    error: string,
  ): Promise<void> {
    await this.prisma.client.outboundEmail.updateMany({
      where: { id, status: 'PENDING' },
      data: {
        attempts: { increment: 1 },
        nextAttemptAt,
        lastError: error.slice(0, ERROR_MAX_LENGTH),
      },
    });
  }

  /** Échec définitif : le contenu est effacé. */
  async markFailed(id: string, error: string): Promise<void> {
    await this.prisma.client.outboundEmail.updateMany({
      where: { id, status: 'PENDING' },
      data: {
        status: 'FAILED',
        payload: null,
        attempts: { increment: 1 },
        lastError: error.slice(0, ERROR_MAX_LENGTH),
      },
    });
  }

  /**
   * E-mails en attente dont l'essai prévu a plus de 5 minutes de retard (perdus par Redis, ou file injoignable
   * au moment du dépôt). Leur prochain essai est repoussé de 5 minutes : un balayage suivant ne les reprend pas
   * tant que le worker n'a pas eu le temps de les traiter.
   */
  async claimStale(now = new Date()): Promise<string[]> {
    const rows = await this.prisma.client.outboundEmail.findMany({
      where: {
        status: 'PENDING',
        nextAttemptAt: { lt: new Date(now.getTime() - OUTBOX_STALE_AFTER_MS) },
      },
      select: { id: true },
      orderBy: { nextAttemptAt: 'asc' },
      take: OUTBOX_SWEEP_LIMIT,
    });
    const ids = rows.map((r) => r.id);
    if (ids.length > 0)
      await this.prisma.client.outboundEmail.updateMany({
        where: { id: { in: ids }, status: 'PENDING' },
        data: { nextAttemptAt: now },
      });
    return ids;
  }

  /** Efface les e-mails terminés depuis plus de 7 jours (fonction SECURITY DEFINER : app_runtime n'a pas DELETE). */
  async purge(): Promise<number> {
    const [row] = await this.prisma.client.$queryRaw<{ purged: number }[]>`
      SELECT app.purge_outbound_emails() AS purged`;
    return row?.purged ?? 0;
  }
}
