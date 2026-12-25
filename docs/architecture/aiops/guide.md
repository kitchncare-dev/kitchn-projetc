# Agent SRE : guide et liste des runbooks

État au 2026-12-25. Ce guide explique ce que fait l'agent et ce qu'il couvre. Les règles qui font foi sont dans `apps/sre-agent/policies/*.yaml` ; les fiches détaillées dans l'ADR 0021 ; l'historique du chantier dans `README.md` (ce dossier).

## En bref
- L'agent reçoit les alertes de Cloud Monitoring, cherche la cause avec Gemini et propose **une** action sur Telegram.
- Il n'agit **qu'en dev**, et **seulement après « Approuver »** (niveau L2). Aucune action n'est automatique aujourd'hui.
- **Prod** : pas d'agent déployé. Les alertes de prod arrivent, un humain les traite (`../procedures-incident.md`).

## Déroulé d'un incident
1. **Alerte** : Cloud Monitoring l'envoie par Pub/Sub ; l'agent l'enregistre (Firestore).
2. **Diagnostic** : l'agent lit les composants concernés sur les 5 dernières heures (configuration, révisions, métriques, erreurs masquées). Gemini rend une cause, une gravité, une confiance et au plus une action, prise dans une liste fermée.
3. **Décision** : le moteur de règles, sans modèle, accepte ou refuse. Le modèle n'a jamais le dernier mot.
4. **Approbation** : message Telegram avec « Approuver » et « Refuser », valable 15 minutes.
5. **Exécution** : un workflow Google Cloud par type d'action ; il revérifie la cible, l'interrupteur et la maintenance.
6. **Vérification** : toutes les 5 minutes, pendant 1 h au plus. Verdict envoyé sur Telegram : rétabli ou échec. Un échec ne déclenche aucune autre action.

## Runbooks en place
### Lecture seule (rien à approuver)
| Runbook | Ce qu'il lit | Cibles |
|---|---|---|
| `cloud_run_diagnostic` | Révisions, trafic, erreurs, journaux système | `my-api`, `my-web-app`, `my-api-worker` |
| `cloud_sql_diagnostic` | État, palier et opérations de l'instance, sans connexion à la base | `monapp-dev-db` |

Ces lectures sont déjà faites pendant le diagnostic : elles n'ont pas de workflow.

### Actions (dev, toujours après approbation)
| Runbook | Ce qu'il fait | Cibles | Quand | Confiance min. | Limites principales |
|---|---|---|---|---|---|
| `rollback_cloud_run` | Remet la révision précédente, sans redéployer | API, front, worker | Régression après un déploiement | 85 % | Déploiement de moins de 2 h avant l'incident ; révision visée saine au moins 30 min |
| `scale_cloud_run` | Augmente les instances | API, front | Surcharge de trafic | 80 % | Minimum 3 au plus, maximum 10 au plus |
| `restore_cloud_run_config` | Remet l'accès public et les instances à la dernière configuration validée | API, front | Erreur de configuration | 80 % | Référence de moins de 14 jours (`/valider`) |
| `restart_cloud_run` | Redémarre à l'identique | worker | Worker arrêté, panne d'une dépendance | 80 % | Dernière révision prête et servant tout le trafic |
| `limit_cloud_run_instances` | Baisse le maximum d'instances | API | Base saturée par les connexions | 80 % | Jamais sous 2 ; à remonter à la main |
| `cloud_sql_scale` | Passe au palier supérieur | `monapp-dev-db` | Base saturée | 80 % | 2 crans au plus ; la base redémarre et coûte plus cher ; reporter `db_tier` dans Terraform |
| `run_cloud_run_job` | Relance un job, sans paramètre | `file-scanner-signatures` | Tâche planifiée en échec | 80 % | Aucune exécution en cours ; 1 fois par heure |

L'agent peut aussi ne rien faire, ou **prévenir un humain** (`escalate`).

**État des essais** : les workflows sont créés dans Google Cloud. `restart_cloud_run`, `limit_cloud_run_instances`, `cloud_sql_scale` et `run_cloud_run_job` n'ont encore jamais tourné sur un incident.

## Ce que l'agent couvre, alerte par alerte
| Alerte | Se déclenche quand | Actions possibles |
|---|---|---|
| Base (/dbup) ou front injoignable | Échec vu de plusieurs régions | Retour arrière, restauration de la configuration |
| Erreurs serveur de l'API | Plus de 5 % de 5xx sur 5 min | Retour arrière, restauration, palier de la base |
| Lenteur de l'API | p95 au-dessus de 2 s pendant 10 min | Plus d'instances, palier de la base |
| Pic d'erreurs dans les journaux | Plus de 20 erreurs en 5 min sur un service | Retour arrière |
| Worker arrêté | Aucune instance pendant 10 min | Redémarrage, retour arrière |
| Balayages du worker arrêtés | Plus aucune tâche d'une minute | Redémarrage, retour arrière |
| Base : connexions presque épuisées | Plus de 18 connexions pendant 5 min | Moins d'instances de l'API, palier de la base |
| Base : processeur ou mémoire | Plus de 80 % ou 90 % pendant 15 min | Palier de la base |
| Base : disque | Plus de 80 % | Diagnostic seulement (le disque grandit seul) |
| Redis : mémoire | Plus de 80 % pendant 15 min | Diagnostic ; redémarrage si le worker est en cause |
| Migration échouée | Job de migration en échec | Diagnostic seulement : une migration ne se rejoue jamais seule |
| Signatures antivirus en échec ou périmées | Job en échec, ou plus de 48 h | Relance du job |
| Analyses antivirus en retard | Fichiers en attente depuis plus d'1 h | Relance du job ou redémarrage du worker, selon la cause |
| Fichier infecté | Fichier bloqué | Information : le fichier est déjà bloqué |

Les alertes antivirus n'existent que si l'antivirus est activé (`file_scanner_enabled`, coupé en dev à ce jour). L'action dépend de la cause trouvée : ce tableau donne les possibilités, pas une réponse garantie.

## Ce que l'agent ne fait pas
- Relancer une migration, toucher aux données ou se connecter à la base.
- Modifier le code, déployer, changer des droits ou des secrets.
- Agrandir Redis, changer les instances du worker, réduire le palier de la base.
- Remonter seul la capacité après une baisse, ou la redescendre après une hausse.
- Traiter une panne de fournisseur (e-mails, carte, adresses) ou un problème de droits : diagnostic, puis humain.
- Surveiller les parcours du site : un bouton absent ou une page mal affichée ne déclenche aucune alerte.

## Garde-fous
- **Interrupteur** : `/sre_off` bloque tout. Absent ou illisible, il est considéré comme activé.
- **Fréquence** : 1 action par cible et par heure, 6 par jour au total.
- **Disjoncteur** : après 3 échecs en 6 h, plus aucune action jusqu'à `/sre_rearmer`.
- **Maintenance** : pendant un `/shutdown`, ni diagnostic ni action.
- **Double contrôle** : cibles limitées par les règles **et** par les droits Google Cloud.
- **Vie privée** : e-mails, identifiants, IP, téléphones et jetons sont masqués avant tout envoi au modèle (ADR 0019).
- **Doute ou erreur** : refus, et un humain est prévenu.

## Commandes Telegram
| Commande | Effet |
|---|---|
| `/sre_on` | Autorise l'exécution des actions approuvées |
| `/sre_off` | Arrêt d'urgence |
| `/sre_rearmer` | Réarme le disjoncteur |
| `/valider` | Enregistre la configuration actuelle comme référence |
| `/sre_fin_maintenance` | Lève la maintenance si `/start_all` ne l'a pas fait |

## Tenir ce guide à jour
Toute PR qui modifie `apps/sre-agent/policies/` ou une alerte de `infra/modules/observability/` met à jour les tableaux ci-dessus.
