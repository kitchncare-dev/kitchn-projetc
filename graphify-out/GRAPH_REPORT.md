# Graph Report - kitchn-projetc  (2026-12-08)

## Corpus Check
- 643 files · ~322,294 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 18 file(s) not represented in the graph (top: (none) 13, .woff2 2, .toml 1)

## Summary
- 5879 nodes · 16003 edges · 229 communities (195 shown, 34 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 534 edges (avg confidence: 0.85)
- Token cost: 603,677 input · 0 output

## Graph Freshness
- Built from commit: `a9836d66`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- prisma.service.ts
- coverage-actions.ts
- OrganizationsService
- Modules NestJS racine
- PrismaService
- RequestForm
- app.setup.ts
- service-requests.controller.ts
- .list
- equipements/[id]/page.tsx
- notifications.service.ts
- technician-coverage.service.ts
- ServiceRequestsController
- cookies.ts
- Workflow deploy-bridge
- AuthContext
- demandes/[id]/page.tsx
- Workflow agent-publish
- technicians.service.ts
- technicien/actions.ts
- technician/context.ts
- apiFetch
- Doc : modèle de données
- next
- outbox.ts
- Workflow agent-autofix
- EquipmentDocumentsController
- API : dépendances
- .position
- Docker Compose local
- Doc : sécurité et RLS
- Doc : pages admin
- bienvenue/actions.ts
- getSessionContext
- AdminCatalogController
- ref_node_crypto
- Doc : carte et règles à valider
- equipment-list.tsx
- Admin : rôles
- brand.dto.ts
- API : technicians
- brands.service.ts
- API : geocoding
- react
- divers
- idempotency.ts
- libraries.service.ts
- technicien/signup-form.tsx
- Doc : vue-ensemble
- PrismaService
- .record
- travel-fee.ts
- technicien/signup-form.tsx
- notifications-list.tsx
- app/main.py
- CI : action
- CreateCategoryDto
- CI : agent-dev
- CI : agent-fix
- api/package.json
- api/tsconfig.json
- Doc : 0006-acces-base-moindre-privilege
- tests/test_main.py
- catalog.dto.ts
- ServiceRequestsService
- mfa.service.spec.ts
- QuoteDto
- assignment.dto.ts
- coverage.dto.ts
- service-requests.controller.ts
- F02 Comptes et authentification
- worker.module.ts
- QuoteDto
- CI : security-scan
- CI : test-gcp-auth
- ApiException
- Doc : api
- Doc : pages-communes
- Doc : pages-restaurateur
- establishment-actions.ts
- .list
- OrganizationAccess
- divers (7)
- files.service.ts
- runtime-url.ts
- .reactivate
- AssignmentsService
- assignments.service.ts
- Web : components.json
- divers (9)
- AuditLogQueryDto
- EquipmentFieldsDto
- .update
- F08 Bibliothèques, équipements, photos et documents
- Doc : pages-technicien
- equipment.dto.ts
- .openRound
- API : quotes (2)
- mfa.controller.ts
- .position
- Doc : carte
- Doc : espaces
- .update
- MailMessage
- Web : tsconfig.json
- Doc : pages-communes (2)
- CI : agent-dev (2)
- CI : agent-fix (2)
- .brandSuggestions
- history.dto.ts
- devDependencies
- Doc : direction-artistique
- request-actions.ts
- asDispatchSystem
- DocumentTypesService
- offers.ts
- PaginationQueryDto
- Doc : F04-organisations-etablissements
- Doc : pages-restaurateur (2)
- CLAUDE.md
- api/package.json (2)
- .revise
- restaurateur/actions.ts
- mail.module.ts
- equipements/nouveau/page.tsx
- CI : tache-ia
- app/main.py (2)
- agents/orchestrator.md
- technician.dto.ts
- api/package.json
- mission-actions.ts
- my-permissions.dto.ts
- RegisterDto
- getFreshAccessToken
- organization.dto.ts
- .claude/settings.json
- Doc : F11-competences-zones-disponibilites
- CI : agent-dev (3)
- CI : agent-review
- CI : ci
- notifications.service.ts
- web/package.json
- database-config.ts
- CI : agent-fix (3)
- CI : ci (2)
- equipment-detail-actions.ts
- migrate.mjs
- toast
- sw.js
- CI : agent-fix (4)
- CI : guard-main
- DispatchService
- Doc : F05-journal-audit
- CI : gen_agent_dev.py
- CI : agent-dev (4)
- kitchn-design/SKILL.md
- DatabaseHealthService
- EstablishmentsService
- tests/test_main.py (2)
- CI : deploy
- equipment.service.ts
- .accept
- Doc : 0004-authentification-sessions
- Doc : F12-notifications
- CI : agent-review (2)
- CI : ci (3)
- CI : deploy (2)
- CI : deploy (3)
- @nestjs/swagger
- sendgrid-mailer.ts
- health.controller.ts
- EquipmentDocumentsService
- Doc : 0010-notifications-sendgrid-redis
- CI : agent-dev (5)
- CI : agent-dev (6)
- CI : agent-fix (5)
- CI : agent-review (3)
- CI : ci (4)
- CI : ci (5)
- CI : deploy (4)
- agents/reviewer.md
- api/.oxlintrc.json
- file-type.ts
- telegram-bridge/README.md
- CI : agent-fix (6)
- CI : ci (6)
- CI : deploy (5)
- api/AGENTS.md
- HealthController
- Doc : chantiers-techniques
- T02 /technicien/dossier
- CI : agent-review (4)
- CI : agent-review (5)
- CI : ci (7)
- CI : deploy (6)
- CI : deploy (7)
- agents/developer.md
- api/nest-cli.json
- ConfirmPasswordResetDto
- CLAUDE.md (2)
- CI : agent-dev (7)
- CI : agent-fix (7)
- api/package.json (3)
- UploadEquipmentDocumentDto
- admin-quote-settings.controller.ts
- @nestjs/core
- worker.module.ts
- CI : agent-review (6)
- CI : deploy (8)
- DispatchProcessor
- CI : agent-review (7)
- CI : publish-agent-work.sh
- CI : verify-agent-work.sh
- .claude/CLAUDE.md
- Web : README.md
- Doc : README
- README.md
- RunnerHooks
- scripts
- P13 /notifications
- ChangePasswordDto
- ConfirmEmailVerificationDto
- RefreshDto
- prisma
- vitest

## God Nodes (most connected - your core abstractions)
1. `@nestjs/common` - 162 edges
2. `ApiException` - 137 edges
3. `AuthContext` - 131 edges
4. `apiFetch()` - 131 edges
5. `CurrentAuth` - 126 edges
6. `PrismaService` - 115 edges
7. `next` - 112 edges
8. `react` - 108 edges
9. `Button()` - 106 edges
10. `OrganizationAccess` - 94 edges

## Surprising Connections (you probably didn't know these)
- `Repository-wide secret pattern check (sk-ant-, ghp_, AIza, Telegram, private keys)` --semantically_similar_to--> `Weekly git history secret scan (security-scan)`  [INFERRED] [semantically similar]
  .claude/agents/reviewer.md → CLAUDE.md
- `kitchn-design skill (UI identity and rules)` --conceptually_related_to--> `Offline-first optimistic UI (ADR 0013)`  [INFERRED]
  .claude/skills/kitchn-design/SKILL.md → CLAUDE.md
- `Telegram to GitHub bridge (Cloud Run, dev)` --conceptually_related_to--> `GitHub Actions agent pipeline (agent-dev, agent-autofix, agent-review)`  [INFERRED]
  ops/telegram-bridge/README.md → CLAUDE.md
- `R03 /demandes/{id}` --references--> `allowed_actions`  [INFERRED]
  docs/web/pages-restaurateur.md → docs/web/espaces.md
- `R03 /demandes/{id}` --conceptually_related_to--> `Adresses fixées par notifications et e-mails`  [INFERRED]
  docs/web/pages-restaurateur.md → docs/web/espaces.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Orchestrator-developer-reviewer agent pipeline** — _claude_agents_orchestrator_orchestrator_agent, _claude_agents_developer_developer_agent, _claude_agents_reviewer_reviewer_agent, claude_agent_pipeline [EXTRACTED 1.00]
- **Contrôle d'accès aux espaces côté serveur Next.js** — docs_web_espaces_proxy_ts, docs_web_espaces_contexte_de_session, docs_web_espaces_organisation_active, docs_web_espaces_controle_a_l_entree, docs_web_espaces_afficher_un_bouton [EXTRACTED 1.00]
- **Flux demande → diffusion → affectation → arrivée → devis** — docs_fonctionnalites_f13_demandes_intervention_service_requests, docs_fonctionnalites_f14_diffusion_matching_vagues_dispatch, docs_fonctionnalites_f14_diffusion_matching_technician_offers, docs_fonctionnalites_f14_diffusion_matching_assignments, docs_fonctionnalites_f14_diffusion_matching_arrivee_sur_place, docs_fonctionnalites_f15_diagnostic_devis_rapport_diagnostic, docs_fonctionnalites_f15_diagnostic_devis_devis [EXTRACTED 1.00]
- **Isolation des organisations par RLS (pool, contexte, politiques, rôle)** — docs_architecture_decisions_0007_row_level_security_row_level_security, docs_architecture_decisions_0007_row_level_security_rlspool, docs_architecture_decisions_0007_row_level_security_request_context, docs_architecture_decisions_0007_row_level_security_security_definer_functions, docs_architecture_decisions_0006_acces_base_moindre_privilege_app_runtime_role [EXTRACTED 1.00]
- **Déclaration d'accès des routes et isolation** — docs_fonctionnalites_f03_roles_permissions_require_permission, docs_fonctionnalites_f03_roles_permissions_authenticated_only, docs_fonctionnalites_f03_roles_permissions_public_decorator, docs_fonctionnalites_f04_organisations_etablissements_require_organization_permission, docs_fonctionnalites_f04_organisations_etablissements_organization_access_guard, docs_fonctionnalites_f04_organisations_etablissements_row_level_security, docs_fonctionnalites_f02_comptes_authentification_garde_globale_auth [INFERRED 0.85]
- **Cycle d'une demande : envoi, proposition, mission, devis** — docs_web_pages_restaurateur_r02_demandes_nouvelle, docs_web_pages_restaurateur_r03_demandes_id, docs_web_pages_technicien_t11_technicien_propositions_id, docs_web_pages_technicien_t13_technicien_affectations_id [INFERRED 0.85]
- **Database isolation and least privilege** — claude_row_level_security, claude_app_runtime_least_privilege, claude_iam_passwordless_db_access, apps_api_agents_rlspool, apps_api_agents_e2e_runtime_role [INFERRED 0.85]
- **Inscription technicien, dossier et instruction** — docs_web_pages_communes_p03_inscription_technicien, docs_web_pages_technicien_t01_technicien_inscription, docs_web_pages_technicien_t02_technicien_dossier, docs_web_pages_admin_a21_admin_techniciens_id [INFERRED 0.85]
- **File de mutations rejouable hors ligne sans doublon** — docs_architecture_decisions_0013_interface_hors_ligne_optimiste_tanstack_query, docs_architecture_decisions_0013_interface_hors_ligne_optimiste_indexeddb_persistence, docs_architecture_api_idempotency_key, docs_architecture_api_version_field, docs_architecture_decisions_0013_interface_hors_ligne_optimiste_server_wins_conflicts [INFERRED 0.85]
- **Paramètres administrables versionnés et audités** — docs_fonctionnalites_f13_demandes_intervention_travel_fee_settings, docs_fonctionnalites_f14_diffusion_matching_dispatch_settings, docs_fonctionnalites_f15_diagnostic_devis_quote_settings, docs_fonctionnalites_f05_journal_audit_audit_service_record [INFERRED 0.85]
- **Contextes système nommés pour les traitements du worker** — docs_architecture_decisions_0011_contexte_systeme_diffusion_dispatch_system_context, docs_architecture_decisions_0012_contexte_systeme_devis_quotes_system_context, docs_architecture_decisions_0011_contexte_systeme_diffusion_current_system_function, docs_architecture_decisions_0010_notifications_sendgrid_redis_my_api_worker, docs_architecture_decisions_0011_contexte_systeme_diffusion_one_context_per_process [INFERRED 0.85]

## Communities (229 total, 34 thin omitted)

### Community 0 - "prisma.service.ts"
Cohesion: 0.05
Nodes (69): ADR-0007, UNIQUE_VIOLATION, IdempotencyClaim, IdempotentRequest, ADR-0006, DEFAULT_LIMIT, MAX_LIMIT, Page (+61 more)

### Community 1 - "coverage-actions.ts"
Cohesion: 0.10
Nodes (42): DocumentTypesPage(), metadata, TypesView(), dateFormat, dateTimeFormat, day(), DossierPage(), DossierView() (+34 more)

### Community 2 - "OrganizationsService"
Cohesion: 0.08
Nodes (11): AdminOrganizationsService, setup(), AdminOrganizationDetailDto, AdminOrganizationDto, InvitationDto, INVITATION_NOT_FOUND(), InvitationsService, toDto() (+3 more)

### Community 3 - "Modules NestJS racine"
Cohesion: 0.06
Nodes (33): AdminModule, AuditModule, ACCESS_TOKEN_TTL_SECONDS, authRateLimit(), resolveJwtSecret(), resolveMfaEncryptionKey(), SESSION_ABSOLUTE_TTL_MS, SESSION_IDLE_TTL_MS (+25 more)

### Community 4 - "PrismaService"
Cohesion: 0.03
Nodes (45): Tx, ApiException, AdminUsersService, setup(), AdminUserDetailDto, AdminUserDto, AdminUserOrganizationDto, PaginatedAdminUsersDto (+37 more)

### Community 5 - "RequestForm"
Cohesion: 0.22
Nodes (16): ChoiceRow(), RequestForm(), addSymptom(), cancelSend(), changeEstablishment(), clear(), clearGraceTimers(), confirmSend() (+8 more)

### Community 6 - "app.setup.ts"
Cohesion: 0.02
Nodes (97): pg@^8.23.1, AppModule, configureApp(), Account, register(), register(), Account, register() (+89 more)

### Community 7 - "service-requests.controller.ts"
Cohesion: 0.12
Nodes (8): AuthenticatedOnly(), OnlineStatusDto, TechnicianCoverageDto, TimeOffDto, MeTechnicianCoverageController, TechnicianCoverageService, toTimeOffDto(), unprocessable()

### Community 8 - ".list"
Cohesion: 0.16
Nodes (7): CreateEstablishmentDto, EstablishmentMembersDto, EstablishmentOptionalFieldsDto, ListEstablishmentsQueryDto, PaginatedEstablishmentsDto, SetEstablishmentMembersDto, UpdateEstablishmentDto

### Community 9 - "equipements/[id]/page.tsx"
Cohesion: 0.05
Nodes (62): dateTimeFormat, EquipmentList(), toggleArchive(), undo(), EquipmentRow(), matches(), normalize(), ADR-0013 (+54 more)

### Community 10 - "notifications.service.ts"
Cohesion: 0.09
Nodes (21): IS_PUBLIC_KEY, asQuotesSystem(), currentRlsSystem(), currentRlsUserId(), REQUEST_ID_HEADER, RequestContext, requestContext, RequestContextMiddleware (+13 more)

### Community 11 - "technician-coverage.service.ts"
Cohesion: 0.12
Nodes (25): BackLink(), EstablishmentForm(), field(), Group(), EstablishmentPage(), EstablishmentView(), metadata, Form() (+17 more)

### Community 12 - "ServiceRequestsController"
Cohesion: 0.18
Nodes (3): RequireOrganizationPermission(), ServiceRequestDto, ServiceRequestsController

### Community 13 - "cookies.ts"
Cohesion: 0.05
Nodes (84): GET(), ADR-0013, timeFormat, metadata, Mission(), MissionPage(), MissionSkeleton(), QuoteSummary() (+76 more)

### Community 14 - "Workflow deploy-bridge"
Cohesion: 0.05
Nodes (47): concurrency, cancel-in-progress, group, env, environment, if, name, needs (+39 more)

### Community 15 - "AuthContext"
Cohesion: 0.06
Nodes (21): AuthContext, AuthenticatedRequest, CurrentAuth, AUTHENTICATED_ONLY_KEY, OrganizationPermissionRequirement, REQUIRED_ORGANIZATION_PERMISSION_KEY, REQUIRED_PERMISSION_KEY, ASSIGNMENT_READ (+13 more)

### Community 16 - "demandes/[id]/page.tsx"
Cohesion: 0.15
Nodes (27): Countdown(), remaining(), at(), DiagnosisBlock(), metadata, progress(), QuoteBlock(), money() (+19 more)

### Community 17 - "Workflow agent-publish"
Cohesion: 0.04
Nodes (45): GH_TOKEN, PR_URL, PUSH_TOKEN, REPO, RESULT_FILE, RUN_URL, USING_APP, run_id (+37 more)

### Community 18 - "technicians.service.ts"
Cohesion: 0.05
Nodes (44): formatDate(), DocumentAlertsService, formatDate(), message(), TECHNICIAN_DOCUMENTS_PATH, Compliance, ComplianceStatus, computeCompliance() (+36 more)

### Community 19 - "technicien/actions.ts"
Cohesion: 0.04
Nodes (80): CustomerSignupForm(), goNext(), handleSubmit(), validateStep(), emptyValues, Errors, fieldsOfStep(), initialState (+72 more)

### Community 20 - "technician/context.ts"
Cohesion: 0.15
Nodes (26): metadata, Missions(), MissionsPage(), MissionsSkeleton(), metadata, Skills(), SkillsPage(), Availability() (+18 more)

### Community 21 - "apiFetch"
Cohesion: 0.06
Nodes (58): start(), addPhoto(), submit(), send(), startMfaSetup(), QrPath, qrPath(), ACTION_PATH (+50 more)

### Community 22 - "Doc : modèle de données"
Cohesion: 0.07
Nodes (42): Table files, Table notifications (dedupe_key), Table assignment_positions, Table assignments, Table diagnostic_reports, Table dispatch_rounds, Table dispatch_settings, Modèle de données (+34 more)

### Community 23 - "next"
Cohesion: 0.04
Nodes (85): CommonLayout(), CommonShell(), ShellFallback(), RootError(), display, metadata, text, metadata (+77 more)

### Community 24 - "outbox.ts"
Cohesion: 0.05
Nodes (59): CatalogOption, FormProps, money, SYMPTOMS, ADR-0013, undoKeep(), URGENCIES, ADR-0013 (+51 more)

### Community 25 - "Workflow agent-autofix"
Cohesion: 0.05
Nodes (41): env, if, runs-on, steps, timeout-minutes, concurrency, cancel-in-progress, group (+33 more)

### Community 27 - "API : dépendances"
Cohesion: 0.10
Nodes (21): devDependencies, @nestjs/cli@^12.0.0, @nestjs/schematics@^12.0.0, @nestjs/testing@^12.0.1, oxlint-tsgolint@^7.0.2001, prettier@^3.4.2, supertest@^7.0.0, @types/express@^5.0.0 (+13 more)

### Community 28 - ".position"
Cohesion: 0.23
Nodes (6): AssignmentsService, conflict(), NOT_ASSIGNED_TECHNICIAN(), equipmentOf(), AssignmentDto, AssignedRequestRow

### Community 29 - "Docker Compose local"
Cohesion: 0.05
Nodes (39): build, depends_on, environment, ports, condition, environment, healthcheck, image (+31 more)

### Community 30 - "Doc : sécurité et RLS"
Cohesion: 0.07
Nodes (38): 404 pour ressource hors périmètre, Répliques en lecture asynchrones, ADR 0007 Row-Level Security, OrganizationAccessGuard, Contexte de requête AsyncLocalStorage, RlsPool (pose app.user_id par connexion), Row-Level Security des organisations, Fonctions SECURITY DEFINER (user_organization_ids…) (+30 more)

### Community 31 - "Doc : pages admin"
Cohesion: 0.05
Nodes (37): GET /v1/me/permissions, A01 /admin/securite, A02 /admin/verification, A03 /admin, A10 /admin/utilisateurs, A11 /admin/utilisateurs/{id}, A12 /admin/organisations, A13 /admin/organisations/{id} (+29 more)

### Community 32 - "bienvenue/actions.ts"
Cohesion: 0.09
Nodes (32): acceptLegalDocuments(), declineInvitation(), failure(), joinInvitation(), MESSAGES, nextAfterWelcome(), post(), refusal() (+24 more)

### Community 33 - "getSessionContext"
Cohesion: 0.09
Nodes (36): error(), GET(), NO_STORE, ADR-0013, DraftPrefill, EquipmentOption, NewRequestForm(), CatalogType (+28 more)

### Community 34 - "AdminCatalogController"
Cohesion: 0.18
Nodes (4): AdminCatalogController, toCategoryDto(), CategoryDto, EquipmentTypeDto

### Community 35 - "ref_node_crypto"
Cohesion: 0.06
Nodes (51): ConsoleLayout(), MfaGate(), AdminHomePage(), HomeView(), metadata, SECTIONS, submittedDossiers(), AdminLayout() (+43 more)

### Community 36 - "Doc : carte et règles à valider"
Cohesion: 0.11
Nodes (23): F16 Intervention, compte rendu et clôture, F17 Paiement initial et suivi financier, F24 Administration opérationnelle et litiges, F25 Gestion financière avancée, F13 Demande d'intervention et tarification du déplacement, Frais de déplacement (base x zone x urgence), Barème versionné travel_fee_settings, Urgence URGENT / NORMAL / SCHEDULED (+15 more)

### Community 37 - "equipment-list.tsx"
Cohesion: 0.11
Nodes (32): attributeLabels(), attributeValue(), dateFormat, EquipmentPage(), EquipmentSkeleton(), EquipmentView(), Facts(), first() (+24 more)

### Community 38 - "Admin : rôles"
Cohesion: 0.10
Nodes (7): AdminRolesController, AssignRoleDto, PermissionDto, RoleDto, SetRolePermissionsDto, UserRolesDto, RoleWithPermissions

### Community 39 - "brand.dto.ts"
Cohesion: 0.16
Nodes (12): QuoteStatusValue, conflict(), customerViewer(), deadlineNotices(), euros(), invalid(), isUniqueViolation(), NOT_ALLOWED() (+4 more)

### Community 40 - "API : technicians"
Cohesion: 0.16
Nodes (10): RequirePermission(), AdminTechniciansController, UUID, AdminTechniciansService, DOCUMENT_NOT_FOUND(), documentActions(), AdminTechnicianProfileDto, DecisionReasonDto (+2 more)

### Community 41 - "brands.service.ts"
Cohesion: 0.16
Nodes (11): UUID, AdminBrandDto, AdminBrandQueryDto, BrandDto, BrandQueryDto, BrandTypeRefDto, CreateBrandDto, PaginatedAdminBrandsDto (+3 more)

### Community 42 - "API : geocoding"
Cohesion: 0.07
Nodes (32): Geocoder, GeocodingUnavailableError, GeoPoint, PostalAddress, ADR-0009, GeocoderChoice, resolveGeocoder(), ADR-0009 (+24 more)

### Community 43 - "react"
Cohesion: 0.05
Nodes (94): DocumentTypeRowEditor(), EMPTY, Fields(), NewDocumentType(), DecisionPanel(), DESTRUCTIVE, ORDER, PRIMARY (+86 more)

### Community 44 - "divers"
Cohesion: 0.19
Nodes (3): Public(), AuthController, clientInfo()

### Community 45 - "idempotency.ts"
Cohesion: 0.08
Nodes (19): ApiError, DEFAULT_ERRORS, HttpExceptionFilter, INTERNAL_ERROR, isApiError(), canonical(), FingerprintFile, FingerprintInput (+11 more)

### Community 46 - "libraries.service.ts"
Cohesion: 0.12
Nodes (7): LibraryDto, LibraryNameDto, LibrariesController, isUniqueViolation(), LibrariesService, NAME_TAKEN(), toDto()

### Community 47 - "technicien/signup-form.tsx"
Cohesion: 0.09
Nodes (33): ACCOUNT_MESSAGES, accountValidators, optionalMax(), required(), SignedInAccount, failure(), GENERIC, isDocumentType() (+25 more)

### Community 48 - "Doc : vue-ensemble"
Cohesion: 0.07
Nodes (29): ADR 0003 Stack de production marketplace CHR, Monorepo npm workspaces, NestJS (monolithe modulaire), Next.js 16 BFF, PostgreSQL 16 + PostGIS, Prisma 7 (adapter-pg), Socket.IO (adaptateur Redis), Stripe Connect (à étudier) (+21 more)

### Community 49 - "PrismaService"
Cohesion: 0.03
Nodes (41): createPrismaClient(), PrismaService, RlsPool, DATABASE_UNAVAILABLE, ADR-0006, ON_THE_WAY_STATUSES, ADR-0011, DispatchRequest (+33 more)

### Community 50 - ".record"
Cohesion: 0.09
Nodes (16): toJson(), redact(), REDACTED, BRAND_NAME_TAKEN(), BRAND_NOT_FOUND(), BrandsService, isUniqueViolation(), toAdminBrandDto() (+8 more)

### Community 51 - "travel-fee.ts"
Cohesion: 0.12
Nodes (15): coefficient(), TravelFeeEstimateQueryDto, TravelFeeQuoteDto, TravelFeeSettingsDto, UpdateTravelFeeSettingsDto, URGENCIES, computeTravelFee(), settings (+7 more)

### Community 52 - "technicien/signup-form.tsx"
Cohesion: 0.13
Nodes (22): SignupSteps(), DocumentsStep(), initialSubmit, RemoveDocument(), SubmitDossier(), UploadRow(), documentState(), Dossier() (+14 more)

### Community 53 - "notifications-list.tsx"
Cohesion: 0.10
Nodes (36): CustomerWelcome(), CustomerWelcomePage(), FormSkeleton(), metadata, FormSkeleton(), metadata, TechnicianWelcome(), TechnicianWelcomePage() (+28 more)

### Community 54 - "app/main.py"
Cohesion: 0.12
Nodes (16): build_issue(), comment_issue(), confirm_shutdown(), create_issue(), gcp(), github(), handle_callback(), handle_message() (+8 more)

### Community 55 - "CI : action"
Cohesion: 0.07
Nodes (29): default, description, required, default, description, required, default, description (+21 more)

### Community 56 - "CreateCategoryDto"
Cohesion: 0.23
Nodes (10): AdminEquipmentTypeQueryDto, AllowedValuesFields, CreateAttributeDefinitionDto, CreateCategoryDto, CreateEquipmentTypeDto, EquipmentTypeQueryDto, TypeAttributeInputDto, UpdateAttributeDefinitionDto (+2 more)

### Community 57 - "CI : agent-dev"
Cohesion: 0.07
Nodes (28): APP_TOKEN, DEV1, DEV2, DEV3, DOC, DOC_SUMMARY, GH_TOKEN, HAS_APP (+20 more)

### Community 58 - "CI : agent-fix"
Cohesion: 0.07
Nodes (28): APP_TOKEN, BRANCH_NAME, DEV1, DEV2, DEV3, DOC, GH_TOKEN, HAS_APP (+20 more)

### Community 59 - "api/package.json"
Cohesion: 0.08
Nodes (24): dependencies, argon2@^0.45.2, bullmq@6.7.7, class-transformer@^0.5.1, class-validator@^0.15.1, google-auth-library@^11.3.4, ioredis@5.11.1, @nestjs/common@^12.0.1 (+16 more)

### Community 60 - "api/tsconfig.json"
Cohesion: 0.07
Nodes (25): compilerOptions, rootDir, exclude, extends, include, compilerOptions, allowSyntheticDefaultImports, declaration (+17 more)

### Community 61 - "Doc : 0006-acces-base-moindre-privilege"
Cohesion: 0.10
Nodes (23): Cloud Run (my-api, my-web-app), ADR 0001 Architecture générale, Deux projets Google Cloud dev et prod + Terraform, Workload Identity Federation (sans clé), Schéma PostgreSQL app, ADR 0002 Migrations Prisma Migrate et Cloud Run Job, Vérification prisma migrate diff en e2e, Cloud Run Job my-api-migrate (+15 more)

### Community 62 - "tests/test_main.py"
Cohesion: 0.20
Nodes (21): message(), post(), press(), sent_texts(), test_launch_button_from_stranger_is_ignored(), test_launch_button_sets_label(), test_message_creates_issue_without_label(), test_partial_failure_is_reported() (+13 more)

### Community 63 - "catalog.dto.ts"
Cohesion: 0.15
Nodes (8): AttributeDefinitionDto, CategoryRefDto, PaginatedEquipmentTypesDto, SetTypeAttributesDto, THERMAL_CLASSES, TypeAttributeDto, VALUE_TYPES, ValueTypeValue

### Community 64 - "ServiceRequestsService"
Cohesion: 0.12
Nodes (13): DetailRow, equipmentDisplayName(), toSummaryDto(), checkSchedule(), conflict(), formatEuros(), invalid(), isUniqueViolation() (+5 more)

### Community 65 - "mfa.service.spec.ts"
Cohesion: 0.11
Nodes (21): MfaCipher, auth, SECRET, setup(), base32Decode(), base32Encode(), generateRecoveryPhrase(), generateTotpSecret() (+13 more)

### Community 67 - "assignment.dto.ts"
Cohesion: 0.11
Nodes (10): ArrivalDto, AssignedPlaceDto, AssignedRequestDto, AssignmentListDto, PositionDto, OFFER_STATUSES, OfferPlaceDto, OfferQueryDto (+2 more)

### Community 68 - "coverage.dto.ts"
Cohesion: 0.10
Nodes (16): AvailabilityDto, CoverageReadinessDto, CreateTimeOffDto, GeoPointDto, MAX_RADIUS_KM, MIN_RADIUS_KM, ReplaceSkillsDto, ServiceAreaDto (+8 more)

### Community 69 - "service-requests.controller.ts"
Cohesion: 0.08
Nodes (29): AssignmentSummaryDto, CancelServiceRequestDto, CreateServiceRequestDto, DispatchProgressDto, PaginatedServiceRequestsDto, PriceIncreaseDto, REQUEST_STATUSES, RequestDownloadLinkDto (+21 more)

### Community 70 - "F02 Comptes et authentification"
Cohesion: 0.09
Nodes (21): F00 Socle technique, GET /health (contrat CI et déploiement), GET /version, F01 Socle NestJS de l'API, Job Cloud Run my-api-migrate, Contrat OpenAPI /docs (hors production), Rôle PostgreSQL app_runtime (sans droit de structure), GET /dbup (+13 more)

### Community 71 - "worker.module.ts"
Cohesion: 0.14
Nodes (17): DISPATCH_QUEUE, MAIL_QUEUE, MAINTENANCE_QUEUE, QUOTES_QUEUE, resolveRedisOptions(), ADR-0010, DISPATCH_SWEEP_EVERY_MS, DISPATCH_SWEEP_JOB (+9 more)

### Community 72 - "QuoteDto"
Cohesion: 0.06
Nodes (60): dateFormat, dateTimeFormat, listHref(), RequestRow(), RequestsList(), ADR-0013, metadata, Page() (+52 more)

### Community 73 - "CI : security-scan"
Cohesion: 0.08
Nodes (24): runs-on, steps, timeout-minutes, jobs, gitleaks-history, name, on, schedule (+16 more)

### Community 74 - "CI : test-gcp-auth"
Cohesion: 0.08
Nodes (24): default, description, options, required, type, environment, jobs, whoami (+16 more)

### Community 75 - "ApiException"
Cohesion: 0.05
Nodes (19): ScopeSource, AssignmentScopeResolver, OfferScopeResolver, EquipmentScopeResolvers, access, today, OrganizationAccessGuard, ACTIVE_DELEGATIONS (+11 more)

### Community 76 - "Doc : api"
Cohesion: 0.09
Nodes (20): allowed_actions calculé par l'API, Authentification Bearer access token, Route /dbup, Conventions de l'API, Format d'erreur unique {detail, code}, Route /health, Contrat OpenAPI (@nestjs/swagger), Pagination limit/offset {items,total} (+12 more)

### Community 77 - "Doc : pages-communes"
Cohesion: 0.10
Nodes (22): A22 /admin/justificatifs, POST /v1/admin/technician-document-types, GET /v1/legal-documents/current, GET /v1/technician-document-types, P03 /inscription (choix du profil), /inscription/restaurateur, /inscription/technicien, P10 /bienvenue (+14 more)

### Community 78 - "Doc : pages-restaurateur"
Cohesion: 0.10
Nodes (24): POST /v1/invitations/{id}/accept, Ajout express d'équipement, Espace restaurateur, GET /v1/equipment/{id}, GET /v1/organizations/{org}/equipment, GET /v1/organizations/{org}/establishments, GET /v1/organizations/{org}/quotes?awaiting_decision=true (API à prévoir), Navigation de l'espace restaurateur (+16 more)

### Community 79 - "establishment-actions.ts"
Cohesion: 0.13
Nodes (25): suggestions(), typeId(), publicTree(), publicTypes(), submit(), getActiveCustomerOrganizationId(), archiveEstablishment(), body() (+17 more)

### Community 81 - "OrganizationAccess"
Cohesion: 0.13
Nodes (5): Idempotent(), toPage(), OrganizationsController, CurrentOrganizationAccess, QUOTE_APPROVE

### Community 82 - "divers (7)"
Cohesion: 0.09
Nodes (3): AcceptLegalDocumentsDto, LegalDocumentDto, LegalController

### Community 83 - "files.service.ts"
Cohesion: 0.15
Nodes (11): @google-cloud/storage@^8.4.0, contentDisposition(), FileStorage, SIGNED_URL_TTL_MS, SignedUrl, ADR-0008, GcsFileStorage, ADR-0008 (+3 more)

### Community 85 - ".reactivate"
Cohesion: 0.08
Nodes (5): AdminOrganizationsController, AdminUsersController, PaginatedAdminOrganizationsDto, AdminUserQueryDto, SuspensionReasonDto

### Community 86 - "AssignmentsService"
Cohesion: 0.11
Nodes (16): CreateEquipmentDto, EquipmentDto, EquipmentController, allowedActions(), dataOf(), EQUIPMENT_INCLUDE, EquipmentRow, stateOf() (+8 more)

### Community 87 - "assignments.service.ts"
Cohesion: 0.20
Nodes (10): ArrivalRule, ArrivalState, arrivalState(), ArrivalStep, Coordinates, distanceMeters(), nextArrivalStep(), rule (+2 more)

### Community 88 - "Web : components.json"
Cohesion: 0.09
Nodes (21): aliases, components, hooks, lib, ui, utils, iconLibrary, menuAccent (+13 more)

### Community 89 - "divers (9)"
Cohesion: 0.13
Nodes (4): AdminDispatchController, toDto(), DispatchSettingsDto, UpdateDispatchSettingsDto

### Community 90 - "AuditLogQueryDto"
Cohesion: 0.10
Nodes (4): AuditController, AuditLogDto, AuditLogQueryDto, PaginatedAuditLogsDto

### Community 91 - "EquipmentFieldsDto"
Cohesion: 0.09
Nodes (15): ChooseSlotDto, CreateDiagnosisDto, CreateQuoteDto, LINE_KINDS, MAX_QUOTE_LINES, MAX_QUOTE_SLOTS, QUOTE_STATUSES, QuoteHistoryEntryDto (+7 more)

### Community 93 - "F08 Bibliothèques, équipements, photos et documents"
Cohesion: 0.12
Nodes (17): Caractéristiques dynamiques, CatalogService.attributeSpecs(), Catalogue Chaud / Froid, Classe thermique HOT / COLD, Types d'équipements, F07 Catalogue Chaud / Froid, validateAttributeValues(), Délégation equipment.manage (+9 more)

### Community 94 - "Doc : pages-technicien"
Cohesion: 0.11
Nodes (20): assignment_id à renvoyer par l'API (à prévoir), Carte : fournisseur à décider (ADR), Espace technicien, GET /v1/me/assignments, GET /v1/me/offers, GET /v1/me/technician-profile/coverage, Interrupteur « En ligne / Hors ligne », POST /v1/me/technician-profile/time-off (+12 more)

### Community 95 - "equipment.dto.ts"
Cohesion: 0.09
Nodes (14): CreateEquipmentBatchDto, EquipmentBatchItemDto, EquipmentFieldsDto, EquipmentQueryDto, EquipmentTypeRefDto, ISSUE_FREQUENCIES, MoveEquipmentDto, PaginatedEquipmentDto (+6 more)

### Community 96 - ".openRound"
Cohesion: 0.18
Nodes (9): nextZone(), shouldNotify(), shouldProposeIncrease(), now, settings, waveEnd(), ZONE_ORDER, zoneForDistance() (+1 more)

### Community 97 - "API : quotes (2)"
Cohesion: 0.18
Nodes (13): customerActions(), DeadlineState, DeadlineStep, deadlineSteps(), hundredths(), LineInput, lineTotal(), MAX_SLOT_DAYS_AHEAD (+5 more)

### Community 98 - "mfa.controller.ts"
Cohesion: 0.14
Nodes (6): MfaCodeDto, MfaRecoverDto, MfaSetupDto, MfaStatusDto, MfaVerifyResultDto, MfaController

### Community 100 - "Doc : carte"
Cohesion: 0.18
Nodes (15): Modèle de fiche de fonctionnalité, Carte des fonctionnalités, F18 Interventions planifiées, F19 Partage des bibliothèques, F20 Gestion avancée des équipements, F21 Planning technicien, F22 Messagerie liée à une demande, F23 Avis et qualité de service (+7 more)

### Community 101 - "Doc : espaces"
Cohesion: 0.13
Nodes (16): ADR 0004 authentification et sessions, allowed_actions, Contexte de session, Contrôle à l'entrée de chaque espace (layout.tsx), Espaces du front, GET /v1/me, GET /v1/me/organizations, Organisation active (cookie kitchn_org) (+8 more)

### Community 103 - "MailMessage"
Cohesion: 0.14
Nodes (11): DisabledMailer, ADR-0010, job, BullMqMailQueue, InlineMailQueue, MAIL_ATTEMPTS, ADR-0010, Mailer (+3 more)

### Community 104 - "Web : tsconfig.json"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 105 - "Doc : pages-communes (2)"
Cohesion: 0.12
Nodes (18): Bandeau « Adresse e-mail non vérifiée », Adresse de retour suite (safe-redirect), Bandeau « Adresse e-mail non vérifiée », Cookies kitchn_access / kitchn_refresh, Pages publiques et communes, GET /v1/auth/sessions, P01 / accueil, P02 /connexion (+10 more)

### Community 106 - "CI : agent-dev (2)"
Cohesion: 0.11
Nodes (19): with, allowed_bots, app-id, bot-token, buttons, cache, cache-dependency-path, chat-id (+11 more)

### Community 107 - "CI : agent-fix (2)"
Cohesion: 0.11
Nodes (19): with, allowed_bots, app-id, bot-token, buttons, cache, cache-dependency-path, chat-id (+11 more)

### Community 109 - "history.dto.ts"
Cohesion: 0.05
Nodes (33): DatePrecision, invalid(), parseDate(), truncateDate(), DATE_PRECISIONS, DatePrecisionValue, ThermalClassValue, YesNoUnknownValue (+25 more)

### Community 110 - "devDependencies"
Cohesion: 0.10
Nodes (20): eslintConfig, devDependencies, eslint@^9, eslint-config-next@16.4.6, tailwindcss@4.3.3, @tailwindcss/turbopack@4.3.3, @types/node@^20, @types/qrcode@1.5.6 (+12 more)

### Community 111 - "Doc : direction-artistique"
Cohesion: 0.14
Nodes (7): Annexe : Human Art Direction, Anti-AI Design Ruleset, Direction artistique : règles de design, Skill kitchn-design, GET /v1/organizations/{org}/service-requests, R01 /demandes, Front web : plan du site, Skill kitchn-design

### Community 112 - "request-actions.ts"
Cohesion: 0.23
Nodes (16): QuoteDecision(), money(), acceptPriceIncrease(), acceptQuote(), cancelRequest(), chooseQuoteSlot(), declinePriceIncrease(), post() (+8 more)

### Community 113 - "asDispatchSystem"
Cohesion: 0.15
Nodes (5): OfferDto, OffersController, OffersService, toOfferDto(), UNAVAILABLE()

### Community 114 - "DocumentTypesService"
Cohesion: 0.31
Nodes (3): AttributeDefinitionsService, checkShape(), toAttributeDefinitionDto()

### Community 116 - "PaginationQueryDto"
Cohesion: 0.10
Nodes (10): PaginationQueryDto, AdminOrganizationQueryDto, ORGANIZATION_STATUSES, ChangeMemberRoleDto, InviteMemberDto, MemberDto, MemberPermissionsDto, PaginatedMembersDto (+2 more)

### Community 117 - "Doc : F04-organisations-etablissements"
Cohesion: 0.17
Nodes (12): F04 Organisations, établissements et membres, Invitations d'organisation, OrganizationAccessGuard, Organisation (cliente ou technicienne), @RequireOrganizationPermission, F10 Inscription et validation des techniciens, TechniciansService.findOperatingProfile(), Contrôle SIRET (clé de Luhn) (+4 more)

### Community 118 - "Doc : pages-restaurateur (2)"
Cohesion: 0.14
Nodes (16): GET /v1/service-requests/{id}, POST /v1/quotes/{id}/accept, POST /v1/quotes/{id}/refuse, POST /v1/quotes/{id}/reopen, POST /v1/quotes/{id}/schedule, POST /v1/service-requests/{id}/cancel, POST /v1/service-requests/{id}/price-increase/accept, R03 /demandes/{id} (+8 more)

### Community 119 - "CLAUDE.md"
Cohesion: 0.15
Nodes (10): scripts/migrate.mjs used by my-api-migrate Cloud Run Job, RlsPool sets request user per connection, PostgreSQL schema app (not public), Branching: ai/<issue>-<desc> from dev, PR to dev only, CHR equipment maintenance marketplace, Lint/test/test:e2e/build commands mirrored by CI, CLAUDE.md project rules for agents, Input/output DTOs with class-validator and global ValidationPipe (+2 more)

### Community 120 - "api/package.json (2)"
Cohesion: 0.12
Nodes (16): scripts, build, db:migrate, db:migration, format, lint, prisma:validate, start (+8 more)

### Community 121 - ".revise"
Cohesion: 0.17
Nodes (4): DiagnosisDto, DIAGNOSIS_NOT_FOUND(), toDiagnosisDto(), TechnicianQuotesController

### Community 122 - "restaurateur/actions.ts"
Cohesion: 0.18
Nodes (14): failure(), GENERIC, mapValidationErrors(), optional(), postJson(), readValues(), signupCustomer(), SignupState (+6 more)

### Community 123 - "mail.module.ts"
Cohesion: 0.23
Nodes (6): MailConfig, resolveMailConfig(), ADR-0010, ADR-0010, bootstrap(), ADR-0010

### Community 124 - "equipements/nouveau/page.tsx"
Cohesion: 0.18
Nodes (15): CatalogType, Establishment, first(), Form(), FormSkeleton(), metadata, NewEquipmentPage(), Equipment() (+7 more)

### Community 125 - "CI : tache-ia"
Cohesion: 0.12
Nodes (15): description, label, options, placeholder, value, body, attributes, id (+7 more)

### Community 126 - "app/main.py (2)"
Cohesion: 0.26
Nodes (14): power_configured(), public_services(), run_service_url(), set_database(), set_ingress(), change(), set_min_instances(), setting() (+6 more)

### Community 127 - "agents/orchestrator.md"
Cohesion: 0.17
Nodes (14): Orchestrator agent (project lead, 40 turns), PR body template (Résumé, Impact, Tests, Migration, Documentation, Points d'attention), Secret flagged by reviewer stops everything, Local mode vs GitHub Actions planner-only mode, ADR list 0001-0012, Documentation index, Feature sheets F00-F15, Web front docs (espaces, pages, direction artistique) (+6 more)

### Community 128 - "technician.dto.ts"
Cohesion: 0.15
Nodes (18): AdminTechnicianQueryDto, AdminTechnicianSummaryDto, ComplianceDto, CreateDocumentTypeDto, DocumentTypesQueryDto, DownloadLinkDto, MissingRequirementDto, OptionalDecisionReasonDto (+10 more)

### Community 129 - "api/package.json"
Cohesion: 0.12
Nodes (15): author, description, oxlint@^1.58.0, source-map-support@^0.5.21, @types/node@^24.0.0, vite@^8.0.0, @types/node, license (+7 more)

### Community 131 - "my-permissions.dto.ts"
Cohesion: 0.70
Nodes (3): MyPermissionsDto, OrganizationPermissionScopeDto, PermissionScopeDto

### Community 133 - "getFreshAccessToken"
Cohesion: 0.08
Nodes (52): GET(), GET(), GET(), GET(), GET(), GET(), ADR-0013, GET() (+44 more)

### Community 134 - "organization.dto.ts"
Cohesion: 0.25
Nodes (6): CreateOrganizationDto, MyOrganizationDto, OrganizationDto, OrganizationFieldsDto, PaginatedMyOrganizationsDto, UpdateOrganizationDto

### Community 135 - ".claude/settings.json"
Cohesion: 0.13
Nodes (14): env, CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS, CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS, CLAUDE_CODE_MAX_OUTPUT_TOKENS, CLAUDE_CODE_MAX_TURNS, MAX_THINKING_TOKENS, hooks, PreToolUse (+6 more)

### Community 136 - "Doc : F11-competences-zones-disponibilites"
Cohesion: 0.16
Nodes (14): Établissement, Bibliothèque, Disponibilité et horaires habituels, F11 Compétences, zones et disponibilités, app.find_technician_candidates / findCandidates, Géocodage Google Maps (ADR 0009), PostGIS, readiness.receives_requests (+6 more)

### Community 137 - "CI : agent-dev (3)"
Cohesion: 0.13
Nodes (15): COMMENT_ON, DATABASE_URL, DEV_BUDGET, DEV_MODEL, DOC_BUDGET, DOC_MODEL, ISSUE_NUMBER, PLAN_BUDGET (+7 more)

### Community 138 - "CI : agent-review"
Cohesion: 0.13
Nodes (15): with, allowed_bots, bot-token, buttons, cache, cache-dependency-path, chat-id, claude_args (+7 more)

### Community 139 - "CI : ci"
Cohesion: 0.13
Nodes (14): concurrency, cancel-in-progress, group, jobs, security, name, on, pull_request (+6 more)

### Community 140 - "notifications.service.ts"
Cohesion: 0.31
Nodes (7): emailVerificationEmail(), escapeHtml(), greeting(), Layout, notificationEmail(), passwordResetEmail(), render()

### Community 141 - "web/package.json"
Cohesion: 0.11
Nodes (24): dependencies, class-variance-authority@^0.7.1, cn@^0.5.2, lucide-react@^1.79.0, next@16.4.6, qrcode@1.5.4, react@19.3.0, react-aria-components@^1.22.1 (+16 more)

### Community 142 - "database-config.ts"
Cohesion: 0.18
Nodes (10): buildPoolConfig(), CLOUD_SQL_LOGIN_SCOPE, CONNECTION_TIMEOUT_MS, DB_SCHEMA, IamCredentials, iamUserFromEmail(), iam, stripSchemaParam() (+2 more)

### Community 143 - "CI : agent-fix (3)"
Cohesion: 0.14
Nodes (14): COMMENT_ON, DATABASE_URL, DEV_BUDGET, DEV_MODEL, DOC_BUDGET, DOC_MODEL, PLAN_BUDGET, PLAN_MODEL (+6 more)

### Community 144 - "CI : ci (2)"
Cohesion: 0.24
Nodes (14): steps, steps, steps, id, if, name, run, uses (+6 more)

### Community 145 - "equipment-detail-actions.ts"
Cohesion: 0.27
Nodes (13): add(), declare(), addEquipmentDocument(), call(), declareHistoryEntry(), equipment(), moveEquipment(), orNull() (+5 more)

### Community 146 - "migrate.mjs"
Cohesion: 0.16
Nodes (13): client, [email, roleCode = 'SUPER_ADMIN'], grantRuntimeRole(), ADR-0006, prismaBin, probeTcp(), result, runtimeUser() (+5 more)

### Community 147 - "toast"
Cohesion: 0.07
Nodes (50): day, Invitation, InvitationRow(), decline(), Invitations(), day, LABELS, LegalAcceptance() (+42 more)

### Community 148 - "sw.js"
Cohesion: 0.38
Nodes (5): cacheable(), cacheFirst(), CONNECTED, ADR-0013, networkFirst()

### Community 149 - "CI : agent-fix (4)"
Cohesion: 0.15
Nodes (13): POSTGRES_DB, POSTGRES_HOST_AUTH_METHOD, POSTGRES_USER, pipeline, if, runs-on, services, timeout-minutes (+5 more)

### Community 150 - "CI : guard-main"
Cohesion: 0.15
Nodes (12): HEAD_BRANCH, jobs, only-from-dev, name, on, pull_request, runs-on, steps (+4 more)

### Community 152 - "Doc : F05-journal-audit"
Cohesion: 0.24
Nodes (11): Table audit_logs (ajout seul), AuditService.record(), F05 Journal d'audit, app.has_platform_permission(), redact() masquage des secrets, En-tête X-Request-Id, F06 Back-office initial, Module admin (sans table, orchestre les services) (+3 more)

### Community 153 - "CI : gen_agent_dev.py"
Cohesion: 0.20
Nodes (4): agent_step(), keep_usage(), apply(), replace_once()

### Community 154 - "CI : agent-dev (4)"
Cohesion: 0.17
Nodes (12): pipeline, if, runs-on, steps, timeout-minutes, continue-on-error, id, if (+4 more)

### Community 155 - "kitchn-design/SKILL.md"
Cohesion: 0.20
Nodes (9): Copper palette CSS variables in globals.css, Four mandatory screen states (loading, empty, error, success), Banned 'generated look' patterns (gradients, emojis, generic heroes), kitchn-design skill (UI identity and rules), shadcn/ui components themed via variables, react-aria forms, French tone with vouvoiement, Space Grotesk + IBM Plex Sans typography, Pre-delivery UI checklist (+1 more)

### Community 156 - "DatabaseHealthService"
Cohesion: 0.21
Nodes (4): DatabaseHealthController, DatabaseHealthService, serviceReturning(), HealthModule

### Community 158 - "tests/test_main.py (2)"
Cohesion: 0.20
Nodes (5): calls(), fake_github(), cloud(), fake_gcp(), FakeResponse

### Community 159 - "CI : deploy"
Cohesion: 0.18
Nodes (10): concurrency, cancel-in-progress, group, jobs, name, on, push, permissions (+2 more)

### Community 160 - "equipment.service.ts"
Cohesion: 0.28
Nodes (7): AttributeError, AttributeValue, AttributeValues, isEmpty(), MAX_TEXT_VALUE_LENGTH, specs, validateAttributeValues()

### Community 162 - "Doc : 0004-authentification-sessions"
Cohesion: 0.24
Nodes (9): Access token JWT 10 minutes, Hachage Argon2id, Table auth_sessions, ADR 0004 Authentification et sessions, MFA TOTP pour rôles admin, Refresh token opaque haché avec rotation, Détection de réutilisation (token_family_id), Route Handlers app/bff par ressource (+1 more)

### Community 163 - "Doc : F12-notifications"
Cohesion: 0.24
Nodes (9): MailPasswordResetNotifier, PasswordResetNotifier, Table users, Centre de notifications, Vérification de l'adresse e-mail, F12 Notifications essentielles, File mail Redis + BullMQ, SendGrid (ADR 0010) (+1 more)

### Community 164 - "CI : agent-review (2)"
Cohesion: 0.20
Nodes (9): concurrency, cancel-in-progress, group, jobs, name, on, pull_request, branches (+1 more)

### Community 165 - "CI : ci (3)"
Cohesion: 0.20
Nodes (10): defaults, run, web, working-directory, defaults, if, name, needs (+2 more)

### Community 166 - "CI : deploy (2)"
Cohesion: 0.20
Nodes (10): default, description, type, api, web, workflow_dispatch, default, description (+2 more)

### Community 167 - "CI : deploy (3)"
Cohesion: 0.20
Nodes (10): env, API_SERVICE, DEPLOY_API, DEPLOY_WEB, MIGRATE_JOB, PROJECT_ID, REGION, REPOSITORY (+2 more)

### Community 168 - "@nestjs/swagger"
Cohesion: 0.18
Nodes (9): DEVICE_TYPES, DeviceTypeValue, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, DOCUMENT_KINDS, PHONE_PATTERN, class-transformer, class-validator (+1 more)

### Community 169 - "sendgrid-mailer.ts"
Cohesion: 0.24
Nodes (5): MailDeliveryError, Fetch, SendGridMailer, MESSAGE, ADR-0010

### Community 170 - "health.controller.ts"
Cohesion: 0.24
Nodes (5): files(), IGNORED, offenders, ROOTS, API_VERSION

### Community 171 - "EquipmentDocumentsService"
Cohesion: 0.29
Nodes (3): EquipmentDocumentsService, toDto(), EquipmentDocumentDto

### Community 172 - "Doc : 0010-notifications-sendgrid-redis"
Cohesion: 0.33
Nodes (9): Redis + BullMQ, ADR 0010 Notifications SendGrid Redis BullMQ worker, File mail, File maintenance (planificateur BullMQ), Memorystore for Redis (AUTH + TLS), Service Cloud Run my-api-worker, SendGrid (API REST v3), Envoi réel en attente du domaine (+1 more)

### Community 173 - "CI : agent-dev (5)"
Cohesion: 0.22
Nodes (8): concurrency, cancel-in-progress, group, types, jobs, name, on, issues

### Community 174 - "CI : agent-dev (6)"
Cohesion: 0.22
Nodes (9): POSTGRES_DB, POSTGRES_HOST_AUTH_METHOD, POSTGRES_USER, services, env, image, options, ports (+1 more)

### Community 175 - "CI : agent-fix (5)"
Cohesion: 0.22
Nodes (8): concurrency, cancel-in-progress, group, jobs, name, on, pull_request, types

### Community 176 - "CI : agent-review (3)"
Cohesion: 0.22
Nodes (9): POSTGRES_DB, POSTGRES_HOST_AUTH_METHOD, POSTGRES_USER, env, image, options, ports, services (+1 more)

### Community 177 - "CI : ci (4)"
Cohesion: 0.22
Nodes (9): services, POSTGRES_DB, POSTGRES_HOST_AUTH_METHOD, POSTGRES_USER, env, image, options, ports (+1 more)

### Community 178 - "CI : ci (5)"
Cohesion: 0.22
Nodes (9): if, name, needs, runs-on, steps, timeout-minutes, RESULTS, ci-ok (+1 more)

### Community 179 - "CI : deploy (4)"
Cohesion: 0.22
Nodes (9): environment, if, name, needs, permissions, runs-on, timeout-minutes, deploy (+1 more)

### Community 180 - "agents/reviewer.md"
Cohesion: 0.25
Nodes (5): Blocking / non-blocking review checklist, Post-APPROVE documentation update (fiche, carte, routes, modele-donnees), Reviewer subagent (opus, 30 turns), Repository-wide secret pattern check (sk-ant-, ghp_, AIza, Telegram, private keys), Weekly git history secret scan (security-scan)

### Community 181 - "api/.oxlintrc.json"
Cohesion: 0.25
Nodes (7): env, node, ignorePatterns, rules, typescript/no-explicit-any, typescript/no-floating-promises, $schema

### Community 182 - "file-type.ts"
Cohesion: 0.21
Nodes (8): ACCEPTED_TYPES, AcceptedMimeType, ascii(), cleanFileName(), detectFileType(), HEIC_BRANDS, HEIF_BRANDS, ADR-0008

### Community 183 - "telegram-bridge/README.md"
Cohesion: 0.25
Nodes (7): GitHub Actions agent pipeline (agent-dev, agent-autofix, agent-review), Bridge security (owner id, webhook secret token, Issues-only GitHub token), Secrets stored in Secret Manager, Telegram to GitHub bridge (Cloud Run, dev), Workflow notifications to Telegram, fastapi 0.121.3, telegram-bridge Python deps (fastapi, uvicorn, httpx, pytest)

### Community 184 - "CI : agent-fix (6)"
Cohesion: 0.25
Nodes (8): steps, continue-on-error, id, if, name, run, timeout-minutes, uses

### Community 185 - "CI : ci (6)"
Cohesion: 0.25
Nodes (8): env, if, name, needs, runs-on, timeout-minutes, DATABASE_URL, api

### Community 186 - "CI : deploy (5)"
Cohesion: 0.25
Nodes (8): with, bot-token, buttons, chat-id, fetch-depth, service_account, text, workload_identity_provider

### Community 187 - "api/AGENTS.md"
Cohesion: 0.29
Nodes (6): API AGENTS.md (NestJS 12 / Prisma 7 specifics), app.setup.ts common settings (error filter, ValidationPipe, OpenAPI), e2e_runtime role subject to RLS in e2e tests, NestJS 12 ESM-only (.js imports, import.meta.dirname), Prisma 7 prisma-client generator with @prisma/adapter-pg, Vitest and oxlint

### Community 189 - "Doc : chantiers-techniques"
Cohesion: 0.29
Nodes (7): Pooler de connexions (PgBouncer / Managed Connection Pooling), Chantiers techniques à venir, Haute disponibilité Cloud SQL REGIONAL, Restauration à un instant donné (PITR), T01 Base PostgreSQL robuste (HA, répliques), T02 Interrupteur Telegram (droits, /etat), telegram-bridge (bot Telegram)

### Community 190 - "T02 /technicien/dossier"
Cohesion: 0.29
Nodes (7): GET /v1/me/technician-profile, A21 /admin/techniciens/{id}, POST /v1/admin/technician-profiles/{id}/accept, GET /v1/me/technician-profile, POST /v1/me/technician-profile/documents, POST /v1/me/technician-profile/submit, T02 /technicien/dossier

### Community 191 - "CI : agent-review (4)"
Cohesion: 0.29
Nodes (7): DATABASE_URL, PR_NUMBER, reviewer, env, if, runs-on, timeout-minutes

### Community 192 - "CI : agent-review (5)"
Cohesion: 0.29
Nodes (7): steps, continue-on-error, id, if, name, run, uses

### Community 193 - "CI : ci (7)"
Cohesion: 0.29
Nodes (7): name, outputs, runs-on, timeout-minutes, changes, api, web

### Community 194 - "CI : deploy (6)"
Cohesion: 0.29
Nodes (7): name, outputs, runs-on, timeout-minutes, changes, api, web

### Community 195 - "CI : deploy (7)"
Cohesion: 0.38
Nodes (7): steps, steps, id, if, name, run, uses

### Community 196 - "agents/developer.md"
Cohesion: 0.33
Nodes (4): Developer subagent (sonnet, 50 turns), Write the test first (Vitest spec, e2e spec), Bundled Next.js docs in node_modules/next/dist/docs, Next.js agent rules: not the Next.js you know

### Community 197 - "api/nest-cli.json"
Cohesion: 0.33
Nodes (5): collection, compilerOptions, deleteOutDir, $schema, sourceRoot

### Community 200 - "CLAUDE.md (2)"
Cohesion: 0.40
Nodes (4): Cloud SQL PostgreSQL 16 + PostGIS (private network), IAM passwordless DB access, no DDL rights for API, my-api (NestJS API service), my-web-app (Next.js BFF service)

### Community 201 - "CI : agent-dev (7)"
Cohesion: 0.33
Nodes (6): permissions, actions, contents, id-token, issues, pull-requests

### Community 202 - "CI : agent-fix (7)"
Cohesion: 0.33
Nodes (6): permissions, actions, contents, id-token, issues, pull-requests

### Community 203 - "api/package.json (3)"
Cohesion: 0.40
Nodes (5): allowScripts, argon2@0.45.2, prisma@7.10.1, @prisma/engines@7.10.1, @scarf/scarf

### Community 205 - "admin-quote-settings.controller.ts"
Cohesion: 0.16
Nodes (5): AdminQuoteSettingsController, QuoteSettingsDto, QuoteSettingsInputDto, QUOTE_MANAGE, toDto()

### Community 207 - "@nestjs/core"
Cohesion: 0.32
Nodes (5): @nestjs/core@^12.0.1, bootstrap(), isWorkerProcess(), ADR-0010, @nestjs/core

### Community 208 - "worker.module.ts"
Cohesion: 0.09
Nodes (8): DatabaseModule, MailModule, MaintenanceProcessor, QuotesProcessor, ADR-0010, ADR-0011, ADR-0012, WorkerModule

### Community 209 - "CI : agent-review (6)"
Cohesion: 0.40
Nodes (5): GH_TOKEN, LEAKS, RESULT, RUN_URL, env

### Community 210 - "CI : deploy (8)"
Cohesion: 0.40
Nodes (5): BEFORE, EVENT, INPUT_API, INPUT_WEB, env

### Community 212 - "CI : agent-review (7)"
Cohesion: 0.50
Nodes (4): permissions, contents, issues, pull-requests

### Community 222 - "scripts"
Cohesion: 0.40
Nodes (5): scripts, build, dev, lint, start

### Community 223 - "P13 /notifications"
Cohesion: 0.40
Nodes (5): Navigation (en-tête commun, menus d'espace), GET /v1/me/notifications, GET /v1/me/notifications/unread-count, P13 /notifications, POST /v1/me/notifications/{id}/read

## Ambiguous Edges - Review These
- `GET /v1/organizations/{org}/quotes?awaiting_decision=true (API à prévoir)` → `R00 /accueil`  [AMBIGUOUS]
  docs/web/pages-restaurateur.md · relation: references
- `Carte : fournisseur à décider (ADR)` → `T04 /technicien/zone`  [AMBIGUOUS]
  docs/web/pages-technicien.md · relation: references

## Knowledge Gaps
- **329 isolated node(s):** `ADR-0013`, `ADR-0013`, `ADR-0008`, `ADR-0008`, `RFC-6266` (+324 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 2070 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **34 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `submit()` connect `cookies.ts` to `.revise`, `toast`, `apiFetch`?**
  _High betweenness centrality (0.190) - this node is a cross-community bridge._
- **What connects `ADR-0013`, `ADR-0013`, `ADR-0008` to the rest of the system?**
  _329 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `prisma.service.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.049155678926671297 - nodes in this community are weakly interconnected._
- **Why does `toast()` connect `toast` to `RequestForm`, `QuoteDto`, `equipements/[id]/page.tsx`, `react`, `technician-coverage.service.ts`, `cookies.ts`, `establishment-actions.ts`, `technicien/actions.ts`, `next`, `outbox.ts`?**
  _High betweenness centrality (0.138) - this node is a cross-community bridge._
- **Should `coverage-actions.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.0977891156462585 - nodes in this community are weakly interconnected._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `GET /v1/organizations/{org}/quotes?awaiting_decision=true (API à prévoir)` and `R00 /accueil`?**
  _Edge tagged AMBIGUOUS (relation: references) - confidence is low._
- **What is the exact relationship between `Carte : fournisseur à décider (ADR)` and `T04 /technicien/zone`?**
  _Edge tagged AMBIGUOUS (relation: references) - confidence is low._