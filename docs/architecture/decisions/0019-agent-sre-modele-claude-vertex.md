# ADR 0019 : agent SRE, modèle de langage via Vertex AI (Gemini d'abord, Claude au lancement)

- **Date** : 2026-12-19
- **Statut** : **accepté par le propriétaire le 2026-12-19**, facturation comprise : **Gemini sur Vertex AI** jusqu'au lancement du service, puis bascule vers Claude un peu avant le lancement (décision du propriétaire, 2026-12-19). Aucun accès Vertex AI n'est configuré.
- **ADR lié** : 0018 (architecture), 0021 (le modèle propose, le moteur de règles décide).

## Contexte
L'agent SRE a besoin d'un modèle de langage pour lire une alerte et son contexte (métriques, journaux, déploiements récents, runbooks disponibles) et proposer un diagnostic et une action. C'est un **nouveau sous-traitant** : la règle du dépôt impose un ADR validé par l'humain.

## Décision proposée

### Fournisseur et mode d'accès
- **Jusqu'au lancement : Gemini sur Vertex AI** (modèle de Google, de la génération en cours, choisi au lot 3 ; identifiant en configuration). Raison : payé par le crédit de l'essai gratuit de Google Cloud, sans compte de facturation supplémentaire tant que le service n'est pas lancé. Même projet, même identité `sre-agent-sa`, même rôle `roles/aiplatform.user`, même API Vertex AI.
- **Interdit : l'API Gemini de Google AI Studio** (clé d'API, offre gratuite) : dans son offre gratuite, les échanges peuvent servir à améliorer les modèles de Google. Seul Vertex AI est utilisé.
- **Un peu avant le lancement : bascule vers Claude**, décrite ci-dessous, avec un compte de facturation payant. La bascule ne change que la configuration et `llm/` (voir « Le modèle n'est jamais codé en dur ») ; les tests de l'agent (lot 3) sont rejoués avec Claude avant d'activer la prod.
- **Claude Opus 5.5** (identifiant `claude-opus-5-5`), via **Vertex AI / Model Garden**, en mode **géré par Google** (Google-managed) : appel par l'API Vertex AI du projet AIOps, authentification par l'identité du compte de service `sre-agent-sa` (rôle `roles/aiplatform.user`, ADR 0020), facturation sur le compte Google Cloud, sans clé d'API.
- Le mode géré par Anthropic n'est pas retenu.

### À vérifier avant le lot 3 (non vérifié ici)
- **Gemini** : disponibilité du modèle retenu dans une région européenne (`europe-west1` ou `europe-west9`) ; à ma connaissance c'est le cas des modèles Gemini courants, ce qui règle la résidence des données tant qu'on l'utilise. Couverture du crédit d'essai et sa date de fin (90 jours) : à confirmer dans la console.
- **Disponibilité régionale** (Claude) : le modèle dans une région européenne, ou un point d'accès européen multi-région, de préférence proche de `europe-west9`. Si seul un point d'accès hors Union européenne existe, l'envoi de journaux de production hors UE est une décision du propriétaire.
- **Conditions de traitement des données** : rétention, usage pour l'entraînement, journalisation des requêtes côté Vertex AI.
- **Quotas** Vertex AI du projet (requêtes et jetons par minute) et leur relèvement.
- **Tarif** en vigueur (entrée et sortie par million de jetons, différence entre point d'accès régional et multi-région) : les chiffres de la feuille de route d'origine sont à confirmer sur la page de tarification Vertex AI.

### Modèle et point d'accès retenus en dev (2026-12-20)
- Essai du 2026-12-20 depuis le projet AIOps de dev : **aucun modèle Gemini n'est servi en Europe** pour ce projet (`europe-west1`, `europe-west4`, `europe-west9` et `eu` répondent 404 pour tous les modèles texte du catalogue, `gemini-2.5-flash` compris). Seul le point d'accès **global** répond.
- Décision du propriétaire : **`gemini-3.8-flash` sur le point d'accès global, pour le dev seulement**, afin de valider les lots 2 à 4. Les requêtes peuvent être traitées hors de l'Union européenne ; elles ne contiennent que des métriques et des journaux de composants de dev, sans donnée de personne (barrière `src/diagnostics/privacy.ts`).
- **Prod : non décidée.** Options : un modèle servi en Europe s'il le devient pour ce compte, Claude en région européenne (prévu au lancement), ou une décision explicite d'accepter le global pour la prod.
- Une clé de l'API Anthropic en direct n'est pas un accès Vertex AI : l'utiliser serait un autre fournisseur (nouvel ADR), et ce ne peut jamais être un jeton d'abonnement personnel.

### Le modèle n'est jamais codé en dur
- Identifiant du modèle, région, point d'accès, nombre maximal de jetons, délai et nombre de relances : **dans la configuration par environnement** (`config/<env>.yaml`), pas dans le code.
- Le dossier `llm/` est le **seul** qui connaît Vertex AI : `llm/vertex-client.ts` (appel commun), un adaptateur par famille de modèles (`llm/gemini.ts`, `llm/claude.ts` : format des messages, sortie JSON), choisi par la configuration. Le reste de l'agent appelle une interface « diagnostiquer(contexte) → décision ». La bascule Gemini → Claude ne touche que la configuration ; un autre fournisseur demande un nouvel ADR.
- Le contrat de sortie (schéma Zod) est le même pour les deux modèles : une réponse qui ne le respecte pas est refusée, quel que soit le modèle.

### Contrat d'entrée et de sortie
- **Entrée** structurée (JSON) : incident, service, environnement, alerte et sa documentation (ADR 0016), métriques résumées, extraits de journaux **filtrés et masqués**, déploiements récents, historique des incidents du service, **liste des runbooks autorisés pour ce cas** (identifiants et paramètres permis).
- **Sortie** : un objet JSON validé par un **schéma strict** (Zod, objet strict : tout champ inconnu est refusé) : `diagnosis` (valeur d'une liste fermée), `severity`, `confidence` (0 à 1), `action` (identifiant de runbook du catalogue, ou `none`, ou `escalate`), `target` (ressource de la liste autorisée), `parameters` (selon le schéma du runbook), `requires_approval`, `reasoning_summary` (texte court, affiché à l'humain, jamais exécuté).
- **Toute sortie invalide** (JSON mal formé, champ inconnu, action ou cible hors liste) = **aucune action** et escalade. Pas de nouvelle tentative de « réparation » de la réponse au-delà d'une relance.
- `confidence` n'est **jamais** une autorisation : c'est une condition parmi d'autres du moteur de règles (seuil minimal par runbook).

### Données envoyées au modèle
- **Règle du propriétaire (2026-12-19)** : l'envoi au modèle, y compris hors Union européenne, est accepté **seulement si les données ne contiennent rien sur les utilisateurs** : métriques et journaux **des composants** uniquement.
- Conséquence : une **liste blanche de champs**, pas un masquage a posteriori. Sont envoyés : métriques (taux d'erreur, latence, instances, CPU, mémoire, connexions), métadonnées des révisions et déploiements, état des services, journaux système des composants (démarrage, arrêt, plantage, dépassement mémoire, échec de sonde, opérations Cloud SQL) et, pour les journaux de requêtes, seulement **méthode, code de réponse, latence, route sans paramètres ni identifiants**. **Jamais** : le texte libre des journaux de l'application (assoupli le 2026-12-20 : texte masqué, voir plus bas), une URL complète, une adresse IP, un identifiant d'utilisateur ou d'organisation, un corps de requête, un secret.
- Un filtre de contrôle refuse l'envoi si un motif de donnée personnelle (adresse électronique, numéro, UUID) subsiste ; l'incident est alors traité sans modèle.
- Les journaux contiennent du texte saisi par des utilisateurs : il peut contenir des **instructions malveillantes** (injection de consignes). Le prompt système le signale, l'entrée est encadrée comme donnée, et surtout la sécurité ne dépend pas du modèle : le moteur de règles et les workflows refusent tout ce qui sort du catalogue (ADR 0021).

### Contexte enrichi et texte des erreurs masqué (décision du propriétaire, 2026-12-20)
Le premier diagnostic réel (alerte de disponibilité du front) était vide : l'alerte ne portait pas de nom de service, rien n'avait été collecté, et la cause (accès `ingress` interne) n'était visible que dans la configuration du service. Le propriétaire a décidé :
- **Configuration en direct** des composants concernés, lue par les API Google (Cloud Run, Cloud SQL, Memorystore), **sans fichier du dépôt** (ni Terraform, ni Dockerfile). Champs choisis un par un : accès, révision prête, conditions, instances, ressources, sondes, **noms** des variables (jamais leurs valeurs), compte de service réduit à son nom (avant « @ »), état et palier de la base, opérations récentes **sans leur auteur**, état et mémoire de Redis. Jamais d'adresse IP, de valeur de variable ni de référence de secret.
- **Rattachement de l'alerte à ses composants** par `apps/sre-agent/policies/components.yaml` (étiquettes de la ressource ou de la métrique, adresse d'un test de disponibilité, nom de la règle d'alerte), plus leurs dépendances directes ; liste fermée de composants.
- **Fenêtre de 5 heures** (métriques agrégées en une vingtaine de points, journaux, révisions).
- **Texte des erreurs de l'application envoyé, masqué** (choix « texte masqué ») : lignes de gravité WARNING et plus, 50 groupes au plus, 300 caractères par ligne. **Ceci assouplit la règle ci-dessus** (« jamais le texte libre des journaux de l'application ») : avant l'envoi, e-mails, UUID et identifiants, adresses IP, téléphones, jetons (JWT, `Bearer`, `clé=valeur` sensibles, chaînes longues), paramètres d'adresse et longs nombres sont remplacés par des repères (`<email>`, `<id>`, `<ip>`, `<phone>`, `<token>`, `<secret>`, `?<query>`, `<n>`) (`maskPersonalData`, `src/diagnostics/privacy.ts`).
  - **Précision du 2026-12-23, validée par la fusion de sa PR** : les lignes écrites sur `stderr` sont lues aussi, quelle que soit leur gravité. Cloud Run ne donne pas de gravité à un texte simple : l'erreur `JWT_SECRET est obligatoire`, qui empêchait le worker de démarrer, était écartée par le filtre. Même masquage, même contrôle final, mêmes limites (50 groupes, 300 caractères).
- **Le contrôle final reste** : une ligne où un motif subsiste après masquage est écartée ; le contexte entier est encore contrôlé avant l'appel (`skipped_pii`), et chaque résultat d'outil d'enquête (ADR 0021) l'est avant d'être rendu au modèle.
- Ce qui reste exclu : corps de requête, URL complète, en-têtes, valeurs de variables, tout champ structuré de journal autre que le message et le message d'erreur.

### Pannes du modèle
Délai par appel, relances limitées avec attente croissante, puis : incident marqué « diagnostic indisponible », **aucune action**, alerte humaine habituelle (ADR 0016). Une panne de Vertex AI ne bloque ni la réception ni l'enregistrement des alertes.

### Facturation (tranchée le 2026-12-19)
- **Avant le lancement** : Gemini sur Vertex AI, payé par le crédit d'essai de Google Cloud (modèle de Google, couvert par ce crédit, à ma connaissance ; à confirmer dans la console). À la fin du crédit (montant épuisé ou 90 jours), un compte de facturation payant devient nécessaire de toute façon.
- **Au lancement** : compte de facturation payant, puis activation de Claude dans Model Garden et demande de quotas.

Historique de la question :
- **Compte Google Cloud gratuit** : à ma connaissance, l'essai gratuit (crédit de bienvenue) ne couvre pas les modèles partenaires du Model Garden comme Claude, qui demandent un **compte de facturation payant** (passage du compte d'essai à un compte payant ; le crédit restant est conservé). Les quotas des modèles Claude d'un projet neuf peuvent aussi être à zéro et doivent être demandés. À vérifier dans la console (Model Garden, activation du modèle) avant le lot 3.
Le propriétaire souhaite rattacher l'agent à son compte Claude, limité par l'abonnement, l'agent ne tournant qu'occasionnellement.
- Un appel par **Vertex AI** est facturé sur le **compte de facturation Google Cloud** du projet, à la consommation : il ne passe pas par un abonnement Claude.
- Un abonnement Claude (Pro, Max, Team…) sert à un usage humain dans les applications Claude et Claude Code ; un service de production qui appelle le modèle sans personne derrière relève de l'API (Vertex AI, ou l'API Anthropic avec une clé et un crédit prépayé). À confirmer dans les conditions d'Anthropic avant de trancher.
- Vu l'usage occasionnel (quelques incidents par mois), le coût à la consommation est faible ; le plafond par jour appliqué par l'agent et un budget Google Cloud dédié encadrent la dépense.

## Conséquences
- Sous-traitant : Google (Gemini, avant le lancement), puis Anthropic via Google (Claude) qui reçoit des extraits de journaux de production : à mentionner dans `securite.md` (sous-traitants) et la politique de confidentialité, une fois l'ADR accepté.
- Coût variable selon le nombre d'incidents et la taille du contexte : un plafond de jetons par incident et par jour est fixé en configuration, suivi dans le tableau de bord de l'agent (plan, phase 6).
- Les alertes de budget Google Cloud **ne plafonnent pas** la dépense : le plafond par jour est appliqué par l'agent lui-même (au-delà : diagnostic sans modèle, escalade).
