import { Injectable } from '@nestjs/common';
import { audience } from '../../core/events/audience.js';
import { ASSIGNMENT_READ } from '../dispatch/assignments.controller.js';
import {
  ESTABLISHMENT_ACCESS_ALL,
  OrganizationAccessService,
  TEAM_MANAGE,
} from '../organizations/organization-access.service.js';
import { REQUEST_READ } from '../requests/service-request.mapper.js';

/** Audiences d'une personne, calculées à l'ouverture du flux (donc relues toutes les 4 à 5 minutes). */
@Injectable()
export class EventsService {
  constructor(private readonly access: OrganizationAccessService) {}

  async audiencesOf(userId: string): Promise<string[]> {
    const keys = [audience.user(userId)];
    for (const membership of await this.access.listForUser(userId)) {
      const { organizationId, permissions } = membership;
      if (
        permissions.includes(TEAM_MANAGE) &&
        permissions.includes(ASSIGNMENT_READ)
      )
        keys.push(audience.team(organizationId));
      if (!permissions.includes(REQUEST_READ)) continue;
      if (permissions.includes(ESTABLISHMENT_ACCESS_ALL)) {
        keys.push(audience.customer(organizationId));
        continue;
      }
      const access = await this.access.resolve(userId, organizationId);
      const ids = access
        ? await this.access.accessibleEstablishmentIds(access, userId)
        : [];
      keys.push(...(ids ?? []).map(audience.establishment));
    }
    return keys;
  }
}
