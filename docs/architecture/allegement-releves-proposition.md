# Proposition : alléger les relevés périodiques du front

- **Date** : 2026-12-22
- **Statut** : **acceptée** (2026-12-25) et faite : paquet B, avec une différence sur le point 5. Le contexte de session n'est gardé 60 s que pour les lectures `/bff` ; les pages le relisent toujours, pour qu'un changement de profil, d'organisation ou de rôle s'y voie aussitôt. Mesures : ADR 0027. Le constat ci-dessous décrit l'état d'avant.
- **Liens** : `performance-requetes.md` (règles déjà appliquées), ADR 0013 (interface optimiste, hors ligne d'abord), ADR 0027 (temps réel, proposée), tests de charge (`tests-de-charge.md`).

## Constat (code du 2026-12-22)

Le front n'a pas de canal temps réel : chaque écran « vivant » relit l'API à intervalle fixe, par le BFF (navigateur → Next.js → API). Les relevés s'arrêtent quand l'onglet est caché (`visibilityState` ou défaut de React Query), et hors ligne.

| Écran | Relevé | Intervalle | Appels à l'API par relevé |
|---|---|---|---|
| R03 suivi d'une demande | empreinte (`/bff/demandes/{id}/etat`) | 4 s pendant la recherche, 10 s sinon | 1 (demande), 2 une fois le technicien arrivé (+ devis) |
| R03 et T13, messagerie fermée | pastille des messages non lus | 15 s | 1, qui renvoie **toute la conversation** (300 messages au plus) pour n'en garder que `unread_count` |
| R03 et T13, messagerie ouverte | conversation | 5 s | 1, toute la conversation |
| R01 liste des demandes | page de la liste | 10 s tant qu'une demande est en recherche | 1 |
| Toutes les pages connectées | cloche | 60 s | 1 |
| Technicien, propositions | liste | 30 s tant qu'il y en a en attente | 1 |
| Technicien, carte | carte des missions | 60 s | 1 |
| Technicien, présence | battement (écriture) | 5 min | 1 |
| Technicien en route | position (écriture) | 60 s | 1 |

Quand l'empreinte de R03 change, la page entière est relue (`router.refresh()`, 21 fichiers l'utilisent) : contexte de session (`/v1/me`, organisations, permissions), cloche, demande, historique, puis, avec un technicien, diagnostic, devis, intervention, conversation, code de démarrage et fiche du technicien. Cela fait **8 à 13 appels** pour un seul changement.

### Coût par écran ouvert (estimation, appels à l'API par minute)
| Situation | Aujourd'hui | Dont réponses lourdes |
|---|---|---|
| R03 pendant la recherche | ≈ 16 | 0 |
| R03 avec technicien, messagerie fermée | ≈ 11 à 17 | 4 (conversation entière) |
| R03 avec technicien, messagerie ouverte | ≈ 23 à 29 | 16 (conversation entière) |
| R01 avec une demande en recherche | ≈ 7 | 0 |
| Technicien sur l'accueil | ≈ 4 | 0 |

À 100 restaurateurs qui suivent leur demande, messagerie ouverte, cela fait environ 45 requêtes par seconde sur l'API, sans compter les rendus complets. Le test de charge (`apps/api/load/polling.js`) reproduit ce mélange ; ses chiffres en dev serviront de mesure avant et après.

## Allègements proposés, classés par gain sur effort

| # | Allègement | Gain estimé | Effort | Touche |
|---|---|---|---|---|
| 1 | **Pastille par un compteur** : `GET …/messages/unread-count` (ou champ de l'empreinte, voir 3) au lieu de toute la conversation | Réponse de ≈ 50 octets au lieu de jusqu'à 300 messages, 4 fois par minute et par écran ; plus de lecture de 300 lignes en base | Petit | API (une route par conversation), BFF, `conversation-sheet.tsx` |
| 2 | **Conversation incrémentale** : `GET …/messages?after=<dernier id>` ne renvoie que les nouveaux messages ; la liste complète seulement à l'ouverture | Réponse quasi vide 11 fois sur 12 ; base : une lecture par index au lieu de 300 lignes | Petit à moyen | API (paramètre, index existant à vérifier), `conversation.tsx` |
| 3 | **Empreinte calculée par l'API** : `GET /v1/service-requests/{id}/fingerprint` renvoie une empreinte courte (statut, actions permises, horodatages de l'affectation, version du devis, non-lus de la messagerie, cloche) en une requête légère | R03 : un relevé au lieu de trois (empreinte, pastille, cloche) et une lecture au lieu de deux ; ≈ −40 % d'appels sur R03 | Moyen | API (route et requête dédiées), BFF `etat`, `search-radar.tsx` |
| 4 | **Intervalle adaptatif** : intervalle court (4 s) seulement quand le délai compte (recherche, technicien en route ou sur place, devis en attente) ; sinon il s'allonge quand rien ne change (10 → 20 → 30 s), et revient au court au premier changement, au retour au premier plan et après une action de la personne | −50 à −70 % de relevés sur les écrans ouverts mais inactifs (cas le plus fréquent) | Petit | Front seulement (un utilitaire commun aux relevés) |
| 5 | **Contexte de session mis en cache côté serveur** : `/v1/me`, organisations et permissions gardés 60 s par session dans Next.js, invalidés à la déconnexion et au changement d'organisation | −3 appels par rendu de page connectée (navigation et `router.refresh()`), sur tout le site | Moyen | `lib/session/context.ts` ; l'API vérifie toujours les droits, un retard de 60 s n'ouvre aucun accès |
| 6 | **Rafraîchissement ciblé** : après un changement d'empreinte, relire seulement les blocs concernés (requêtes React Query invalidées), `router.refresh()` réservé aux changements de statut | 8 à 13 appels → 1 à 3 par changement | Moyen à grand (découpage de R03 et T13 en blocs clients) | Front |
| 7 | **`ETag` / `304`** sur les lectures relevées (empreinte, listes) | Réseau seulement (la base travaille autant) | Petit | API (intercepteur), BFF (relais de l'en-tête) |

Cumul estimé pour R03 avec technicien, messagerie ouverte, en appliquant 1 à 4 : **≈ 25 appels par minute → ≈ 8 à 12**, presque tous légers. En ajoutant 5 et 6, chaque changement d'état coûte 2 à 4 appels au lieu de 8 à 13.

## Trois paquets possibles

| Paquet | Contenu | Pour qui |
|---|---|---|
| A, minimal | 1, 2, 4 | Gros gain rapide, sans changer l'architecture ; une PR API et une PR front |
| B, recommandé | A + 3 + 5 | Un seul relevé léger par écran, base soulagée ; prépare le temps réel (ADR 0027 : l'événement dira « relis l'empreinte ») |
| C, complet | B + 6 + 7 | Le plus économe, mais le découpage de R03 et T13 en blocs est le plus long |

**Recommandation** : paquet **B**, mesuré par un test de charge avant et après. Il garde tout ce qui marche (interface optimiste, hors ligne d'abord, confirmation en ligne des actions qui engagent un prix) et sert aussi de repli si le temps réel est adopté.

## Ce qui ne change pas
- Les règles restent dans l'API ; l'empreinte ne décide rien, elle dit seulement quand relire.
- Hors ligne : aucun relevé, la dernière copie reste lisible (ADR 0013).
- Les intervalles « où le délai compte » restent courts tant qu'il n'y a pas de temps réel (recherche d'un technicien, arrivée).

## À décider par le propriétaire
1. Le paquet (A, B ou C), et l'ordre par rapport à l'ADR 0027.
2. Les plafonds de l'intervalle adaptatif (proposés : 4 s quand le délai compte, 30 s au plus sinon).
3. La durée du cache du contexte de session (proposée : 60 s).
