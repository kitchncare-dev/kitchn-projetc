# Le projet en une page

> Donné automatiquement à chaque agent (`.github/scripts/build_agent_context.py`). Réservé à l'humain. Court exprès : le détail est dans `docs/`.

## Ce qu'on construit
Kitchn met en relation des **restaurateurs** (cafés, hôtels, restaurants) dont une machine est en panne et des **techniciens** qui la réparent. Une **administration** valide les techniciens, règle le barème et modère.
Trois espaces : restaurateur, technicien, administration. Interface en français, vouvoiement, pensée d'abord pour un téléphone de 360 px : le technicien est sur la route, le restaurateur est en plein service.

## Le parcours central (à garder en tête pour toute tâche)
1. Le restaurateur crée une **demande** pour un équipement : urgente, normale ou planifiée (F13).
2. Elle est **diffusée** par vagues aux techniciens compatibles, du plus proche au plus loin ; le premier qui accepte est **affecté** (F14). Le restaurateur ne choisit pas le technicien (R07).
3. Le technicien arrive sur place, fait un **diagnostic** puis un **devis** (F15).
4. Le restaurateur accepte, planifie ou refuse. Le déplacement reste dû dès l'arrivée validée (R01).
5. Le technicien **intervient**, rédige son **compte rendu** et clôture (F16). L'historique de la machine est complété (F09).
6. Autour : messagerie sans coordonnées (F22), notifications (F12), avis (F23), planning (F18, F21).

Chaque étape a **deux côtés** : ce que fait l'un change ce que l'autre voit et peut faire. Avant de modifier une étape, demande-toi ce que l'autre côté affiche et qui a la main ensuite.

## Les mots, et leur nom dans le code
| Mot | Code | À ne pas confondre |
|---|---|---|
| Demande d'intervention | `ServiceRequest`, `/v1/service-requests` | l'intervention elle-même |
| Statuts d'une demande | `DRAFT`, `SUBMITTED`, `ASSIGNED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`, `NO_TECHNICIAN` | |
| Diffusion, vague | `dispatch`, `DispatchRound` | |
| Proposition faite à un technicien | `TechnicianOffer` | le devis |
| Affectation (« mission » à l'écran) | `Assignment`, `/v1/assignments` | la demande : une demande peut avoir plusieurs affectations successives |
| Rapport de diagnostic | `DiagnosticReport` | le compte rendu de fin |
| Devis | `Quote`, `QuoteVersion`, `QuoteLine`, `QuoteSlot` (créneau) | |
| Intervention | `Intervention` | la demande |
| Organisation | `Organization` : `CUSTOMER` (restaurateur) ou `TECHNICIAN` | l'établissement |
| Établissement (lieu) | `Establishment` | |
| Bibliothèque, équipement | `Library`, `Equipment` : **un équipement = une machine physique** (R12) | le type d'équipement du catalogue |

## Règles qui ne se discutent pas
1. **Les règles métier sont dans l'API.** Une interface (web ou iOS) affiche `allowed_actions` et relaie l'action ; elle ne calcule ni prix, ni droit, ni transition de statut.
2. **Une règle métier absente ou « ouverte » se demande, elle ne s'invente pas.** `docs/produit/` est encore vide : n'y cherche pas l'intention produit, et ne la devine pas.
3. **Une organisation ne voit jamais les données d'une autre** : accès déclaré sur la route, filtre dans le service, RLS en base, et un test qui le prouve.
4. **Montants en centimes entiers** ; dates en UTC dans l'API, heure de Paris à l'écran.
5. **Pas de fournisseur ni de service externe choisi par un agent** : il faut un ADR validé.
6. **Aucun secret, aucune donnée réelle** dans le code, les tests, les journaux ou une PR. Le dépôt est public.
7. **Un défaut signalé devient d'abord un test qui échoue**, puis la correction. On ne désactive jamais un test.
8. **Rien au-delà de la demande** : une issue, une petite PR. Ce qui manque ailleurs se signale dans le rapport.

## Quand un document et le code se contredisent
Le code et les migrations de `dev` disent ce qui existe. La fiche de la fonctionnalité et les décisions datées du propriétaire disent ce qui est voulu ; la plus récente gagne. Signale la contradiction dans ton rapport.
