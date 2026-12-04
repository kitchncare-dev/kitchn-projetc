# Règles métier à valider

Décisions **produit** encore ouvertes (section 4 de la spécification). Tant qu'une règle est « ouverte », aucun agent ne la code par hypothèse : l'orchestrateur pose la question dans l'issue.
Quand le propriétaire tranche, il remplit la colonne « Décision » (ou crée un ADR si la décision a un impact technique) et passe le statut à « tranchée ».

| # | Sujet | Question | Bloque | Statut | Décision |
|---|---|---|---|---|---|
| R01 | Frais de déplacement | Le déplacement est-il dû si le devis est refusé ? | F13, F15, F17 | ouverte | |
| R02 | Absence de technicien | Aucun frais si aucun technicien n'accepte ? | F13, F14 | ouverte | |
| R03 | Tarif du déplacement | Barème plateforme, tarif du technicien, ou base technicien + coefficient ? | F13 | tranchée | 2026-12-04 : barème plateforme, **base x coefficient de zone x coefficient d'urgence**, borné entre **35 et 70 €** ; zones Paris, petite couronne, grande couronne ; coefficients et bornes modifiables par l'administration (versions conservées). |
| R04 | Urgence | Quels niveaux d'urgence et quels délais sont proposés ? | F13 | tranchée (en partie) | 2026-12-04 : trois niveaux, **urgente**, **normale** et **planifiée** à une date et une heure précises (dans le futur). Délais : calculés selon l'heure et le nombre de techniciens disponibles en ligne (F14). Une seule demande en cours par équipement. Encore ouverts : délai minimal et horizon maximal d'une demande planifiée (avec R08, R09). |
| R05 | Paiement du déplacement | Avant le déplacement, à l'arrivée ou après le diagnostic ? | F17 | ouverte | |
| R06 | Paiement de la réparation | Autorisation préalable, capture après intervention ou autre ? | F17 | ouverte | |
| R07 | Choix du technicien | Parmi les techniciens intéressés, ou parmi tous les destinataires ? | F14 | ouverte | |
| R08 | Planification | Le premier technicien compatible obtient-il le créneau, ou le restaurateur confirme-t-il ? | F18 | ouverte | |
| R09 | Conflits de planning | Durée de blocage et marge entre deux interventions ? | F18, F21 | ouverte | |
| R10 | Bibliothèques partagées | Partage possible entre deux sociétés indépendantes ? | F19 | ouverte | |
| R11 | Propriété des équipements | Qui peut transférer ou archiver un équipement ? | F08 | tranchée (en partie) | 2026-12-02 : par défaut, seuls les **propriétaires** de l'organisation modifient et déplacent les équipements ; ils peuvent **autoriser d'autres membres** à le faire. Déplacement possible entre bibliothèques et établissements **de la même organisation** (erreur de saisie, déménagement), tracé dans l'historique. Archivage : appliqué avec la même règle (`equipment.manage`), proposé le 2026-12-02 sans objection, à confirmer. Encore ouvert : transfert vers une autre organisation (revente). |
| R12 | Unités physiques | Toutes les quantités sont-elles individualisées dès la création ? | F08 | tranchée | 2026-12-02 : **un équipement = une machine physique** (suivi des interventions sans ambiguïté). Pour plusieurs appareils identiques, l'interface propose une quantité et ne fait saisir que ce qui diffère (date d'achat, garantie, numéro de série) ; chaque appareil reste une fiche distincte. |
| R13 | Géographie | France uniquement au lancement ? | F04, F11 | tranchée | 2026-12-03 : **France métropolitaine uniquement** au lancement (zones des techniciens : départements 01 à 95, 2A, 2B ; outre-mer refusé). Les établissements gardent un code pays ouvert mais ne sont géocodés qu'en France. Géocodage : Google Maps (ADR 0009). |
| R14 | Prestataires | Indépendant, entreprise avec salariés, sous-traitance ? | F04, F10 | tranchée (en partie) | 2026-12-03 : un technicien s'inscrit seul en **indépendant** (SIRET obligatoire), ou une **société de réparation** s'inscrit et ajoute ses techniciens, chacun avec son compte, supervisé par la société. Indépendants faits (F10) ; sociétés à faire sur le même modèle. Encore ouvert : sous-traitance. |
| R15 | Commissions | Fixe, pourcentage, abonnement ou formule hybride ? | F17, F25 | ouverte | |
| R16 | Litiges | Qui peut suspendre un paiement, et à quelles conditions ? | F24 | ouverte | |
| R17 | Vendeur contractuel | Qui vend la prestation et qui encaisse le déplacement (plateforme ou technicien) ? | F17 | ouverte | |
| R18 | Catalogue des rôles et permissions (F03, F04) | Le seed actuel est provisoire : `SUPER_ADMIN` et `admin:role.*` ; rôles d'organisation et leurs permissions (tableau de `architecture/securite.md`). Quel est le catalogue définitif ? | F03, F04 | ouverte | |
| R19 | Conservation du journal d'audit (F05) | Combien de temps garder `audit_logs` (données personnelles : auteur, adresse invitée) ? Purge, archivage ou anonymisation au-delà ? | F05 (purge), F06 | tranchée (provisoire) | 2026-12-02, à revoir avec le conseil juridique : sécurité des connexions (`auth.*`) 1 an ; droits et comptes (rôles, permissions, membres, suspensions) 1 an ; opérations financières et litiges 5 ans. Suppression au-delà, purge hebdomadaire. |
| R20 | Justificatifs expirés (F10) | Quand l'assurance ou une habilitation d'un technicien accepté expire : alerte ou suspension ? Délai de prévenance ? | F10, F14 | tranchée | 2026-12-03 : seuls les justificatifs **exigés** comptent. Prévenir **3 semaines** avant l'expiration ; après l'expiration, le compte reste actif **5 à 7 jours** (7 retenus, à confirmer), puis il est **suspendu temporairement** (aucune demande ni intervention) jusqu'au dépôt d'un justificatif valable. |

Les fonctionnalités P0 (F01 à F07) n'étaient bloquées que par R13 et R14, et seulement pour des valeurs par défaut (pays, type d'organisation) : le modèle de données les prévoit déjà de façon ouverte.
