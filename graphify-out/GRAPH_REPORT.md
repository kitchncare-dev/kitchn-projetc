# Graph Report - kitchn-projetc  (2026-12-08)

## Corpus Check
- 642 files · ~321,821 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 18 file(s) not represented in the graph (top: (none) 13, .woff2 2, .toml 1)

## Summary
- 5873 nodes · 15960 edges · 206 communities (183 shown, 23 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 533 edges (avg confidence: 0.85)
- Token cost: 603,677 input · 0 output

## Graph Freshness
- Built from commit: `96764fa1`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- prisma.service.ts
- techniciens/[id]/page.tsx
- ApiException
- Modules NestJS racine
- ApiException
- new-request-form.tsx
- app.setup.ts
- AuthContext
- .list
- equipment-list.tsx
- notifications.service.ts
- etablissements/[id]/page.tsx
- ServiceRequestsController
- offers.ts
- Workflow deploy-bridge
- .list
- demandes/[id]/page.tsx
- Workflow agent-publish
- TechniciansService
- availability-form.tsx
- toast
- failureOf
- Doc : modèle de données
- next
- outbox.ts
- Workflow agent-autofix
- .upload
- API : dépendances
- AssignmentsService
- Docker Compose local
- Doc : sécurité et RLS
- Doc : pages admin
- bienvenue/actions.ts
- getSessionContext
- AdminCatalogController
- platform.ts
- Doc : carte et règles à valider
- equipements/[id]/page.tsx
- Admin : rôles
- brand.dto.ts
- API : technicians
- brands.service.ts
- API : geocoding
- react
- divers
- idempotency.ts
- libraries.service.ts
- restaurateur/signup-form.tsx
- Doc : vue-ensemble
- PrismaService
- CatalogService
- service-requests.service.ts
- technicien/signup-form.tsx
- technicien/layout.tsx
- app/main.py
- CI : action
- CreateCategoryDto
- CI : agent-dev
- CI : agent-fix
- api/package.json
- api/tsconfig.json
- Doc : 0006-acces-base-moindre-privilege
- tests/test_main.py
- admin-catalog.controller.ts
- ServiceRequestsService
- Page
- QuoteDto
- assignment.dto.ts
- coverage.dto.ts
- service-requests.service.ts
- F02 Comptes et authentification
- worker.module.ts
- notifications-list.tsx
- CI : security-scan
- CI : test-gcp-auth
- @nestjs/common
- Doc : api
- Doc : pages-communes
- Doc : pages-restaurateur
- establishment-actions.ts
- .list
- RequireOrganizationPermission
- divers (7)
- files.service.ts
- idempotency.e2e-spec.ts
- .reactivate
- OrganizationAccess
- assignments.service.ts
- Web : components.json
- divers (9)
- AuditLogQueryDto
- EquipmentFieldsDto
- .update
- F08 Bibliothèques, équipements, photos et documents
- Doc : pages-technicien
- equipment.dto.ts
- dispatch.service.ts
- API : quotes (2)
- organisation/page.tsx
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
- http-exception.filter.ts
- Doc : direction-artistique
- coverage-actions.ts
- asDispatchSystem
- AttributeDefinitionsService
- MailProcessor
- PaginationQueryDto
- Doc : F04-organisations-etablissements
- Doc : pages-restaurateur (2)
- CLAUDE.md
- api/package.json (2)
- .revise
- Contrôle à l'entrée de chaque espace (layout.tsx)
- mail.module.ts
- redact
- CI : tache-ia
- app/main.py (2)
- agents/orchestrator.md
- CreateDocumentTypeDto
- RegisterDto
- OrganizationsService
- apiFetch
- .claude/settings.json
- Doc : F11-competences-zones-disponibilites
- CI : agent-dev (3)
- CI : agent-review
- CI : ci
- notifications.service.ts
- web/package.json
- CI : agent-fix (3)
- CI : ci (2)
- CreateServiceRequestDto
- app.setup.ts
- buttonVariants
- sw.js
- CI : agent-fix (4)
- CI : guard-main
- Doc : F05-journal-audit
- CI : gen_agent_dev.py
- CI : agent-dev (4)
- kitchn-design/SKILL.md
- tests/test_main.py (2)
- CI : deploy
- attribute-values.ts
- .accept
- Doc : 0004-authentification-sessions
- Doc : F12-notifications
- CI : agent-review (2)
- CI : ci (3)
- CI : deploy (2)
- CI : deploy (3)
- @nestjs/swagger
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
- admin-technicians.service.ts
- telegram-bridge/README.md
- CI : agent-fix (6)
- CI : ci (6)
- CI : deploy (5)
- api/AGENTS.md
- mail-queue.ts
- Doc : chantiers-techniques
- Contexte de session
- CI : agent-review (4)
- CI : agent-review (5)
- CI : ci (7)
- CI : deploy (6)
- CI : deploy (7)
- agents/developer.md
- api/nest-cli.json
- CLAUDE.md (2)
- CI : agent-dev (7)
- CI : agent-fix (7)
- api/package.json (3)
- quote.dto.ts
- main.ts
- notifications.e2e-spec.ts
- CI : agent-review (6)
- CI : deploy (8)
- CI : agent-review (7)
- CI : publish-agent-work.sh
- CI : verify-agent-work.sh
- .claude/CLAUDE.md
- Web : README.md
- Doc : README
- README.md

## God Nodes (most connected - your core abstractions)
1. `@nestjs/common` - 162 edges
2. `ApiException` - 137 edges
3. `AuthContext` - 131 edges
4. `apiFetch()` - 131 edges
5. `CurrentAuth` - 126 edges
6. `PrismaService` - 115 edges
7. `next` - 112 edges
8. `react` - 107 edges
9. `Button()` - 104 edges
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

## Communities (206 total, 23 thin omitted)

### Community 0 - "prisma.service.ts"
Cohesion: 0.05
Nodes (65): buildPoolConfig(), CLOUD_SQL_LOGIN_SCOPE, CONNECTION_TIMEOUT_MS, DB_SCHEMA, IamCredentials, iamUserFromEmail(), iam, stripSchemaParam() (+57 more)

### Community 1 - "techniciens/[id]/page.tsx"
Cohesion: 0.09
Nodes (46): DocumentTypeRowEditor(), EMPTY, Fields(), NewDocumentType(), DocumentTypesPage(), metadata, TypesView(), dateFormat (+38 more)

### Community 2 - "ApiException"
Cohesion: 0.04
Nodes (41): ApiException, DEFAULT_LIMIT, MAX_LIMIT, AdminOrganizationsService, DETAIL_PAGE, setup(), AdminOrganizationDetailDto, AdminOrganizationDto (+33 more)

### Community 3 - "Modules NestJS racine"
Cohesion: 0.08
Nodes (25): DatabaseModule, AdminModule, AuditModule, AuthModule, ADR-0010, CatalogModule, DispatchModule, EquipmentModule (+17 more)

### Community 4 - "ApiException"
Cohesion: 0.03
Nodes (54): AdminUsersService, setup(), AccessTokenGuard, ACCESS_TOKEN_TTL_SECONDS, authRateLimit(), resolveJwtSecret(), resolveMfaEncryptionKey(), SESSION_ABSOLUTE_TTL_MS (+46 more)

### Community 5 - "new-request-form.tsx"
Cohesion: 0.07
Nodes (44): CatalogOption, ChoiceRow(), DraftPrefill, EquipmentOption, FormProps, money, NewRequestForm(), RequestForm() (+36 more)

### Community 6 - "app.setup.ts"
Cohesion: 0.03
Nodes (67): pg@^8.23.1, AppModule, configureApp(), Account, register(), register(), Account, register() (+59 more)

### Community 7 - "AuthContext"
Cohesion: 0.09
Nodes (9): AuthContext, CurrentAuth, AuthenticatedOnly(), MfaController, TechnicianCoverageDto, TimeOffDto, MeTechnicianCoverageController, TechnicianCoverageService (+1 more)

### Community 8 - ".list"
Cohesion: 0.12
Nodes (10): CreateEstablishmentDto, EstablishmentMembersDto, EstablishmentOptionalFieldsDto, ListEstablishmentsQueryDto, PaginatedEstablishmentsDto, SetEstablishmentMembersDto, UpdateEstablishmentDto, EstablishmentsService (+2 more)

### Community 9 - "equipment-list.tsx"
Cohesion: 0.04
Nodes (76): dateTimeFormat, EquipmentList(), toggleArchive(), undo(), EquipmentRow(), matches(), normalize(), ADR-0013 (+68 more)

### Community 10 - "notifications.service.ts"
Cohesion: 0.08
Nodes (24): asQuotesSystem(), currentRlsSystem(), currentRlsUserId(), REQUEST_ID_HEADER, RequestContext, requestContext, RequestContextMiddleware, resolveRequestId() (+16 more)

### Community 11 - "etablissements/[id]/page.tsx"
Cohesion: 0.12
Nodes (24): BackLink(), EstablishmentForm(), field(), Group(), EstablishmentPage(), EstablishmentView(), metadata, Form() (+16 more)

### Community 12 - "ServiceRequestsController"
Cohesion: 0.18
Nodes (4): CurrentOrganizationAccess, RequireOrganizationPermission(), ServiceRequestDto, ServiceRequestsController

### Community 13 - "offers.ts"
Cohesion: 0.07
Nodes (60): money(), money(), metadata, Mission(), MissionPage(), MissionSkeleton(), QuoteSummary(), slotText() (+52 more)

### Community 14 - "Workflow deploy-bridge"
Cohesion: 0.05
Nodes (47): concurrency, cancel-in-progress, group, env, environment, if, name, needs (+39 more)

### Community 16 - "demandes/[id]/page.tsx"
Cohesion: 0.07
Nodes (62): Countdown(), remaining(), at(), DiagnosisBlock(), metadata, progress(), QuoteBlock(), RequestPage() (+54 more)

### Community 17 - "Workflow agent-publish"
Cohesion: 0.04
Nodes (45): GH_TOKEN, PR_URL, PUSH_TOKEN, REPO, RESULT_FILE, RUN_URL, USING_APP, run_id (+37 more)

### Community 18 - "TechniciansService"
Cohesion: 0.10
Nodes (11): TechnicianDocumentDto, TechnicianProfileDto, MeTechnicianController, isValidSiret(), ProfileRow, canArchive(), conflict(), INVALID_SIRET() (+3 more)

### Community 19 - "availability-form.tsx"
Cohesion: 0.04
Nodes (73): metadata, Skills(), SkillsPage(), CatalogType, CategoryNode, descendants(), SkillsForm(), isCovered() (+65 more)

### Community 20 - "toast"
Cohesion: 0.06
Nodes (55): decline(), submit(), Draft, emptyLine(), emptySlot(), Line, nextKey(), noSubscribe() (+47 more)

### Community 21 - "failureOf"
Cohesion: 0.05
Nodes (69): start(), add(), setArchived(), declare(), send(), startMfaSetup(), QrPath, qrPath() (+61 more)

### Community 22 - "Doc : modèle de données"
Cohesion: 0.07
Nodes (42): Table files, Table notifications (dedupe_key), Table assignment_positions, Table assignments, Table diagnostic_reports, Table dispatch_rounds, Table dispatch_settings, Modèle de données (+34 more)

### Community 23 - "next"
Cohesion: 0.05
Nodes (54): display, metadata, text, guarantees, HomePage(), InterventionTicket(), metadata, technicianPoints (+46 more)

### Community 24 - "outbox.ts"
Cohesion: 0.08
Nodes (42): CommonLayout(), CommonShell(), ShellFallback(), configureOutboxRunner(), discardQueued(), drain(), drop(), enqueue() (+34 more)

### Community 25 - "Workflow agent-autofix"
Cohesion: 0.05
Nodes (41): env, if, runs-on, steps, timeout-minutes, concurrency, cancel-in-progress, group (+33 more)

### Community 27 - "API : dépendances"
Cohesion: 0.07
Nodes (36): author, description, devDependencies, @nestjs/cli@^12.0.0, @nestjs/schematics@^12.0.0, @nestjs/testing@^12.0.1, oxlint@^1.58.0, oxlint-tsgolint@^7.0.2001 (+28 more)

### Community 28 - "AssignmentsService"
Cohesion: 0.25
Nodes (5): AssignmentsService, conflict(), NOT_ASSIGNED_TECHNICIAN(), equipmentOf(), AssignedRequestRow

### Community 29 - "Docker Compose local"
Cohesion: 0.05
Nodes (39): build, depends_on, environment, ports, condition, environment, healthcheck, image (+31 more)

### Community 30 - "Doc : sécurité et RLS"
Cohesion: 0.07
Nodes (38): 404 pour ressource hors périmètre, Répliques en lecture asynchrones, ADR 0007 Row-Level Security, OrganizationAccessGuard, Contexte de requête AsyncLocalStorage, RlsPool (pose app.user_id par connexion), Row-Level Security des organisations, Fonctions SECURITY DEFINER (user_organization_ids…) (+30 more)

### Community 31 - "Doc : pages admin"
Cohesion: 0.06
Nodes (31): A03 /admin, A10 /admin/utilisateurs, A11 /admin/utilisateurs/{id}, A12 /admin/organisations, A13 /admin/organisations/{id}, A14 /admin/roles, A15 /admin/journal, A20 /admin/techniciens (+23 more)

### Community 32 - "bienvenue/actions.ts"
Cohesion: 0.14
Nodes (23): acceptLegalDocuments(), declineInvitation(), failure(), joinInvitation(), MESSAGES, nextAfterWelcome(), post(), refusal() (+15 more)

### Community 33 - "getSessionContext"
Cohesion: 0.09
Nodes (36): error(), GET(), NO_STORE, ADR-0013, CustomerWelcome(), CustomerWelcomePage(), FormSkeleton(), metadata (+28 more)

### Community 34 - "AdminCatalogController"
Cohesion: 0.19
Nodes (3): AdminCatalogController, toCategoryDto(), CategoryDto

### Community 35 - "platform.ts"
Cohesion: 0.06
Nodes (52): ConsoleLayout(), MfaGate(), AdminHomePage(), HomeView(), metadata, SECTIONS, submittedDossiers(), AdminLayout() (+44 more)

### Community 36 - "Doc : carte et règles à valider"
Cohesion: 0.11
Nodes (23): F16 Intervention, compte rendu et clôture, F17 Paiement initial et suivi financier, F24 Administration opérationnelle et litiges, F25 Gestion financière avancée, F13 Demande d'intervention et tarification du déplacement, Frais de déplacement (base x zone x urgence), Barème versionné travel_fee_settings, Urgence URGENT / NORMAL / SCHEDULED (+15 more)

### Community 37 - "equipements/[id]/page.tsx"
Cohesion: 0.11
Nodes (31): attributeLabels(), attributeValue(), dateFormat, EquipmentPage(), EquipmentSkeleton(), EquipmentView(), Facts(), first() (+23 more)

### Community 38 - "Admin : rôles"
Cohesion: 0.10
Nodes (7): AdminRolesController, AssignRoleDto, PermissionDto, RoleDto, SetRolePermissionsDto, UserRolesDto, RoleWithPermissions

### Community 39 - "brand.dto.ts"
Cohesion: 0.13
Nodes (12): QuotesProcessor, conflict(), customerViewer(), deadlineNotices(), euros(), invalid(), isUniqueViolation(), NOT_ALLOWED() (+4 more)

### Community 40 - "API : technicians"
Cohesion: 0.13
Nodes (10): RequirePermission(), AdminTechniciansController, AdminTechniciansService, DOCUMENT_NOT_FOUND(), documentActions(), DocumentTypesService, AdminTechnicianProfileDto, DecisionReasonDto (+2 more)

### Community 41 - "brands.service.ts"
Cohesion: 0.13
Nodes (15): UUID, BRAND_NAME_TAKEN(), isUniqueViolation(), toAdminBrandDto(), toBrandDto(), AdminBrandDto, AdminBrandQueryDto, BrandDto (+7 more)

### Community 42 - "API : geocoding"
Cohesion: 0.06
Nodes (34): Geocoder, GeocodingUnavailableError, GeoPoint, PostalAddress, ADR-0009, GeocoderChoice, resolveGeocoder(), ADR-0009 (+26 more)

### Community 43 - "react"
Cohesion: 0.05
Nodes (82): DecisionPanel(), DESTRUCTIVE, ORDER, PRIMARY, ADR-0013, DocumentActions(), MfaSetup(), verify() (+74 more)

### Community 44 - "divers"
Cohesion: 0.09
Nodes (8): Public(), AuthController, clientInfo(), ChangePasswordDto, ConfirmEmailVerificationDto, ConfirmPasswordResetDto, RequestPasswordResetDto, RefreshDto

### Community 45 - "idempotency.ts"
Cohesion: 0.10
Nodes (17): canonical(), FingerprintFile, FingerprintInput, IDEMPOTENCY_KEY_HEADER, IDEMPOTENCY_LOCK_SECONDS, IDEMPOTENCY_TTL_DAYS, IDEMPOTENT_REPLAYED_HEADER, IdempotencyInterceptor (+9 more)

### Community 46 - "libraries.service.ts"
Cohesion: 0.12
Nodes (7): LibraryDto, LibraryNameDto, LibrariesController, isUniqueViolation(), LibrariesService, NAME_TAKEN(), toDto()

### Community 47 - "restaurateur/signup-form.tsx"
Cohesion: 0.07
Nodes (45): FIELD_MESSAGES, SignupField, SignupStep, STEP_OF_FIELD, CustomerSignupForm(), goNext(), handleSubmit(), validateStep() (+37 more)

### Community 48 - "Doc : vue-ensemble"
Cohesion: 0.07
Nodes (29): ADR 0003 Stack de production marketplace CHR, Monorepo npm workspaces, NestJS (monolithe modulaire), Next.js 16 BFF, PostgreSQL 16 + PostGIS, Prisma 7 (adapter-pg), Socket.IO (adaptateur Redis), Stripe Connect (à étudier) (+21 more)

### Community 49 - "PrismaService"
Cohesion: 0.07
Nodes (11): createPrismaClient(), PrismaService, DATABASE_UNAVAILABLE, DatabaseHealthService, serviceReturning(), ADR-0006, AuditService, DispatchSettingsService (+3 more)

### Community 50 - "CatalogService"
Cohesion: 0.18
Nodes (6): byPosition(), CatalogService, build(), isUniqueViolation(), toEquipmentTypeDto(), specsOf()

### Community 51 - "service-requests.service.ts"
Cohesion: 0.06
Nodes (39): coefficient(), TravelFeeEstimateQueryDto, TravelFeeQuoteDto, TravelFeeSettingsDto, UpdateTravelFeeSettingsDto, URGENCIES, invalid(), PRICING_MANAGE (+31 more)

### Community 52 - "technicien/signup-form.tsx"
Cohesion: 0.11
Nodes (31): RemoveDocument(), SubmitDossier(), UploadRow(), documentState(), Dossier(), renderType(), DossierPage(), DossierSkeleton() (+23 more)

### Community 53 - "technicien/layout.tsx"
Cohesion: 0.11
Nodes (31): GET(), GET(), ADR-0013, CustomerLayout(), CustomerSpace(), ShellFallback(), unreadCount(), ShellFallback() (+23 more)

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
Cohesion: 0.07
Nodes (27): dependencies, argon2@^0.45.2, bullmq@6.7.7, class-transformer@^0.5.1, class-validator@^0.15.1, google-auth-library@^11.3.4, ioredis@5.11.1, @nestjs/common@^12.0.1 (+19 more)

### Community 60 - "api/tsconfig.json"
Cohesion: 0.07
Nodes (25): compilerOptions, rootDir, exclude, extends, include, compilerOptions, allowSyntheticDefaultImports, declaration (+17 more)

### Community 61 - "Doc : 0006-acces-base-moindre-privilege"
Cohesion: 0.10
Nodes (23): Cloud Run (my-api, my-web-app), ADR 0001 Architecture générale, Deux projets Google Cloud dev et prod + Terraform, Workload Identity Federation (sans clé), Schéma PostgreSQL app, ADR 0002 Migrations Prisma Migrate et Cloud Run Job, Vérification prisma migrate diff en e2e, Cloud Run Job my-api-migrate (+15 more)

### Community 62 - "tests/test_main.py"
Cohesion: 0.20
Nodes (21): message(), post(), press(), sent_texts(), test_launch_button_from_stranger_is_ignored(), test_launch_button_sets_label(), test_message_creates_issue_without_label(), test_partial_failure_is_reported() (+13 more)

### Community 63 - "admin-catalog.controller.ts"
Cohesion: 0.13
Nodes (12): EquipmentTypeFilters, AttributeDefinitionDto, CategoryRefDto, CategoryTreeDto, EquipmentTypeDetailDto, EquipmentTypeDto, SetTypeAttributesDto, THERMAL_CLASSES (+4 more)

### Community 64 - "ServiceRequestsService"
Cohesion: 0.13
Nodes (12): TravelFeeQuote, DetailRow, checkSchedule(), conflict(), formatEuros(), invalid(), isUniqueViolation(), NO_PRICE_INCREASE() (+4 more)

### Community 65 - "Page"
Cohesion: 0.09
Nodes (20): DatePrecision, formatDate(), invalid(), parseDate(), Page, Paginated, BrandsService, EquipmentEventDto (+12 more)

### Community 67 - "assignment.dto.ts"
Cohesion: 0.13
Nodes (10): ASSIGNMENT_READ, ASSIGNMENT_UPDATE, ArrivalDto, AssignedPlaceDto, AssignedRequestDto, AssignmentListDto, PositionDto, OfferPlaceDto (+2 more)

### Community 68 - "coverage.dto.ts"
Cohesion: 0.06
Nodes (32): departmentFromPostalCode(), DEPARTMENTS, isMetropolitanDepartment(), METROPOLITAN_DEPARTMENTS, AvailabilityDto, CoverageReadinessDto, CreateTimeOffDto, GeoPointDto (+24 more)

### Community 69 - "service-requests.service.ts"
Cohesion: 0.15
Nodes (14): AssignmentSummaryDto, DispatchProgressDto, PaginatedServiceRequestsDto, PriceIncreaseDto, REQUEST_STATUSES, RequestDownloadLinkDto, RequestEquipmentRefDto, RequestRefDto (+6 more)

### Community 70 - "F02 Comptes et authentification"
Cohesion: 0.09
Nodes (21): F00 Socle technique, GET /health (contrat CI et déploiement), GET /version, F01 Socle NestJS de l'API, Job Cloud Run my-api-migrate, Contrat OpenAPI /docs (hors production), Rôle PostgreSQL app_runtime (sans droit de structure), GET /dbup (+13 more)

### Community 71 - "worker.module.ts"
Cohesion: 0.11
Nodes (18): DISPATCH_QUEUE, MAIL_QUEUE, MAINTENANCE_QUEUE, QUOTES_QUEUE, resolveRedisOptions(), ADR-0010, DISPATCH_SWEEP_EVERY_MS, DISPATCH_SWEEP_JOB (+10 more)

### Community 72 - "notifications-list.tsx"
Cohesion: 0.06
Nodes (60): dateFormat, dateTimeFormat, listHref(), RequestRow(), RequestsList(), ADR-0013, metadata, Page() (+52 more)

### Community 73 - "CI : security-scan"
Cohesion: 0.08
Nodes (24): runs-on, steps, timeout-minutes, jobs, gitleaks-history, name, on, schedule (+16 more)

### Community 74 - "CI : test-gcp-auth"
Cohesion: 0.08
Nodes (24): default, description, options, required, type, environment, jobs, whoami (+16 more)

### Community 75 - "@nestjs/common"
Cohesion: 0.05
Nodes (35): AuthenticatedRequest, AUTHENTICATED_ONLY_KEY, OrganizationPermissionRequirement, REQUIRED_ORGANIZATION_PERMISSION_KEY, REQUIRED_PERMISSION_KEY, ScopeSource, IS_PUBLIC_KEY, Idempotent() (+27 more)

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
Cohesion: 0.12
Nodes (27): suggestions(), typeId(), publicTree(), publicTypes(), submit(), save(), getActiveCustomerOrganizationId(), addLibrary() (+19 more)

### Community 82 - "divers (7)"
Cohesion: 0.09
Nodes (3): AcceptLegalDocumentsDto, LegalDocumentDto, LegalController

### Community 83 - "files.service.ts"
Cohesion: 0.14
Nodes (11): @google-cloud/storage@^8.4.0, contentDisposition(), FileStorage, SIGNED_URL_TTL_MS, SignedUrl, ADR-0008, GcsFileStorage, ADR-0008 (+3 more)

### Community 84 - "idempotency.e2e-spec.ts"
Cohesion: 0.13
Nodes (11): vitest@^4.1.2, Account, Auth, idOf(), newOven(), OTHER_PNG, PNG, site() (+3 more)

### Community 85 - ".reactivate"
Cohesion: 0.06
Nodes (5): AdminOrganizationsController, AdminUsersController, AdminOrganizationQueryDto, AdminUserQueryDto, SuspensionReasonDto

### Community 86 - "OrganizationAccess"
Cohesion: 0.14
Nodes (10): CreateEquipmentDto, EquipmentDto, EquipmentController, dataOf(), ARCHIVED(), conflict(), EquipmentService, placeOf() (+2 more)

### Community 87 - "assignments.service.ts"
Cohesion: 0.20
Nodes (10): ArrivalRule, ArrivalState, arrivalState(), ArrivalStep, Coordinates, distanceMeters(), nextArrivalStep(), rule (+2 more)

### Community 88 - "Web : components.json"
Cohesion: 0.09
Nodes (21): aliases, components, hooks, lib, ui, utils, iconLibrary, menuAccent (+13 more)

### Community 89 - "divers (9)"
Cohesion: 0.13
Nodes (5): AdminDispatchController, DISPATCH_MANAGE, toDto(), DispatchSettingsDto, UpdateDispatchSettingsDto

### Community 91 - "EquipmentFieldsDto"
Cohesion: 0.08
Nodes (19): ChooseSlotDto, CreateDiagnosisDto, CreateQuoteDto, LINE_KINDS, MAX_QUOTE_LINES, MAX_QUOTE_SLOTS, QUOTE_STATUSES, QuoteHistoryEntryDto (+11 more)

### Community 93 - "F08 Bibliothèques, équipements, photos et documents"
Cohesion: 0.12
Nodes (17): Caractéristiques dynamiques, CatalogService.attributeSpecs(), Catalogue Chaud / Froid, Classe thermique HOT / COLD, Types d'équipements, F07 Catalogue Chaud / Froid, validateAttributeValues(), Délégation equipment.manage (+9 more)

### Community 94 - "Doc : pages-technicien"
Cohesion: 0.11
Nodes (20): assignment_id à renvoyer par l'API (à prévoir), Carte : fournisseur à décider (ADR), Espace technicien, GET /v1/me/assignments, GET /v1/me/offers, GET /v1/me/technician-profile/coverage, Interrupteur « En ligne / Hors ligne », POST /v1/me/technician-profile/time-off (+12 more)

### Community 95 - "equipment.dto.ts"
Cohesion: 0.06
Nodes (32): truncateDate(), CreateEquipmentBatchDto, DatePrecisionValue, EquipmentBatchItemDto, EquipmentFieldsDto, EquipmentQueryDto, EquipmentTypeRefDto, ISSUE_FREQUENCIES (+24 more)

### Community 96 - "dispatch.service.ts"
Cohesion: 0.11
Nodes (10): nextZone(), shouldNotify(), shouldProposeIncrease(), now, settings, waveEnd(), ZONE_ORDER, zoneForDistance() (+2 more)

### Community 97 - "API : quotes (2)"
Cohesion: 0.16
Nodes (14): customerActions(), DeadlineState, DeadlineStep, deadlineSteps(), hundredths(), LineInput, lineTotal(), MAX_SLOT_DAYS_AHEAD (+6 more)

### Community 98 - "organisation/page.tsx"
Cohesion: 0.24
Nodes (17): dateFormat, metadata, OrganizationPage(), OrganizationView(), Section(), Invitation, Member, MemberPermissions (+9 more)

### Community 100 - "Doc : carte"
Cohesion: 0.18
Nodes (15): Modèle de fiche de fonctionnalité, Carte des fonctionnalités, F18 Interventions planifiées, F19 Partage des bibliothèques, F20 Gestion avancée des équipements, F21 Planning technicien, F22 Messagerie liée à une demande, F23 Avis et qualité de service (+7 more)

### Community 101 - "Doc : espaces"
Cohesion: 0.12
Nodes (17): ADR 0004 authentification et sessions, allowed_actions, Espaces du front, GET /v1/me/organizations, Navigation (en-tête commun, menus d'espace), Organisation active (cookie kitchn_org), Points à valider (adresses sans préfixe, double profil, vouvoiement), POST /v1/auth/logout (+9 more)

### Community 103 - "MailMessage"
Cohesion: 0.12
Nodes (14): DisabledMailer, ADR-0010, ADR-0010, job, BullMqMailQueue, MailDeliveryError, Mailer, MailMessage (+6 more)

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
Cohesion: 0.08
Nodes (10): DATE_PRECISIONS, DeclareHistoryEntryDto, HISTORY_ENTRY_KINDS, HISTORY_SOURCES, HistoryDocumentRefDto, HistoryEntryKindValue, HistoryQueryDto, PaginatedHistoryDto (+2 more)

### Community 110 - "http-exception.filter.ts"
Cohesion: 0.27
Nodes (5): ApiError, DEFAULT_ERRORS, HttpExceptionFilter, INTERNAL_ERROR, isApiError()

### Community 111 - "Doc : direction-artistique"
Cohesion: 0.14
Nodes (7): Annexe : Human Art Direction, Anti-AI Design Ruleset, Direction artistique : règles de design, Skill kitchn-design, GET /v1/organizations/{org}/service-requests, R01 /demandes, Front web : plan du site, Skill kitchn-design

### Community 112 - "coverage-actions.ts"
Cohesion: 0.38
Nodes (9): call(), cancelTimeOff(), nothing(), saveAvailability(), saveServiceArea(), saveSkills(), ServiceAreaInput, TimeOffInput (+1 more)

### Community 113 - "asDispatchSystem"
Cohesion: 0.12
Nodes (7): asDispatchSystem(), OfferDto, OfferQueryDto, OffersController, OffersService, toOfferDto(), UNAVAILABLE()

### Community 114 - "AttributeDefinitionsService"
Cohesion: 0.32
Nodes (3): AttributeDefinitionsService, checkShape(), toAttributeDefinitionDto()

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

### Community 122 - "Contrôle à l'entrée de chaque espace (layout.tsx)"
Cohesion: 0.29
Nodes (6): Contrôle à l'entrée de chaque espace (layout.tsx), A01 /admin/securite, A02 /admin/verification, POST /v1/auth/mfa/recover, POST /v1/auth/mfa/setup, POST /v1/auth/mfa/verify

### Community 123 - "mail.module.ts"
Cohesion: 0.19
Nodes (6): MailConfig, resolveMailConfig(), ADR-0010, bootstrap(), ADR-0010, WorkerModule

### Community 125 - "CI : tache-ia"
Cohesion: 0.12
Nodes (15): description, label, options, placeholder, value, body, attributes, id (+7 more)

### Community 126 - "app/main.py (2)"
Cohesion: 0.26
Nodes (14): power_configured(), public_services(), run_service_url(), set_database(), set_ingress(), change(), set_min_instances(), setting() (+6 more)

### Community 127 - "agents/orchestrator.md"
Cohesion: 0.17
Nodes (14): Orchestrator agent (project lead, 40 turns), PR body template (Résumé, Impact, Tests, Migration, Documentation, Points d'attention), Secret flagged by reviewer stops everything, Local mode vs GitHub Actions planner-only mode, ADR list 0001-0012, Documentation index, Feature sheets F00-F15, Web front docs (espaces, pages, direction artistique) (+6 more)

### Community 128 - "CreateDocumentTypeDto"
Cohesion: 0.14
Nodes (20): UUID, AdminTechnicianQueryDto, AdminTechnicianSummaryDto, ComplianceDto, CreateDocumentTypeDto, DocumentTypeDto, DocumentTypesQueryDto, DownloadLinkDto (+12 more)

### Community 130 - "RegisterDto"
Cohesion: 0.06
Nodes (3): DeviceDto, LoginDto, RegisterDto

### Community 131 - "OrganizationsService"
Cohesion: 0.15
Nodes (4): MeOrganizationsController, MyPermissionsDto, OrganizationPermissionScopeDto, PermissionScopeDto

### Community 133 - "apiFetch"
Cohesion: 0.07
Nodes (61): GET(), GET(), GET(), GET(), GET(), GET(), ADR-0013, GET() (+53 more)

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
Cohesion: 0.06
Nodes (47): eslintConfig, dependencies, class-variance-authority@^0.7.1, lucide-react@^1.79.0, next@16.4.6, qrcode@1.5.4, react@19.3.0, react-aria-components@^1.22.1 (+39 more)

### Community 143 - "CI : agent-fix (3)"
Cohesion: 0.14
Nodes (14): COMMENT_ON, DATABASE_URL, DEV_BUDGET, DEV_MODEL, DOC_BUDGET, DOC_MODEL, PLAN_BUDGET, PLAN_MODEL (+6 more)

### Community 144 - "CI : ci (2)"
Cohesion: 0.24
Nodes (14): steps, steps, steps, id, if, name, run, uses (+6 more)

### Community 145 - "CreateServiceRequestDto"
Cohesion: 0.32
Nodes (4): CancelServiceRequestDto, CreateServiceRequestDto, ServiceRequestQueryDto, UpdateServiceRequestDto

### Community 146 - "app.setup.ts"
Cohesion: 0.05
Nodes (21): files(), IGNORED, offenders, ROOTS, client, [email, roleCode = 'SUPER_ADMIN'], grantRuntimeRole(), ADR-0006 (+13 more)

### Community 147 - "buttonVariants"
Cohesion: 0.09
Nodes (31): GET(), ADR-0013, Invitation, PendingDocument, isDocument(), metadata, pendingDocuments(), pendingInvitations() (+23 more)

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

### Community 158 - "tests/test_main.py (2)"
Cohesion: 0.20
Nodes (5): calls(), fake_github(), cloud(), fake_gcp(), FakeResponse

### Community 159 - "CI : deploy"
Cohesion: 0.18
Nodes (10): concurrency, cancel-in-progress, group, jobs, name, on, push, permissions (+2 more)

### Community 160 - "attribute-values.ts"
Cohesion: 0.27
Nodes (8): AttributeError, AttributeSpec, AttributeValue, AttributeValues, isEmpty(), MAX_TEXT_VALUE_LENGTH, specs, validateAttributeValues()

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
Cohesion: 0.06
Nodes (26): AdminUserDetailDto, AdminUserDto, AdminUserOrganizationDto, PaginatedAdminUsersDto, USER_STATUSES, AuditLogDto, PaginatedAuditLogsDto, ClientInfo (+18 more)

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

### Community 182 - "admin-technicians.service.ts"
Cohesion: 0.06
Nodes (37): DOCUMENT_INCLUDE, DocumentRow, EquipmentDocumentsService, toDto(), DownloadLinkDto, EquipmentDocumentDto, ACCEPTED_TYPES, AcceptedMimeType (+29 more)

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

### Community 188 - "mail-queue.ts"
Cohesion: 0.12
Nodes (12): MailPasswordResetNotifier, PASSWORD_RESET_PATH, PasswordResetNotifier, PasswordResetRecipient, ADR-0010, MailModule, MailSettings, InlineMailQueue (+4 more)

### Community 189 - "Doc : chantiers-techniques"
Cohesion: 0.29
Nodes (7): Pooler de connexions (PgBouncer / Managed Connection Pooling), Chantiers techniques à venir, Haute disponibilité Cloud SQL REGIONAL, Restauration à un instant donné (PITR), T01 Base PostgreSQL robuste (HA, répliques), T02 Interrupteur Telegram (droits, /etat), telegram-bridge (bot Telegram)

### Community 190 - "Contexte de session"
Cohesion: 0.12
Nodes (15): Contexte de session, GET /v1/me, GET /v1/me/permissions, GET /v1/me/technician-profile, A21 /admin/techniciens/{id}, POST /v1/admin/technician-profiles/{id}/accept, GET /v1/me/technician-profile, POST /v1/me/technician-profile/documents (+7 more)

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

### Community 207 - "main.ts"
Cohesion: 0.32
Nodes (5): @nestjs/core@^12.0.1, bootstrap(), isWorkerProcess(), ADR-0010, @nestjs/core

### Community 208 - "notifications.e2e-spec.ts"
Cohesion: 0.06
Nodes (21): DocumentAlertsService, formatDate(), message(), TECHNICIAN_DOCUMENTS_PATH, MaintenanceProcessor, Compliance, ComplianceStatus, DeadlineStage (+13 more)

### Community 209 - "CI : agent-review (6)"
Cohesion: 0.40
Nodes (5): GH_TOKEN, LEAKS, RESULT, RUN_URL, env

### Community 210 - "CI : deploy (8)"
Cohesion: 0.40
Nodes (5): BEFORE, EVENT, INPUT_API, INPUT_WEB, env

### Community 212 - "CI : agent-review (7)"
Cohesion: 0.50
Nodes (4): permissions, contents, issues, pull-requests

## Ambiguous Edges - Review These
- `GET /v1/organizations/{org}/quotes?awaiting_decision=true (API à prévoir)` → `R00 /accueil`  [AMBIGUOUS]
  docs/web/pages-restaurateur.md · relation: references
- `Carte : fournisseur à décider (ADR)` → `T04 /technicien/zone`  [AMBIGUOUS]
  docs/web/pages-technicien.md · relation: references

## Knowledge Gaps
- **329 isolated node(s):** `ADR-0007`, `ADR-0006`, `ADR-0004`, `ADR-0007`, `ADR-0006` (+324 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 2070 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **23 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `submit()` connect `toast` to `.revise`?**
  _High betweenness centrality (0.165) - this node is a cross-community bridge._
- **What connects `ADR-0007`, `ADR-0006`, `ADR-0004` to the rest of the system?**
  _329 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `prisma.service.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05020850708924104 - nodes in this community are weakly interconnected._
- **Why does `toast()` connect `toast` to `new-request-form.tsx`, `notifications-list.tsx`, `equipment-list.tsx`, `etablissements/[id]/page.tsx`, `react`, `offers.ts`, `establishment-actions.ts`, `availability-form.tsx`, `failureOf`, `outbox.ts`?**
  _High betweenness centrality (0.116) - this node is a cross-community bridge._
- **Should `techniciens/[id]/page.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.09014675052410902 - nodes in this community are weakly interconnected._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `GET /v1/organizations/{org}/quotes?awaiting_decision=true (API à prévoir)` and `R00 /accueil`?**
  _Edge tagged AMBIGUOUS (relation: references) - confidence is low._
- **What is the exact relationship between `Carte : fournisseur à décider (ADR)` and `T04 /technicien/zone`?**
  _Edge tagged AMBIGUOUS (relation: references) - confidence is low._