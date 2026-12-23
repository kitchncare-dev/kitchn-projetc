# 0008 : Stockage des fichiers sur Cloud Storage

- **Date** : 2026-12-02
- **Statut** : acceptée (fournisseur choisi par le propriétaire le 2026-12-02 : Google Cloud)
- **Précise** : `0003-stack-marketplace.md` (ligne « Stockage de fichiers »)

## Contexte
F08 et F09 ont besoin de fichiers : photos d'un équipement, photo de sa plaque (numéro de série), documents de garantie et factures ; F10 aura les justificatifs des techniciens. Ces fichiers contiennent des données d'organisation (et parfois personnelles) : ils ne doivent jamais être publics, et un membre ne doit voir que ceux de son périmètre.
Contraintes : tout tourne sur Google Cloud (Cloud Run, Cloud SQL) ; le navigateur ne détient aucun jeton et ne parle qu'au front (BFF, ADR 0004) ; l'API applique toutes les règles d'accès.

## Décision

### Où
- **Cloud Storage**, un bucket **privé** par environnement : `<projet>-files` (`kitchn-dev-515310-files`, `kitchn-prod-515310-files`), région `europe-west9` (Paris), comme l'API et la base.
- Accès uniforme par IAM (pas d'ACL par objet), **prévention de l'accès public imposée**, suppression douce de 30 jours (filet en cas d'erreur).
- Seul le compte de l'API (`sa-app-runtime`) y accède : **créer et lire**, sans supprimer ni remplacer (ajout seul, comme en base, ADR 0006). Variable `FILES_BUCKET` sur `my-api`. Exception précisée par l'ADR 0025 (2026-12-21) : suppression des seuls médias d'intervention (préfixe `ephemeral/`, condition IAM) à l'échéance de leur rétention.

### Comment
- **Envoi** : navigateur → front (BFF) → API → bucket. L'API vérifie les droits, la **taille** (10 Mo au plus par fichier) et le **type réel** du fichier (signature des premiers octets, pas l'extension ni l'en-tête envoyé) : JPEG, PNG, WebP, HEIC et PDF. Pas d'envoi direct du navigateur vers le bucket : pas de règle CORS à ouvrir, et aucun fichier n'entre sans contrôle de l'API.
- **Nom** : chemin aléatoire `org/<organization_id>/<uuid>`, sans le nom d'origine (conservé seulement en base). Empreinte SHA-256 enregistrée.
- **Lecture** : l'API contrôle les droits puis renvoie une **URL signée V4 valable 5 minutes**. Elle la signe avec sa propre identité (droit `signBlob` sur elle-même, API IAM Credentials) : aucune clé de compte de service n'est créée ni stockée.
- **En base** : table `files` (`organization_id`, `storage_key`, nom d'origine, type, taille, empreinte, auteur, `scan_status`), avec Row-Level Security ; les documents d'équipement y renvoient (F08 / F09).
- **Bibliothèque** : `@google-cloud/storage` (client officiel ; gère la signature par IAM sur Cloud Run). Nouvelle dépendance, justifiée dans la PR de F08.
- **Local, tests et CI** : sans `FILES_BUCKET`, un stockage en mémoire est utilisé (même interface), comme pour les clés de `JWT_SECRET` ; il est **refusé** sur Cloud Run (`ENV` = `dev` ou `prod`).

### Reporté
- **Antivirus** : `scan_status` vaut `NOT_SCANNED` ; une analyse (Cloud Run Job ou service dédié) sera ajoutée avant l'ouverture des fichiers entre organisations (F10, F16). Proposition : `0028-antivirus-fichiers.md`.
- **Traitement des images** (miniatures, conversion HEIC, retrait des métadonnées EXIF dont la position GPS) : à décider avec le front ; les photos sont servies telles qu'envoyées.
- **Conservation** : un fichier suit la durée de vie de l'objet qui le porte ; pas de purge tant que la politique RGPD par donnée n'est pas fixée.

## Mise en œuvre
F08 (module `files`, `apps/api/src/modules/files/`) : `FileStorage` (Cloud Storage ou mémoire), détection du type réel, liens signés de 5 minutes ; documents d'équipement dans le module `equipment`.

## Conséquences
- Terraform (`infra/modules/app/storage.tf`) : APIs `storage` et `iamcredentials`, bucket, droits de l'API, variable `FILES_BUCKET`. À appliquer par un humain **avant** de déployer F08.
- Coût : stockage standard en région (environ 0,02 € par Go et par mois) et opérations ; négligeable au lancement.
- Les fichiers sortent de la base : une restauration de la base ne restaure pas les fichiers (et inversement). La suppression douce de 30 jours couvre les erreurs ; une sauvegarde croisée pourra être ajoutée pour la production.
