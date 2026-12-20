import type { Logger } from './logger.js';

// Promesses rejetées sans gestionnaire. La bibliothèque Firestore (google-gax) en laisse passer une, en plus de
// rejeter l'appel lui-même, quand elle ne peut pas obtenir d'identifiants : par défaut, Node arrête alors le
// processus, et un incident d'authentification ferait tomber tout l'agent. Chaque appel de l'agent gère déjà
// son erreur (réponse 503 et nouvelle livraison par Pub/Sub, décision refusée) : on journalise et on continue.

export function installProcessGuards(logger: Logger, target: NodeJS.Process = process): void {
  target.on('unhandledRejection', (reason: unknown) => {
    logger.log('ERROR', 'unhandled_rejection', {
      error: reason instanceof Error ? reason.message.slice(0, 200) : String(reason).slice(0, 200),
    });
  });
}
