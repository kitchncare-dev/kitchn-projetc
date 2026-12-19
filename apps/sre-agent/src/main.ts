import { Firestore } from '@google-cloud/firestore';

import { loadConfig } from './config.js';
import { FirestoreIncidentRepository } from './incidents/firestore-repository.js';
import { GooglePushVerifier } from './ingestion/push-auth.js';
import { jsonLogger } from './observability/logger.js';
import { buildServer } from './server.js';

// Point d'entrée du service Cloud Run sre-agent (lots 1 et 2 : réception et registre, aucune action).

const config = loadConfig();
const server = buildServer({
  repository: new FirestoreIncidentRepository(new Firestore({ projectId: config.projectId })),
  verifier: new GooglePushVerifier(config.pushAudience, config.pushServiceAccount),
  logger: jsonLogger,
  monitoredProjects: config.monitoredProjects,
});

server.listen(config.port, () => {
  jsonLogger.log('INFO', 'agent_started', {
    env: config.env,
    autonomyLevel: config.autonomyLevel,
    monitoredProjects: config.monitoredProjects,
  });
});

// Cloud Run envoie SIGTERM avant d'arrêter l'instance : finir les requêtes en cours
process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
});
