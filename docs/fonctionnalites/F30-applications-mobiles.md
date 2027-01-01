# F30 : Applications iOS et Android

- **Statut** : en cours (iPhone : connexion, compte, demandes du restaurateur : création, suivi, annulation, relance, réponse au devis, messagerie, avis ; espace technicien, de la proposition à la clôture, horaires, absences, dossier et justificatifs, zone, compétences, avis reçus, équipe et répartition ; finances des deux espaces ; Android non commencé)
- **Issue(s)** : aucune (demande directe du propriétaire, 2026-12-24)
- **Dépend de** : parcours P1 stabilisés (F02, F13 à F16), F12 (notifications), F22 (messagerie)
- **Utilisée par / prévue pour** : aucune

## Objectif
Les utilisateurs font sur iPhone, dans une application native, ce qu'ils font sur le site, et sont prévenus même quand l'application est fermée.

## Règles métier
- Celles de l'API, sans exception : l'application affiche `allowed_actions` et relaie.
- L'espace **restaurateur** est construit en premier, l'espace technicien ensuite (décision du propriétaire, 2026-12-27).
- À trancher par le propriétaire :
  - l'administration reste-t-elle sur le site (proposé) ?
  - identifiant définitif de l'application (`dev.kitchn.app` est provisoire) et nom de société du compte Apple Developer ;
  - inscription dans l'application, ou connexion seule au début ?

## Données concernées
Aucune table nouvelle pour le socle. `auth_sessions.device_type` accepte déjà `IOS`. Les notifications push demanderont une table des appareils (ADR à écrire).

## Routes API
| Méthode | Route | Rôle | Statut |
|---|---|---|---|
| POST | `/v1/auth/login` | Se connecter (`device.type` : `IOS`) | faite (F02) |
| POST | `/v1/auth/refresh` | Renouveler la session | faite (F02) |
| POST | `/v1/auth/logout` | Se déconnecter | faite (F02) |
| POST | `/v1/auth/password-reset/request` | Recevoir un lien ; il s'ouvre sur le site | faite (F02) |
| GET | `/v1/me`, `/v1/me/organizations` | Profil et organisations | faites (F02) |
| POST | `/v1/me/password` | Remplacer un mot de passe provisoire | faite (F02) |
| GET | `/v1/organizations/{id}/service-requests` | Demandes, par vue et par pages de 20 | faite (F13) |
| GET | `/v1/service-requests/{id}`, `…/status-history` | Suivi d'une demande | faites (F13) |
| GET | `/v1/organizations/{id}/establishments`, `…/equipment` | Choix du lieu et de l'équipement | faites (F07, F08) |
| GET | `/v1/establishments/{id}/travel-fee-estimate` | Frais de déplacement avant l'envoi ou la relance | faite (F13) |
| POST | `/v1/establishments/{id}/service-requests` | Créer le brouillon | faite (F13) |
| PATCH, DELETE | `/v1/service-requests/{id}` | Modifier ou supprimer un brouillon | faites (F13) |
| POST | `…/attachments`, `…/submit`, `…/cancel`, `…/relaunch`, `…/price-increase/accept` ou `decline` | Photos, envoi, décisions | faites (F13, F14) |
| GET | `/v1/service-requests/{id}/diagnosis`, `…/quote` | Diagnostic et devis en vigueur | faites (F15) |
| POST | `/v1/quotes/{id}/accept`, `schedule`, `choose-slot`, `propose-slot`, `refuse` | Répondre au devis | faites (F15) |
| GET | `/v1/service-requests/{id}/start-code` | Code à donner au technicien | faite (F16) |
| POST | `/v1/service-requests/{id}/start-code/renew` | Remplacer un code bloqué | faite (F16) |
| GET | `/v1/service-requests/{id}/intervention`, `…/final-price` | Compte rendu et prix final | faites (F16) |
| GET, POST | `/v1/service-requests/{id}/review` | Lire ou donner l'avis | faites (F23) |
| POST | `/v1/me/technician-profile/presence` | Application ouverte : prolonge la présence et rend l'état en ligne | faite (F14) |
| PUT | `/v1/me/technician-profile/online-status` | Passer en ligne ou hors ligne | faite (F14) |
| GET | `/v1/me/offers`, `/v1/offers/{id}` | Propositions du technicien | faites (F14) |
| POST | `/v1/offers/{id}/accept`, `decline` | Répondre à une proposition | faites (F14) |
| GET | `/v1/me/assignments`, `/v1/assignments/{id}` | Missions en cours | faites (F14) |
| POST | `/v1/assignments/{id}/start-travel`, `confirm-on-the-way`, `arrival-code`, `withdraw` | Départ, retard, arrivée par le code, désistement | faites (F14) |
| POST | `/v1/assignments/{id}/positions` | Position pendant le trajet | faite (F14) |
| GET, POST | `/v1/assignments/{id}/diagnosis`, `…/quote` ; POST `…/quote/revise`, `slots`, `accept-slot` | Rapport et devis du technicien | faites (F15) |
| GET, POST | `/v1/assignments/{id}/intervention` ; PUT `…/report` ; POST `…/photos`, `…/photos/{photoId}/remove`, `…/complete` | Intervention du technicien | faites (F16) |
| POST | `/v1/assignments/{id}/close` | Clôture avec le seul rapport | faite (F16) |
| GET | `/v1/me/interventions`, `/v1/assignments/{id}/review` | Missions terminées, avis reçu | faites (F16, F23) |
| POST | `/v1/assignments/{id}/review/report` | Signalement d'un avis | faite (F23) |
| GET, POST | `/v1/me/technician-profile`, `…/documents`, `…/documents/{id}/download` et `archive`, `…/submit` ; GET `/v1/technician-document-types` | Dossier et justificatifs | faites (F10) |
| GET | `/v1/me/reviews` | Avis reçus et moyennes | faite (F23) |
| GET | `/v1/me/finances`, `/v1/organizations/{id}/finances`, `…/operations`, `…/export` | Finances du mois | faites (F17) |
| GET, PUT, POST | `/v1/me/technician-profile/coverage`, `…/availability`, `…/time-off`, `…/time-off/{id}/cancel` | Horaires et absences | faites (F11) |
| PUT | `/v1/me/technician-profile/skills`, `…/service-area` ; GET `/v1/catalog/categories`, `…/equipment-types` | Compétences et zone | faites (F11, F07) |
| GET, POST | `/v1/organizations/{id}/technicians`, `…/{profileId}/temporary-password`, `…/{profileId}/remove` | Équipe | faites (R14) |
| GET | `/v1/organizations/{id}/team-offers`, `…/team-assignments` ; POST `/v1/offers/{id}/accept`, `/v1/assignments/{id}/reassign` | Répartition dans l'équipe | faites (R14) |
| GET | `/v1/addresses/suggestions` | Adresses proposées pendant la saisie de la zone | faite (F04) |
| GET, POST | `/v1/equipment/{id}/history`, `…/history/{entryId}/withdraw` ; POST `/v1/equipment/{id}/move` ; GET `/v1/organizations/{id}/libraries` | Historique et déplacement d'un équipement | faites (F08) |
| GET, POST | `/v1/assignments/{id}/messages` et ses sous-routes | Messagerie, côté technicien | faites (F22) |

## Écrans
| Écran | Emplacement | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Connexion | `apps/ios/Kitchn/SignInView.swift` | oui (vide : sans objet) |
| Mot de passe oublié | `PasswordResetView.swift` | oui (vide : sans objet) |
| Premier mot de passe | `FirstPasswordView.swift` | oui (vide : sans objet) |
| Compte | `AccountView.swift` ; chargement et échec dans `RootView.swift` | oui |
| Demandes (R01) | `RequestListView.swift`, dans `CustomerSpaceView.swift` | oui |
| Suivi d'une demande (R03) | `RequestTrackingView.swift`, `ClosingSections.swift` | oui (vide : sans objet) |
| Devis : prix, réponse, créneaux | `QuoteView.swift`, feuille ouverte depuis le suivi | oui (vide : sans objet) |
| Rapport et devis du technicien : saisie, relecture | `ReportView.swift`, `QuoteFormView.swift`, `TechnicianQuoteView.swift`, feuilles ouvertes depuis la mission | oui (vide : sans objet) |
| Avis | `ReviewView.swift`, feuille ouverte depuis le suivi | oui (vide : sans objet) |
| Nouvelle demande, brouillon repris (R02) | `NewRequestView.swift`, `PhotoSection.swift` | oui |
| Propositions (T10), avec l'état en ligne | `OfferListView.swift`, dans `TechnicianSpaceView.swift` | oui |
| Proposition (T11) | `OfferView.swift` | oui (vide : sans objet) |
| Missions en cours et terminées (T12) | `MissionListView.swift` | oui |
| Mission terminée | `PastMissionView.swift` | oui (vide : sans objet) |
| Mission (T13) | `MissionView.swift`, `OnSiteSections.swift`, `InterventionSections.swift` | oui (vide : mission close) |
| Finances (R40, T20) | `FinanceView.swift` | oui |
| Horaires et absences (T05) | `ScheduleView.swift` | oui |
| Zone (T04), compétences (T03) | `ZoneView.swift`, `SkillsView.swift` | oui |
| Équipe | `TeamView.swift` | oui (vide : sans objet, le propriétaire y est) |
| Répartition dans l'équipe | `TeamDispatchView.swift` | oui |
| Dossier du technicien (T02) | `DossierView.swift` | oui (vide : pièces à déposer) |
| Avis reçus | `ReviewListView.swift` | oui |
| Historique d'un équipement | `EquipmentHistoryView.swift` | oui |
| Déplacer un équipement | `EquipmentMoveView.swift`, feuille ouverte depuis la fiche | oui |
| Signaler un avis | `ReportReviewView.swift`, feuille ouverte depuis la mission terminée ou les avis reçus | oui (vide : sans objet) |
| Compte rendu de l'intervention | `InterventionFormView.swift`, feuille ouverte depuis la mission | oui (vide : sans objet) |

## Session
- Une coupure laisse la session ouverte ; seul un refus de l'API (jeton expiré ou révoqué, compte suspendu) ramène à la connexion, avec la raison.
- Des appels simultanés partagent un seul renouvellement : un jeton présenté deux fois ferme la session.
- **Limite connue** : si la réponse d'un renouvellement se perd (réseau coupé à ce moment-là) et que l'application réessaie plus de 30 secondes après, l'API y voit une réutilisation et la personne doit se reconnecter. À revoir côté API si cela arrive sur le terrain.
- Après une réinstallation, l'application repart déconnectée (le trousseau survit à la suppression).

## Demandes du restaurateur
- La liste se relit toutes les 10 secondes tant qu'un technicien est recherché, le suivi tant que la demande peut avancer ; seulement écran affiché. Après un échec, ce qui a déjà été lu reste à l'écran avec un avertissement.
- Rien n'est encore gardé sur le téléphone : ouverte hors ligne, l'application n'affiche pas les demandes.
- **Nouvelle demande** : établissement (s'il y en a plusieurs), équipement, pannes fréquentes, description, urgence, 10 photos et vidéos au plus, dont 3 vidéos (prises sur place ou choisies ; photos réduites à 3 000 px, sans position GPS). Le brouillon est enregistré, puis ses photos et ses vidéos, puis la demande part ; après un échec, un nouvel essai reprend où le précédent s'est arrêté.
- **Avant l'envoi**, l'application demande confirmation avec le montant du déplacement. Le site, lui, laisse 10 secondes pour annuler : la confirmation est l'usage sur iPhone.
- **Décisions** : reprendre un brouillon, annuler (motif facultatif), supprimer, relancer au prix du moment, accepter ou refuser une hausse des frais. Seules celles que donne `allowed_actions` s'affichent.
- **Devis** : mis en avant dans le suivi tant qu'une réponse est attendue. Réparer maintenant (total avec déplacement), planifier, choisir un créneau, en proposer un, refuser (motif facultatif). Chaque réponse se confirme, sauf le créneau proposé, relu sur son écran ; rien n'est mis en file hors ligne. L'heure limite est écrite, sans compte à rebours.
- Un devis illisible est signalé ; celui déjà lu reste affiché.
- **Fin de l'intervention** : prix final, compte rendu et pièces remplacées, avis (deux notes et un commentaire facultatif, une seule fois, si l'API le permet).
- **Messagerie** (F22), depuis le suivi, avec le nombre de non lus : texte, avec une photo ou une vidéo par message, prise sur place ou choisie dans la photothèque. Relue toutes les 5 secondes, puis jusqu'à 15 quand rien n'arrive, seulement affichée. Le repère « Nouveau » marque le premier non lu. Un message apparaît tout de suite, puis passe « Non envoyé » s'il échoue : réessayer (même clé, jamais deux envois) ou supprimer. **Conversation quittée** (2026-12-28) : l'envoi continue, et la ligne « Messages » du suivi dit « Envoi en cours… », « 1 message non envoyé » ou « Brouillon ». Application en arrière-plan ou téléphone verrouillé : iOS poursuit le dépôt d'une vidéo (`BackgroundTransport.swift`) puis réveille l'application pour créer le message ; un texte ou une photo dispose d'une trentaine de secondes. Application fermée par la personne ou par iOS avant la fin : le message revient « Envoi interrompu », à renvoyer d'un geste, jamais tout seul. **Brouillon** : texte, photo ou vidéo gardés à chaque modification (`MessageStore.swift`, dossier exclu des sauvegardes), retrouvés à la réouverture, effacés à la déconnexion, au changement de personne ou après 7 jours sans modification.
- **Photos et vidéos** de la demande, du compte rendu et des messages : vignettes, ouvertes dans la visionneuse du système (zoom, lecture, partage). Le lien temporaire est suivi sans le jeton de session ; l'image reste en mémoire le temps de l'écran, la copie ouverte est effacée à la fermeture. Une vidéo ne se télécharge qu'à l'ouverture.
- **Envoi d'une vidéo** (ADR 0026), dans une nouvelle demande ou un message : 45 secondes et 500 Mo au plus, limites lues dans l'API. Une vidéo plus longue est réduite à ses 45 premières secondes sur le téléphone, sans perte, et c'est dit avant l'envoi ; choix masqué si le serveur ne reçoit pas de vidéo. Elle part directement au stockage, sans passer par la mémoire de l'application, avec sa progression ; pour une demande, l'écran reste allumé et l'application doit rester ouverte ; pour un message, l'envoi continue (voir « Messagerie »). Une vidéo déjà déposée n'est pas renvoyée.
- **Équipements** (F08) : un onglet, un établissement à la fois, recherche. Fiche : informations renseignées, photos et documents (PDF compris) ; demander une intervention, joindre une photo ou un PDF (garantie, facture, notice, autre), modifier, déplacer vers un autre rangement, archiver, restaurer selon `allowed_actions`. **Ajout**, aussi depuis une nouvelle demande : type du catalogue ou écrit par la personne, caractéristiques du type, marque proposée pendant la saisie, jusqu'à 20 appareils identiques, photo. Le premier équipement d'un établissement crée la bibliothèque « Cuisine ». Rien n'est mis en file hors ligne, à la différence du site.
- **Plaque signalétique** (F32) : photo demandée en premier à l'ajout, facultative, ou « Scanner la plaque » depuis la fiche ; code lu par Vision sur l'iPhone, sinon texte lu par l'API pendant la saisie. Marque et puissance se modifient aussi.
- **Historique d'un équipement** (F08) : pannes, réparations et entretiens, par pages. Une ligne se déclare avec sa date, si la personne la connaît, et se retire avec un motif ; retirée, elle reste visible, barrée. Les lignes nées d'une intervention ne se retirent pas.
- Pas encore dans l'application : joindre un PDF à une demande, revoir ou retirer une photo déjà enregistrée avec un brouillon, garder un brouillon hors ligne.
- **Documents légaux** (F02) : les versions en attente (`pending_legal_document_ids`) se lisent et s'acceptent avant d'entrer dans l'espace, comme sur le site.

## Espace technicien
- **Deux espaces** : une personne membre d'un restaurant et d'une société de dépannage choisit l'espace affiché dans son compte ; le choix reste sur l'appareil.
- **En ligne** : l'interrupteur, en tête des propositions, montre l'état enregistré par l'API. Application affichée, un signal part toutes les 5 minutes, et dès la fin prévue de l'état.
- **Propositions** : en attente, acceptées, déclinées, expirées ; celles en attente se relisent toutes les 30 secondes. Avant l'acceptation : ville, distance, équipement, panne et montant perçu, sans adresse. Accepter hors ligne passe d'abord en ligne. La même clé sert à chaque essai ; une demande prise par un autre est dite, puis relue. Une fois acceptée, la mission s'ouvre.
- **Mission** : départ, réponse à « Êtes-vous toujours en route ? », code du client à l'arrivée, messages, itinéraire dans Plans, appel du contact, photos du client, désistement confirmé. Relue toutes les 15 secondes, écran affiché. Rien n'est mis en file hors ligne : chaque action prévient le client.
- **Position** : partagée du départ à l'arrivée confirmée, et jamais en dehors ; la première aussitôt, puis une par minute (dernière connue si le téléphone ne bouge plus). Elle **continue téléphone verrouillé ou autre application à l'écran**, avec l'indicateur du système : le technicien conduit avec sa carte. Le site, lui, exige la page ouverte. Autorisation demandée au premier « Je pars », qui n'attend pas le GPS plus de cinq secondes. Une position non envoyée n'est pas gardée. Refusée ou approximative : l'écran le dit, mène aux réglages et rappelle le code du client. Un trajet en cours reprend à l'ouverture de l'application ; la déconnexion arrête tout.
- **Rapport et devis** : une fois sur place, l'un puis l'autre, comme sur le site (lignes, TVA, réparation tout de suite ou créneaux, message). Totaux calculés par l'API, montrés après l'envoi. La saisie du rapport et du premier devis est gardée sept jours sur le téléphone, effacée à l'envoi et à la déconnexion. Devis rouvert : nouvelle version avec les mêmes lignes au départ. Le client planifie : proposer des créneaux, ou accepter le sien (à confirmer).
- **Intervention** : immédiate, elle démarre sans condition. Planifiée, avec le code du client ou une présence confirmée : le technicien demande lui-même à partager sa position, jusqu'au démarrage et 30 minutes au plus. Photos avant et après, réduites puis envoyées une à une ; celle qui échoue se renvoie ou s'abandonne tant que la mission reste ouverte. Compte rendu prérempli avec les pièces du devis, enregistrable sans terminer, gardé sept jours sur le téléphone ; la fin se confirme.
- **Clôture sans devis** : avec le seul rapport, si aucun devis n'est envoyé ou s'il a expiré. Le devis reste proposé en premier quand la cause est trouvée. Elle se confirme.
- **Missions terminées** : seconde vue de l'onglet Missions, par pages. Rapport, devis, compte rendu et photos, avis du client, messages ; ni contact ni consignes d'accès.
- **Avis reçus** : liste et moyennes, depuis le compte. Un avis injurieux se signale une fois, depuis cette liste ou la mission terminée, avec un motif facultatif ; la suite donnée s'affiche.
- **Dossier** (F10) : état, message de l'administration, pièces exigées et facultatives. Une pièce est une photo ou un PDF de 10 Mo au plus, avec sa date d'expiration si elle est exigée ; elle se dépose, se consulte, se retire tant que l'API le permet. Le dossier complet s'envoie depuis l'application. L'entreprise se modifie sur le site. Un membre d'équipe n'a rien à fournir.
- **Horaires et absences** : depuis le compte. Horaires enregistrés ensemble, trois plages par jour au plus ; absences en journées entières, heure de Paris, retirées après confirmation.
- **Zone** : adresse de départ proposée pendant la saisie, ou écrite en entier si le service ne répond pas, et localisée par l'API à l'enregistrement, rayon par pas de 5 km, départements entiers.
- **Compétences** : catégories du catalogue, dont chacune couvre ses sous-catégories, puis types précis.
- **Équipe** (R14, société ou CHR) : la personne qui gère l'équipe crée un compte, renouvelle un mot de passe provisoire, retire un technicien. Le mot de passe n'est gardé qu'en mémoire ; copié, il expire en cinq minutes et ne quitte pas l'appareil.
- **Répartition** (R14) : depuis l'onglet Propositions, la personne qui gère l'équipe confie une demande à l'un des techniciens qui l'ont reçue, ou une mission à un collègue avant le départ. Seuls les techniciens en ligne se choisissent ; tout se confirme en ligne, car le client est prévenu. L'écran se relit toutes les 30 secondes.
- **Finances** (les deux espaces) : un onglet, mois par mois : total, évolution, répartition, opérations par pages ; le technicien choisit entre sa part et ce que paie le client. Un mois lu se réaffiche aussitôt, sans être gardé sur le téléphone. Le mois s'exporte en CSV par le menu de partage ; le fichier est effacé ensuite.
- **Apparence** (demande du propriétaire, 2026-12-29) : l'application reprend l'identité du site (`docs/web/direction-artistique.md`) : papier et encre, cuivre rare, Space Grotesk et IBM Plex Sans, une carte par objet avec le dessin de l'équipement, panneaux à filet fin, champs à contour, interrupteurs, onglets et choix du site. Plus de listes groupées ni d'interrupteurs verts d'iOS.
- **Pas encore dans l'application** : le PDF du devis, la modification de l'entreprise et de la photo de profil.

## Découpage proposé
| Lot | Contenu |
|---|---|
| F30a | Socle, tests, `ci-ios`, agent (fait) |
| F30b | Connexion, trousseau, renouvellement de la session, déconnexion (fait) |
| F30c | Restaurateur : demandes et suivi, en lecture (fait) |
| F30d | Restaurateur : nouvelle demande avec photos, annulation, relance (fait) |
| F30e | Restaurateur : diagnostic, devis et créneaux, compte rendu, prix final, avis (fait) |
| F30f | Messagerie du restaurateur, avec l'ouverture des photos (fait) |
| F30g | Notifications push (ADR APNs, API et application) : **reportées** jusqu'au compte Apple Developer (décision du propriétaire, 2026-12-28) |
| F30h1 | Technicien : présence, propositions, mission jusqu'à l'arrivée, messagerie (fait) |
| F30h2 | Technicien : position pendant le trajet, diagnostic, devis (fait) |
| F30h3 | Technicien : intervention, photos, compte rendu, clôture, historique (fait) |
| F30h4 | Finances des deux espaces ; technicien : horaires, absences, zone, compétences, équipe, signalement d'un avis (fait) |
| F30j | Équipements du restaurateur (liste, fiche, ajout, photos, archivage), documents légaux à accepter (fait) |
| F30k | Historique et déplacement d'un équipement, répartition dans l'équipe, avis reçus, export des finances, adresses proposées ; dossier du technicien, PDF d'un équipement (fait) |
| F30i | TestFlight, puis App Store : signature, icône, fiche de confidentialité |

L'App Store exige qu'un compte créé dans l'application puisse y être supprimé : à prévoir si l'inscription y est proposée.

## Critères d'acceptation
- [ ] L'application se compile et ses parcours passent dans `ci-ios`
- [x] La logique est testée sans réseau : connexion, renouvellement, coupure, refus, session révoquée, réponse illisible
- [ ] Les captures s'affichent dans la PR

## Ce qu'il faut prévoir pour les fonctionnalités liées
Toute nouvelle route garde ses champs existants : une version installée de l'application continue de les lire.
