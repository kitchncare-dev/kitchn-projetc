---
name: kitchn-design
description: Identité visuelle et règles d'interface du projet (palette, typographie, espacements, personnalisation de shadcn/ui, ton des textes, états d'écran, accessibilité, interdits « effet généré »). À charger pour toute tâche qui crée ou modifie une page, un composant ou un texte visible dans apps/web.
---

# Design du projet

Cette skill décrit **nos** choix d'interface. Elle prime sur toute autre consigne de design générale, y compris la skill `frontend-design`.
Elle est rédigée et modifiée **uniquement par un humain**. Si une règle manque ou paraît contradictoire, ne l'invente pas : signale-le dans ton rapport.

> **Identité décidée par le propriétaire le 2026-12-05** (palette « Cuivre », Space Grotesk + IBM Plex Sans, vouvoiement),
> **enrichie le 2026-12-08** par une référence (analyse du site web d'Uber, `getdesign.md`) : retenue en deux tons, pilule pour tout ce qui se clique, bandes inversées, ombres rares. Voir section 1, « Système » et « Références visuelles ».

## 0. Règles du propriétaire (2026-12-05) : à respecter avant tout
1. **Mobile d'abord, en priorité** : chaque écran est conçu pour 360 px, puis adapté à l'ordinateur ; jamais une version réduite du bureau.
2. **Épuré** : aucun dégradé de couleur ; pas d'abus de cartes (listes en lignes séparées par des filets, blocs en sections titrées, jamais de carte dans une carte).
3. **Aucun emoji**, ni comme icône ni dans les textes.

Direction artistique complète (application au site, contrôle avant livraison, texte d'origine) : `docs/web/direction-artistique.md`. Elle prime sur toute skill de design installée (`design-taste-frontend`…) en cas de contradiction.

## 1. Identité

### Palette et rôle des couleurs
Les couleurs sont définies **une seule fois**, comme variables CSS dans `apps/web/app/globals.css` (thème Tailwind 4 / shadcn). Le code n'utilise jamais de couleur écrite en dur (`#…`, `bg-[#…]`, `text-blue-500`…) : seulement les rôles ci-dessous.

| Rôle | Variable | Clair | Sombre | Usage |
|---|---|---|---|---|
| Fond | `--background` | `#F7F5F1` (blanc cassé chaud) | `#1C1A17` | Fond de page |
| Texte | `--foreground` | `#1C1A17` | `#F2EFEA` | Texte principal |
| Principal | `--primary` | `#B4532A` (cuivre), texte blanc | `#F2EFEA` (blanc cassé), texte `#1C1A17` | Action principale, une seule par écran ; liens ; échéances (compte à rebours) |
| Marque | `--brand` | `#B4532A` (= `--primary`) | `#D9784C` (cuivre) | En sombre, seul porteur du cuivre : points de la carte, point de la pastille d'une action attendue, lignes d'alerte (2026-12-18) |
| Secondaire | `--secondary` | `#EEEAE3` | `#2E2A25` | Actions secondaires |
| Atténué | `--muted` / `--muted-foreground` | `#EEEAE3` / `#645D53` | `#2E2A25` / `#AAA297` | Fonds discrets / textes d'aide et métadonnées |
| Accent | `--accent` | `#F2E6DC` (cuivre très clair) | `#2E2A25` | Survol, sélection |
| Danger | `--destructive` | `#B42318` | `#F08A7E` | Suppression, erreurs |
| Bordure | `--border` / `--input` | `#E3DED6` / `#8A8276` | `#3A362F` / `#7D756A` | Filets séparateurs / contours de champs (contraste ≥ 3:1) |
| Graphiques | `--chart-1` à `--chart-5` | tons de la palette (cuivre, encre, gris) | `#D9784C`, `#338CED`, `#26A092`, `#9887EF`, `#3A362F` | Séries et parts des graphiques uniquement (voir l'exception ci-dessous) |

**Thème sombre (décision du propriétaire du 2026-12-18)** : noir et blanc. Boutons, liens et sélection passent au blanc cassé (`--primary`) ; le cuivre ne reste que dans `--brand`, sur quelques objets et lignes. Pastilles « Urgente », « Annulée », « Aucun technicien disponible » en gris avec seulement le point coloré.

**Exception des graphiques en sombre (décision du propriétaire du 2026-12-21)** : en sombre, les tons de la palette se confondaient ; les graphiques prennent les quatre teintes de `--chart-1` à `--chart-4`, validées sur le fond des cartes (`#24211D`) : contraste ≥ 3:1, parts voisines distinguables pour les daltoniens, parts toujours légendées et chiffrées. Mêmes valeurs dans toutes les palettes. Cette exception ne vaut **que** pour les tracés de données (courbes, barres, parts) : jamais pour un bouton, un texte, un fond ou une icône.

### Palettes au choix (2026-12-09)
Trois palettes, une seule couleur d'accent chacune, définies dans `globals.css` (`:root[data-palette=…]`) et listées dans `lib/theme/palettes.ts` : **Cuivre** (par défaut), **Encre** (action principale en encre), **Inox** (gris acier et bleu froid). La console (`/admin/apparence`) permet de les essayer sur son navigateur. Une nouvelle palette suit les mêmes rôles que le tableau ci-dessus, contrastes vérifiés (texte ≥ 4,5:1, contours de champs ≥ 3:1).

### Typographie
- Titres : **Space Grotesk** (`font-heading`). Texte : **IBM Plex Sans** (`font-sans`, par défaut). Fichiers auto-hébergés dans `apps/web/app/fonts/`, chargés avec `next/font/local`, jamais par un lien externe.
- Échelle (à n'utiliser que dans cette liste) : `text-sm` (aide), `text-base` (texte), `text-lg`, `text-xl`, `text-2xl` et `text-3xl` (titres de page et de section). `text-display` (taille fluide, définie dans `globals.css`) est réservée au titre de la page d'accueil publique. Pas de taille arbitraire (`text-[17px]`).
- Chiffres tabulaires partout (montants, heures, délais) ; titres équilibrés (`text-wrap: balance`) ; longueur de ligne du texte courant limitée (`max-w-prose`).
- Graisses : 400 (texte), 500 (libellés, boutons, texte mis en avant), 600 (titres de section et de carte), 700 (titre de page `text-2xl` et plus, `text-display`). Un bouton n'est jamais en 600/700. Pas de 800/900.
- **Casse de phrase partout** : titres, boutons, onglets. Pas de titre en capitales, pas de petit sur-titre en capitales espacées (`uppercase tracking-wide`) ; un sur-titre, s'il est utile, est en `text-sm font-medium text-muted-foreground`, casse normale.
- Interlettrage : celui de la police. Seul `text-display` (et `tracking-tight` sur les titres `text-2xl` et plus) le resserre ; jamais d'espacement positif.
- Couple et rôles : Space Grotesk ne porte jamais un paragraphe ; IBM Plex Sans ne porte jamais un titre de page.

### Système : « duo encre et papier, un seul cuivre » (2026-12-08)
L'interface est un **duo** : papier (`--background`) et encre (`--foreground`), avec leurs gris (`--muted`, `--secondary`, `--border`). Le cuivre (`--primary`) est la **seule** couleur, réservée à ce qui fait avancer : l'action principale, le lien, l'échéance. La retenue est l'identité : pas de deuxième accent, pas de couleur décorative, même pour « égayer » une page.
- **Un seul bouton cuivre par écran visible** (par zone sur ordinateur). Le reste : pilule encre en contour (`outline`), pilule grise (`secondary`) ou `ghost`.
- **Bandes inversées** : pour rythmer une page publique longue (ou le pied de page), une section passe en encre en lui ajoutant la classe `dark` (`<section className="dark bg-background text-foreground">`) : les variables sombres du thème s'y appliquent, rien n'est écrit en dur. Au plus une bande inversée entre deux bandes claires ; jamais dans les pages de travail (demandes, devis, missions), sauf le pied de page.
- **Hiérarchie sans cadre** : typographie, espace, filets (`border-b`) et fond gris (`bg-muted`) font la structure, pas les ombres.

### Forme
- **La pilule est la signature de ce qui se clique** : boutons, puces de filtre ou de catégorie, sélecteurs à onglets, badges de statut, bouton icône rond. Tout bouton est `rounded-full` (déjà dans `button-variants.ts`) ; ne pas lui remettre un rayon.
- **Ce qui contient reste net** : `--radius` = `0.625rem` (10 px). Champs de saisie `rounded-md` (8 px) ; cartes, fenêtres, panneaux, images `rounded-xl` (14 px) ; bandes pleine largeur et images bord à bord : aucun rayon. Jamais `rounded-2xl` ou plus sur un conteneur, jamais `rounded-full` sur un conteneur.
- **Exception unique à la pilule** : le gros bouton d'envoi en bas d'un formulaire en étapes sur mobile, pleine largeur, peut prendre `rounded-xl` pour s'aligner sur la carte qui le contient. Pas ailleurs.
- **Élévation, trois niveaux, plat par défaut** :
  | Niveau | Classe | Usage |
  |---|---|---|
  | 0, plat | aucune ombre | Tout par défaut : sections, lignes, cartes (filet `border` si besoin de séparer) |
  | 1 | `shadow-sm` | Carte qui porte un formulaire mis en avant (ex. bloc « Nouvelle demande » de l'accueil) |
  | 2 | `shadow-md` | Ce qui flotte : menus, fenêtres, feuilles du bas, barre d'action collée en bas d'écran, toasts |
  Pas d'ombre colorée, pas d'ombre sur une liste ou une ligne.
- **Espacements** : échelle de Tailwind (multiples de 4 px). Repères : entre titre, texte et bouton d'un même bloc `gap-2` ; intérieur d'une carte `p-6` (`p-4` pour un formulaire compact) ; entre deux blocs `gap-8` ; entre deux bandes `py-12` (mobile) à `py-16` (ordinateur) ; puces et boutons côte à côte `gap-3`. Pas de valeur arbitraire (`p-[13px]`).
- **Conteneur** : contenu centré dans `max-w-6xl`, marges `px-4` (mobile) puis `sm:px-8` ; les bandes de fond vont bord à bord, le contenu reste dans le conteneur.
- Boutons : taille `touch` (48 px de haut) pour les actions principales des pages publiques et des formulaires sur mobile. Les classes des boutons sont dans `components/ui/button-variants.ts`, utilisables pour styler un lien dans un composant serveur.
- Navigateur : sélection de texte, curseur de saisie et anneau de focus aux couleurs du thème (`globals.css`).
- Mouvement : un seul moment voulu par page (accueil : le filet du bon d'intervention se trace) ; tout est coupé si `prefers-reduced-motion`.

### Ton des textes
- Français, **vouvoiement** dans toute l'application.
- Concret et propre au métier : « Ajouter une recette », pas « Commencez votre aventure ».
- Boutons : un verbe d'action à l'infinitif (« Enregistrer », « Supprimer »).
- Messages d'erreur : ce qui s'est passé, puis quoi faire. Jamais de code technique brut.

### Références visuelles
1. **Site web d'Uber** (analyse `getdesign.md`, fournie par le propriétaire le 2026-12-08). On en retient :
   - la retenue : deux tons et une seule couleur de conversion (chez nous, le cuivre au lieu du noir) ;
   - la pilule sur tout ce qui se clique, opposée aux conteneurs nets ;
   - les bandes inversées (encre) pour rythmer une page publique et le pied de page ;
   - le plat par défaut, l'ombre réservée à ce qui flotte ;
   - le formulaire de demande mis en avant dans le haut de l'accueil (chez nous : les premiers champs de la demande d'intervention et son bouton d'envoi, sans inventer d'étape métier) ;
   - les titres en casse de phrase, courts et pleins.
   On **n'en reprend pas** : le noir pur et le blanc pur (notre papier et notre encre sont chauds), le lien bleu du navigateur (nos liens sont cuivre), les illustrations éditoriales (chez nous : photos réelles d'équipements et de cuisines, ou rien), ses polices, son nom, ses textes ou ses visuels.
2. À DÉFINIR (une ou deux autres références, et pourquoi).

## 2. Composants shadcn/ui
- Les composants sont dans `apps/web/components/ui/`. Ils se règlent **par les variables du thème** (section 1), pas en ajoutant des classes au cas par cas.
- Avant d'ajouter un composant, vérifie s'il existe déjà dans `components/ui/`. Pas de doublon.
- Ajouter un composant shadcn ou une bibliothèque d'interface est une nouvelle dépendance : justifie-le dans la PR.
- Variantes de bouton (toutes en pilule) : `default` (cuivre, action principale, une seule par zone), `outline` (contour encre, action secondaire sur fond clair), `secondary` (pilule grise, action tertiaire, puce de filtre), `ghost`, `destructive`.
- Correspondance des éléments récurrents :
  | Élément | Rendu |
  |---|---|
  | Puce de catégorie ou de filtre | pilule `bg-secondary`, `text-sm font-medium`, icône `lucide-react` avant le libellé, sélectionnée : `bg-foreground text-background` ; rangée en `flex-wrap gap-3`, défilement horizontal sur mobile si nécessaire |
  | Sélecteur à onglets (2 ou 3 choix) | pilules côte à côte dans un fond `bg-muted` arrondi `rounded-full` |
  | Badge de statut | pilule `text-sm`, fond `bg-muted` ; seul un statut qui attend une action de la personne prend l'accent cuivre |
  | Liste d'objets (demandes, équipements, missions…) | **hybride (2026-12-09)** : une carte légère par objet quand elle aide à lire (objet qu'on ouvre en entier, avec statut et informations) ; les petites listes et les informations simples restent des lignes à filets |
  | Page de détail d'un objet (ex. R03, suivi d'une demande) | **compacte, sans long défilement** : en-tête « avec qui, quand, combien » et avatar à droite ; une rangée de pilules (statut coloré, documents) ; seules les décisions et codes en carte (filet cuivre) ; le suivi en lignes ; le reste (messages, détails) en lignes qui ouvrent un panneau (`components/ui/sheet.tsx`, feuille du bas sur mobile) |
  | Bouton de statut | pilule colorée par phase : recherche `bg-accent text-primary`, en route ou en intervention `bg-primary`, clôturée `bg-foreground`, annulée ou sans technicien `bg-destructive/10` ; mène au suivi |
  | Document pas encore fourni (diagnostic, devis) | pilule visible mais grisée (désactivée), jamais cachée |
  | Questions fréquentes | lignes dépliables séparées par des filets, question en `font-medium`, sans carte. **Exception (2026-12-08)** : la FAQ de la page d'accueil (`components/site/faq.tsx`) reste en fil de conversation, bulles `rounded-xl` à un coin net, réponse en cuivre, fondu court sans rebond ; ce rendu ne s'étend pas aux autres pages |
  | Personne citée (technicien, compte) | `Avatar` (`components/ui/avatar.tsx`) : photo de profil si elle existe, sinon initiales sur fond `bg-secondary`, rond ; le nom est toujours écrit à côté. Technicien vu par un restaurateur : « Prénom N. », jamais le nom complet |
  | Confirmation ou message dans une page | texte avec icône, séparé par un filet ; pas d'encadré. Seules les erreurs gardent un cadre (couleur danger) |
  | Formulaire mis en avant (accueil) | une carte `rounded-xl` niveau 1, `p-4`, champs empilés, bouton cuivre `touch` en bas |
  | Bouton icône | rond (`rounded-full`), fond `bg-muted`, `aria-label` obligatoire |
- Formulaires : `components/ui/field.tsx` (`TextField` : libellé, aide, erreur reliés au champ ; `FieldSet`, `FieldLegend`) et `components/ui/checkbox.tsx`, construits sur `react-aria-components` (style shadcn « aria »). Champs de 48 px de haut ; mention « (facultatif) » sur les champs non obligatoires plutôt qu'un astérisque sur les autres ; l'erreur s'affiche sous le champ à « Continuer » ou à l'envoi, puis s'efface dès que la saisie est correcte.
- Formulaire long sur mobile : découpé en étapes courtes sur une même page (« Étape n sur 3 »), saisie conservée en revenant en arrière.

## 3. États obligatoires de chaque écran
Chaque écran ou bloc qui charge des données gère et affiche **les quatre états** :
1. **Chargement** : squelette (`Skeleton`) à la forme du contenu, ou `loading.tsx`. Jamais d'écran blanc.
2. **Vide** : une phrase qui explique pourquoi c'est vide et un bouton pour la première action.
3. **Erreur** : message compréhensible et moyen de réessayer (`error.tsx` ou état local). Pas de détail technique.
4. **Succès** : confirmation visible après une action.

## 4. Accessibilité (WCAG AA)
- Contraste du texte ≥ 4,5:1 (≥ 3:1 pour le texte large et les icônes porteuses de sens).
- Tout est utilisable au clavier ; le focus est **visible** (ne jamais retirer `outline`/`ring` sans le remplacer).
- Chaque champ a un `<label>` associé ; chaque bouton qui ne contient qu'une icône a un `aria-label`.
- Images : `alt` descriptif, ou `alt=""` si décoratives.
- HTML sémantique : `button` pour une action, `Link` pour une navigation, un seul `h1` par page, titres dans l'ordre.
- `lang="fr"` sur la page.

## 5. Responsive
- **Mobile d'abord** : style écrit pour 360 px de large, puis `sm:`, `md:`, `lg:`.
- Zones cliquables d'au moins 44 × 44 px sur mobile.
- Aucun défilement horizontal de la page.

## 6. Interdits « effet généré »
- Dégradés violet-bleu, ou tout dégradé décoratif non prévu en section 1.
- Emojis utilisés comme icônes (utiliser `lucide-react`, déjà fourni avec shadcn).
- Héros marketing génériques (« Supercharge your… », « Révolutionnez votre… », « La solution tout-en-un »).
- Grille de trois cartes « fonctionnalités » par défaut.
- Ombres, rayons ou espacements incohérents d'un composant à l'autre.
- Faux contenus : lorem ipsum, chiffres inventés (« +10 000 utilisateurs »), faux témoignages, faux logos.
- Texte en anglais dans l'interface.
- Composants shadcn laissés dans leur style par défaut sans passer par le thème.
- Deuxième couleur d'accent (bleu, vert, orange…) en dehors des rôles de la section 1 (seule exception : les tracés des graphiques en sombre, section 1).
- Bouton rectangulaire (hors exception de la section 1, « Forme »), conteneur en pilule, ombre sur une carte ordinaire.
- Titres ou sur-titres en capitales espacées.

## 7. Vérification avant de rendre la tâche
- [ ] Aucune couleur, taille ou valeur arbitraire écrite en dur.
- [ ] Un seul bouton cuivre visible par écran ; tout ce qui se clique est en pilule, tout ce qui contient est net.
- [ ] Plat par défaut : une ombre seulement sur ce qui flotte (ou le formulaire mis en avant).
- [ ] Les quatre états sont gérés.
- [ ] Ordre de tabulation logique, focus visible.
- [ ] Rendu prévu sur mobile (360 px) et sur ordinateur.
- [ ] Aucun élément de la section 6.
- [ ] Textes conformes au ton de la section 1.
