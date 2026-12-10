# F23 : Avis et qualité de service

- **Statut** : en cours (avis du restaurateur fait ; visibilité par le technicien et suivi de qualité à décider, `regles-a-valider.md`, R26)
- **Issue(s)** : aucune (demande directe du propriétaire, 2026-12-10)
- **Dépend de** : F16 (clôture de l'intervention)
- **Utilisée par / prévue pour** : F26 (matching avancé : la qualité de service d'un technicien pèsera dans la diffusion)

## Objectif
Une fois l'intervention clôturée, le restaurateur note le technicien sur deux critères, de 1 à 5 étoiles : **ponctualité** et **efficacité et compétence**, avec un commentaire facultatif. Ces avis serviront au suivi de qualité des techniciens.

## Règles métier
- Avis possible seulement quand l'affectation est **clôturée** (`409 request_not_completed` avant).
- **Un avis par demande** (`409 review_already_given`), jamais modifié ni supprimé (`app_runtime` n'a que `SELECT, INSERT`).
- Deux notes entières de 1 à 5 obligatoires (`CHECK` en base) ; commentaire facultatif, 1 000 caractères au plus, espaces retirés, vide = aucun.
- Donné par un membre de l'organisation cliente avec la permission `request.review` (trois rôles clients) ; le prénom de l'auteur est affiché.
- Le technicien noté est figé dans l'avis (`technician_user_id`, `technician_organization_id`) pour le suivi de qualité.
- Choix provisoires (R26) : l'avis n'est **visible que par l'organisation cliente** (ni le technicien ni son organisation ne le lisent, RLS), aucune notification, pas de délai.

## Données concernées
Table `service_request_reviews` (`../architecture/modele-donnees.md`, F23).

## Routes API
| Méthode | Route | Rôle | Statut |
|---|---|---|---|
| GET | `/v1/service-requests/{id}/review` | Avis de la demande (`review`, null s'il n'est pas donné) et `allowed_actions` (`review`) | faite |
| POST | `/v1/service-requests/{id}/review` | Noter : `punctuality_rating`, `competence_rating` (1 à 5), `comment` facultatif (`Idempotency-Key`) | faite |

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| R03, bloc « Notez l'intervention » sous l'en-tête d'une demande clôturée (étoiles au clavier, commentaire facultatif, « Envoyer mon avis ») puis « Votre avis » (notes, commentaire, auteur et date) | `/demandes/{id}` | oui : squelette de la page ; bloc absent si l'avis est illisible ; note manquante signalée sous les étoiles ; erreur de l'API affichée ; « Merci pour votre avis » puis avis affiché. Envoi confirmé en ligne (inactif hors ligne). |

## Critères d'acceptation
- [x] Avant la clôture : aucun avis, envoi refusé (`reviews.e2e-spec.ts`).
- [x] Après la clôture : une seule note ; notes hors de 1 à 5, non entières ou manquantes, commentaire trop long refusés.
- [x] Une autre organisation et le technicien ne lisent ni n'écrivent l'avis, ni par l'API ni en base.
- [x] Avis jamais modifiable ni supprimable en base.
- [x] Écran vérifié à 360 px et 1 280 px (note manquante, envoi, avis affiché).

## Ce qu'il faut prévoir pour les fonctionnalités liées
- **F26** : moyenne par technicien (`technician_user_id`, index avec `created_at`) calculée par une fonction ou une vue réservée au système (la RLS ne laisse lire les avis qu'au client) ; à décider avec R26.
