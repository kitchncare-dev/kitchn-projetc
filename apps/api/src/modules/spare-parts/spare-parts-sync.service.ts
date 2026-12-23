import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import { Prisma } from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import type { UploadedFileData } from '../files/files.service.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import type {
  SparePartImportChangeDto,
  SparePartImportReportDto,
  SparePartImportSettingsDto,
  SparePartIntegrationDto,
  SparePartSyncTokenDto,
  SyncSparePartsDto,
} from './dto/spare-part-sync.dto.js';
import { SparePartsService } from './spare-parts.service.js';
import { CsvImportError, readSparePartsCsv } from './sync/csv-import.js';
import {
  MAX_SYNC_ITEMS,
  readSyncItem,
  type SyncRow,
  type SyncRowError,
} from './sync/sync-rows.js';
import { generateSyncToken } from './sync/sync-token.js';

/** Fichier CSV : 2 Mo au plus (2 000 lignes). */
export const MAX_CSV_BYTES = 2 * 1024 * 1024;
const REPORT_LIMIT = 200;

const SETTINGS_REQUIRED = () =>
  new ApiException(
    HttpStatus.CONFLICT,
    'Renseignez d’abord le lieu de retrait et le contact donnés aux pièces importées',
    'import_settings_required',
  );

type Source = 'csv' | 'api';

/**
 * Import d'un fichier et synchronisation des pièces d'un service technique de CHR (F31, R28). Le logiciel de stock
 * du CHR (ou un outil d'automatisation) envoie ses pièces : on ne va jamais lire chez lui. Règles du propriétaire
 * (2026-12-23) : une pièce n'est jamais retirée par un import (quantité 0 : épuisée, plus visible) ; une pièce déjà
 * présente ne reçoit que sa quantité et son prix ; les pièces saisies à la main ne sont pas touchées.
 */
@Injectable()
export class SparePartsSyncService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly parts: SparePartsService,
  ) {}

  async integration(
    access: OrganizationAccess,
  ): Promise<SparePartIntegrationDto> {
    this.parts.assertSeller(access);
    const row = await this.prisma.client.sparePartIntegration.findUnique({
      where: { organizationId: access.organization.id },
    });
    return {
      settings: row
        ? {
            address_line1: row.addressLine1,
            postal_code: row.postalCode,
            city: row.city,
            contact_name: row.contactName,
            contact_phone: row.contactPhone,
            default_condition: row.defaultCondition,
            located: row.latitude !== null,
          }
        : null,
      token:
        row?.tokenHint && row.tokenCreatedAt
          ? {
              hint: row.tokenHint,
              created_at: row.tokenCreatedAt.toISOString(),
              last_used_at: row.tokenLastUsedAt?.toISOString() ?? null,
            }
          : null,
      max_items_per_call: MAX_SYNC_ITEMS,
    };
  }

  async saveSettings(
    access: OrganizationAccess,
    userId: string,
    input: SparePartImportSettingsDto,
  ): Promise<SparePartIntegrationDto> {
    this.parts.assertSeller(access);
    const departmentCode = this.parts.department(input.postal_code);
    const point = await this.parts.locate(input);
    const organizationId = access.organization.id;
    const data = {
      addressLine1: input.address_line1,
      postalCode: input.postal_code,
      city: input.city,
      departmentCode,
      latitude: point?.latitude ?? null,
      longitude: point?.longitude ?? null,
      contactName: input.contact_name,
      contactPhone: input.contact_phone,
      defaultCondition: input.default_condition,
    };
    await this.prisma.client.$transaction(async (tx) => {
      await tx.sparePartIntegration.upsert({
        where: { organizationId },
        create: { organizationId, ...data },
        update: data,
      });
      await this.audit.record(
        {
          action: AuditAction.SparePartImportSettingsUpdated,
          resourceType: AuditResource.SparePartIntegration,
          resourceId: organizationId,
          organizationId,
          actorUserId: userId,
          after: {
            city: input.city,
            default_condition: input.default_condition,
          },
        },
        tx,
      );
    });
    return this.integration(access);
  }

  /** Nouveau jeton (remplace le précédent, aussitôt invalide). Le jeton n'est ni conservé ni journalisé. */
  async createToken(
    access: OrganizationAccess,
    userId: string,
  ): Promise<SparePartSyncTokenDto> {
    this.parts.assertSeller(access);
    const organizationId = access.organization.id;
    const { token, hash, hint } = generateSyncToken();
    const createdAt = new Date();
    await this.prisma.client.$transaction(async (tx) => {
      const updated = await tx.sparePartIntegration.updateMany({
        where: { organizationId },
        data: {
          tokenHash: hash,
          tokenHint: hint,
          tokenCreatedById: userId,
          tokenCreatedAt: createdAt,
          tokenLastUsedAt: null,
        },
      });
      if (updated.count === 0) throw SETTINGS_REQUIRED();
      await this.audit.record(
        {
          action: AuditAction.SparePartSyncTokenCreated,
          resourceType: AuditResource.SparePartIntegration,
          resourceId: organizationId,
          organizationId,
          actorUserId: userId,
          after: { hint },
        },
        tx,
      );
    });
    return {
      token,
      hint,
      created_at: createdAt.toISOString(),
      last_used_at: null,
    };
  }

  async revokeToken(access: OrganizationAccess, userId: string): Promise<void> {
    this.parts.assertSeller(access);
    const organizationId = access.organization.id;
    await this.prisma.client.$transaction(async (tx) => {
      const updated = await tx.sparePartIntegration.updateMany({
        where: { organizationId, tokenHash: { not: null } },
        data: {
          tokenHash: null,
          tokenHint: null,
          tokenCreatedById: null,
          tokenCreatedAt: null,
          tokenLastUsedAt: null,
        },
      });
      if (updated.count === 0) return;
      await this.audit.record(
        {
          action: AuditAction.SparePartSyncTokenRevoked,
          resourceType: AuditResource.SparePartIntegration,
          resourceId: organizationId,
          organizationId,
          actorUserId: userId,
        },
        tx,
      );
    });
  }

  async importCsv(
    access: OrganizationAccess,
    userId: string,
    file: UploadedFileData | undefined,
    dryRun: boolean,
  ): Promise<SparePartImportReportDto> {
    this.parts.assertSeller(access);
    if (!file || file.size === 0)
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Fichier manquant',
        'file_required',
      );
    let parsed: { rows: SyncRow[]; errors: SyncRowError[] };
    try {
      parsed = readSparePartsCsv(file.buffer);
    } catch (error) {
      if (!(error instanceof CsvImportError)) throw error;
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        error.message,
        error.code,
      );
    }
    return this.apply(
      access,
      userId,
      parsed.rows,
      parsed.errors,
      dryRun,
      'csv',
    );
  }

  async syncFromApi(
    access: OrganizationAccess,
    userId: string,
    input: SyncSparePartsDto,
  ): Promise<SparePartImportReportDto> {
    this.parts.assertSeller(access);
    const rows: SyncRow[] = [];
    const errors: SyncRowError[] = [];
    input.items.forEach((item, index) => {
      const read = readSyncItem(index + 1, item);
      if ('row' in read) rows.push(read.row);
      else errors.push(...read.errors);
    });
    return this.apply(
      access,
      userId,
      rows,
      errors,
      input.dry_run ?? false,
      'api',
    );
  }

  /** Crée les nouvelles pièces et met à jour quantité et prix des autres, en une transaction. */
  private async apply(
    access: OrganizationAccess,
    userId: string,
    input: SyncRow[],
    initialErrors: SyncRowError[],
    dryRun: boolean,
    source: Source,
  ): Promise<SparePartImportReportDto> {
    const organizationId = access.organization.id;
    const errors = [...initialErrors];
    // Une référence en double est refusée sur toutes ses lignes : laquelle croire ?
    const occurrences = new Map<string, number>();
    for (const row of input)
      occurrences.set(
        row.externalRef,
        (occurrences.get(row.externalRef) ?? 0) + 1,
      );
    const rows: SyncRow[] = [];
    for (const row of input) {
      if ((occurrences.get(row.externalRef) ?? 0) > 1)
        errors.push({
          line: row.line,
          external_ref: row.externalRef,
          message: 'Référence interne en double',
        });
      else rows.push(row);
    }

    return this.prisma.client.$transaction(
      async (tx) => {
        // Deux imports simultanés du même CHR s'attendent (pas de pièce créée deux fois)
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`spare_parts_sync:${organizationId}`}))`;
        const [existing, settings] = await Promise.all([
          tx.sparePart.findMany({
            where: {
              organizationId,
              externalRef: { in: rows.map((row) => row.externalRef) },
            },
            select: {
              id: true,
              externalRef: true,
              name: true,
              status: true,
              quantity: true,
              priceCents: true,
            },
          }),
          tx.sparePartIntegration.findUnique({ where: { organizationId } }),
        ]);
        const byRef = new Map(existing.map((part) => [part.externalRef, part]));
        const changes: SparePartImportChangeDto[] = [];
        const creates: Prisma.SparePartCreateManyInput[] = [];
        const updates: {
          id: string;
          quantity: number;
          setPrice: boolean;
          price: number | null;
        }[] = [];
        let unchanged = 0;
        let ignored = 0;

        for (const row of rows) {
          const part = byRef.get(row.externalRef);
          if (part?.status === 'WITHDRAWN') {
            ignored++;
            changes.push({
              line: row.line,
              external_ref: row.externalRef,
              name: part.name,
              action: 'ignore',
              quantity: part.quantity,
            });
          } else if (part) {
            const setPrice =
              row.priceCents !== undefined &&
              row.priceCents !== part.priceCents;
            if (row.quantity === part.quantity && !setPrice) {
              unchanged++;
              continue;
            }
            updates.push({
              id: part.id,
              quantity: row.quantity,
              setPrice,
              price: row.priceCents ?? null,
            });
            changes.push({
              line: row.line,
              external_ref: row.externalRef,
              name: part.name,
              action: 'update',
              quantity: row.quantity,
            });
          } else if (!row.name) {
            errors.push({
              line: row.line,
              external_ref: row.externalRef,
              message: 'Nom obligatoire pour une nouvelle pièce',
            });
          } else {
            if (!settings) throw SETTINGS_REQUIRED();
            creates.push({
              organizationId,
              createdById: userId,
              externalRef: row.externalRef,
              name: row.name,
              reference: row.reference ?? null,
              brand: row.brand ?? null,
              condition: row.condition ?? settings.defaultCondition,
              quantity: row.quantity,
              priceCents: row.priceCents ?? null,
              description: row.description ?? null,
              addressLine1: settings.addressLine1,
              postalCode: settings.postalCode,
              city: settings.city,
              departmentCode: settings.departmentCode,
              latitude: settings.latitude,
              longitude: settings.longitude,
              contactName: settings.contactName,
              contactPhone: settings.contactPhone,
            });
            changes.push({
              line: row.line,
              external_ref: row.externalRef,
              name: row.name,
              action: 'create',
              quantity: row.quantity,
            });
          }
        }

        const report: SparePartImportReportDto = {
          dry_run: dryRun,
          created: creates.length,
          updated: updates.length,
          unchanged,
          ignored,
          rejected: new Set(errors.map((error) => error.line)).size,
          errors: errors.sort((a, b) => a.line - b.line).slice(0, REPORT_LIMIT),
          changes: changes
            .sort((a, b) => a.line - b.line)
            .slice(0, REPORT_LIMIT),
        };
        if (dryRun || (creates.length === 0 && updates.length === 0))
          return report;

        if (creates.length > 0)
          await tx.sparePart.createMany({ data: creates });
        if (updates.length > 0) {
          const values = Prisma.join(
            updates.map(
              (update) =>
                Prisma.sql`(${update.id}::uuid, ${update.quantity}::int, ${update.setPrice}::boolean, ${update.price}::int)`,
            ),
          );
          await tx.$executeRaw`
            UPDATE app.spare_parts s
            SET quantity = v.quantity,
                price_cents = CASE WHEN v.set_price THEN v.price ELSE s.price_cents END,
                updated_at = now()
            FROM (VALUES ${values}) AS v(id, quantity, set_price, price)
            WHERE s.id = v.id AND s.organization_id = ${organizationId}::uuid AND s.status = 'AVAILABLE'`;
        }
        await this.audit.record(
          {
            action: AuditAction.SparePartsImported,
            resourceType: AuditResource.SparePartIntegration,
            resourceId: organizationId,
            organizationId,
            actorUserId: userId,
            after: {
              source,
              created: report.created,
              updated: report.updated,
              rejected: report.rejected,
            },
          },
          tx,
        );
        return report;
      },
      { timeout: 30_000 },
    );
  }
}
