import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { MessagesService } from '../messages/messages.service.js';
import {
  OUT_OF_SCOPE,
  type OrganizationAccess,
} from '../organizations/organization-access.service.js';
import {
  allowedActions,
  technicianLate,
} from '../requests/service-request.mapper.js';
import type { TrackingDto } from './dto/tracking.dto.js';
import { trackingFingerprint, trackingPace } from './tracking-rules.js';

/**
 * Suivi léger (R03) : une lecture courte, faite pour être répétée, à la place de la fiche entière, du devis et de la
 * conversation. Lecture seule sous RLS ; les tables restent celles des modules requests, dispatch, quotes et
 * interventions.
 */
@Injectable()
export class TrackingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly messages: MessagesService,
  ) {}

  async forRequest(
    access: OrganizationAccess,
    id: string,
    userId: string,
    now = new Date(),
  ): Promise<TrackingDto> {
    const [request, unread] = await Promise.all([
      this.prisma.client.serviceRequest.findUnique({
        where: { id },
        select: {
          status: true,
          deletedAt: true,
          scheduledFor: true,
          priceIncreaseStatus: true,
          dispatchRounds: {
            where: { closedAt: null },
            select: { number: true, endsAt: true },
          },
          assignments: {
            where: { status: { in: ['ACTIVE', 'COMPLETED'] } },
            select: {
              id: true,
              status: true,
              travelStartedAt: true,
              arrivedAt: true,
              expectedArrivalAt: true,
              lateSince: true,
              diagnosticReport: { select: { id: true } },
              quote: { select: { status: true, currentVersion: true } },
              intervention: { select: { startedAt: true, completedAt: true } },
            },
          },
        },
      }),
      this.messages.unreadForRequest(id, userId),
    ]);
    if (!request || request.deletedAt) throw OUT_OF_SCOPE('service_request');
    const assignment = request.assignments[0];
    const state = {
      status: request.status,
      actions: allowedActions(
        request.status,
        request.priceIncreaseStatus,
        access.permissions,
        access.organization.status === 'SUSPENDED',
        technicianLate(assignment, now),
      ),
      priceIncreaseStatus: request.priceIncreaseStatus,
      scheduledFor: request.scheduledFor,
      round: request.dispatchRounds[0] ?? null,
      assignment: assignment
        ? {
            id: assignment.id,
            travelStartedAt: assignment.travelStartedAt,
            arrivedAt: assignment.arrivedAt,
            diagnosisId: assignment.diagnosticReport?.id ?? null,
            quote: assignment.quote && {
              status: assignment.quote.status,
              version: assignment.quote.currentVersion,
            },
            intervention: assignment.intervention,
          }
        : null,
    };
    return {
      status: request.status,
      fingerprint: trackingFingerprint(state),
      unread_count: unread.unread_count,
      pace: trackingPace(state, now),
    };
  }
}
