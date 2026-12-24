# Identité visuelle : « Le fronton et la touche »

- **Statut** : direction demandée par le propriétaire le 2026-12-23 (« Direction artistique et refonte UX/UI complète »), appliquée à tout `apps/web`.
- **Priorité** : ce fichier remplace, pour les couleurs, les polices, les formes, les boutons, les listes et la composition, la section 1 et le tableau des composants de la skill `kitchn-design` ainsi que la refonte du 2026-12-08. Les règles du propriétaire de `direction-artistique.md` (mobile d'abord, épuré, aucun emoji, peu de texte) et les règles d'accessibilité restent entières.
- **Où ça vit** : variables dans `apps/web/app/globals.css`, composants dans `apps/web/components/ui/`. Aucune page ne définit sa propre couleur, son propre rayon ou son propre bouton.

## 1. Audit de départ (2026-12-23)

132 captures (360 px et 1280 px, quatre rôles). Ce qui rendait l'interface générique :

| Problème | Où on le voyait |
|---|---|
| Une seule couleur pour six sens : action, statut, sélection, lien, alerte, compteur | Suivi d'une demande : « En intervention » (statut) et « Devis à décider » (action) étaient deux pilules cuivre identiques |
| Une seule forme : la pilule ou la carte beige arrondie, même pour les jours du calendrier | Toutes les pages |
| L'information qui compte absente ou basse | Accueil du restaurateur : aucun mot du devis qui expire dans 13 minutes. Équipements : premier appareil à 585 px sur un écran de 780 |
| Listes peu denses, icônes répétées | Cinq demandes = un écran et demi ; huit équipements = huit flammes ou flocons identiques ; une notification = 200 px |
| Ordinateur : une colonne étroite au milieu, un bord gauche différent sur chaque page | 640, 670, 740, 870 et 900 px selon la page |
| Cartes pour remplir | « Décision » : une carte qui ne contient que « Suspendre » ; « Par établissement » : une carte pour une ligne |
| Aucune marque dans l'application | Le nom Kitchn n'apparaissait nulle part une fois connecté |
| Crème, terre cuite et Space Grotesk | L'habillage par défaut des sites générés |
| Bug | L'interrupteur « En ligne » recouvrait le nom de l'entreprise à 360 px |

## 2. L'idée

Kitchn fait réparer des machines. L'interface parle la langue de ces machines, pas celle d'un logiciel de bureau.

Une machine de cuisine professionnelle a toujours la même construction : un **fronton** sombre qui porte l'affichage, les voyants et la touche à presser ; dessous, un corps clair en inox ; sur le côté, une **plaque signalétique** rivetée ; et, au clou, un **bon** en papier. Chaque écran reprend cette construction.

| Élément | Ce qu'il est dans l'interface | Composant |
|---|---|---|
| **Le fronton** | Bandeau émaillé en tête de page : où je suis, quel est l'état, quoi faire. Une page connectée = un fronton | `components/ui/fronton.tsx` |
| **La touche** | Le bouton principal : jaune, rectangulaire, avec une arête basse qui s'enfonce à l'appui. Une seule par écran | `components/ui/button-variants.ts` |
| **Le voyant** | Le statut : une lampe et un texte, jamais un aplat coloré qu'on prendrait pour un bouton | `components/ui/status.tsx` |
| **La plaque** | Les caractéristiques (équipement, entreprise, adresse) : grille cernée, libellé au-dessus de la valeur | `components/ui/plate.tsx` |
| **Le bon** | Un document qui passe de main en main (devis, bon d'intervention) : seul usage de la carte avec l'annonce d'une pièce et la proposition à accepter | `components/ui/panel.tsx`, `tone="document"` |

- **Positionnement** : un outil de métier, au niveau de la machine qu'il fait réparer. Ni application grand public, ni tableau de bord SaaS.
- **Caractère** : direct, robuste, calme en temps normal, très net quand il faut décider.
- **Niveau** : la sobriété d'un constructeur (Rational, Molteni, Charvet), pas celle du luxe.
- **Contexte d'usage** : une main, des gants ou les doigts gras, une hotte allumée, le service dans une heure. D'où le contraste élevé, les touches de 52 px et l'action toujours dans le premier écran.
- **À adopter** : aplats francs, angles nets, lettres resserrées, chiffres alignés, un voyant par statut.
- **À éviter** : pilules, cartes pour chaque ligne, dégradés, halos, verre dépoli, ombres décoratives, badges colorés, capitales espacées, crème et terre cuite.

## 3. Couleurs

Teinte de référence : **Pétrole** (identifiant `encre`). L'administration peut choisir une autre teinte d'émail (`/admin/apparence`), comme on commande un piano de cuisson : la construction, les neutres et les couleurs de statut ne changent pas.

### Rôles (thème clair, teinte Pétrole)
| Rôle | Variable | HEX | Usage |
|---|---|---|---|
| Émail (marque) | `--enamel` | `#0F3438` | Fronton, menu de l'administration, pied de page. Jamais un bouton |
| Émail relevé | `--enamel-raised` | `#1A474C` | Bouton secondaire et bandeau posés sur le fronton |
| Filet sur émail | `--enamel-line` | `#2F5B60` | Séparateurs du fronton |
| Texte discret sur émail | `--enamel-muted` | `#AAC6C7` | Métadonnées du fronton |
| **Action (jaune gaz)** | `--primary` | `#FFC21F` | La touche, et elle seule (et le petit voyant « à vous ») |
| Arête de la touche | `--primary-edge` | `#D99A00` | Bas de la touche |
| Texte sur l'action | `--primary-foreground` | `#121A19` | 10,9:1 |
| Fond | `--background` | `#FFFFFF` | Corps de la page |
| Surface inox | `--muted` | `#EDF1EF` | Panneau latéral, en-tête de tableau, zone de saisie groupée |
| Surface inox appuyée | `--secondary` | `#E1E8E5` | Bouton tertiaire, survol |
| Sélection | `--accent` | `#DDEBEB` | Choix fait, ligne survolée |
| Texte | `--foreground` | `#121A19` | 17,7:1 |
| Texte secondaire | `--muted-foreground` | `#53605D` | 6,6:1 |
| Lien | `--link` | `#0C5159` | Toujours souligné |
| Filet | `--border` | `#D3DBD8` | Séparateurs |
| Contour de champ | `--input` | `#74817D` | 4,1:1 |
| Succès | `--success` | `#17713F` sur `#E0F1E7` | Terminé, accepté |
| Attente | `--warning` | `#A34A00` sur `#FCEBD6` | Recherche en cours, échéance proche |
| Information | `--info` | `#1A64A3` sur `#E1EDF8` | Intervention en cours |
| Erreur | `--destructive` | `#B3261E` sur `#FBE8E6` | Urgence, refus, suppression |

**Pourquoi.** Le jaune orangé est la couleur des conduites de gaz dans les locaux techniques : le signal que ces métiers cherchent déjà des yeux. Posé sur l'émail pétrole (8,3:1), il se repère à bout de bras. Il n'est employé que pour l'action : un écran sans décision à prendre n'a pas de jaune, et c'est une information. Le pétrole vient des fours et pianos émaillés ; il s'éloigne du bleu de logiciel comme du vert de succès.

**Interdit** : texte jaune sur fond clair (illisible), statut en jaune plein, deuxième touche jaune dans le même écran, jaune pour la rubrique courante (elle est à l'encre, ou blanche sur l'émail).

**Graphiques** : une seule couleur, `--chart` (la teinte de l'émail, plus claire en sombre). Une répartition se lit en barres classées, avec le montant écrit au bout de la ligne : pas d'anneau, pas de couleur par part. **Le rail gris représente le total** : 40 % du mois remplit 40 % du rail. Des valeurs comparées entre elles (les mois de l'historique) n'ont pas de rail. Les anciennes `--chart-1` à `--chart-4` n'existent plus.

### Autres teintes
| Teinte | Identifiant | Émail | Action | Arête | Lien |
|---|---|---|---|---|---|
| Pétrole | `encre` | `#0F3438` | `#FFC21F` jaune gaz | `#D99A00` | `#0C5159` |
| Cuivre | `cuivre` | `#3A1D15` | `#FF9C5E` cuivre poli | `#D86C2A` | `#8A3A17` |
| Inox | `inox` | `#1C2A36` | `#8FD4F2` bleu froid | `#4C9FC4` | `#1A557A` |

Les identifiants sont ceux de l'API (`/v1/appearance`), inchangés : le choix déjà enregistré reste valable. « Encre » s'affiche désormais « Pétrole ».

### Thème sombre
Fond `#0B1314`, surface `#152123`, texte `#EDF3F2`. Le fronton reste émaillé (`#10363A`), plus clair que le corps, et **la touche garde sa couleur** : l'action se reconnaît au même jaune de jour comme de nuit. Remplace la règle « noir et blanc » du 2026-12-18.

## 4. Typographie

| Usage | Police | Taille / interligne | Graisse | Interlettrage |
|---|---|---|---|---|
| Titre d'accueil public (`text-display`) | Archivo | 36 à 72 px / 0,98 | 750 | -0,02em |
| Titre de page, dans le fronton (`text-3xl`) | Archivo | 30 px / 1,05 | 700 | -0,01em |
| Titre de section (`text-xl`) | Archivo | 20 px / 1,2 | 700 | 0 |
| Chiffre clé (`text-4xl`) | Archivo | 36 px / 1 | 700 | -0,01em |
| Titre de ligne (`text-base`) | IBM Plex Sans | 16 px / 1,4 | 600 | 0 |
| Texte (`text-base`) | IBM Plex Sans | 16 px / 1,5 | 400 | 0 |
| Libellé, métadonnée (`text-sm`) | IBM Plex Sans | 14 px / 1,45 | 400 ou 500 | 0 |
| Bouton | IBM Plex Sans | 16 px | 600 | 0 |

- **Archivo, chasse 86 %** : la linéale resserrée des plaques de constructeurs. « Cellule de refroidissement » tient sur une ligne de téléphone sans réduire le corps. Fichier `app/fonts/archivo-condensed-latin.woff2` (33 Ko, licence OFL), graisses 500 à 800.
- **IBM Plex Sans** : dessinée pour des notices techniques, elle distingue `0 O`, `1 l I`. Un numéro de série ou un code d'erreur se dicte au téléphone sans se tromper.
- Chiffres tabulaires partout. Casse de phrase. Aucune capitale espacée.

**Écriture des valeurs** (2026-12-24), la même sur tous les écrans :
- **Distance** : `formatKm` (`lib/text-format.ts`), « 4,5 km », « moins de 1 km » ; jamais arrondie différemment d'un écran à l'autre.
- **Heure** : « 14:02 ». **Durée restante** : avec ses unités, « 14 min 16 s », « 8 h 59 », pour ne pas la confondre avec une heure.
- **Apostrophe courbe** (’) dans tout texte affiché, comme dans les textes de l'API.
- Un nombre ne se sépare pas de son unité (espace insécable ; `keepUnits` pour un texte reçu de l'API). Des précisions séparées par « · » passent par `RowMetaItems` : la ligne se coupe entre deux précisions, jamais dans une date.

## 5. Formes

- **Rayon** : 4 px pour ce qui se presse ou se remplit, 6 px pour ce qui contient. Le rond est réservé à ce qui est rond dans la réalité : voyant, avatar, bouton radio, interrupteur, point sur une carte.
- **Trait** : 1 px `--border` entre deux lignes ; 1,5 px `--foreground` pour un bouton secondaire et une plaque (l'objet est cerné, pas décoré).
- **Profondeur** : plate. Une seule ombre, pour ce qui flotte (menu, feuille, notification). L'arête de la touche n'est pas une ombre : c'est sa tranche.
- **Superposition** : corps (blanc) → surface inox → fronton → feuille. Jamais plus de deux surfaces imbriquées.

## 6. Icônes et dessins

- **Icônes d'interface** : `lucide-react`, 20 px, trait 1,75, bouts et angles carrés (réglé une fois dans `globals.css`). Elles accompagnent une action ou une rubrique ; jamais devant un titre de section.
- **Pictogrammes d'équipement** : `components/ui/equipment-icon.tsx`, vue de face au trait, un dessin par famille d'appareil (four, piano, friteuse, lave-vaisselle, machine à café, froid…). Ils servent à retrouver un appareil dans une liste d'un coup d'œil.
- **Élévation de ligne** (page d'accueil publique) : les mêmes dessins, à l'échelle, alignés sous une hotte comme sur un plan de cuisiniste. Seule illustration du site : accueil public et pages d'entrée (`components/site/kitchen-line.tsx`). Un seul appareil a son voyant allumé : celui qui est en panne.
- Photos : celles des utilisateurs, jamais de banque d'images.

## 7. Composants et règles

### Boutons
| Variante | Rôle | Aspect |
|---|---|---|
| `default` | **Primaire** : fait avancer. Une par écran | Jaune, arête basse, 52 px sur mobile, texte à gauche et complément à droite quand il occupe la largeur |
| `outline` | **Secondaire** : autre issue possible | Contour encre 1,5 px, fond transparent |
| `secondary` | **Tertiaire** : outil de la page (itinéraire, appeler, filtrer) | Fond inox, sans contour |
| `ghost` | Action d'appoint dans une ligne ou une barre | Texte seul, fond au survol |
| `destructive` | Supprimer, refuser, se désister | Texte rouge, fond rouge pâle au survol ; le rouge plein est réservé à la confirmation finale |
| `link` | Navigation dans un texte | Souligné, couleur lien |
| `size="icon"` | Bouton icône | Carré 44 px, rayon 4 px, `aria-label` obligatoire |

États : survol (ton plus clair ou fond inox), focus (contour 3 px décalé, jaune sur émail et encre ailleurs), appui (la touche descend de 2 px et perd son arête), désactivé (fond inox, texte gris, sans arête), chargement (roue devant le libellé, largeur stable), succès (coche brève sur le bouton).

### Quel conteneur ?
| Contenu | Rendu |
|---|---|
| Objets qu'on parcourt (demandes, missions, équipements, notifications, comptes) | **Lignes** à filets, 64 à 80 px, voyant ou pictogramme à gauche, donnée clé à droite. Tableau à partir de 1024 px quand il y a plus de trois données |
| Caractéristiques | **Plaque** |
| Document ou offre à prendre (devis, proposition, annonce de pièce) | **Carte** (« bon ») |
| Bloc d'une page | **Section** nue : titre et contenu, séparés par l'espace |
| Informations d'appui, sur ordinateur | **Panneau latéral** inox |
| Réglages | Section : titre à gauche, champs à droite sur ordinateur |
| Texte long, conversation, document | **Feuille** (`sheet.tsx`) |
| Questions fréquentes de l'accueil public | **Conversation** en bulles, réponse sur l'émail (`site/faq.tsx`). Décision du propriétaire du 2026-12-08, réservée à cette page |

### Champs
Rectangle de 52 px, contour `--input`, rayon 4 px ; libellé au-dessus en 500 ; aide dessous ; erreur en rouge avec icône. Focus : contour encre 2 px. Une seule source : `components/ui/control.ts`.
Case à cocher et bouton radio : 22 px, choix en encre, ligne entière cliquable. Choix exclusif : lignes à filets dans un cadre, la ligne choisie prend le fond `--accent` (`choice-card.tsx`).

### Navigation
- **Restaurateur et technicien** : barre du bas et en-tête compact jusqu'à 1024 px (téléphone **et tablette**), rubriques dans l'en-tête au-delà. Rubrique courante : texte à l'encre et trait de 3 px (blanc sur l'émail).
- **Administration** : menu latéral émaillé à partir de 1024 px, groupé en Suivi, Comptes et Réglages, qui forme un L avec le fronton ; sur téléphone, `/admin` est le menu et chaque page a son retour dans le fronton.
- **Vues d'une même liste** : onglets au bas du fronton ; l'onglet ouvert prend la couleur de la page, comme une chemise de classeur (`tab-links.tsx`). **Filtres** : puces rectangulaires sous le fronton.
- Retour : lien fléché au-dessus du titre, dans le fronton.

### Statuts
| Voyant | Sens | Exemples |
|---|---|---|
| Anneau orange | En attente de quelqu'un d'autre | Recherche d'un technicien |
| Point bleu cerclé | En cours | Technicien trouvé, en route, sur place |
| Carré jaune cerné d'encre | **À vous** | Devis à décider, départ à indiquer |
| Disque vert coché | Terminé | Clôturée, acceptée |
| Losange rouge | Problème | Sans technicien, dossier refusé ; urgence (`Urgent`) |
| Cercle gris en pointillé | Inactif | Annulée, brouillon, hors ligne |

La forme change avec le sens, pour ne pas dépendre de la seule couleur, et le texte est toujours écrit. Le suivi d'une demande (`trace.tsx`) emploie les mêmes voyants.

**Le statut dit l'étape réelle, pas l'état technique.** Une réparation reportée affiche « Réparation planifiée » et son créneau, pas « Technicien sur place ». Une page qui change d'étape sans se recharger relit son fronton (`router.refresh()`).

### Où trouver quoi
| Besoin | Composant |
|---|---|
| Fronton, corps, colonne d'appui, retour | `ui/fronton.tsx` |
| Bloc d'une page ; `tone="highlight"` : l'action du moment, seul bloc cerné ; `tone="document"` : le bon | `ui/panel.tsx` |
| Lignes à filets | `ui/row-list.tsx` |
| Filtres à gauche, recherche repliée à droite | `ui/list-tools.tsx` |
| Bloc de formulaire (titre à gauche, champs à droite sur ordinateur) | `ui/form-section.tsx` |
| Confirmation en deux temps, à sa place dans la page | `ui/confirm.tsx` |
| Message dans la page | `ui/notice.tsx` |
| Liste vide | `ui/empty-state.tsx` |
| Documents d'une intervention (diagnostic, devis, compte rendu), visibles même s'ils ne sont pas encore fournis | `intervention/document-tile.tsx` |
| Lignes et totaux d'un devis, identiques des deux côtés | `intervention/quote-breakdown.tsx` |
| Pages d'entrée (connexion, inscription, mot de passe, contact) | `site/entry-page.tsx` |
| Résultat d'une démarche (adresse vérifiée, lien expiré) | `site/outcome.tsx` |
| Administration : page, menu, registre | `admin/admin-page.tsx`, `admin/admin-nav.tsx`, `admin/record-list.tsx` |

## 8. Mise en page

- **Un seul bord gauche** : toutes les pages connectées partagent le même conteneur (1120 px), marges 16 px puis 24 et 32 px. Un formulaire est étroit mais commence au même bord.
- **Téléphone** : fronton (contexte, état, action) puis contenu ; premier élément utile avant 400 px.
- **Tablette** : la composition du téléphone, avec plus d'air. Les colonnes n'arrivent qu'à 1024 px.
- **Ordinateur** : deux colonnes quand il y a un sujet et un appui (suivi et caractéristiques, calendrier et journée), tableau quand il y a des données à comparer.
- **Rythme** : 12 px dans un bloc, 32 px entre deux blocs, 16 px entre le titre et son contenu.

## 9. Contrôle avant de rendre une page
- [ ] Une seule touche jaune visible ; aucun statut ne ressemble à un bouton.
- [ ] Le premier écran à 360 px dit où je suis, quel est l'état, quoi faire.
- [ ] Pas de carte pour une simple ligne, pas de section sans contenu utile.
- [ ] Aucun `rounded-full` sauf voyant, avatar, radio, interrupteur, point de carte.
- [ ] Aucune couleur en dur ; contraste AA dans les trois teintes, en clair et en sombre.
- [ ] États vide, chargement, erreur et hors ligne dessinés.
- [ ] 360, 768 et 1280 px sans débordement.
- [ ] Le nom lu d'un bouton contient son texte visible (commande vocale) : complément en `sr-only`, pas d'`aria-label` par-dessus un texte.
- [ ] Le parcours va au bout : chaque action permise par l'API est atteignable depuis la page, pas seulement affichée dans un cas.
