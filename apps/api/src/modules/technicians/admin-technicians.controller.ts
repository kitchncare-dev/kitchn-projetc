import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { RequirePermission } from '../../core/auth/permissions.decorator.js';
import { toPage } from '../../core/pagination/pagination.js';
import { AdminTechniciansService } from './admin-technicians.service.js';
import { DocumentTypesService } from './document-types.service.js';
import {
  AdminTechnicianProfileDto,
  AdminTechnicianQueryDto,
  CreateDocumentTypeDto,
  DecisionReasonDto,
  DocumentTypeDto,
  DocumentTypesQueryDto,
  DownloadLinkDto,
  OptionalDecisionReasonDto,
  PaginatedAdminTechniciansDto,
  TechnicianDocumentDto,
  UpdateDocumentTypeDto,
} from './dto/technician.dto.js';
import { TechnicianCoverageDto } from './dto/coverage.dto.js';
import { TechnicianCoverageService } from './technician-coverage.service.js';
import { toDocumentTypeDto } from './technician.mapper.js';

const READ = 'admin:technician.read';
const VERIFY = 'admin:technician.verify';
const UUID = new ParseUUIDPipe();

/** Back-office : instruction des dossiers techniciens et configuration des justificatifs (F10). */
@ApiTags('administration : techniciens')
@ApiBearerAuth()
@Controller('v1/admin')
export class AdminTechniciansController {
  constructor(
    private readonly technicians: AdminTechniciansService,
    private readonly documentTypes: DocumentTypesService,
    private readonly coverage: TechnicianCoverageService,
  ) {}

  @Get('technician-profiles')
  @RequirePermission(READ)
  @ApiOperation({
    summary:
      'Dossiers techniciens (filtre par statut, recherche) ; les plus anciennement soumis d’abord',
  })
  @ApiOkResponse({ type: PaginatedAdminTechniciansDto })
  list(
    @Query() query: AdminTechnicianQueryDto,
  ): Promise<PaginatedAdminTechniciansDto> {
    return this.technicians.list(query, toPage(query));
  }

  @Get('technician-profiles/:id')
  @RequirePermission(READ)
  @ApiOperation({
    summary:
      'Dossier complet : identité, justificatifs, historique de validation',
  })
  @ApiOkResponse({ type: AdminTechnicianProfileDto })
  detail(@Param('id', UUID) id: string): Promise<AdminTechnicianProfileDto> {
    return this.technicians.detail(id);
  }

  @Get('technician-profiles/:id/coverage')
  @RequirePermission(READ)
  @ApiOperation({
    summary:
      'Compétences, zone d’intervention et disponibilités d’un technicien (F11)',
  })
  @ApiOkResponse({ type: TechnicianCoverageDto })
  coverageDetail(
    @Param('id', UUID) id: string,
  ): Promise<TechnicianCoverageDto> {
    return this.coverage.getForAdmin(id);
  }

  @Post('technician-profiles/:id/start-review')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(VERIFY)
  @ApiOperation({ summary: 'Passer un dossier soumis en vérification' })
  @ApiOkResponse({ type: AdminTechnicianProfileDto })
  startReview(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
  ): Promise<AdminTechnicianProfileDto> {
    return this.technicians.decide(id, 'start_review', auth.userId);
  }

  @Post('technician-profiles/:id/request-changes')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(VERIFY)
  @ApiOperation({
    summary: 'Demander un complément (motif obligatoire, audité)',
  })
  @ApiOkResponse({ type: AdminTechnicianProfileDto })
  requestChanges(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Body() body: DecisionReasonDto,
  ): Promise<AdminTechnicianProfileDto> {
    return this.technicians.decide(
      id,
      'request_changes',
      auth.userId,
      body.reason,
    );
  }

  @Post('technician-profiles/:id/accept')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(VERIFY)
  @ApiOperation({ summary: 'Accepter le technicien (dossier complet, audité)' })
  @ApiOkResponse({ type: AdminTechnicianProfileDto })
  accept(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Body() body: OptionalDecisionReasonDto,
  ): Promise<AdminTechnicianProfileDto> {
    return this.technicians.decide(id, 'accept', auth.userId, body.reason);
  }

  @Post('technician-profiles/:id/refuse')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(VERIFY)
  @ApiOperation({ summary: 'Refuser (motif obligatoire, audité)' })
  @ApiOkResponse({ type: AdminTechnicianProfileDto })
  refuse(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Body() body: DecisionReasonDto,
  ): Promise<AdminTechnicianProfileDto> {
    return this.technicians.decide(id, 'refuse', auth.userId, body.reason);
  }

  @Post('technician-profiles/:id/suspend')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(VERIFY)
  @ApiOperation({ summary: 'Suspendre un technicien accepté (motif, audité)' })
  @ApiOkResponse({ type: AdminTechnicianProfileDto })
  suspend(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Body() body: DecisionReasonDto,
  ): Promise<AdminTechnicianProfileDto> {
    return this.technicians.decide(id, 'suspend', auth.userId, body.reason);
  }

  @Post('technician-profiles/:id/reinstate')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(VERIFY)
  @ApiOperation({
    summary:
      'Réintégrer un technicien suspendu (dossier complet, motif, audité)',
  })
  @ApiOkResponse({ type: AdminTechnicianProfileDto })
  reinstate(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Body() body: DecisionReasonDto,
  ): Promise<AdminTechnicianProfileDto> {
    return this.technicians.decide(id, 'reinstate', auth.userId, body.reason);
  }

  @Get('technician-documents/:id/download')
  @RequirePermission(READ)
  @ApiOperation({ summary: 'Lien temporaire (5 minutes) vers un justificatif' })
  @ApiOkResponse({ type: DownloadLinkDto })
  download(@Param('id', UUID) id: string): Promise<DownloadLinkDto> {
    return this.technicians.downloadDocument(id);
  }

  @Post('technician-documents/:id/accept')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(VERIFY)
  @ApiOperation({ summary: 'Accepter un justificatif (audité)' })
  @ApiOkResponse({ type: TechnicianDocumentDto })
  acceptDocument(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
  ): Promise<TechnicianDocumentDto> {
    return this.technicians.reviewDocument(id, true, auth.userId);
  }

  @Post('technician-documents/:id/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(VERIFY)
  @ApiOperation({
    summary: 'Refuser un justificatif (motif obligatoire, audité)',
  })
  @ApiOkResponse({ type: TechnicianDocumentDto })
  rejectDocument(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Body() body: DecisionReasonDto,
  ): Promise<TechnicianDocumentDto> {
    return this.technicians.reviewDocument(id, false, auth.userId, body.reason);
  }

  @Get('technician-document-types')
  @RequirePermission(READ)
  @ApiOperation({
    summary: 'Types de justificatifs, désactivés compris sur demande',
  })
  @ApiOkResponse({ type: [DocumentTypeDto] })
  async documentTypeList(
    @Query() query: DocumentTypesQueryDto,
  ): Promise<DocumentTypeDto[]> {
    return (await this.documentTypes.list(query.include_inactive ?? false)).map(
      toDocumentTypeDto,
    );
  }

  @Post('technician-document-types')
  @RequirePermission(VERIFY)
  @ApiOperation({ summary: 'Ajouter un type de justificatif (audité)' })
  @ApiCreatedResponse({ type: DocumentTypeDto })
  async createDocumentType(
    @Body() body: CreateDocumentTypeDto,
  ): Promise<DocumentTypeDto> {
    return toDocumentTypeDto(await this.documentTypes.create(body));
  }

  @Patch('technician-document-types/:id')
  @RequirePermission(VERIFY)
  @ApiOperation({
    summary:
      'Modifier un type : libellé, exigé, expiration, activation (audité)',
  })
  @ApiOkResponse({ type: DocumentTypeDto })
  async updateDocumentType(
    @Param('id', UUID) id: string,
    @Body() body: UpdateDocumentTypeDto,
  ): Promise<DocumentTypeDto> {
    return toDocumentTypeDto(await this.documentTypes.update(id, body));
  }
}
