# F19 : Vente d'une machine

- **Statut** : prévue (règles décidées par le propriétaire le 2026-12-15 ; rien n'est développé)
- **Issue(s)** : aucune pour l'instant
- **Dépend de** : F08 (équipements, photos, documents, historique technique)
- **Utilisée par / prévue pour** : F17 (factures versionnées de la machine), F20 (historique d'un équipement)

## Objectif
Un restaurateur qui vend une machine la fait passer dans l'organisation de l'acheteur, sans perdre son historique. L'acheteur l'importe avec un code de transfert, ou par son numéro de série. Cette fonctionnalité remplace le partage des bibliothèques entre organisations, refusé (R10).

## Règles métier
- **Import par code** : le vendeur obtient un **code de transfert** propre à la machine, **valable à vie** ; l'acheteur saisit ce code pour importer la machine dans son organisation.
- **Import par numéro de série, sans code** : possible seulement si la machine **n'est pas active chez un autre client au même moment**.
- **Historique** : l'historique de la machine (interventions, entrées vérifiées, documents) est **conservé en lecture** chez l'acheteur ; il n'est plus modifiable par le vendeur.
- **Factures versionnées** : la facture de la machine neuve reste attachée à la machine, et une **nouvelle facture** s'ajoute pour l'achat d'occasion ; aucune n'en remplace une autre.
- Seuls les propriétaires de l'organisation (ou les membres qu'ils autorisent, R11) cèdent ou importent une machine.

Questions encore ouvertes, à trancher avant le développement :
1. Le code reste-t-il le même après une vente (l'acheteur peut-il revendre avec le même code) ou un nouveau code est-il créé pour chaque propriétaire ?
2. « Active chez un autre client » : machine non archivée dans une autre organisation ? Que voit le vendeur après la vente (machine archivée chez lui, en lecture) ?
3. Une demande d'intervention en cours sur la machine bloque-t-elle la vente ?
4. Qui dépose la facture d'occasion (vendeur, acheteur, ou les deux) ?

## Données concernées
À concevoir. Pistes : code de transfert (empreinte seulement, jamais le code en clair) et date de création ; propriété successive de l'équipement (organisation, début, fin) pour l'historique en lecture ; version des documents de type facture. Voir `../architecture/modele-donnees.md` (équipements, F08).

## Routes API
| Méthode | Route | Rôle | Statut |
|---|---|---|---|
| — | à concevoir | création du code, import par code ou numéro de série | prévue |

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Fiche équipement (R12) : céder la machine | `/equipements/{id}` | à faire |
| Importer une machine | à définir | à faire |

## Critères d'acceptation
- [ ] Une machine importée par code passe dans l'organisation de l'acheteur avec son historique, en lecture.
- [ ] Un import par numéro de série est refusé si la machine est active chez un autre client.
- [ ] La facture de la machine neuve et celle de l'achat d'occasion sont toutes deux consultables.
- [ ] Le vendeur ne modifie plus la machine après la vente ; une organisation tierce ne voit rien (RLS).

## Ce qu'il faut prévoir pour les fonctionnalités liées
F17 : les factures de la machine sont versionnées (neuve, puis occasion), distinctes des factures d'intervention.
