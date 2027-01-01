# Carte des fonctionnalités

Liste de **toutes** les fonctionnalités, faites, en cours ou prévues, dans l'ordre de réalisation.
Chaque ligne renvoie à sa fiche (modèle : `_modele.md`). Une fiche n'est rédigée qu'au moment de traiter la fonctionnalité ; tant qu'elle n'existe pas, la colonne « Fiche » indique « à rédiger ».

Source : spécification fonctionnelle de la marketplace de maintenance CHR (v1.0), adaptée à la stack du projet (`../architecture/decisions/0003-stack-marketplace.md`).
Priorités : **P0** fondations, **P1** MVP exploitable (premier objectif de mise en production), **P2** version enrichie, **P3** évolutions.

| Code | Fonctionnalité | Priorité | Statut | Dépend de | Utilisée par | Fiche |
|---|---|---|---|---|---|---|
| F00 | Socle technique (routes de santé, déploiement, version) | P0 | faite | — | toutes | `F00-socle.md` |
| F01 | Socle NestJS : remplace l'API de test FastAPI (`/health`, `/version`, `core/`, format d'erreur, pagination, Prisma, connexion IAM privée, rôle `app_runtime`) | P0 | faite | F00 | toutes les suivantes | `F01-socle-nestjs.md` |
| F02 | Comptes et authentification (inscription, connexion, sessions, vérification email, mot de passe, CGU) | P0 | faite (API et écrans ; « Mon compte » dans les trois espaces, 2026-12-23) | F01 | F03, F04, F06 et toutes les routes protégées | `F02-comptes-authentification.md` |
| F03 | Rôles, permissions et contrôle de périmètre | P0 | en cours | F02 | toutes les routes métier | `F03-roles-permissions.md` |
| F04 | Organisations, établissements et membres | P0 | faite (API ; écrans : création de l'entreprise, invitations reçues, choix de l'espace, établissements, organisation et accès aux établissements faits ; adresses proposées et vérifiées, photo d'accès, 2026-12-18) | F03 | F05, F06, F08, F10, F13 | `F04-organisations-etablissements.md` |
| F05 | Journal d'audit | P0 | faite | F04 | F06, F10, F14, F15, F17, F24 | `F05-journal-audit.md` |
| F06 | Back-office initial (MFA admin, utilisateurs, organisations, suspension) | P0 | faite (API ; écrans : accès à l'administration, second facteur, accueil, rubriques Utilisateurs, Organisations, Rôles, Journal, Techniciens, Catalogue, Frais de déplacement, Diffusion, Délais des devis, Apparence du site et Messages de contact faits ; page publique « Nous contacter » et dernière activité des comptes, 2026-12-18) | F04, F05 | F07, F10, F24 | `F06-back-office.md` |
| F07 | Catalogue Chaud / Froid et caractéristiques dynamiques | P0 | faite (API ; écrans de l'administration faits) | F06 | F08, F11 | `F07-catalogue.md` |
| F08 | Bibliothèques, équipements, photos et documents (une fiche = une machine) | P1 | faite (API ; écrans du restaurateur et marques de l'administration faits) | F04, F07 | F09, F13, F19, F20 | `F08-bibliotheques-equipements.md` |
| F09 | Historique technique des équipements (pannes, réparations, entretiens déclarés ; vérifiés avec F16) | P1 | faite (API ; écran du restaurateur fait) | F08 | F10, F16, F20 | `F09-historique-technique.md` |
| F10 | Inscription et validation des techniciens (indépendants, sociétés de réparation, services techniques de CHR) | P1 | faite (API et écrans : indépendants ; équipes de société ou de CHR, comptes des techniciens, attribution et réaffectation, 2026-12-23 ; missions internes d'un CHR : lot 2) | F04, F05, F08 | F11, F14 | `F10-techniciens.md` |
| F11 | Compétences, zones et disponibilités des techniciens (PostGIS) | P1 | faite (API ; écrans et clé Google Maps à faire) | F07, F10 | F14, F18, F21 | `F11-competences-zones-disponibilites.md` |
| F12 | Notifications essentielles (centre interne + email) | P1 | faite (API ; centre de notifications ; suppression par la personne et effacement définitif 2 jours après, 2026-12-10 ; Terraform à faire ; envoi des e-mails désactivé en attendant le domaine) | F02 | F13 à F17 | `F12-notifications.md` |
| F13 | Demande d'intervention (A : création, envoi, annulation) et tarification du déplacement (B) | P1 | faite (API, A et B ; écrans du restaurateur et barème de l'administration faits ; relance et suppression d'une demande sans technicien ou d'un brouillon, 2026-12-10 ; vidéos de 45 s, 2026-12-21, ADR 0026 acceptée le 2026-12-22, en service en dev) | F08, F12 | F14, F15, F16, F18 | `F13-demandes-intervention.md` |
| F14 | Matching, diffusion et choix du technicien | P1 | en cours (API : vagues d'au moins 10 min, demandes visibles par tous les compatibles, présence en ligne par horaires ou bouton, commission sur le déplacement, propositions, premier qui accepte, relance plus chère, départ et arrivée sur place, écrans du technicien, du restaurateur et paramètres de l'administration ; retard, désistement et annulation sans frais d'un technicien en retard (R24, 2026-12-15) ; techniciens favoris prévenus dès la première vague (2026-12-18) ; frais d'annulation hors retard à préciser) | F11, F13 | F15, F16, F26 | `F14-diffusion-matching.md` |
| F15 | Diagnostic et devis (versions, acceptation, refus) | P1 | en cours (API : rapport, devis versionné, choix immédiat / à planifier / refus, délais, clôture à l’expiration (R22), écrans du technicien, du restaurateur et délais de l'administration ; paiement à faire) | F14 | F16, F17, F18 | `F15-diagnostic-devis.md` |
| F16 | Intervention, compte rendu et clôture | P1 | en cours (API : démarrage immédiat ou par code, compte rendu, photos, fin sans validation, clôture avec le seul rapport, historique vérifié ; écrans du technicien et du restaurateur faits ; antivirus des photos HEIC à mettre en service (ADR 0028)) | F15, F09 | F17, F23, F24 | `F16-intervention-cloture.md` |
| F17 | Paiement initial et suivi financier | P1 | en cours (2026-12-17 : pages finance du restaurateur et du technicien sur les montants engagés, sans paiement ; prestataire à choisir par ADR) | F15, F16 | F24, F25 | à rédiger |
| F18 | Interventions planifiées | P2 | en cours (demande planifiée de 24 h à 30 jours, une intervention planifiée par demi-journée et 1 h 30 de marge, 2026-12-10 ; planning fait le 2026-12-10 : « À venir » sur les accueils et calendrier, `GET …/schedule` ; récurrence à faire) | F15, F11 | F21 | à rédiger |
| F19 | Vente d’une machine (transfert par code ou numéro de série, historique conservé en lecture, factures versionnées ; remplace le partage des bibliothèques, R10, R11) | P2 | prévue (règles décidées le 2026-12-15) | F08 | F17 | `F19-vente-machine.md` |
| F20 | Gestion avancée des équipements (garanties, alertes, QR code, export) | P2 | prévue | F09 | F27 | à rédiger |
| F21 | Planning technicien | P2 | faite (calendrier du mois, 2026-12-10 ; disponibilités et créneaux bloqués, 2026-12-23) | F11, F18 | — | `F21-planning-technicien.md` |
| F22 | Messagerie liée à une demande | P2 | en cours (API et écrans R03, T13 : texte, photos et vidéos (2026-12-21), de l'acceptation à la clôture, puis lecture seule ; temps réel par SSE, à mettre en service (ADR 0027) ; mise en service de l'antivirus des photos HEIC (ADR 0028) et accès administratif (F24) à faire) | F14 | F24 | `F22-messagerie.md` |
| F23 | Avis et qualité de service | P2 | faite (avis du créateur de la demande dans la semaine, ponctualité et compétence sur 5 ; détail et moyennes chez le technicien, notifié ; signalement pour injure modéré par l'administration ; fiche du technicien vue par le restaurateur (photo, ville de départ, avis de tous ses clients) et bouton « Noter » dans « Mes demandes » (2026-12-18) ; usage dans la diffusion avec F26) | F16 | F26 | `F23-avis.md` |
| F24 | Administration opérationnelle et litiges | P2 | prévue | F06, F16, F17 | — | à rédiger |
| F25 | Gestion financière avancée (commissions, reversements, exports) | P2 | prévue | F17 | — | à rédiger |
| F26 | Matching avancé | P3 | prévue | F14, F23 | — | à rédiger |
| F27 | Maintenance préventive et demandes récurrentes (hebdomadaires, mensuelles, semestrielles ; hors horizon de 30 jours, R04) | P3 | prévue | F20, F13 | — | à rédiger |
| F28 | Automatisation documentaire (lecture de factures) | P3 | prévue | F09 | — | à rédiger |
| F29 | Analytics et pilotage | P3 | en cours (2026-12-18 : indicateurs de la plateforme dans la console d'administration, montants engagés avant paiement ; restaurateurs et techniciens à faire) | F17 | — | `F29-analytics-pilotage.md` |
| F30 | Applications iOS et Android | P3 | en cours (2026-12-28 : connexion, compte et demandes du restaurateur (création, suivi, annulation, relance, réponse au devis, messagerie, avis), ses équipements, propositions et missions du technicien jusqu'à la clôture, son dossier, ses horaires, absences, zone, compétences, avis reçus, équipe, répartition et finances, dans l'application iPhone native, ADR 0029) | parcours P1 stabilisés | — | `F30-applications-mobiles.md` |
| F31 | Pièces détachées proposées par les services techniques des CHR (recherche par tout utilisateur connecté, coordonnées à appeler ; place de marché plus tard) | P2 | faite (API et écrans, 2026-12-23, avec la recherche au fil de la frappe, l'import CSV et la route de synchronisation poussée par le CHR, R28 ; synchronisation automatique, réservation et paiement : plus tard, avec un ADR) | F04, F08, F10, F11 | place de marché (F17) | `F31-pieces-detachees.md` |
| F32 | Scan de la plaque signalétique (code lu sur l'appareil, sinon modèle hébergé chez nous ; champs préremplis, à vérifier) | P2 | prévue (ADR 0030 à valider) | F07, F08, F30 | F13, F15, F28, F31 | `F32-scan-plaque.md` |

## Avant de lancer une fonctionnalité
- Vérifier dans `regles-a-valider.md` qu'aucune règle métier dont elle dépend n'est encore ouverte. Si c'est le cas, l'orchestrateur **pose la question** au lieu de choisir.
- Vérifier dans `../architecture/decisions/0003-stack-marketplace.md` qu'aucune brique technique reportée (fichiers, tâches asynchrones, cartographie, paiement…) n'est nécessaire sans ADR.
- Une fonctionnalité trop grosse pour une PR est découpée en issues numérotées `F<XX>a`, `F<XX>b`… dans sa fiche ; le code `F<XX>` ne change pas.

## Règles
- Le **code** (F01, F02…) ne change jamais, même si la fonctionnalité est renommée.
- « Dépend de » : ce qui doit exister avant. « Utilisée par » : ce qui s'appuiera sur cette fonctionnalité plus tard.
- Quand un agent termine une fonctionnalité, il passe son statut à `faite` dans la même PR.
