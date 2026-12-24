import { fileURLToPath } from 'node:url';

import { Firestore } from '@google-cloud/firestore';

import { ApprovalService } from './approvals/approval-service.js';
import { BaselineService } from './baselines/baseline-service.js';
import { WorkflowExecutor } from './approvals/workflow-executor.js';
import { loadConfig } from './config.js';
import { GcpCollectors } from './diagnostics/collectors.js';
import { Diagnoser } from './diagnostics/diagnoser.js';
import { GoogleGcpHttp } from './gcp/http.js';
import { FirestoreIncidentRepository } from './incidents/firestore-repository.js';
import { GooglePushVerifier } from './ingestion/push-auth.js';
import { restartableServices, rollbackOnlyServices, runnableJobs } from './llm/catalogue.js';
import { VertexGeminiModel } from './llm/vertex-gemini.js';
import { BridgeNotifier, GoogleIdTokenPoster } from './notify/bridge-notifier.js';
import { jsonLogger } from './observability/logger.js';
import { installProcessGuards } from './observability/process-guards.js';
import { Decider } from './policy/decider.js';
import { loadPolicies } from './policy/policy.js';
import { buildServer } from './server.js';
import { VerificationService } from './verification/verifier.js';

// Point d'entrée du service Cloud Run sre-agent : réception et registre (lot 2), diagnostic par le modèle
// (lot 3, si LLM_MODEL est renseigné ; contexte enrichi et outils d'enquête au lot 3 bis), décision par le moteur
// de règles (lot 4), diagnostic et décision envoyés sur Telegram, exécution par workflow après approbation du
// propriétaire (lot 5, niveau L2, si le pont Telegram est configuré).

installProcessGuards(jsonLogger);
const config = loadConfig();
// Règles versionnées : un fichier absent ou invalide arrête le démarrage
const policies = loadPolicies(config.policyDir ?? fileURLToPath(new URL('../policies/', import.meta.url)));
if (!policies.environments[config.env]) throw new Error(`policies: environnement ${config.env} absent`);
const repository = new FirestoreIncidentRepository(
  new Firestore({ projectId: config.projectId, ignoreUndefinedProperties: true }),
);
const targets = {
  cloudRunServices: config.cloudRunServices,
  readOnlyCloudRunServices: ['my-api-worker'],
  rollbackOnlyCloudRunServices: rollbackOnlyServices(config.env),
  restartableCloudRunServices: restartableServices(config.env),
  runnableCloudRunJobs: runnableJobs(config.env),
  cloudSqlInstances: config.cloudSqlInstances,
};
const decider = new Decider(policies, repository, jsonLogger, {
  env: config.env,
  configLevel: config.autonomyLevel,
  allowlist: targets,
});
const http = new GoogleGcpHttp();
const notifier = config.bridge.url
  ? new BridgeNotifier(config.bridge.url, new GoogleIdTokenPoster(config.bridge.audience), jsonLogger)
  : undefined;
const model = config.llm.model
  ? new VertexGeminiModel(http, {
      projectId: config.projectId,
      location: config.llm.location,
      model: config.llm.model,
      maxOutputTokens: config.llm.maxOutputTokens,
    })
  : null;
const collectors = new GcpCollectors(http);
// Configuration de référence des services (restore_cloud_run_config) : le premier projet surveillé est celui
// de l'application
const baselines = new BaselineService({
  repository,
  collectors,
  logger: jsonLogger,
  project: config.monitoredProjects[0] ?? '',
  region: config.appRegion,
  services: config.cloudRunServices,
});
const diagnoser = new Diagnoser(model, collectors, repository, jsonLogger, {
  env: config.env,
  appRegion: config.appRegion,
  targets,
  budgetMs: config.llm.budgetMs,
  dailyMaxCalls: config.llm.dailyMaxCalls,
  dailyMaxTokens: config.llm.dailyMaxTokens,
  components: policies.components,
  // Lot 3 bis : 5 h d'observation ; enquête du modèle limitée à 6 lectures, 15 s gardées pour la réponse finale
  lookbackMinutes: 300,
  maxToolCalls: 6,
  toolReserveMs: 15_000,
  notifier,
}, decider);

const executor = new WorkflowExecutor(http, config.projectId, config.workflowsRegion);
// Vérification après action (top de Cloud Scheduler toutes les 5 min, et battement) : lecture seule
const verification = new VerificationService({
  repository,
  executor,
  collectors,
  logger: jsonLogger,
  notifier,
  thresholds: policies.thresholds.verification,
  project: config.monitoredProjects[0] ?? '',
  region: config.appRegion,
});

// Approbations : seulement si le compte du pont et l'audience sont configurés (sinon routes fermées)
const approvals =
  config.bridge.serviceAccount && config.bridge.approvalAudience
    ? {
        verifier: new GooglePushVerifier(config.bridge.approvalAudience, config.bridge.serviceAccount),
        service: new ApprovalService({
          repository,
          executor,
          logger: jsonLogger,
          policyVersion: policies.version,
          configLevel: config.autonomyLevel,
          actionLockMinutes: policies.thresholds.limits.action_lock_minutes,
          // Sous le délai de requête de Cloud Run (120 s) et celui du pont
          executionDeadlineMs: 95_000,
          baselines,
          verification: policies.thresholds.verification,
        }),
      }
    : undefined;

const server = buildServer({
  repository,
  verifier: new GooglePushVerifier(config.pushAudience, config.pushServiceAccount),
  logger: jsonLogger,
  monitoredProjects: config.monitoredProjects,
  diagnoser,
  baselines,
  verification,
  approvals,
});

server.listen(config.port, () => {
  jsonLogger.log('INFO', 'agent_started', {
    env: config.env,
    autonomyLevel: config.autonomyLevel,
    notifications: notifier ? 'telegram' : 'désactivées',
    approvals: approvals ? 'ouvertes' : 'fermées',
    monitoredProjects: config.monitoredProjects,
    model: model?.name ?? 'désactivé',
    policyVersion: policies.version,
  });
  repository.recordPolicyVersion(policies.version, policies.sources, new Date()).catch((error: unknown) => {
    jsonLogger.log('WARNING', 'policy_version_not_recorded', {
      error: error instanceof Error ? error.message.slice(0, 200) : 'unknown',
    });
  });
});

// Cloud Run envoie SIGTERM avant d'arrêter l'instance : finir les requêtes en cours
process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
});
