# ADR 0019 : agent SRE, modèle de langage Claude via Vertex AI

- **Date** : 2026-12-19
- **Statut** : **accepté par le propriétaire le 2026-12-19**, sauf la facturation (point ouvert ci-dessous). Aucun accès Vertex AI n'est configuré.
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
- Le client (`llm/vertex-client.ts`) est le **seul** module qui connaît Vertex AI ; le reste de l'agent appelle une interface « diagnostiquer(contexte) → décision ». Changer de modèle ou de fournisseur ne touche que ce module (et un nouvel ADR).

### Contrat d'entrée et de sortie
- **Entrée** structurée (JSON) : incident, service, environnement, alerte et sa documentation (ADR 0016), métriques résumées, extraits de journaux **filtrés et masqués**, déploiements récents, historique des incidents du service, **liste des runbooks autorisés pour ce cas** (identifiants et paramètres permis).
- **Sortie** : un objet JSON validé par un **schéma strict** (Zod, objet strict : tout champ inconnu est refusé) : `diagnosis` (valeur d'une liste fermée), `severity`, `confidence` (0 à 1), `action` (identifiant de runbook du catalogue, ou `none`, ou `escalate`), `target` (ressource de la liste autorisée), `parameters` (selon le schéma du runbook), `requires_approval`, `reasoning_summary` (texte court, affiché à l'humain, jamais exécuté).
- **Toute sortie invalide** (JSON mal formé, champ inconnu, action ou cible hors liste) = **aucune action** et escalade. Pas de nouvelle tentative de « réparation » de la réponse au-delà d'une relance.
- `confidence` n'est **jamais** une autorisation : c'est une condition parmi d'autres du moteur de règles (seuil minimal par runbook).

### Données envoyées au modèle
- **Règle du propriétaire (2026-12-19)** : l'envoi au modèle, y compris hors Union européenne, est accepté **seulement si les données ne contiennent rien sur les utilisateurs** : métriques et journaux **des composants** uniquement.
- Conséquence : une **liste blanche de champs**, pas un masquage a posteriori. Sont envoyés : métriques (taux d'erreur, latence, instances, CPU, mémoire, connexions), métadonnées des révisions et déploiements, état des services, journaux système des composants (démarrage, arrêt, plantage, dépassement mémoire, échec de sonde, opérations Cloud SQL) et, pour les journaux de requêtes, seulement **méthode, code de réponse, latence, route sans paramètres ni identifiants**. **Jamais** : le texte libre des journaux de l'application, une URL complète, une adresse IP, un identifiant d'utilisateur ou d'organisation, un corps de requête, un secret.
- Un filtre de contrôle refuse l'envoi si un motif de donnée personnelle (adresse électronique, numéro, UUID) subsiste ; l'incident est alors traité sans modèle.
- Les journaux contiennent du texte saisi par des utilisateurs : il peut contenir des **instructions malveillantes** (injection de consignes). Le prompt système le signale, l'entrée est encadrée comme donnée, et surtout la sécurité ne dépend pas du modèle : le moteur de règles et les workflows refusent tout ce qui sort du catalogue (ADR 0021).

### Pannes du modèle
Délai par appel, relances limitées avec attente croissante, puis : incident marqué « diagnostic indisponible », **aucune action**, alerte humaine habituelle (ADR 0016). Une panne de Vertex AI ne bloque ni la réception ni l'enregistrement des alertes.

### Facturation : pas d'abonnement Claude (point ouvert)
- **Compte Google Cloud gratuit** : à ma connaissance, l'essai gratuit (crédit de bienvenue) ne couvre pas les modèles partenaires du Model Garden comme Claude, qui demandent un **compte de facturation payant** (passage du compte d'essai à un compte payant ; le crédit restant est conservé). Les quotas des modèles Claude d'un projet neuf peuvent aussi être à zéro et doivent être demandés. À vérifier dans la console (Model Garden, activation du modèle) avant le lot 3.
Le propriétaire souhaite rattacher l'agent à son compte Claude, limité par l'abonnement, l'agent ne tournant qu'occasionnellement.
- Un appel par **Vertex AI** est facturé sur le **compte de facturation Google Cloud** du projet, à la consommation : il ne passe pas par un abonnement Claude.
- Un abonnement Claude (Pro, Max, Team…) sert à un usage humain dans les applications Claude et Claude Code ; un service de production qui appelle le modèle sans personne derrière relève de l'API (Vertex AI, ou l'API Anthropic avec une clé et un crédit prépayé). À confirmer dans les conditions d'Anthropic avant de trancher.
- Vu l'usage occasionnel (quelques incidents par mois), le coût à la consommation est faible ; le plafond par jour appliqué par l'agent et un budget Google Cloud dédié encadrent la dépense.

## Conséquences
- Nouveau sous-traitant (Anthropic, via Google) qui reçoit des extraits de journaux de production : à mentionner dans `securite.md` (sous-traitants) et la politique de confidentialité, une fois l'ADR accepté.
- Coût variable selon le nombre d'incidents et la taille du contexte : un plafond de jetons par incident et par jour est fixé en configuration, suivi dans le tableau de bord de l'agent (plan, phase 6).
- Les alertes de budget Google Cloud **ne plafonnent pas** la dépense : le plafond par jour est appliqué par l'agent lui-même (au-delà : diagnostic sans modèle, escalade).
