# F29 : Analytics et pilotage

- **Statut** : en cours (2026-12-18 : indicateurs de la plateforme dans la console d'administration ; indicateurs des restaurateurs et des techniciens à faire)
- **Issue(s)** : aucune (demande directe du propriétaire, 2026-12-18 : « Ajoute-moi KPI », dans la console d'administration, quatre familles d'indicateurs)
- **Dépend de** : F17 (pour les montants encaissés ; en attendant, montants engagés)
- **Utilisée par / prévue pour** : F25 (commissions et reversements réels remplaceront la commission calculée sur les déplacements)

## Objectif
L'équipe de la plateforme suit l'activité de tout le site, mois par mois, avec une comparaison au mois précédent :

- l'activité des demandes ;
- les délais ;
- les montants engagés ;
- la qualité du service et la taille du réseau.

## Règles métier
- **Période** : un mois, heure de Paris (du 1er à 0 h au 1er du mois suivant), comme les pages Finances. Le mois en cours est affiché par défaut ; on ne choisit pas un mois futur.
- **Comparaison** :
  - le même calcul est fait sur le mois précédent ;
  - l'écran affiche l'écart pour les nombres et les montants (« +3 », « +12 % ») ;
  - pour les délais, les taux et les notes, il affiche la valeur du mois précédent.
- **Données exclues** : aucune donnée personnelle, seulement des agrégats. Les brouillons et les demandes supprimées ne sont jamais comptés.
- **Demandes** :
  - demandes envoyées (`submitted_at`) dans le mois, réparties selon leur statut **actuel** ;
  - catégories : en recherche (`SUBMITTED`), technicien trouvé ou sur place (`ASSIGNED`, `IN_PROGRESS`), clôturées, annulées, sans technicien ;
  - les demandes urgentes sont aussi comptées à part.
- **Délais** : médianes, sur les demandes envoyées dans le mois.
  - Acceptation : de l'envoi à la première affectation (`assigned_at`). Après un désistement, seule la première affectation compte.
  - Arrivée : de l'affectation à l'arrivée validée (`arrival_confirmed_at`), demandes planifiées exclues.
  - Clôture : de l'envoi à la fin de l'affectation clôturée (`ended_at`, sinon `updated_at`), demandes planifiées exclues.
- **Montants engagés** (en centimes, pas encore encaissés), mêmes règles que les pages Finances :
  - **Déplacements** : dus à l'arrivée validée dans le mois. Prix payé = frais de la demande (relance comprise). Commission de la plateforme = frais moins la part du technicien (figée sur l'affectation). Le taux reste provisoire (R15 : 0 %).
  - **Réparations** : devis acceptés (intervention immédiate) ou planifiés (créneau choisi) dans le mois, version en vigueur, TTC. La date retenue est le premier passage à `ACCEPTED` ou `SCHEDULED` (`quote_status_history`). Le devis moyen est ce total divisé par le nombre de ces devis.
- **Qualité et réseau** :
  - taux d'acceptation des devis : devis envoyés dans le mois acceptés ou planifiés, divisés par ceux tranchés (acceptés, planifiés, refusés, expirés). Les devis encore en attente sont exclus ;
  - notes moyennes (ponctualité, compétence) des avis du mois ;
  - techniciens actifs : au moins une affectation dans le mois ;
  - dossiers techniciens envoyés dans le mois ;
  - organisations clientes créées dans le mois.
- **En ce moment** (ne dépend pas du mois choisi) :
  - techniciens vérifiés ;
  - techniciens en ligne, selon leurs horaires ou le bouton (`app.technician_presence`) ;
  - dossiers à instruire (`SUBMITTED`, `IN_REVIEW`) ;
  - demandes en recherche.
- **Accès** : permission plateforme `admin:analytics.read`. `SUPER_ADMIN` l'a implicitement ; les autres rôles la reçoivent depuis la page « Rôles ».

## Données concernées
- Aucune table propre.
- Lecture seulement, par la fonction `app.platform_kpis(from, to, now)` (`SECURITY DEFINER`, migration `20261218221742_platform_kpis`). Elle vérifie elle-même `admin:analytics.read` et ne renvoie que des nombres.
- Tables lues :
  - `service_requests`, `assignments` ;
  - `quotes`, `quote_versions`, `quote_status_history` ;
  - `service_request_reviews`, `technician_profiles`, `organizations`.

Voir `../architecture/modele-donnees.md`.

## Routes API
| Méthode | Route | Rôle | Statut |
|---|---|---|---|
| GET | `/v1/admin/kpis?month=AAAA-MM` | admin:analytics.read | faite |

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| A04 Indicateurs | `/admin/indicateurs?mois=AAAA-MM` | oui (squelette, « Aucune activité », message et « Réessayer ») |

## Critères d'acceptation
- [x] Sans `admin:analytics.read`, la route répond 403 (401 sans session), et un appel direct à la fonction SQL est refusé (e2e `platform-kpis`).
- [x] Les brouillons et les demandes supprimées ne sont pas comptés ; le mois précédent est calculé à part (e2e).
- [x] Une division par zéro donne « – », jamais une erreur (test unitaire `platform-kpis.spec.ts`).
- [x] Page lisible à 360 px, sans défilement horizontal, en thème clair et sombre.

## Ce qu'il faut prévoir pour les fonctionnalités liées
- **F17** : avec le paiement, ajouter les montants **encaissés** à côté des montants engagés, sans changer la définition de ces derniers.
- **F25** : remplacer la commission calculée par les commissions et reversements réels.
- **Indicateurs des restaurateurs et des techniciens** : à faire sur le même modèle, chacun dans son périmètre, sous RLS, sans fonction `SECURITY DEFINER`.
