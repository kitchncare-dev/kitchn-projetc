# 0017 : Suggestions et vérification des adresses par l'API Adresse de l'État

- **Date** : 2026-12-18
- **Statut** : acceptée (choix du propriétaire le 2026-12-18 : « API Adresse État » pour les suggestions ; adresse introuvable « refusée, sauf panne »)
- **Remplace** : la section « Fournisseur » de `0009-geocodage-google-maps.md` (le stockage PostGIS et les calculs de distance de l'ADR 0009 restent valables)

## Contexte
Le propriétaire veut des suggestions pendant la saisie d'une adresse dans les formulaires, et qu'une adresse soit vérifiée (qu'elle existe) avant d'être acceptée. Le géocodage par Google (ADR 0009) demandait une clé et ne faisait pas de suggestions. Le lancement est limité à la France métropolitaine (R13).

## Décision

### Fournisseur
- **API Adresse de l'État** (Base Adresse Nationale, servie par la Géoplateforme de l'IGN) : `https://data.geopf.fr/geocodage/search`, paramètre `index=address`. Gratuite, **sans clé ni compte**, données ouvertes (licence ouverte Etalab).
- Appelée **uniquement par l'API** (jamais par le navigateur) : `BanGeocoder` (`apps/api/src/modules/geocoding/ban-geocoder.ts`), délai de 4 s. Sur Cloud Run (`ENV` = `dev` ou `prod`) ou avec `GEOCODER=ban` ; sinon (tests, local) un géocodeur en mémoire.
- Limite annoncée par le service : 50 requêtes par seconde et par adresse IP. Les suggestions sont donc demandées 300 ms après la dernière frappe, à partir de 3 caractères, et gardées en cache par le navigateur (une heure) ; la route est limitée à 600 appels par minute.

### Suggestions
- `GET /v1/addresses/suggestions?q=&limit=` (publique, pour l'inscription) : jusqu'à 5 adresses (numéro et rue, ou rue), avec code postal, ville et position. Route BFF `/bff/adresses`.
- Front : champ `components/ui/address-field.tsx` (liste déroulante accessible, clavier compris). Choisir une adresse remplit la rue, le code postal et la ville ; la saisie libre reste possible. Hors ligne : pas de suggestion.

### Vérification
- À la création et à chaque changement d'adresse d'un établissement, d'une organisation et de la zone du technicien : l'adresse est cherchée (numéro et rue, code postal, ville). Elle est **refusée** (422 `address_not_found`) si le service ne la trouve pas, si le code postal diffère ou si la correspondance est trop faible (score inférieur à 0,5).
- **Service en panne** (délai dépassé, erreur) : l'adresse est **acceptée sans position** (établissement, organisation), relocalisable au prochain changement. Exception : la zone du technicien est refusée (503), car une zone sans position ne peut couvrir aucune demande.
- Hors de France : pas de vérification (R13).

## Conséquences
- **Données personnelles** : les adresses saisies (établissements, organisations, point de départ des techniciens) et le texte tapé dans le champ d'adresse sont envoyés à l'IGN. Aucune donnée d'identité. À mentionner dans la politique de confidentialité (`securite.md`, sous-traitants).
- **Pas d'engagement de service** : service public gratuit, sans contrat. En cas de panne, la saisie reste possible (voir « Vérification »).
- **À faire par un humain** (`infra/`, interdit aux agents) : retirer la clé `GOOGLE_MAPS_API_KEY` (secret, variable d'environnement de `my-api`, `infra/modules/app/geocoding.tf`, `main.tf`, `notifications.tf`), devenue inutile ; vérifier que la sortie de Cloud Run vers `data.geopf.fr` est autorisée (elle l'est avec `PRIVATE_RANGES_ONLY`).
- L'appel réel au service n'a pas pu être testé depuis l'environnement de développement (réseau limité) : à vérifier sur `dev` après déploiement (une suggestion, puis la création d'un établissement).
