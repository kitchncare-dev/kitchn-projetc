# ADR 0019 : agent SRE, modèle de langage Claude via Vertex AI

- **Date** : 2026-12-19
- **Statut** : **proposé**, à valider par le propriétaire. Aucun accès Vertex AI n'est configuré.
- **ADR lié** : 0018 (architecture), 0021 (le modèle propose, le moteur de règles décide).

## Contexte
L'agent SRE a besoin d'un modèle de langage pour lire une alerte et son contexte (métriques, journaux, déploiements récents, runbooks disponibles) et proposer un diagnostic et une action. C'est un **nouveau sous-traitant** : la règle du dépôt impose un ADR validé par l'humain.

## Décision proposée

### Fournisseur et mode d'accès
- **Claude Opus 5.5** (identifiant `claude-opus-5-5`), via **Vertex AI / Model Garden**, en mode **géré par Google** (Google-managed) : appel par l'API Vertex AI du projet AIOps, authentification par l'identité du compte de service `sre-agent-sa` (rôle `roles/aiplatform.user`, ADR 0020), facturation sur le compte Google Cloud, sans clé d'API.
- Le mode géré par Anthropic n'est pas retenu.

### À vérifier avant le lot 3 (non vérifié ici)
- **Disponibilité régionale** : le modèle dans une région européenne, ou un point d'accès européen multi-région, de préférence proche de `europe-west9`. Si seul un point d'accès hors Union européenne existe, l'envoi de journaux de production hors UE est une décision du propriétaire.
- **Conditions de traitement des données** : rétention, usage pour l'entraînement, journalisation des requêtes côté Vertex AI.
- **Quotas** Vertex AI du projet (requêtes et jetons par minute) et leur relèvement.
- **Tarif** en vigueur (entrée et sortie par million de jetons, différence entre point d'accès régional et multi-région) : les chiffres de la feuille de route d'origine sont à confirmer sur la page de tarification Vertex AI.

### Le modèle n'est jamais codé en dur
- Identifiant du modèle, région, point d'accès, nombre maximal de jetons, délai et nombre de relances : **dans la configuration par environnement** (`config/<env>.yaml`), pas dans le code.
- Le client (`llm/vertex_client.py`) est le **seul** module qui connaît Vertex AI ; le reste de l'agent appelle une interface « diagnostiquer(contexte) → décision ». Changer de modèle ou de fournisseur ne touche que ce module (et un nouvel ADR).

### Contrat d'entrée et de sortie
- **Entrée** structurée (JSON) : incident, service, environnement, alerte et sa documentation (ADR 0016), métriques résumées, extraits de journaux **filtrés et masqués**, déploiements récents, historique des incidents du service, **liste des runbooks autorisés pour ce cas** (identifiants et paramètres permis).
- **Sortie** : un objet JSON validé par un **schéma strict** (Pydantic, `extra="forbid"`) : `diagnosis` (valeur d'une liste fermée), `severity`, `confidence` (0 à 1), `action` (identifiant de runbook du catalogue, ou `none`, ou `escalate`), `target` (ressource de la liste autorisée), `parameters` (selon le schéma du runbook), `requires_approval`, `reasoning_summary` (texte court, affiché à l'humain, jamais exécuté).
- **Toute sortie invalide** (JSON mal formé, champ inconnu, action ou cible hors liste) = **aucune action** et escalade. Pas de nouvelle tentative de « réparation » de la réponse au-delà d'une relance.
- `confidence` n'est **jamais** une autorisation : c'est une condition parmi d'autres du moteur de règles (seuil minimal par runbook).

### Données envoyées au modèle
- Les journaux de l'application peuvent contenir des données personnelles (adresses électroniques, adresses postales, noms, numéros) : ils sont **masqués avant l'envoi** (motifs connus, champs nommés), tronqués et limités en nombre de lignes. Jamais de secret, de jeton ou de corps de requête complet.
- Les journaux contiennent du texte saisi par des utilisateurs : il peut contenir des **instructions malveillantes** (injection de consignes). Le prompt système le signale, l'entrée est encadrée comme donnée, et surtout la sécurité ne dépend pas du modèle : le moteur de règles et les workflows refusent tout ce qui sort du catalogue (ADR 0021).

### Pannes du modèle
Délai par appel, relances limitées avec attente croissante, puis : incident marqué « diagnostic indisponible », **aucune action**, alerte humaine habituelle (ADR 0016). Une panne de Vertex AI ne bloque ni la réception ni l'enregistrement des alertes.

## Conséquences
- Nouveau sous-traitant (Anthropic, via Google) qui reçoit des extraits de journaux de production : à mentionner dans `securite.md` (sous-traitants) et la politique de confidentialité, une fois l'ADR accepté.
- Coût variable selon le nombre d'incidents et la taille du contexte : un plafond de jetons par incident et par jour est fixé en configuration, suivi dans le tableau de bord de l'agent (plan, phase 6).
- Les alertes de budget Google Cloud **ne plafonnent pas** la dépense : le plafond par jour est appliqué par l'agent lui-même (au-delà : diagnostic sans modèle, escalade).
