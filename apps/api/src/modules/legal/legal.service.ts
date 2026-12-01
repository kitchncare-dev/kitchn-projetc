import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import type { Tx } from '../../core/database/transaction.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { LegalDocument } from '../../generated/prisma/client.js';

/** Documents légaux (CGU, politique de confidentialité) et leur acceptation. */
@Injectable()
export class LegalService {
  constructor(private readonly prisma: PrismaService) {}

  /** Version en vigueur de chaque type de document : la plus récente déjà publiée. */
  async currentDocuments(tx?: Tx): Promise<LegalDocument[]> {
    const documents = await (tx ?? this.prisma.client).legalDocument.findMany({
      where: { publishedAt: { lte: new Date() } },
      orderBy: { publishedAt: 'desc' },
    });
    const byType = new Map<string, LegalDocument>();
    for (const document of documents) {
      if (!byType.has(document.type)) byType.set(document.type, document);
    }
    return [...byType.values()];
  }

  /** Refuse l'opération si les versions en vigueur ne sont pas toutes acceptées. */
  async assertAcceptsCurrent(acceptedIds: string[], tx?: Tx): Promise<void> {
    const current = await this.currentDocuments(tx);
    const missing = current.filter(
      (document) => !acceptedIds.includes(document.id),
    );
    if (missing.length > 0) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Les conditions d’utilisation et la politique de confidentialité en vigueur doivent être acceptées',
        'legal_acceptance_required',
      );
    }
  }

  /** Enregistre des acceptations (idempotent : une acceptation déjà enregistrée est ignorée). */
  async recordAcceptances(
    userId: string,
    documentIds: string[],
    tx?: Tx,
  ): Promise<void> {
    const client = tx ?? this.prisma.client;
    const ids = [...new Set(documentIds)];
    const known = await client.legalDocument.count({
      where: { id: { in: ids } },
    });
    if (known !== ids.length) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Document légal inconnu',
        'unknown_legal_document',
      );
    }
    await client.userLegalAcceptance.createMany({
      data: ids.map((legalDocumentId) => ({ userId, legalDocumentId })),
      skipDuplicates: true,
    });
  }

  /** Documents en vigueur que l'utilisateur n'a pas encore acceptés. */
  async pendingDocumentIds(userId: string): Promise<string[]> {
    const current = await this.currentDocuments();
    const accepted = await this.prisma.client.userLegalAcceptance.findMany({
      where: {
        userId,
        legalDocumentId: { in: current.map((document) => document.id) },
      },
      select: { legalDocumentId: true },
    });
    const acceptedIds = new Set(
      accepted.map((acceptance) => acceptance.legalDocumentId),
    );
    return current
      .filter((document) => !acceptedIds.has(document.id))
      .map((document) => document.id);
  }
}
