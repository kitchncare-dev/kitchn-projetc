# 0025 : Rétention courte des médias d'intervention

- **Date** : 2026-12-21
- **Statut** : proposée. Le principe et les durées ont été décidés par le propriétaire le 2026-12-21. La mise en œuvre (droit de suppression, fonctions SQL) est à relire avec la migration `media_retention`.
- **Précise** : `0008-stockage-fichiers-cloud-storage.md` (stockage en ajout seul), `0006-acces-base-moindre-privilege.md`, `0007-row-level-security.md`, `0011-contexte-systeme-dispatch.md`.

## Contexte

Les photos, et bientôt les vidéos, jointes aux demandes sont lourdes. Le propriétaire veut une rétention courte, pour ne pas saturer le stockage ni payer pour des fichiers qui ne servent plus. Ses décisions du 2026-12-21 :

- **Médias concernés** : ceux de l'intervention uniquement.
  - les pièces jointes de la demande ;
  - les photos des messages (F22) ;
  - les photos avant et après du compte rendu (F16).
- **Médias conservés** : les justificatifs des techniciens (Kbis, assurance), la photo d'accès de l'établissement, la photo de profil et les documents d'équipement.
- **Durée** : rien n'est effacé tant que la demande est ouverte. L'effacement a lieu **7 jours après la clôture** (`COMPLETED`) ou l'annulation (`CANCELLED`, y compris une demande supprimée par le restaurateur).

Contraintes existantes :

- **Pas de droit d'effacement.** Le compte `sa-app-runtime` peut seulement créer et lire dans le bucket (ADR 0008, « ajout seul »).
- **Pas de `DELETE` en base.** `app_runtime` n'a aucun droit `DELETE` (ADR 0006).
- **Isolation des organisations.** Un traitement qui parcourt toutes les organisations est bloqué par la RLS (ADR 0007).

## Décision

1. **Échéance d'un média** : la plus tardive de ces deux dates, plus 7 jours.
   - la date de clôture de sa demande, c'est-à-dire la dernière entrée de l'historique vers `COMPLETED` ou `CANCELLED` ;
   - la date d'envoi du média.

   La messagerie reste ouverte après la clôture : une photo envoyée après la clôture garde donc ses 7 jours. `NO_TECHNICIAN` n'est pas une clôture, car une relance reste possible. Une demande dans un autre statut n'est jamais concernée.

2. **Le fichier part, la fiche reste.** La ligne `app.files` est gardée et reçoit `purged_at`, ce qui garde la trace des litiges (F24) : nom, type, taille, empreinte. L'objet est effacé du bucket.
   - Le téléchargement répond **410** avec le code `media_expired`.
   - Les DTO portent `expired: true`. L'interface affiche « Média expiré » sans faire de requête.

3. **Droit d'effacement limité aux médias d'intervention.**
   - Les nouveaux médias d'intervention sont déposés sous le préfixe `ephemeral/org/{organisation}/{uuid}`. Les autres fichiers gardent `org/{organisation}/{uuid}`.
   - `sa-app-runtime` reçoit un rôle personnalisé qui contient **uniquement** `storage.objects.delete`, sous une condition IAM `resource.name.startsWith(".../objects/ephemeral/")`. Ni un justificatif ni un document d'équipement ne peuvent être effacés, même par erreur de code.
   - Les médias d'intervention déposés **avant** ce changement (préfixe `org/`) ne peuvent pas être effacés par l'API. Ils sont marqués expirés à l'échéance et ne sont plus servis, mais l'objet reste dans le bucket.
   - Un humain peut effacer ces objets une fois, à la main, **à partir de la liste donnée par la base** : `SELECT storage_key FROM app.files WHERE purged_at IS NOT NULL AND storage_key NOT LIKE 'ephemeral/%'`.
   - **Jamais par préfixe** : `org/` contient aussi les justificatifs, les documents d'équipement et les photos d'accès et de profil.

4. **Sélection et marquage en base par deux fonctions `SECURITY DEFINER`**, sur le modèle de `app.purge_deleted_notifications()`, et non par un nouveau contexte système. Le traitement est étroit et ne contient aucune règle métier à faire évoluer côté TypeScript. Un contexte système donnerait au worker la lecture de toutes les demandes.
   - `app.media_retention_due(p_limit)` renvoie les fichiers arrivés à échéance : identifiant et clé de stockage, par lots.
   - `app.mark_media_purged(p_file_ids)` pose `purged_at`. Il vérifie **de nouveau** l'échéance dans la même requête : une demande ne peut pas rouvrir aujourd'hui, mais ce garde-fou coûte peu.
   - Les deux fonctions excluent tout fichier référencé par :
     - un document d'équipement ;
     - un justificatif ;
     - une photo d'accès ;
     - une photo de profil.

   `EXECUTE` est donné à `app_runtime` seulement.

5. **Ordre des opérations.** Le worker exécute une tâche quotidienne dans la file `maintenance` (`media-retention`, 3 h 50, heure de Paris). Pour chaque fichier, il efface d'abord l'objet, puis marque la fiche.
   - Un objet déjà absent compte comme effacé.
   - Si l'effacement échoue, la fiche n'est pas marquée et le fichier est repris le lendemain.
   - Les lots sont de 200 fichiers, et une exécution traite au plus 20 lots.

## Conséquences

- **Première exécution.** Tous les fichiers existants ont une clé `org/` : la première nuit, **aucun objet n'est effacé**. Les médias d'intervention des demandes clôturées ou annulées depuis plus de 7 jours sont en revanche marqués expirés et ne sont plus servis. Leur place dans le bucket n'est libérée qu'en les effaçant à la main (point 3). Le propriétaire en est prévenu avant la fusion.
- **Délai avant le premier effacement réel.** Il faut au moins 7 jours après le déploiement avant qu'un fichier `ephemeral/` arrive à échéance. Le Terraform doit être appliqué avant ; sinon les effacements échouent, sont journalisés et repris chaque nuit.
- **Coût du filet de sécurité.** Le bucket garde un objet effacé 30 jours en suppression réversible (`soft_delete_policy`). Ce délai est facturé et protège aussi tous les autres fichiers. Il est donc conservé ; le propriétaire peut le réduire (7 jours au minimum).
- **Application du Terraform.** Le Terraform (rôle personnalisé et liaison conditionnelle) est appliqué par un humain. Tant que ce n'est pas fait, l'effacement d'un objet `ephemeral/` échoue : les fiches ne sont pas marquées et les médias restent visibles. Rien n'est perdu.
- **Vidéos.** Les vidéos à venir suivent la même règle, avec le même préfixe, ainsi que leurs miniatures et leurs versions converties.
