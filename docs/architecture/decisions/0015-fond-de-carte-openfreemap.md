# 0015 : Fond de carte OpenFreeMap, affiché par MapLibre GL

- **Date** : 2026-12-16
- **Statut** : acceptée (choix du propriétaire le 2026-12-16 : « OpenFreeMap, en mode sombre, en 2D », à la place du radar dessiné du 2026-12-15)
- **Précise** : `0009-geocodage-google-maps.md` (section « Reporté » : fond de carte), `0003-stack-marketplace.md` (ligne « Cartographie »)

## Contexte
Le technicien veut voir les missions autour de lui (mini-carte « Autour de vous », accueil T00 et propositions T10). Une première version sans fournisseur (radar dessiné, sans rues) a été jugée peu utilisable par le propriétaire. Il faut un vrai fond de carte. Le géocodage reste chez Google (ADR 0009) et n'est pas concerné.

## Décision

### Fournisseur
- **OpenFreeMap** (instance publique `tiles.openfreemap.org`), choix du propriétaire : tuiles vectorielles OpenStreetMap, **gratuites, sans clé ni compte**, sans limite d'usage annoncée. Style **`dark`** (`https://tiles.openfreemap.org/styles/dark`), en 2D.
  - *Complément du 2026-12-18 (demande du propriétaire, avec le mode sombre du site)* : la carte suit le thème choisi : `dark` en thème sombre, **`positron`** (`https://tiles.openfreemap.org/styles/positron`, style clair du même fournisseur) en thème clair. Fournisseur, bibliothèque et données transmises inchangés.
- Aucune clé, aucun secret, aucun changement d'infrastructure (`infra/` inchangé).
- Mention obligatoire affichée par la carte (bouton d'attribution) : OpenFreeMap, OpenMapTiles, contributeurs OpenStreetMap.

### Affichage
- Bibliothèque **MapLibre GL JS** (`maplibre-gl`, version figée 6.20.0, licence BSD-3, libre), seule dépendance ajoutée au front. Justification : OpenFreeMap fournit des tuiles **vectorielles** que seule une bibliothèque WebGL comme MapLibre sait dessiner ; c'est celle que recommande OpenFreeMap.
- Chargée **seulement dans le navigateur, à l'affichage de la carte** (import dynamique) : rien n'alourdit les autres pages.
- Son worker est servi comme fichier statique (`public/vendor/maplibre-gl-worker-<version>.mjs`), copié avant chaque build par `apps/web/scripts/copy-maplibre-worker.mjs` (`predev`, `prebuild`) ; fichier généré, ignoré par git et par ESLint.
- 2D seulement : ni rotation ni inclinaison. Gestes coopératifs (deux doigts sur téléphone, Ctrl ou ⌘ + molette sur ordinateur) pour ne pas bloquer le défilement de la page. Textes des contrôles en français.
- Points = boutons HTML de 44 px (clavier, lecteur d'écran) ; couleurs du thème sombre de l'application (classe `dark`), aucune couleur écrite en dur.
- Itinéraire (2026-12-17) : « Y aller » ouvre un lien unique géré par l'appareil (2026-12-18 : `geo:` ; `maps:` sur les appareils Apple), sans service de plan imposé. Aucun appel de notre part : les coordonnées ne quittent l'appareil que vers l'application choisie par le technicien.
- Positions : `GET /v1/me/mission-map` (API). Zone en légère surbrillance cuivre, sans contour (couche GeoJSON dessinée par MapLibre, aucune donnée envoyée à OpenFreeMap), autour de `zone_center` (position ou point de départ, au choix du technicien) ; couleur des points selon `in_zone` (cuivre dedans, gris neutre dehors).

### Pannes
- Tuiles ou style injoignables (panne d'OpenFreeMap, hors ligne) : les points restent placés sur un fond uni sombre et la page dit « Fond de carte indisponible ». WebGL absent : message, la liste des propositions reste utilisable.

## Conséquences
- **Données personnelles** : le navigateur du technicien demande les tuiles à OpenFreeMap ; celui-ci reçoit son adresse IP et les zones affichées (donc, de fait, le secteur où il travaille). Aucune autre donnée n'est envoyée. À mentionner dans la politique de confidentialité (`securite.md`, sous-traitants).
- **Pas d'engagement de service** : l'instance publique est gérée bénévolement. Si elle devient instable, ou pour garder les zones affichées chez nous, OpenFreeMap peut être **auto-hébergé** (tuiles et styles libres) : nouvel ADR, et Terraform à faire par un humain.
- Les tuiles ne sont pas gardées pour le hors ligne (ADR 0013) : seules les données de la carte le sont.
- **Autre usage (2026-12-23)** : la fiche d'une pièce détachée (F31, espace technicien) montre le lieu de retrait sur une petite carte du même fond, une fois « Voir le lieu et le contact » choisi. Même fournisseur, mêmes données envoyées ; si le fond ne charge pas, la carte disparaît et l'adresse reste écrite.
