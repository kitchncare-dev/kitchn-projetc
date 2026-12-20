# ADR 0022 : agent SRE, autonomie progressive et mise en production

- **Date** : 2026-12-19
- **Statut** : **accepté par le propriétaire le 2026-12-20**. Démarrage en L1 partout : configuration du service figée à L1, `permissions.yaml` et certification des runbooks en L1 (lot 4). Le niveau se règle dans `apps/sre-agent/policies/permissions.yaml` (pas de dossier `config/`).
- **ADR liés** : 0018, 0020, 0021.

## Contexte
Un agent qui agit sur la production doit gagner la confiance par des preuves : d'abord observer, puis proposer, puis agir seul sur un petit nombre de cas bien connus.

## Décision proposée

### Trois niveaux, par environnement et par runbook
| Niveau | Comportement | Condition pour passer au suivant |
|---|---|---|
| **L1** Observation | Réception, diagnostic, proposition enregistrée et envoyée à l'humain. **Aucune action.** | Diagnostics jugés justes par le propriétaire sur une période et un nombre d'incidents fixés (réels ou simulés) |
| **L2** Supervision humaine | L'action autorisée par le moteur de règles est **proposée** sur Telegram (boutons Approuver / Refuser, délai d'expiration) ; exécutée seulement après approbation | Taux de réussite et absence d'incident causé par l'agent sur la période fixée ; procédure d'arrêt d'urgence testée |
| **L3** Autonomie contrôlée | Seuls les runbooks **certifiés** pour L3 s'exécutent seuls ; les autres restent en L2 | — |

- Démarrage : **L1 partout**. Dev puis prod.
- L3 visé d'abord pour `rollback_cloud_run` et `scale_cloud_run`, puis à décider runbook par runbook. `cloud_sql_scale` reste en L2.
- Le niveau est une donnée de configuration versionnée (`apps/sre-agent/policies/permissions.yaml`, par environnement) ; le **niveau effectif** est le plus bas entre la configuration, le runbook et l'interrupteur.
- L'approbation L2 réutilise le pont Telegram existant (nouvelles commandes, `ops/`, humain). Une approbation est liée à un incident et à une action précis, à usage unique, avec expiration.

### Tests avant chaque niveau
- **Scénarios simulés** (staging ou dev) : hausse du taux d'erreurs Cloud Run, saturation CPU, connexions Cloud SQL en hausse, latence dégradée, échec de déploiement, composant indisponible.
- **Scénarios négatifs** : action interdite proposée par le modèle ; JSON invalide ; deux alertes identiques simultanées ; notification Pub/Sub rejouée ; échec d'un workflow ; perte d'accès à Vertex AI ; remédiation qui aggrave le problème ; interrupteur coupé pendant une action.
- Les remédiations réelles se testent **d'abord sur un environnement non productif**. Le dépôt n'a pas d'environnement staging : dev en tient lieu, ou un staging est créé (à trancher, voir plan).

### Critères de réussite (avant de déclarer l'agent opérationnel)
- 100 % des actions exécutées sont auditées.
- Aucune action hors catalogue ne peut être exécutée (prouvé par test).
- Une alerte rejouée ne déclenche pas de seconde remédiation.
- L'agent sait refuser quand le contexte manque.
- Une erreur du modèle ne provoque jamais d'action par défaut.
- L'interrupteur fonctionne sans le modèle et sans l'agent.
- Toute remédiation est suivie d'une vérification.
- Les coûts du modèle et de l'infrastructure sont mesurés.

## Conséquences
- Le passage d'un niveau à l'autre est une décision du propriétaire, consignée dans ce dossier (mise à jour de cet ADR ou nouvel ADR).
- Tant que L3 n'est pas atteint, l'humain reste dans la boucle de chaque modification de la production, comme aujourd'hui.
