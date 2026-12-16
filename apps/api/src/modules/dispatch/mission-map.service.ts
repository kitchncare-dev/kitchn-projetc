import { HttpStatus, Injectable } from '@nestjs/common';
import { asDispatchSystem } from '../../core/database/request-context.js';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import { distanceMeters, type Coordinates } from './arrival.js';
import { equipmentOf, placeOf } from './dispatch.service.js';
import type {
  MissionMapCenterDto,
  MissionMapDto,
  MissionMapPointDto,
  MissionMapQueryDto,
} from './dto/mission-map.dto.js';

/** Au plus autant de propositions et de missions sur la carte (les plus récentes). */
const MAX_POINTS = 100;

type Candidate = {
  kind: MissionMapPointDto['kind'];
  id: string;
  serviceRequestId: string;
  /** Montant perçu par le technicien (commission déduite), s'il est figé sur la proposition ou l'affectation */
  feeCents: number | null;
};

/**
 * Mini-carte du technicien : ses propositions en attente et ses missions en cours,
 * à leur position exacte (décision du propriétaire, 2026-12-15), autour de sa position
 * actuelle ou du point de départ de sa zone. Aucun fond de carte : le front dessine.
 */
@Injectable()
export class MissionMapService {
  constructor(private readonly prisma: PrismaService) {}

  async forTechnician(
    userId: string,
    query: MissionMapQueryDto,
  ): Promise<MissionMapDto> {
    const hasLatitude = query.latitude !== undefined;
    if (hasLatitude !== (query.longitude !== undefined))
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'Indiquez la latitude et la longitude, ou aucune des deux',
        'position_incomplete',
      );
    const profile = await this.prisma.client.technicianProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!profile)
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Dossier technicien introuvable',
        'technician_profile_not_found',
      );

    const [area] = await this.prisma.client.$queryRaw<
      { latitude: number | null; longitude: number | null; radius_km: number }[]
    >`
      SELECT app.ST_Y(location::app.geometry) AS latitude,
             app.ST_X(location::app.geometry) AS longitude,
             radius_km
      FROM app.technician_service_areas WHERE technician_profile_id = ${profile.id}::uuid`;

    const start: MissionMapCenterDto | null =
      area && area.latitude !== null && area.longitude !== null
        ? {
            latitude: area.latitude,
            longitude: area.longitude,
            source: 'SERVICE_AREA',
          }
        : null;
    const center: MissionMapCenterDto | null = hasLatitude
      ? {
          latitude: query.latitude!,
          longitude: query.longitude!,
          source: 'POSITION',
        }
      : start;
    // La zone suit la position actuelle, sauf si le technicien la fixe sur son point de départ
    const zoneCenter = query.zone === 'START' ? start : center;

    const [offers, assignments] = await Promise.all([
      this.prisma.client.technicianOffer.findMany({
        where: { technicianProfileId: profile.id, status: 'PENDING' },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: MAX_POINTS,
        select: {
          id: true,
          serviceRequestId: true,
          technicianFeeCents: true,
          travelFeeCents: true,
        },
      }),
      this.prisma.client.assignment.findMany({
        where: { technicianUserId: userId, status: 'ACTIVE' },
        orderBy: [{ assignedAt: 'desc' }, { id: 'desc' }],
        take: MAX_POINTS,
        select: { id: true, serviceRequestId: true, technicianFeeCents: true },
      }),
    ]);
    const candidates: Candidate[] = [
      ...assignments.map((row) => ({
        kind: 'ASSIGNMENT' as const,
        id: row.id,
        serviceRequestId: row.serviceRequestId,
        feeCents: row.technicianFeeCents,
      })),
      ...offers.map((row) => ({
        kind: 'OFFER' as const,
        id: row.id,
        serviceRequestId: row.serviceRequestId,
        feeCents: row.technicianFeeCents ?? row.travelFeeCents,
      })),
    ];
    const requests = candidates.length
      ? await asDispatchSystem(
          async () =>
            await this.prisma.client.serviceRequest.findMany({
              where: {
                id: {
                  in: [...new Set(candidates.map((c) => c.serviceRequestId))],
                },
              },
              select: {
                id: true,
                status: true,
                urgency: true,
                scheduledFor: true,
                travelFeeCents: true,
                equipmentSnapshot: true,
                establishmentSnapshot: true,
              },
            }),
        )
      : [];
    const byId = new Map(requests.map((row) => [row.id, row]));

    const radiusKm = area?.radius_km ?? null;
    const points: MissionMapPointDto[] = [];
    let unlocated = 0;
    for (const candidate of candidates) {
      const request = byId.get(candidate.serviceRequestId);
      // Proposition encore ouverte seulement (demande en recherche)
      if (!request) continue;
      if (candidate.kind === 'OFFER' && request.status !== 'SUBMITTED')
        continue;
      const place = placeOf(request.establishmentSnapshot);
      if (!place.location) {
        unlocated += 1;
        continue;
      }
      const distance = center ? kilometres(center, place.location) : null;
      const fromZone = zoneCenter
        ? kilometres(zoneCenter, place.location)
        : null;
      points.push({
        kind: candidate.kind,
        id: candidate.id,
        service_request_id: request.id,
        latitude: place.location.latitude,
        longitude: place.location.longitude,
        distance_km: distance,
        in_zone:
          fromZone === null || radiusKm === null ? null : fromZone <= radiusKm,
        city: place.city,
        equipment: equipmentOf(request.equipmentSnapshot).displayName,
        urgency: request.urgency,
        technician_fee_cents: candidate.feeCents ?? request.travelFeeCents,
        scheduled_for: request.scheduledFor?.toISOString() ?? null,
        request_status: candidate.kind === 'ASSIGNMENT' ? request.status : null,
      });
    }
    points.sort(
      (a, b) =>
        (a.distance_km ?? Number.POSITIVE_INFINITY) -
        (b.distance_km ?? Number.POSITIVE_INFINITY),
    );
    return {
      center,
      start,
      zone_center: zoneCenter,
      radius_km: radiusKm,
      points,
      unlocated_count: unlocated,
    };
  }
}

function kilometres(from: Coordinates, to: Coordinates): number {
  return Math.round(distanceMeters(from, to) / 100) / 10;
}
