import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import type { Tx } from '../../core/database/transaction.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import { FilesService } from '../files/files.service.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import { ServiceRequestsService } from '../requests/service-requests.service.js';
import type {
  ClientTechnicianCardDto,
  ClientTechnicianSummaryDto,
  FavoriteTechnicianDto,
  TechnicianPhotoLinkDto,
  TechnicianPublicReviewDto,
} from './dto/client-technician.dto.js';

export const TECHNICIAN_FAVORITE = 'technician.favorite';
/** Nombre d'avis montrés sur la fiche */
const CARD_REVIEWS = 20;

interface CardRow {
  first_name: string;
  last_name: string;
  photo_file_id: string | null;
  city: string | null;
  postal_code: string | null;
  distance_m: number | null;
  review_count: number;
  punctuality_avg: number | null;
  competence_avg: number | null;
}

interface ReviewRow {
  id: string;
  created_at: Date;
  punctuality_rating: number;
  competence_rating: number;
  comment: string | null;
}

const NOT_FOUND = () =>
  new ApiException(
    HttpStatus.NOT_FOUND,
    'Technicien introuvable',
    'technician_not_found',
  );

/**
 * Techniciens vus par les restaurateurs qu'ils ont servis (F23, F14) : fiche (photo, lieu de départ, avis de tous
 * les clients sans leur auteur), favoris de l'organisation, prévenus dès la première vague de ses demandes.
 * Les lectures hors de l'organisation passent par des fonctions de la base limitées aux techniciens qui ont
 * servi une organisation de l'utilisateur (affectation en cours ou terminée) et à ce qui s'affiche.
 */
@Injectable()
export class ClientTechniciansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requests: ServiceRequestsService,
    private readonly files: FilesService,
  ) {}

  /** Fiche du technicien d'une demande (droits sur la demande vérifiés par l'appelant). */
  async cardForRequest(
    access: OrganizationAccess,
    serviceRequestId: string,
  ): Promise<ClientTechnicianCardDto> {
    const target = await this.requests.technicianOf(serviceRequestId);
    if (!target) throw NOT_FOUND();
    const row = await this.card(
      target.technicianProfileId,
      target.latitude,
      target.longitude,
    );
    if (!row) throw NOT_FOUND();
    const reviews = await this.prisma.client.$queryRaw<ReviewRow[]>`
      SELECT id, created_at, punctuality_rating, competence_rating, comment
      FROM app.client_technician_reviews(${target.technicianProfileId}::uuid, ${CARD_REVIEWS}::integer)`;
    const favorite = await this.prisma.client.favoriteTechnician.findFirst({
      where: {
        organizationId: target.organizationId,
        technicianProfileId: target.technicianProfileId,
        removedAt: null,
      },
      select: { id: true },
    });
    const actions: string[] = [];
    if (access.permissions.has(TECHNICIAN_FAVORITE))
      actions.push(favorite ? 'remove_favorite' : 'add_favorite');
    return {
      ...toSummary(target.technicianProfileId, row),
      distance_km:
        row.distance_m === null ? null : Math.round(row.distance_m / 100) / 10,
      reviews: reviews.map(toReview),
      is_favorite: favorite !== null,
      allowed_actions: actions,
    };
  }

  /** Lien temporaire vers la photo d'un technicien qui a servi une organisation de l'utilisateur. */
  async photoLink(
    technicianProfileId: string,
  ): Promise<TechnicianPhotoLinkDto> {
    const row = await this.card(technicianProfileId, null, null);
    if (!row?.photo_file_id) {
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Aucune photo de profil',
        'technician_photo_not_found',
      );
    }
    const link = await this.files.signedUrl(row.photo_file_id, {
      reader: null,
    });
    return { url: link.url, expires_at: link.expiresAt.toISOString() };
  }

  // ------------------------------------------------------------------ favoris

  async favorites(organizationId: string): Promise<FavoriteTechnicianDto[]> {
    const rows = await this.prisma.client.favoriteTechnician.findMany({
      where: { organizationId, removedAt: null },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { technicianProfileId: true, createdAt: true },
    });
    const items: FavoriteTechnicianDto[] = [];
    for (const favorite of rows) {
      const row = await this.card(favorite.technicianProfileId, null, null);
      if (!row) continue;
      items.push({
        ...toSummary(favorite.technicianProfileId, row),
        added_at: favorite.createdAt.toISOString(),
      });
    }
    return items;
  }

  /** Ajoute un favori (idempotent) : seulement un technicien qui a servi l'organisation. */
  async addFavorite(
    organizationId: string,
    technicianProfileId: string,
    userId: string,
  ): Promise<void> {
    const [served] = await this.prisma.client.$queryRaw<{ ok: boolean }[]>`
      SELECT ${technicianProfileId}::uuid IN (SELECT app.organization_technician_ids(${organizationId}::uuid)) AS ok`;
    if (!served?.ok) throw NOT_FOUND();
    await this.prisma.client.$transaction(async (tx) => {
      const active = await tx.favoriteTechnician.findFirst({
        where: { organizationId, technicianProfileId, removedAt: null },
        select: { id: true },
      });
      if (active) return;
      await tx.favoriteTechnician.createMany({
        data: [{ organizationId, technicianProfileId, createdById: userId }],
        skipDuplicates: true,
      });
    });
  }

  /** Retire un favori (retrait logique, idempotent). */
  async removeFavorite(
    organizationId: string,
    technicianProfileId: string,
    userId: string,
  ): Promise<void> {
    await this.prisma.client.favoriteTechnician.updateMany({
      where: { organizationId, technicianProfileId, removedAt: null },
      data: { removedAt: new Date(), removedById: userId },
    });
  }

  /** Favoris d'une organisation, lus par la diffusion (contexte système « dispatch »). */
  async favoriteIds(tx: Tx, organizationId: string): Promise<Set<string>> {
    const rows = await tx.favoriteTechnician.findMany({
      where: { organizationId, removedAt: null },
      select: { technicianProfileId: true },
    });
    return new Set(rows.map((row) => row.technicianProfileId));
  }

  // ------------------------------------------------------------------ interne

  private async card(
    technicianProfileId: string,
    latitude: number | null,
    longitude: number | null,
  ): Promise<CardRow | null> {
    const [row] = await this.prisma.client.$queryRaw<CardRow[]>`
      SELECT first_name, last_name, photo_file_id, city, postal_code, distance_m, review_count,
        punctuality_avg::float8 AS punctuality_avg, competence_avg::float8 AS competence_avg
      FROM app.client_technician_card(${technicianProfileId}::uuid, ${latitude}::float8, ${longitude}::float8)`;
    return row ?? null;
  }
}

function toSummary(
  technicianProfileId: string,
  row: CardRow,
): ClientTechnicianSummaryDto {
  return {
    technician_profile_id: technicianProfileId,
    first_name: row.first_name,
    last_name: row.last_name,
    has_photo: row.photo_file_id !== null,
    departure:
      row.city && row.postal_code
        ? { city: row.city, postal_code: row.postal_code }
        : null,
    ratings: {
      count: row.review_count,
      punctuality_average: row.punctuality_avg,
      competence_average: row.competence_avg,
    },
  };
}

function toReview(row: ReviewRow): TechnicianPublicReviewDto {
  return {
    id: row.id,
    punctuality_rating: row.punctuality_rating,
    competence_rating: row.competence_rating,
    comment: row.comment,
    created_at: row.created_at.toISOString(),
  };
}
