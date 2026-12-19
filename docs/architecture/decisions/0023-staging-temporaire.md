# ADR 0023 : environnement de préproduction temporaire (staging à la demande)

- **Date** : 2026-12-19
- **Statut** : **principe accepté par le propriétaire le 2026-12-19** (pas de staging permanent ; un staging temporaire pour les runbooks que dev ne peut pas tester). La mise en œuvre ci-dessous est **proposée** ; rien n'est en place. `infra/` et `.github/` sont réservés aux humains.
- **ADR liés** : 0018 (agent SRE : un projet par environnement), 0021 (runbooks), 0022 (autonomie progressive), 0024 (durabilité des files Redis).

## Contexte
- `dev` sert déjà de préproduction : la CI lance les tests e2e, et rien ne passe sur `main` sans validation du propriétaire.
- Un staging permanent coûterait une base, un Redis et un worker de plus en continu, et du temps d'entretien, pour un gain faible à cette taille.
- Mais `dev` est plus léger que la prod, et certains runbooks de l'agent SRE (ADR 0021) n'y sont pas testables :
  - restauration à un instant précis (PITR) : activée seulement en prod ;
  - migration sur un volume de données proche de la prod ;
  - comportements liés aux instances minimales (0 en dev, 1 en prod) et à la fréquence des tests de disponibilité.
- Un runbook ne doit jamais s'exécuter pour la première fois en prod.

## Décision proposée

### Un projet `staging`, vide la plupart du temps
- Un projet Google Cloud dédié (par exemple `kitchn-staging`), créé **une fois** par un humain, avec son bucket d'état Terraform et ses API activées. Vide, il ne coûte rien de notable.
- `infra/envs/staging/main.tf` reprend le **module `app`** de dev et prod, avec les **réglages de la prod** : instances minimales à 1, PITR activé, même version de Redis et même configuration (ADR 0024).
- Une variable `state` pilote trois états :

| État | Ce qui existe | Coût |
|---|---|---|
| `off` | projet, bucket d'état, dépôt d'images | quasi nul |
| `sleeping` | base Cloud SQL **arrêtée** (`activation_policy = NEVER`), services Cloud Run à 0 instance ; Redis **supprimé** (Memorystore ne se met pas en pause, et il est vide de toute façon) | stockage de la base seulement |
| `on` | tout, comme la prod | celui d'une prod, au prorata des heures |

- Le module `app` devra accepter ces réglages (politique d'activation de la base, Redis facultatif, instances minimales du worker) : modification de `infra/modules/app`, à faire par un humain.

### En quelques clics : un workflow GitHub manuel
- `.github/workflows/staging.yml`, lancé depuis l'onglet **Actions → Staging → Run workflow** :
  - `action` : `create`, `wake`, `sleep` ou `destroy` ;
  - `image` : par défaut la dernière image validée en dev (même image promue, pas de nouvelle construction) ;
  - `data` : `seed` (base vide migrée, puis jeu de données fictif) ou `prod-backup` (dernière sauvegarde de prod restaurée, voir plus bas) ;
  - `ttl_hours` : durée de vie, 8 heures par défaut, 24 au plus.
- Le workflow utilise un **environnement GitHub protégé** `staging` : approbation du propriétaire avant chaque exécution.
- Il applique Terraform (`state` voulu), lance le Job de migration, déploie les services et pose sur le projet une étiquette `expires_at`.
- **Arrêt automatique** : un workflow planifié (toutes les heures) remet en `sleeping` tout staging dont `expires_at` est passé, et prévient sur Telegram. Une alerte de budget est posée sur le projet staging.
- Seul un humain lance ce workflow. Les agents de développement ne déploient jamais (CLAUDE.md), et l'agent SRE ne crée pas d'environnement.

### Données
- **Par défaut : données fictives** (`data = seed`). Aucune donnée réelle.
- **`prod-backup`, réservé aux runbooks de restauration et aux migrations risquées** : la base de staging contient alors des **données réelles d'utilisateurs**. Règles :
  - accès limité au propriétaire, mêmes protections que la prod (réseau privé, IAM) ;
  - durée de vie de 24 heures au plus, puis `destroy` (pas seulement `sleeping`) ;
  - **aucun envoi sortant** : e-mails coupés, notifications vers un canal de test ;
  - l'agent SRE de test n'envoie au modèle que la liste blanche de champs de l'ADR 0019, comme en prod.
  - Restauration d'une sauvegarde de prod dans une instance d'un autre projet : possible avec Cloud SQL, à ma connaissance ; à vérifier avant la première utilisation (droits entre projets, versions).

### Place de l'agent SRE
- Pour une campagne de tests, l'agent du projet AIOps de dev (`kitchn-aiops-dev`, ADR 0018) est **réactivé** et pointé vers staging, puis remis en veille avec staging.
- Le **mode observation** de l'ADR 0022 s'applique d'abord : l'agent propose, l'humain valide ; puis exécution réelle du runbook sur staging.
- Un runbook n'est activé en prod qu'après un passage réussi en dev, ou en staging s'il dépend de ce que dev n'a pas. La fiche du runbook indique où il a été testé et quand.

## Conséquences
- Coût nul la plupart du temps, celui d'une prod pendant quelques heures par campagne de tests.
- Travail humain unique : création du projet, adaptation du module `app`, écriture des deux workflows et de l'environnement GitHub protégé.
- La copie de données réelles est un traitement de données personnelles : à mentionner dans le registre des traitements, avec sa durée de vie de 24 heures.
- Les différences restantes entre staging et prod (taille de la machine si elle est réduite, trafic absent) sont écrites dans chaque runbook concerné.
