# F32 : Scan de la plaque signalétique

- **Statut** : en cours (ADR 0030)
- **Issue(s)** : aucune
- **Dépend de** : F07 (marques et types), F08 (équipements et documents), F30 (iPhone)
- **Utilisée par / prévue pour** : F13 et F15 (modèle et numéro de série exacts pour le technicien), F31 (recherche de pièces par référence), F28 (lecture de factures : même service possible)

## Objectif
Le restaurateur photographie la plaque de son appareil ; marque, modèle, numéro de série, puissance et autres informations de la plaque se remplissent pendant qu'il continue l'ajout. Il vérifie, corrige et enregistre.

## Règles métier
- La photo est facultative et demandée en premier ; on avance sans attendre la lecture.
- Le code de la plaque est lu sur l'appareil ; la photo n'est envoyée que s'il manque la marque, le modèle ou le numéro de série.
- Une valeur lue n'écrase jamais une saisie et n'est jamais enregistrée sans validation.
- Le reste de la plaque (tension, gaz, fluide, année, poids… et ce qui n'était pas prévu) est proposé sous « Informations de la plaque », à corriger ou à retirer. Une nouvelle photo ne remplace que ce que la précédente avait écrit.
- Le technicien voit ces informations après avoir accepté la demande, pas avant (texte libre).
- Une valeur illisible reste vide. Un lien trouvé dans un code n'est jamais ouvert.
- La photo devient un document `SERIAL_PLATE` de la fiche.
- Le scan reste disponible depuis la fiche, avec la permission `equipment.manage`.
- Plusieurs appareils identiques : le numéro de série lu n'est pas repris ; la photo se joint à chaque fiche.

## Données concernées
Colonne `equipment.plate_details` (migration `equipment_plate_details`) : liste de `{ label, value }`. Écrites par les routes de F08 : marque, `model`, `serial_number`, `power_kw`, `plate_details` de l'équipement, et son document.

## Routes API
| Méthode | Route | Rôle | Statut |
|---|---|---|---|
| POST | `/v1/organizations/{id}/equipment-plate-readings` | Lire une photo de plaque : champs proposés, rien d'enregistré | faite |

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Ajout d'un équipement : étape « plaque » puis formulaire prérempli | `/equipements/nouveau` | lecture en cours, lue, rien de lisible, hors ligne, service arrêté, limite atteinte |
| Fiche : « Scanner la plaque » (ouvre « Modifier », avec marque et puissance) | `/equipements/{id}` | les mêmes |
| Les mêmes sur iPhone | `EquipmentFormView.swift`, `EquipmentView.swift`, `PlateParts.swift` | les mêmes, sans file hors ligne |

## Fonctionnement
- **Un seul jeu de cas** pour le contenu des codes : `apps/ios/KitchnCore/Tests/KitchnCoreTests/plate-codes.json`, suivi par le site (`lib/plate/plate-code.ts`) et l'iPhone (`PlateCode.swift`). Un code sans libellé ne remplit rien ; il corrige seulement une valeur lue qui lui ressemble (0 et O, 1 et I…).
- **Site** : codes lus par `zxing-wasm` dans un worker servi par le site (`public/vendor/zxing/`, copié avant le build), seul fichier autorisé à exécuter du WebAssembly. Chargé à l'ouverture de l'ajout et gardé par le service worker, il fonctionne hors ligne. Photo relayée par `POST /bff/plaques`. **iPhone** : codes lus par Vision.
- **Enregistrer avant la fin de la lecture** est possible : la photo est jointe, les valeurs non encore lues sont perdues ; le scan se relance depuis la fiche.
- **En service en dev** ; en prod, sans `PLATE_READER_URL`, l'API répond 503 et seuls les codes sont lus. Mise en service : `apps/plate-reader/README.md`.
- Un code qui donne marque, modèle et numéro de série n'envoie pas la photo : les autres informations ne sont alors pas lues.

## Critères d'acceptation
- [x] Un code contenant les trois informations remplit les champs sans appel réseau.
- [x] Sans code, les champs se remplissent pendant que la personne continue.
- [x] Un champ déjà saisi n'est pas remplacé ; la valeur lue est proposée.
- [x] Plaque illisible, service arrêté ou hors ligne : l'ajout reste possible à la main.
- [x] Une organisation ne peut pas lire au nom d'une autre ; sans `equipment.manage`, refus.
- [x] La photo est jointe comme document `SERIAL_PLATE`.
- [ ] 9 numéros de série proposés sur 10 exacts, sur les photos réelles.

## Ce qu'il faut prévoir pour les fonctionnalités liées
F28 pourra réutiliser le service de lecture : garder les règles propres aux plaques séparées de l'appel au modèle.
