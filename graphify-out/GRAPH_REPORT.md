# Graph Report - kitchn-projetc  (2026-12-07)

## Corpus Check
- 513 files · ~270,766 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 17 file(s) not represented in the graph (top: (none) 12, .woff2 2, .toml 1)

## Summary
- 5048 nodes · 12820 edges · 217 communities (193 shown, 24 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 513 edges (avg confidence: 0.85)
- Token cost: 603,677 input · 0 output

## Graph Freshness
- Built from commit: `14e24e83`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- quotes.service.ts
- Admin : utilisateurs
- mfa.controller.ts
- Modules NestJS racine
- Périmètre des affectations
- @nestjs/swagger
- Tests e2e : amorçage
- AuthContext
- .list
- service-request.dto.ts
- .openRound
- ApiException
- Organisations et membres
- Web : formulaires de compte
- Workflow deploy-bridge
- .list
- Web : inscription technicien
- Workflow agent-publish
- admin-organization.dto.ts
- .reactivate
- requests-list.tsx
- apiFetch
- Doc : modèle de données
- Web : pages publiques
- Web : dépendances
- Workflow agent-autofix
- Justificatifs d'équipement
- API : dépendances
- service-requests.service.ts
- Docker Compose local
- Doc : sécurité et RLS
- Doc : pages admin
- Idempotence et créations
- pagination.ts
- Admin : catalogue
- Devis : créneaux et montants
- Doc : carte et règles à valider
- buttonVariants
- Admin : rôles
- Devis : délais
- API : technicians
- (restaurateur)/layout.tsx
- API : geocoding
- new-request-form.tsx
- divers
- idempotency/idempotency.ts
- divers (2)
- restaurateur/signup-form.tsx
- Doc : vue-ensemble
- database/database-config.ts
- API : catalog
- OrganizationAccess
- totp.ts
- API : mail
- app/main.py
- CI : action
- Tests e2e : idempotency
- CI : agent-dev
- CI : agent-fix
- api/package.json
- api/tsconfig.json
- Doc : 0006-acces-base-moindre-privilege
- tests/test_main.py
- divers (3)
- auth.service.ts
- API : technicians (2)
- divers (4)
- TechniciansService
- API : technicians (4)
- UpdateEstablishmentDto
- Doc : F01-socle-nestjs
- API : notifications
- divers (5)
- CI : security-scan
- CI : test-gcp-auth
- divers (6)
- Doc : api
- Doc : pages-communes
- Doc : pages-restaurateur
- scripts/migrate.mjs
- history.service.ts
- worker.module.ts
- divers (7)
- files.service.ts
- API : catalog (3)
- admin-user.dto.ts
- divers (8)
- QuoteDto
- Web : components.json
- divers (9)
- API : dispatch
- divers (10)
- divers (11)
- Doc : F07-catalogue
- Doc : pages-technicien
- .reactivate
- equipment.dto.ts
- API : quotes (2)
- DeviceDto
- divers (13)
- Doc : carte
- Doc : espaces
- RequestForm
- API : technicians (6)
- Web : tsconfig.json
- Doc : pages-communes (2)
- CI : agent-dev (2)
- CI : agent-fix (2)
- organization.dto.ts
- IdempotencyService
- API : technicians (7)
- Doc : direction-artistique
- CreateServiceRequestDto
- divers (16)
- API : dispatch (2)
- divers (17)
- toaster.tsx
- Doc : F04-organisations-etablissements
- Doc : pages-restaurateur (2)
- CLAUDE.md
- api/package.json (2)
- API : dispatch (3)
- divers (18)
- divers (19)
- Tests e2e : on-site
- CI : tache-ia
- app/main.py (2)
- agents/orchestrator.md
- API : auth
- divers (20)
- mail.module.ts
- API : mail (4)
- admin-technicians.service.ts
- AdminOrganizationsService
- Tests e2e : dispatch
- .claude/settings.json
- Doc : F11-competences-zones-disponibilites
- CI : agent-dev (3)
- CI : agent-review
- CI : ci
- AttributeDefinitionsService
- divers (22)
- API : dispatch (4)
- CI : agent-fix (3)
- CI : ci (2)
- divers (23)
- ConfirmPasswordResetDto
- Tests e2e : service-requests
- sw.js
- CI : agent-fix (4)
- CI : guard-main
- API : dispatch (5)
- Doc : F05-journal-audit
- CI : gen_agent_dev.py
- CI : agent-dev (4)
- kitchn-design/SKILL.md
- Tests e2e : equipment
- notifications-list.tsx
- tests/test_main.py (2)
- CI : deploy
- API : catalog (4)
- notifications.e2e-spec.ts
- Doc : 0004-authentification-sessions
- Doc : F12-notifications
- CI : agent-review (2)
- CI : ci (3)
- CI : deploy (2)
- CI : deploy (3)
- @nestjs/common
- Tests e2e : equipment-documents
- RunnerHooks
- ChangePasswordDto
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
- RefreshDto
- telegram-bridge/README.md
- CI : agent-fix (6)
- CI : ci (6)
- CI : deploy (5)
- api/AGENTS.md
- HealthModule
- Doc : chantiers-techniques
- Doc : pages-technicien (2)
- CI : agent-review (4)
- CI : agent-review (5)
- CI : ci (7)
- CI : deploy (6)
- CI : deploy (7)
- agents/developer.md
- api/nest-cli.json
- Tests e2e : mfa
- CLAUDE.md (2)
- CI : agent-dev (7)
- CI : agent-fix (7)
- api/package.json (3)
- API : permissions
- API : quotes (3)
- Doc : pages-communes (3)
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
4. `CurrentAuth` - 126 edges
5. `PrismaService` - 115 edges
6. `OrganizationAccess` - 94 edges
7. `RequireOrganizationPermission()` - 81 edges
8. `@nestjs/swagger` - 73 edges
9. `RequirePermission()` - 59 edges
10. `AuthenticatedOnly()` - 54 edges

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

## Communities (217 total, 24 thin omitted)

### Community 0 - "quotes.service.ts"
Cohesion: 0.05
Nodes (47): asQuotesSystem(), REQUEST_ID_HEADER, RequestContext, requestContext, RequestContextMiddleware, resolveRequestId(), SystemContext, ADR-0007 (+39 more)

### Community 1 - "Admin : utilisateurs"
Cohesion: 0.04
Nodes (17): AccessTokenGuard, AuthService, EmailVerificationService, INVALID_VERIFICATION_TOKEN(), MfaCipher, INVALID_CODE(), MfaService, auth (+9 more)

### Community 2 - "mfa.controller.ts"
Cohesion: 0.10
Nodes (8): AuthenticatedRequest, AuthThrottlerGuard, MfaCodeDto, MfaRecoverDto, MfaSetupDto, MfaStatusDto, MfaVerifyResultDto, MfaController

### Community 3 - "Modules NestJS racine"
Cohesion: 0.12
Nodes (17): AdminModule, AuditModule, AuthModule, ADR-0010, CatalogModule, DispatchModule, EquipmentModule, FilesModule (+9 more)

### Community 4 - "Périmètre des affectations"
Cohesion: 0.05
Nodes (12): ScopeSource, PrismaService, AuditService, AssignmentScopeResolver, OfferScopeResolver, EquipmentScopeResolvers, OrganizationAccessGuard, OrganizationAccessService (+4 more)

### Community 5 - "@nestjs/swagger"
Cohesion: 0.16
Nodes (10): ClientInfo, DEVICE_TYPES, DeviceTypeValue, ConfirmEmailVerificationDto, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, PHONE_PATTERN, class-transformer (+2 more)

### Community 6 - "Tests e2e : amorçage"
Cohesion: 0.06
Nodes (29): AppModule, configureApp(), ApiError, DEFAULT_ERRORS, HttpExceptionFilter, INTERNAL_ERROR, isApiError(), Account (+21 more)

### Community 7 - "AuthContext"
Cohesion: 0.14
Nodes (13): AuthContext, CurrentAuth, Idempotent(), toPage(), ASSIGNMENT_READ, ASSIGNMENT_UPDATE, EQUIPMENT_MANAGE, MeOrganizationsController (+5 more)

### Community 9 - "service-request.dto.ts"
Cohesion: 0.17
Nodes (14): AssignmentSummaryDto, DispatchProgressDto, PaginatedServiceRequestsDto, PriceIncreaseDto, REQUEST_STATUSES, RequestEquipmentRefDto, RequestRefDto, RequestStatusValue (+6 more)

### Community 10 - ".openRound"
Cohesion: 0.16
Nodes (9): nextZone(), shouldNotify(), shouldProposeIncrease(), now, settings, waveEnd(), ZONE_ORDER, zoneForDistance() (+1 more)

### Community 11 - "ApiException"
Cohesion: 0.06
Nodes (18): ApiException, AdminUsersService, setup(), ACCOUNT_SUSPENDED(), INVALID_CREDENTIALS(), INVALID_REFRESH_TOKEN(), INCLUDE, INVITATION_NOT_FOUND() (+10 more)

### Community 12 - "Organisations et membres"
Cohesion: 0.11
Nodes (9): ChangeMemberRoleDto, InvitationDto, InviteMemberDto, MemberDto, MemberPermissionsDto, PaginatedMembersDto, SetMemberPermissionsDto, OrganizationsController (+1 more)

### Community 13 - "Web : formulaires de compte"
Cohesion: 0.12
Nodes (25): ACCOUNT_MESSAGES, accountValidators, optionalMax(), required(), failure(), GENERIC, isDocumentType(), loadDocumentTypes() (+17 more)

### Community 14 - "Workflow deploy-bridge"
Cohesion: 0.05
Nodes (47): concurrency, cancel-in-progress, group, env, environment, if, name, needs (+39 more)

### Community 15 - ".list"
Cohesion: 0.11
Nodes (6): NotificationDto, NotificationsQueryDto, PaginatedNotificationsDto, UnreadCountDto, NotificationsController, toNotificationDto()

### Community 16 - "Web : inscription technicien"
Cohesion: 0.09
Nodes (38): SignupSteps(), DocumentsStep(), initialSubmit, RemoveDocument(), SubmitDossier(), UploadRow(), documentState(), Dossier() (+30 more)

### Community 17 - "Workflow agent-publish"
Cohesion: 0.04
Nodes (45): GH_TOKEN, PR_URL, PUSH_TOKEN, REPO, RESULT_FILE, RUN_URL, USING_APP, run_id (+37 more)

### Community 18 - "admin-organization.dto.ts"
Cohesion: 0.21
Nodes (6): AdminOrganizationDetailDto, AdminOrganizationDto, AdminOrganizationQueryDto, ORGANIZATION_STATUSES, PaginatedAdminOrganizationsDto, ORGANIZATION_TYPES

### Community 20 - "requests-list.tsx"
Cohesion: 0.11
Nodes (32): error(), GET(), NO_STORE, ADR-0013, filterHref(), first(), metadata, Requests() (+24 more)

### Community 21 - "apiFetch"
Cohesion: 0.06
Nodes (57): isLoginResponse(), login(), LoginResponse, LoginState, MESSAGES, ADR-0004, initialState, LoginForm() (+49 more)

### Community 22 - "Doc : modèle de données"
Cohesion: 0.07
Nodes (42): Table files, Table notifications (dedupe_key), Table assignment_positions, Table assignments, Table diagnostic_reports, Table dispatch_rounds, Table dispatch_settings, Modèle de données (+34 more)

### Community 23 - "Web : pages publiques"
Cohesion: 0.06
Nodes (52): display, metadata, text, guarantees, HomePage(), InterventionTicket(), metadata, technicianPoints (+44 more)

### Community 24 - "Web : dépendances"
Cohesion: 0.06
Nodes (44): eslintConfig, dependencies, class-variance-authority@^0.7.1, idb-keyval@^6.3.0, lucide-react@^1.79.0, next@16.4.6, react@19.3.0, react-aria-components@^1.22.1 (+36 more)

### Community 25 - "Workflow agent-autofix"
Cohesion: 0.05
Nodes (41): env, if, runs-on, steps, timeout-minutes, concurrency, cancel-in-progress, group (+33 more)

### Community 26 - "Justificatifs d'équipement"
Cohesion: 0.08
Nodes (12): EquipmentDocumentsController, ADR-0008, DOCUMENT_INCLUDE, DocumentRow, EquipmentDocumentsService, toDto(), DOCUMENT_KINDS, DownloadLinkDto (+4 more)

### Community 27 - "API : dépendances"
Cohesion: 0.07
Nodes (38): author, description, devDependencies, @nestjs/cli@^12.0.0, @nestjs/schematics@^12.0.0, @nestjs/testing@^12.0.1, oxlint@^1.58.0, oxlint-tsgolint@^7.0.2001 (+30 more)

### Community 28 - "service-requests.service.ts"
Cohesion: 0.12
Nodes (22): allowedActions(), AttachmentRow, DETAIL_INCLUDE, equipmentDisplayName(), increasedFee(), REQUEST_CANCEL, REQUEST_CREATE, SUMMARY_INCLUDE (+14 more)

### Community 29 - "Docker Compose local"
Cohesion: 0.05
Nodes (39): build, depends_on, environment, ports, condition, environment, healthcheck, image (+31 more)

### Community 30 - "Doc : sécurité et RLS"
Cohesion: 0.07
Nodes (38): 404 pour ressource hors périmètre, Répliques en lecture asynchrones, ADR 0007 Row-Level Security, OrganizationAccessGuard, Contexte de requête AsyncLocalStorage, RlsPool (pose app.user_id par connexion), Row-Level Security des organisations, Fonctions SECURITY DEFINER (user_organization_ids…) (+30 more)

### Community 31 - "Doc : pages admin"
Cohesion: 0.05
Nodes (37): GET /v1/me/permissions, A01 /admin/securite, A02 /admin/verification, A03 /admin, A10 /admin/utilisateurs, A11 /admin/utilisateurs/{id}, A12 /admin/organisations, A13 /admin/organisations/{id} (+29 more)

### Community 32 - "Idempotence et créations"
Cohesion: 0.16
Nodes (3): RequireOrganizationPermission(), TravelFeeEstimateQueryDto, ServiceRequestsController

### Community 33 - "pagination.ts"
Cohesion: 0.08
Nodes (21): DEFAULT_LIMIT, MAX_LIMIT, Page, Paginated, DETAIL_PAGE, BrandsService, EstablishmentsService, toData() (+13 more)

### Community 34 - "Admin : catalogue"
Cohesion: 0.21
Nodes (4): RequirePermission(), AdminCatalogController, toCategoryDto(), CategoryDto

### Community 35 - "Devis : créneaux et montants"
Cohesion: 0.16
Nodes (11): ServiceRequestDto, DetailRow, ATTACHMENT_NOT_FOUND(), conflict(), formatEuros(), isUniqueViolation(), NO_PRICE_INCREASE(), NOT_EDITABLE() (+3 more)

### Community 36 - "Doc : carte et règles à valider"
Cohesion: 0.11
Nodes (23): F16 Intervention, compte rendu et clôture, F17 Paiement initial et suivi financier, F24 Administration opérationnelle et litiges, F25 Gestion financière avancée, F13 Demande d'intervention et tarification du déplacement, Frais de déplacement (base x zone x urgence), Barème versionné travel_fee_settings, Urgence URGENT / NORMAL / SCHEDULED (+15 more)

### Community 37 - "buttonVariants"
Cohesion: 0.10
Nodes (25): RootError(), metadata, NotFound(), metadata, Page(), DraftPrefill, EquipmentOption, NewRequestForm() (+17 more)

### Community 38 - "Admin : rôles"
Cohesion: 0.10
Nodes (7): AdminRolesController, AssignRoleDto, PermissionDto, RoleDto, SetRolePermissionsDto, UserRolesDto, RoleWithPermissions

### Community 39 - "Devis : délais"
Cohesion: 0.18
Nodes (10): QuoteStatusValue, conflict(), deadlineNotices(), euros(), isUniqueViolation(), NOT_ALLOWED(), QUOTE_NOT_FOUND(), QuotesService (+2 more)

### Community 40 - "API : technicians"
Cohesion: 0.20
Nodes (4): AdminTechniciansController, AdminTechnicianProfileDto, DecisionReasonDto, toDocumentTypeDto()

### Community 41 - "(restaurateur)/layout.tsx"
Cohesion: 0.07
Nodes (44): GET(), dayFormat, Home(), HomePage(), HomeSkeleton(), metadata, CustomerLayout(), CustomerSpace() (+36 more)

### Community 42 - "API : geocoding"
Cohesion: 0.11
Nodes (19): Geocoder, GeocodingUnavailableError, GeoPoint, PostalAddress, ADR-0009, GeocoderChoice, resolveGeocoder(), ADR-0009 (+11 more)

### Community 43 - "new-request-form.tsx"
Cohesion: 0.05
Nodes (61): CatalogOption, ChoiceRow(), FormProps, money, Section(), SYMPTOMS, ADR-0013, undoKeep() (+53 more)

### Community 44 - "divers"
Cohesion: 0.19
Nodes (3): Public(), AuthController, clientInfo()

### Community 45 - "idempotency/idempotency.ts"
Cohesion: 0.16
Nodes (16): @nestjs/core@^12.0.1, canonical(), FingerprintFile, FingerprintInput, IDEMPOTENCY_KEY_HEADER, IDEMPOTENCY_LOCK_SECONDS, IDEMPOTENCY_TTL_DAYS, IDEMPOTENT_REPLAYED_HEADER (+8 more)

### Community 46 - "divers (2)"
Cohesion: 0.12
Nodes (7): LibraryDto, LibraryNameDto, LibrariesController, isUniqueViolation(), LibrariesService, NAME_TAKEN(), toDto()

### Community 47 - "restaurateur/signup-form.tsx"
Cohesion: 0.06
Nodes (53): failure(), GENERIC, mapValidationErrors(), optional(), postJson(), readValues(), signupCustomer(), SignupState (+45 more)

### Community 48 - "Doc : vue-ensemble"
Cohesion: 0.07
Nodes (29): ADR 0003 Stack de production marketplace CHR, Monorepo npm workspaces, NestJS (monolithe modulaire), Next.js 16 BFF, PostgreSQL 16 + PostGIS, Prisma 7 (adapter-pg), Socket.IO (adaptateur Redis), Stripe Connect (à étudier) (+21 more)

### Community 49 - "database/database-config.ts"
Cohesion: 0.07
Nodes (26): buildPoolConfig(), CLOUD_SQL_LOGIN_SCOPE, CONNECTION_TIMEOUT_MS, DB_SCHEMA, IamCredentials, iamUserFromEmail(), iam, stripSchemaParam() (+18 more)

### Community 50 - "API : catalog"
Cohesion: 0.12
Nodes (15): BRAND_NAME_TAKEN(), BRAND_NOT_FOUND(), isUniqueViolation(), toAdminBrandDto(), toBrandDto(), AdminBrandDto, AdminBrandQueryDto, BrandDto (+7 more)

### Community 51 - "OrganizationAccess"
Cohesion: 0.10
Nodes (19): CreateEquipmentDto, EquipmentDto, EquipmentController, allowedActions(), dataOf(), EQUIPMENT_INCLUDE, EquipmentRow, stateOf() (+11 more)

### Community 52 - "totp.ts"
Cohesion: 0.15
Nodes (19): base32Decode(), base32Encode(), generateRecoveryPhrase(), generateTotpSecret(), normalizeRecoveryPhrase(), otpauthUrl(), RFC_SECRET, RFC-6238 (+11 more)

### Community 53 - "API : mail"
Cohesion: 0.11
Nodes (17): EMAIL_VERIFICATION_PATH, EMAIL_VERIFICATION_TTL_MS, MailPasswordResetNotifier, PASSWORD_RESET_PATH, PasswordResetNotifier, PasswordResetRecipient, ADR-0010, MailConfig (+9 more)

### Community 54 - "app/main.py"
Cohesion: 0.12
Nodes (16): build_issue(), comment_issue(), confirm_shutdown(), create_issue(), gcp(), github(), handle_callback(), handle_message() (+8 more)

### Community 55 - "CI : action"
Cohesion: 0.07
Nodes (29): default, description, required, default, description, required, default, description (+21 more)

### Community 56 - "Tests e2e : idempotency"
Cohesion: 0.09
Nodes (15): Account, Auth, idOf(), newOven(), OTHER_PNG, PNG, site(), E2E_RUNTIME_ROLE (+7 more)

### Community 57 - "CI : agent-dev"
Cohesion: 0.07
Nodes (28): APP_TOKEN, DEV1, DEV2, DEV3, DOC, DOC_SUMMARY, GH_TOKEN, HAS_APP (+20 more)

### Community 58 - "CI : agent-fix"
Cohesion: 0.07
Nodes (28): APP_TOKEN, BRANCH_NAME, DEV1, DEV2, DEV3, DOC, GH_TOKEN, HAS_APP (+20 more)

### Community 59 - "api/package.json"
Cohesion: 0.07
Nodes (28): dependencies, argon2@^0.45.2, bullmq@6.7.7, class-transformer@^0.5.1, class-validator@^0.15.1, google-auth-library@^11.3.4, @google-cloud/storage@^8.4.0, ioredis@5.11.1 (+20 more)

### Community 60 - "api/tsconfig.json"
Cohesion: 0.07
Nodes (25): compilerOptions, rootDir, exclude, extends, include, compilerOptions, allowSyntheticDefaultImports, declaration (+17 more)

### Community 61 - "Doc : 0006-acces-base-moindre-privilege"
Cohesion: 0.10
Nodes (23): Cloud Run (my-api, my-web-app), ADR 0001 Architecture générale, Deux projets Google Cloud dev et prod + Terraform, Workload Identity Federation (sans clé), Schéma PostgreSQL app, ADR 0002 Migrations Prisma Migrate et Cloud Run Job, Vérification prisma migrate diff en e2e, Cloud Run Job my-api-migrate (+15 more)

### Community 62 - "tests/test_main.py"
Cohesion: 0.20
Nodes (21): message(), post(), press(), sent_texts(), test_launch_button_from_stranger_is_ignored(), test_launch_button_sets_label(), test_message_creates_issue_without_label(), test_partial_failure_is_reported() (+13 more)

### Community 63 - "divers (3)"
Cohesion: 0.08
Nodes (5): PaginationQueryDto, AuditController, AuditLogDto, AuditLogQueryDto, PaginatedAuditLogsDto

### Community 64 - "auth.service.ts"
Cohesion: 0.11
Nodes (18): UNIQUE_VIOLATION, ADR-0004, AuthResponseDto, SessionDto, TokensDto, BrandWithTypes, WITH_TYPES, CatalogErrors (+10 more)

### Community 65 - "API : technicians (2)"
Cohesion: 0.09
Nodes (16): DocumentAlertsService, formatDate(), message(), TECHNICIAN_DOCUMENTS_PATH, MaintenanceProcessor, Compliance, ComplianceStatus, DeadlineStage (+8 more)

### Community 66 - "divers (4)"
Cohesion: 0.09
Nodes (19): AdminPricingController, coefficient(), TravelFeeQuoteDto, TravelFeeSettingsDto, UpdateTravelFeeSettingsDto, URGENCIES, invalid(), PRICING_MANAGE (+11 more)

### Community 67 - "TechniciansService"
Cohesion: 0.10
Nodes (11): TechnicianProfileDto, MeTechnicianController, DocumentRow, ProfileRow, startOfToday(), canArchive(), conflict(), INVALID_SIRET() (+3 more)

### Community 68 - "API : technicians (4)"
Cohesion: 0.10
Nodes (16): AvailabilityDto, CoverageReadinessDto, CreateTimeOffDto, GeoPointDto, MAX_RADIUS_KM, MIN_RADIUS_KM, ReplaceSkillsDto, ServiceAreaDto (+8 more)

### Community 69 - "UpdateEstablishmentDto"
Cohesion: 0.15
Nodes (7): CreateEstablishmentDto, EstablishmentMembersDto, EstablishmentOptionalFieldsDto, ListEstablishmentsQueryDto, PaginatedEstablishmentsDto, SetEstablishmentMembersDto, UpdateEstablishmentDto

### Community 70 - "Doc : F01-socle-nestjs"
Cohesion: 0.09
Nodes (21): F00 Socle technique, GET /health (contrat CI et déploiement), GET /version, F01 Socle NestJS de l'API, Job Cloud Run my-api-migrate, Contrat OpenAPI /docs (hors production), Rôle PostgreSQL app_runtime (sans droit de structure), GET /dbup (+13 more)

### Community 71 - "API : notifications"
Cohesion: 0.09
Nodes (21): DISPATCH_QUEUE, MAIL_QUEUE, MAINTENANCE_QUEUE, QUOTES_QUEUE, resolveRedisOptions(), ADR-0010, DISPATCH_SWEEP_EVERY_MS, DISPATCH_SWEEP_JOB (+13 more)

### Community 72 - "divers (5)"
Cohesion: 0.12
Nodes (21): UUID, AdminEquipmentTypeQueryDto, AllowedValuesFields, AttributeDefinitionDto, CategoryRefDto, CategoryTreeDto, CreateAttributeDefinitionDto, CreateCategoryDto (+13 more)

### Community 73 - "CI : security-scan"
Cohesion: 0.08
Nodes (24): runs-on, steps, timeout-minutes, jobs, gitleaks-history, name, on, schedule (+16 more)

### Community 74 - "CI : test-gcp-auth"
Cohesion: 0.08
Nodes (24): default, description, options, required, type, environment, jobs, whoami (+16 more)

### Community 75 - "divers (6)"
Cohesion: 0.19
Nodes (4): AuthenticatedOnly(), OnlineStatusDto, TechnicianCoverageDto, MeTechnicianCoverageController

### Community 76 - "Doc : api"
Cohesion: 0.09
Nodes (20): allowed_actions calculé par l'API, Authentification Bearer access token, Route /dbup, Conventions de l'API, Format d'erreur unique {detail, code}, Route /health, Contrat OpenAPI (@nestjs/swagger), Pagination limit/offset {items,total} (+12 more)

### Community 77 - "Doc : pages-communes"
Cohesion: 0.10
Nodes (22): A22 /admin/justificatifs, POST /v1/admin/technician-document-types, GET /v1/legal-documents/current, GET /v1/technician-document-types, P03 /inscription (choix du profil), /inscription/restaurateur, /inscription/technicien, P10 /bienvenue (+14 more)

### Community 78 - "Doc : pages-restaurateur"
Cohesion: 0.10
Nodes (24): POST /v1/invitations/{id}/accept, Ajout express d'équipement, Espace restaurateur, GET /v1/equipment/{id}, GET /v1/organizations/{org}/equipment, GET /v1/organizations/{org}/establishments, GET /v1/organizations/{org}/quotes?awaiting_decision=true (API à prévoir), Navigation de l'espace restaurateur (+16 more)

### Community 79 - "scripts/migrate.mjs"
Cohesion: 0.16
Nodes (13): client, [email, roleCode = 'SUPER_ADMIN'], grantRuntimeRole(), ADR-0006, prismaBin, probeTcp(), result, runtimeUser() (+5 more)

### Community 80 - "history.service.ts"
Cohesion: 0.05
Nodes (39): DatePrecision, formatDate(), invalid(), parseDate(), truncateDate(), DATE_PRECISIONS, DatePrecisionValue, ThermalClassValue (+31 more)

### Community 81 - "worker.module.ts"
Cohesion: 0.11
Nodes (7): DatabaseModule, DispatchProcessor, MailModule, QuotesModule, ADR-0010, ADR-0011, ADR-0012

### Community 82 - "divers (7)"
Cohesion: 0.09
Nodes (3): AcceptLegalDocumentsDto, LegalDocumentDto, LegalController

### Community 83 - "files.service.ts"
Cohesion: 0.07
Nodes (24): contentDisposition(), FileStorage, SIGNED_URL_TTL_MS, SignedUrl, ADR-0008, ACCEPTED_TYPES, AcceptedMimeType, ascii() (+16 more)

### Community 84 - "API : catalog (3)"
Cohesion: 0.19
Nodes (6): byPosition(), CatalogService, build(), isUniqueViolation(), toEquipmentTypeDto(), EquipmentTypeDetailDto

### Community 85 - "admin-user.dto.ts"
Cohesion: 0.20
Nodes (7): AdminUserDetailDto, AdminUserDto, AdminUserOrganizationDto, AdminUserQueryDto, PaginatedAdminUsersDto, SuspensionReasonDto, USER_STATUSES

### Community 87 - "QuoteDto"
Cohesion: 0.22
Nodes (4): ChooseSlotDto, QuoteDto, QuotesController, customerViewer()

### Community 88 - "Web : components.json"
Cohesion: 0.09
Nodes (21): aliases, components, hooks, lib, ui, utils, iconLibrary, menuAccent (+13 more)

### Community 89 - "divers (9)"
Cohesion: 0.13
Nodes (5): AdminDispatchController, DISPATCH_MANAGE, toDto(), DispatchSettingsDto, UpdateDispatchSettingsDto

### Community 90 - "API : dispatch"
Cohesion: 0.25
Nodes (5): AssignmentsService, conflict(), NOT_ASSIGNED_TECHNICIAN(), OUT_OF_SCOPE(), AssignedRequestRow

### Community 91 - "divers (10)"
Cohesion: 0.10
Nodes (15): CreateDiagnosisDto, CreateQuoteDto, LINE_KINDS, MAX_QUOTE_LINES, MAX_QUOTE_SLOTS, QUOTE_STATUSES, QuoteHistoryEntryDto, QuoteLineDto (+7 more)

### Community 92 - "divers (11)"
Cohesion: 0.14
Nodes (20): UUID, AdminTechnicianQueryDto, AdminTechnicianSummaryDto, ComplianceDto, CreateDocumentTypeDto, DocumentTypeDto, DocumentTypesQueryDto, DownloadLinkDto (+12 more)

### Community 93 - "Doc : F07-catalogue"
Cohesion: 0.12
Nodes (17): Caractéristiques dynamiques, CatalogService.attributeSpecs(), Catalogue Chaud / Froid, Classe thermique HOT / COLD, Types d'équipements, F07 Catalogue Chaud / Froid, validateAttributeValues(), Délégation equipment.manage (+9 more)

### Community 94 - "Doc : pages-technicien"
Cohesion: 0.11
Nodes (20): assignment_id à renvoyer par l'API (à prévoir), Carte : fournisseur à décider (ADR), Espace technicien, GET /v1/me/assignments, GET /v1/me/offers, GET /v1/me/technician-profile/coverage, Interrupteur « En ligne / Hors ligne », POST /v1/me/technician-profile/time-off (+12 more)

### Community 96 - "equipment.dto.ts"
Cohesion: 0.09
Nodes (15): CreateEquipmentBatchDto, EquipmentBatchItemDto, EquipmentEventDto, EquipmentFieldsDto, EquipmentQueryDto, EquipmentTypeRefDto, ISSUE_FREQUENCIES, MoveEquipmentDto (+7 more)

### Community 97 - "API : quotes (2)"
Cohesion: 0.15
Nodes (14): customerActions(), DeadlineState, DeadlineStep, deadlineSteps(), hundredths(), LineInput, lineTotal(), MAX_SLOT_DAYS_AHEAD (+6 more)

### Community 99 - "divers (13)"
Cohesion: 0.09
Nodes (3): LegalService, UpdateMeDto, MeController

### Community 100 - "Doc : carte"
Cohesion: 0.18
Nodes (15): Modèle de fiche de fonctionnalité, Carte des fonctionnalités, F18 Interventions planifiées, F19 Partage des bibliothèques, F20 Gestion avancée des équipements, F21 Planning technicien, F22 Messagerie liée à une demande, F23 Avis et qualité de service (+7 more)

### Community 101 - "Doc : espaces"
Cohesion: 0.13
Nodes (16): ADR 0004 authentification et sessions, allowed_actions, Contexte de session, Contrôle à l'entrée de chaque espace (layout.tsx), Espaces du front, GET /v1/me, GET /v1/me/organizations, Organisation active (cookie kitchn_org) (+8 more)

### Community 102 - "RequestForm"
Cohesion: 0.26
Nodes (14): RequestForm(), addSymptom(), cancelSend(), changeEstablishment(), clear(), clearGraceTimers(), confirmSend(), forgetNewEquipment() (+6 more)

### Community 103 - "API : technicians (6)"
Cohesion: 0.20
Nodes (3): TimeOffDto, TechnicianCoverageService, toTimeOffDto()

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

### Community 108 - "organization.dto.ts"
Cohesion: 0.25
Nodes (6): CreateOrganizationDto, MyOrganizationDto, OrganizationDto, OrganizationFieldsDto, PaginatedMyOrganizationsDto, UpdateOrganizationDto

### Community 109 - "IdempotencyService"
Cohesion: 0.19
Nodes (3): IdempotencyInterceptor, IdempotencyModule, IdempotencyService

### Community 110 - "API : technicians (7)"
Cohesion: 0.15
Nodes (14): departmentFromPostalCode(), DEPARTMENTS, isMetropolitanDepartment(), METROPOLITAN_DEPARTMENTS, ServiceAreaRow, TechnicianCandidate, TIME_ZONE, TimeOffRow (+6 more)

### Community 111 - "Doc : direction-artistique"
Cohesion: 0.14
Nodes (7): Annexe : Human Art Direction, Anti-AI Design Ruleset, Direction artistique : règles de design, Skill kitchn-design, GET /v1/organizations/{org}/service-requests, R01 /demandes, Front web : plan du site, Skill kitchn-design

### Community 112 - "CreateServiceRequestDto"
Cohesion: 0.32
Nodes (4): CancelServiceRequestDto, CreateServiceRequestDto, ServiceRequestQueryDto, UpdateServiceRequestDto

### Community 114 - "API : dispatch (2)"
Cohesion: 0.14
Nodes (8): ArrivalDto, AssignedPlaceDto, AssignedRequestDto, AssignmentListDto, PositionDto, OFFER_STATUSES, OfferPlaceDto, PaginatedOffersDto

### Community 115 - "divers (17)"
Cohesion: 0.17
Nodes (4): DiagnosisDto, DIAGNOSIS_NOT_FOUND(), toDiagnosisDto(), TechnicianQuotesController

### Community 116 - "toaster.tsx"
Cohesion: 0.19
Nodes (13): dismissToast(), emit(), EMPTY, ICONS, items, listeners, subscribe(), Toaster() (+5 more)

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

### Community 121 - "API : dispatch (3)"
Cohesion: 0.22
Nodes (3): asDispatchSystem(), Tx, DispatchService

### Community 123 - "divers (19)"
Cohesion: 0.17
Nodes (3): AdminQuoteSettingsController, QuoteSettingsDto, toDto()

### Community 124 - "Tests e2e : on-site"
Cohesion: 0.14
Nodes (11): Account, Assignment, Auth, PDF, PNG, Quote, randomSiret(), register() (+3 more)

### Community 125 - "CI : tache-ia"
Cohesion: 0.12
Nodes (15): description, label, options, placeholder, value, body, attributes, id (+7 more)

### Community 126 - "app/main.py (2)"
Cohesion: 0.26
Nodes (14): power_configured(), public_services(), run_service_url(), set_database(), set_ingress(), change(), set_min_instances(), setting() (+6 more)

### Community 127 - "agents/orchestrator.md"
Cohesion: 0.17
Nodes (14): Orchestrator agent (project lead, 40 turns), PR body template (Résumé, Impact, Tests, Migration, Documentation, Points d'attention), Secret flagged by reviewer stops everything, Local mode vs GitHub Actions planner-only mode, ADR list 0001-0012, Documentation index, Feature sheets F00-F15, Web front docs (espaces, pages, direction artistique) (+6 more)

### Community 128 - "API : auth"
Cohesion: 0.11
Nodes (13): ACCESS_TOKEN_TTL_SECONDS, authRateLimit(), resolveJwtSecret(), resolveMfaEncryptionKey(), SESSION_ABSOLUTE_TTL_MS, SESSION_IDLE_TTL_MS, ADR-0004, AccessTokenPayload (+5 more)

### Community 130 - "mail.module.ts"
Cohesion: 0.11
Nodes (16): DisabledMailer, ADR-0010, ADR-0010, BullMqMailQueue, InlineMailQueue, MAIL_ATTEMPTS, MailQueue, ADR-0010 (+8 more)

### Community 131 - "API : mail (4)"
Cohesion: 0.15
Nodes (8): bootstrap(), resolveMailConfig(), ADR-0010, isWorkerProcess(), ADR-0010, bootstrap(), ADR-0010, WorkerModule

### Community 132 - "admin-technicians.service.ts"
Cohesion: 0.10
Nodes (26): ADMIN_ACTIONS, ADMIN_INCLUDE, AdminProfileRow, AdminTechniciansService, AUDIT_OF, DOCUMENT_NOT_FOUND(), documentActions(), NOT_FOUND() (+18 more)

### Community 134 - "Tests e2e : dispatch"
Cohesion: 0.15
Nodes (10): Account, Auth, Offer, PDF, randomSiret(), register(), ServiceRequest, Settings (+2 more)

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

### Community 140 - "AttributeDefinitionsService"
Cohesion: 0.32
Nodes (3): AttributeDefinitionsService, checkShape(), toAttributeDefinitionDto()

### Community 142 - "API : dispatch (4)"
Cohesion: 0.20
Nodes (10): ArrivalRule, ArrivalState, arrivalState(), ArrivalStep, Coordinates, distanceMeters(), nextArrivalStep(), rule (+2 more)

### Community 143 - "CI : agent-fix (3)"
Cohesion: 0.14
Nodes (14): COMMENT_ON, DATABASE_URL, DEV_BUDGET, DEV_MODEL, DOC_BUDGET, DOC_MODEL, PLAN_BUDGET, PLAN_MODEL (+6 more)

### Community 144 - "CI : ci (2)"
Cohesion: 0.24
Nodes (14): steps, steps, steps, id, if, name, run, uses (+6 more)

### Community 145 - "divers (23)"
Cohesion: 0.15
Nodes (6): files(), IGNORED, offenders, ROOTS, API_VERSION, HealthController

### Community 147 - "Tests e2e : service-requests"
Cohesion: 0.15
Nodes (6): Account, Auth, HistoryEntry, Page, PNG, ServiceRequest

### Community 148 - "sw.js"
Cohesion: 0.38
Nodes (5): cacheable(), cacheFirst(), CONNECTED, ADR-0013, networkFirst()

### Community 149 - "CI : agent-fix (4)"
Cohesion: 0.15
Nodes (13): POSTGRES_DB, POSTGRES_HOST_AUTH_METHOD, POSTGRES_USER, pipeline, if, runs-on, services, timeout-minutes (+5 more)

### Community 150 - "CI : guard-main"
Cohesion: 0.15
Nodes (12): HEAD_BRANCH, jobs, only-from-dev, name, on, pull_request, runs-on, steps (+4 more)

### Community 151 - "API : dispatch (5)"
Cohesion: 0.23
Nodes (5): OfferDto, OfferQueryDto, OffersService, toOfferDto(), UNAVAILABLE()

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

### Community 156 - "Tests e2e : equipment"
Cohesion: 0.18
Nodes (4): Account, Auth, Equipment, Page

### Community 157 - "notifications-list.tsx"
Cohesion: 0.07
Nodes (53): GET(), ADR-0013, dateTimeFormat, listHref(), NotificationRow(), NotificationsList(), markAllRead(), markRead() (+45 more)

### Community 158 - "tests/test_main.py (2)"
Cohesion: 0.20
Nodes (5): calls(), fake_github(), cloud(), fake_gcp(), FakeResponse

### Community 159 - "CI : deploy"
Cohesion: 0.18
Nodes (10): concurrency, cancel-in-progress, group, jobs, name, on, push, permissions (+2 more)

### Community 160 - "API : catalog (4)"
Cohesion: 0.27
Nodes (8): AttributeError, AttributeSpec, AttributeValue, AttributeValues, isEmpty(), MAX_TEXT_VALUE_LENGTH, specs, validateAttributeValues()

### Community 161 - "notifications.e2e-spec.ts"
Cohesion: 0.10
Nodes (12): pg@^8.23.1, Account, Auth, Entry, Page, PDF, Account, Auth (+4 more)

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

### Community 168 - "@nestjs/common"
Cohesion: 0.10
Nodes (14): AUTHENTICATED_ONLY_KEY, OrganizationPermissionRequirement, REQUIRED_ORGANIZATION_PERMISSION_KEY, REQUIRED_PERMISSION_KEY, IS_PUBLIC_KEY, DatabaseHealthController, DATABASE_UNAVAILABLE, DatabaseHealthService (+6 more)

### Community 169 - "Tests e2e : equipment-documents"
Cohesion: 0.22
Nodes (6): Account, Auth, Document, PDF, PNG, ADR-0008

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

### Community 190 - "Doc : pages-technicien (2)"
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

### Community 199 - "Tests e2e : mfa"
Cohesion: 0.47
Nodes (4): login(), register(), Session, toSession()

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

### Community 206 - "API : permissions"
Cohesion: 0.70
Nodes (3): MyPermissionsDto, OrganizationPermissionScopeDto, PermissionScopeDto

### Community 208 - "Doc : pages-communes (3)"
Cohesion: 0.40
Nodes (5): Navigation (en-tête commun, menus d'espace), GET /v1/me/notifications, GET /v1/me/notifications/unread-count, P13 /notifications, POST /v1/me/notifications/{id}/read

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
- **297 isolated node(s):** `GH_TOKEN`, `ADR-0006`, `ADR-0006`, `ADR-0007`, `ADR-0007` (+292 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1919 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **24 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `goNext()` connect `restaurateur/signup-form.tsx` to `API : dispatch (3)`?**
  _High betweenness centrality (0.196) - this node is a cross-community bridge._
- **What connects `GH_TOKEN`, `ADR-0006`, `ADR-0006` to the rest of the system?**
  _297 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `quotes.service.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.04895104895104895 - nodes in this community are weakly interconnected._
- **Why does `CustomerSignupForm()` connect `restaurateur/signup-form.tsx` to `Web : inscription technicien`, `buttonVariants`, `Web : pages publiques`?**
  _High betweenness centrality (0.196) - this node is a cross-community bridge._
- **Should `Admin : utilisateurs` be split into smaller, more focused modules?**
  _Cohesion score 0.04316780266147355 - nodes in this community are weakly interconnected._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `GET /v1/organizations/{org}/quotes?awaiting_decision=true (API à prévoir)` and `R00 /accueil`?**
  _Edge tagged AMBIGUOUS (relation: references) - confidence is low._
- **What is the exact relationship between `Carte : fournisseur à décider (ADR)` and `T04 /technicien/zone`?**
  _Edge tagged AMBIGUOUS (relation: references) - confidence is low._