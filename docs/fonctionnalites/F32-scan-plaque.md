# F32 : Scan de la plaque signalétique

- **Statut** : prévue (ADR 0030 à valider)
- **Issue(s)** : aucune
- **Dépend de** : F07 (marques et types), F08 (équipements et documents), F30 (iPhone)
- **Utilisée par / prévue pour** : F13 et F15 (modèle et numéro de série exacts pour le technicien), F31 (recherche de pièces par référence), F28 (lecture de factures : même service possible)

## Objectif
Le restaurateur photographie la plaque de son appareil ; marque, modèle, numéro de série et puissance se remplissent pendant qu'il continue l'ajout. Il vérifie, corrige et enregistre.

## Règles métier
- La photo est facultative et demandée en premier ; on avance sans attendre la lecture.
- Le code de la plaque est lu sur l'appareil ; la photo n'est envoyée que s'il manque la marque, le modèle ou le numéro de série.
- Une valeur lue n'écrase jamais une saisie et n'est jamais enregistrée sans validation.
- Une valeur illisible reste vide. Un lien trouvé dans un code n'est jamais ouvert.
- La photo devient un document `SERIAL_PLATE` de la fiche.
- Le scan reste disponible depuis la fiche, avec la permission `equipment.manage`.
- Plusieurs appareils identiques : le numéro de série lu n'est pas repris ; la photo se joint à chaque fiche.

## Données concernées
Aucune table ni colonne nouvelle. Écrites par les routes de F08 : marque, `model`, `serial_number`, `power_kw` de l'équipement, et son document.

## Routes API
| Méthode | Route | Rôle | Statut |
|---|---|---|---|
| POST | `/v1/organizations/{id}/equipment-plate-readings` | Lire une photo de plaque : champs proposés, rien d'enregistré | prévue |

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Ajout d'un équipement : étape « plaque » puis formulaire prérempli | `/equipements/nouveau` | à faire |
| Fiche : « Scanner la plaque » | `/equipements/{id}` | à faire |
| Les mêmes sur iPhone | application iPhone | à faire |

## Critères d'acceptation
- [ ] Un code contenant les trois informations remplit les champs sans appel réseau.
- [ ] Sans code, les champs se remplissent pendant que la personne continue.
- [ ] Un champ déjà saisi n'est pas remplacé ; la valeur lue est proposée.
- [ ] Plaque illisible, service arrêté ou hors ligne : l'ajout reste possible à la main.
- [ ] Une organisation ne peut pas lire au nom d'une autre ; sans `equipment.manage`, refus.
- [ ] La photo est jointe comme document `SERIAL_PLATE`.
- [ ] 9 numéros de série proposés sur 10 exacts, sur les photos réelles.

## Ce qu'il faut prévoir pour les fonctionnalités liées
F28 pourra réutiliser le service de lecture : garder les règles propres aux plaques séparées de l'appel au modèle.
