# F23 : Avis et qualité de service

- **Statut** : faite (avis du restaurateur, détail chez le technicien, signalement et modération ; suivi de qualité dans la diffusion à venir avec F26)
- **Issue(s)** : aucune (demandes directes du propriétaire, 2026-12-10)
- **Dépend de** : F16 (clôture de l'intervention), F12 (notification du technicien)
- **Utilisée par / prévue pour** : F26 (matching avancé : la qualité de service d'un technicien pèsera dans la diffusion)

## Objectif
Une fois l'intervention clôturée, le créateur de la demande note le technicien sur deux critères, de 1 à 5 étoiles : **ponctualité** et **efficacité et compétence**, avec un commentaire facultatif. Le technicien voit chaque avis en détail et peut signaler un commentaire injurieux à l'administration.

## Règles métier (R26, tranchée le 2026-12-10)
- Avis possible seulement quand l'affectation est **clôturée** (`409 request_not_completed` avant).
- **Seul le créateur de la demande** note (`403 review_not_creator` sinon), avec la permission `request.review` (trois rôles clients).
- **Une semaine** pour noter après la clôture (`409 review_period_over` ensuite) ; l'échéance est renvoyée (`deadline`) et affichée.
- **Un avis par demande** (`409 review_already_given`), jamais modifié ni supprimé (`app_runtime` n'a que `SELECT, INSERT`, plus la seule colonne `comment_hidden_at` pour la modération).
- Deux notes entières de 1 à 5 obligatoires (`CHECK` en base) ; commentaire facultatif, 1 000 caractères au plus, espaces retirés, vide = aucun.
- Le technicien noté est figé dans l'avis (`technician_user_id`, `technician_organization_id`).
- **Le technicien voit ses avis en détail** (notes, commentaire, date), sans le prénom du client, et ses deux moyennes (arrondies au dixième). Son organisation les lit (RLS `service_request_reviews_technician`).
- **Le technicien est prévenu** de chaque nouvel avis (notification `review.created`, lien vers la mission `#avis`).
- **Signalement pour injure** : le technicien signale un avis une seule fois (`409 review_already_reported`), motif facultatif. Le signalement apparaît dans l'administration (permission `admin:review.moderate`), qui **conserve l'avis** ou **masque le commentaire** (les notes restent). Décision unique (`409 review_report_already_resolved`), auditée (`review_report.resolved`). Un commentaire masqué n'est plus renvoyé à personne (`comment_hidden: true`).

## Données concernées
Tables `service_request_reviews` (avec `comment_hidden_at`) et `review_reports` (`../architecture/modele-donnees.md`, F23).

## Fiche du technicien vue par le restaurateur (2026-12-18)

Sur sa demande (R03), le restaurateur touche la photo du technicien (ou ses initiales) : demi-page avec ses moyennes et ses 20 derniers avis **de tous ses clients**, sans le nom de l'auteur (commentaire masqué par la modération : non affiché), sa ville de départ et la distance à l'établissement (jamais l'adresse), et le bouton favori (F14). Seulement pour un technicien qui a servi l'organisation. Dans « Mes demandes » (R01, vue « Clôturées »), un bouton « Noter » signale chaque prestation que l'utilisateur peut encore noter (`GET /v1/organizations/{id}/reviewable-requests`).

## Routes API
| Méthode | Route | Rôle | Statut |
|---|---|---|---|
| GET | `/v1/service-requests/{id}/review` | Avis de la demande (`review`, null s'il n'est pas donné), `deadline` et `allowed_actions` (`review`) | faite |
| POST | `/v1/service-requests/{id}/review` | Noter : `punctuality_rating`, `competence_rating` (1 à 5), `comment` facultatif (`Idempotency-Key`) | faite |
| GET | `/v1/assignments/{id}/review` | Avis de la mission, vu par le technicien (`report`, `allowed_actions` : `report`) | faite |
| POST | `/v1/assignments/{id}/review/report` | Signaler l'avis (`reason` facultatif) | faite |
| GET | `/v1/me/reviews` | Avis reçus, paginés, avec `punctuality_average` et `competence_average` | faite |
| GET | `/v1/admin/review-reports?status=OPEN\|RESOLVED` | Signalements (administration, `admin:review.moderate`) | faite |
| POST | `/v1/admin/review-reports/{id}/resolve` | Décision : `KEPT` ou `COMMENT_HIDDEN` | faite |

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| R03, bloc « Notez l'intervention » (étoiles au clavier, commentaire facultatif, échéance « jusqu'au … ») puis « Votre avis » (« Commentaire masqué par l'administration » s'il l'a été) | `/demandes/{id}` | oui : bloc absent si l'avis est illisible ou si la personne ne peut pas noter ; note manquante signalée ; erreur de l'API affichée ; « Merci pour votre avis ». Envoi confirmé en ligne. |
| T13 mission terminée, bloc « Avis du client » (ancre `#avis`) : notes, commentaire, date, « Signaler cet avis » (motif facultatif), état du signalement | `/technicien/affectations/{id}` | oui : bloc absent sans avis ; erreur de l'API sous le formulaire ; « Avis signalé à l'administration » puis « en attente de l'administration ». Confirmé en ligne. |
| T « Mes avis » : moyennes, puis chaque avis en détail avec lien vers la mission ; depuis « Mon profil » | `/technicien/avis` | oui : squelette ; vide expliqué (« Aucun avis pour l'instant ») ; erreur par `error.tsx` ; pages. |
| A50 « Avis signalés » : à traiter / traités, notes, commentaire, motif, « Masquer le commentaire » / « Conserver l'avis » | `/admin/avis` | oui : squelette ; vide expliqué ; liste indisponible ; message de l'API ; toast de succès. |

## Critères d'acceptation
- [x] Avant la clôture : aucun avis, envoi refusé ; seul le créateur note ; refus après 7 jours (`reviews.e2e-spec.ts`).
- [x] Le technicien est notifié, lit l'avis sans le prénom du client, avec ses moyennes ; un autre technicien reçoit 404.
- [x] Signalement, décision de l'administration (409 à la seconde), refus pour un non-administrateur.
- [x] Avis jamais modifiable par le client en base ; isolation entre organisations.
- [x] Écrans vérifiés à 360 px et 1 280 px (échéance, mes avis, signalement, commentaire masqué).

## Ce qu'il faut prévoir pour les fonctionnalités liées
- **F26** : utiliser les moyennes par technicien (`technician_user_id`, index avec `created_at`) dans le classement de la diffusion.
