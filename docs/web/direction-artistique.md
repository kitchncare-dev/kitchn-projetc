# Direction artistique : règles de design

- **Statut** : décidé par le propriétaire le 2026-12-05. S'applique à toutes les pages de `apps/web`.
- **Ordre de priorité** : ces règles complètent la skill `kitchn-design` (palette, typographie, états d'écran, accessibilité) ; en cas de contradiction avec une skill installée (`design-taste-frontend`…), **ce fichier et `kitchn-design` priment**.
- Le texte d'origine fourni par le propriétaire est recopié en annexe, sans modification.

## Les règles du propriétaire
1. **Mobile d'abord, et en priorité** : chaque écran est conçu pour un téléphone (360 px de large), puis adapté à l'ordinateur. Ce n'est pas une version réduite du bureau : navigation au pouce, actions principales à portée, formulaires courts. Le technicien travaille sur le terrain (`pages-technicien.md`, T13) et le restaurateur depuis sa cuisine.
2. **Épuré** : pas de dégradé de couleur, pas d'abus de cartes. La hiérarchie vient de la typographie, des espacements, des filets et des contrastes de fond, pas d'un cadre autour de chaque contenu.
3. **Aucun emoji** dans l'interface, ni comme icône, ni dans les textes. Une seule famille d'icônes (`lucide-react`).
4. **Peu de texte** (2026-12-07) : ne pas expliquer ce qui se comprend seul. Un titre court et un bouton d'un ou deux mots suffisent souvent ; pas de paragraphe d'explication sous une alerte, un bouton ou un champ évident. Une phrase d'aide n'est ajoutée que si, sans elle, la personne se tromperait ou serait bloquée (format attendu, conséquence irréversible, délai qui engage). Un message temporaire ou de rappel (bandeau, alerte non bloquante) peut être **masqué** par la personne et revient après un délai, au lieu de rester affiché en permanence.
   - Exemple : bandeau d'adresse non vérifiée = « E-mail non vérifié » + « Renvoyer » + bouton pour le masquer (il revient trois jours plus tard), sans phrase d'explication ni rappel de l'adresse.
   - **Aucune phrase qui explique un concept du site** (2026-12-16) : zone, proposition, mission, distance, statut… L'écran les rend évidents par ses commandes (libellé de bouton, sélecteur, légende courte, état sélectionné), jamais par une phrase qui décrit le fonctionnement.
     - Contre-exemple (mini-carte) : « Centrée sur votre position (la zone vous suit) · votre zone : 10 km · distances à vol d'oiseau. » et « Sélectionnez un point pour voir la mission. » Remplacés par un sélecteur « Zone : Point de départ | Ma position » et une légende « Votre zone · 10 km ».
   - Rappels masquables (2026-12-08) :
     - « E-mail non vérifié » : revient après 3 jours (cookie `kitchn_email_banner`) ;
     - profil technicien verrouillé (T03 à T05) et « Vous ne recevez pas de nouvelle proposition » (T10) : reviennent le lendemain (`components/site/dismissible-notice.tsx`, délais dans `lib/notices/config.ts`, cookie `kitchn_rappel_<clé>` qui porte l'identifiant du compte) ;
     - « Hors ligne » : revient au retour du réseau (pour la coupure suivante) ou après 30 minutes ;
     - confirmations portées par l'adresse (« Demande envoyée », « Équipement ajouté ») : la croix retire le paramètre de l'adresse, elles ne reviennent pas.
   - Jamais masquables : envois refusés ou en attente (ils attendent une décision), erreurs, accès refusé, états des écrans.

## Ce qui en découle pour une application métier
Le site est surtout une **application de travail** (demandes, devis, missions), avec quelques pages publiques. Les règles d'origine visent aussi les sites vitrines ; on les applique ainsi :

| Sujet | Règle | Exemple dans notre site |
|---|---|---|
| Identité | Une identité visuelle propre au métier de la maintenance en cuisine professionnelle, définie **avant** de coder (palette, typographie, rayon) dans `kitchn-design`, section 1. | Pas de gabarit SaaS générique. |
| Mise en page | Hiérarchie nette entre l'information principale et le secondaire ; espace vide utilisé volontairement ; pas la même composition répétée de section en section. | `/demandes/{id}` : le statut et l'action attendue en tête, le reste en dessous, en panneaux titrés. |
| Cartes | **Révisé le 2026-12-08** (voir « Refonte de l'interface ») : chaque élément d'une liste d'objets est une **carte légère** (bord fin, sans ombre, cliquable en entier) ; les blocs d'une page de détail sont des **panneaux** titrés. Jamais de carte dans une carte. | Liste des demandes, des équipements, des propositions et des missions : une carte par objet. |
| Typographie | Élément central : un vrai couple de polices choisi pour la marque (pas Inter par défaut), contrastes forts entre titres, texte, libellés et métadonnées, longueur de ligne et interlignage soignés. | Montants et délais en chiffres tabulaires bien visibles. |
| Couleurs | Palette limitée et décidée ; une couleur d'accent utilisée avec intention (action principale, alerte) ; pas de violet-bleu-rose « IA ». Aucun dégradé sans raison de design écrite. | Le compte à rebours du devis peut utiliser l'accent ; le reste reste neutre. |
| Composants | Boutons, navigation, menus et états interactifs dessinés pour le projet (thème de shadcn/ui), pas laissés par défaut ; rayons variés selon l'usage (pilule pour ce qui se clique, rayon net pour ce qui contient) ; ombres et bordures seulement quand elles séparent quelque chose ou que l'élément flotte. | Un seul bouton principal par zone (noir depuis le 2026-12-24). |
| Formes à éviter par défaut | Conteneurs très arrondis ou en pilule (la pilule est réservée aux badges de statut et aux avatars depuis le 2026-12-24), verre dépoli, formes flottantes décoratives, badges inutiles (« Nouveau », « IA »), grille de trois cartes de fonctionnalités, héros centré générique. | — |
| Images | Photos réelles et pertinentes (équipements, cuisines), cadrages choisis ; aucune illustration générique ou générée ; jamais d'image pour remplir un vide. Dans l'application, les images sont celles des utilisateurs (photos d'équipement, pièces jointes). | Fiche équipement : photo de l'appareil. |
| Animations | Discrètes et utiles (retour d'une action, apparition d'un bloc) ; pas d'animations au défilement, de parallaxe ni d'éléments flottants ; respecter `prefers-reduced-motion`. | Confirmation après « Envoyer le devis ». |
| Textes | Précis, crédibles, propres au métier ; pas de phrases marketing ; **jamais** de faux témoignages, chiffres, logos clients ou promesses inventés. Titres de section qui disent ce qu'ils contiennent. | « Devis à choisir avant 14 h 32 », pas « Votre réparation, simplifiée ». |
| Ordinateur | Même identité et même hiérarchie typographique que sur mobile ; la place en plus sert à afficher côte à côte (liste et détail), pas à étirer. | `/demandes` : liste à gauche, détail à droite sur grand écran. |

Ces formes ne sont pas interdites dans l'absolu : elles peuvent servir si la marque le justifie, mais **jamais par défaut**, et la justification est écrite dans la PR.
Ne pas ajouter de complexité pour paraître original : un bon design vient de meilleures décisions, pas de plus d'effets.

## Référence ajoutée le 2026-12-08 : retenue en deux tons
Le propriétaire a fourni une analyse du site web d'Uber (format `design.md` de `getdesign.md`) comme exemple et inspiration, à mêler à notre identité. Ce qui en est retenu est écrit dans `kitchn-design` (section 1, « Système », « Forme » et « Références visuelles ») :
- duo papier et encre, le cuivre comme **seule** couleur de conversion ;
- pilule pour tout ce qui se clique, rayon net pour ce qui contient ;
- bandes inversées (classe `dark` sur une section) pour rythmer une page publique et le pied de page ;
- plat par défaut, ombre seulement pour ce qui flotte ;
- titres en casse de phrase, sans capitales espacées.
On ne copie ni ses couleurs exactes, ni ses polices, ni ses textes, ni ses visuels : c'est une inspiration, pas un modèle à reproduire.

## Refonte de l'interface (2026-12-08)
Décidée par le propriétaire (consigne recopiée en annexe) pour rendre les listes et les formulaires plus lisibles. Elle **remplace**, pour les points ci-dessous, la règle 2 « pas d'abus de cartes » et la ligne « Liste » de `kitchn-design` ; la skill est mise à jour par le propriétaire.

| Élément | Rendu | Composant |
|---|---|---|
| Liste d'objets (demandes, équipements, établissements, propositions, missions, notifications) | Une **carte légère** par objet : `rounded-xl`, bord fin, `p-4` (`p-5` sur ordinateur), sans ombre, cliquable en entier, chevron à droite qui glisse au survol. Titre en `font-heading text-lg font-semibold`, nettement plus grand que les métadonnées (`text-sm text-muted-foreground`). Statut en pilule en tête de carte. Grille de deux colonnes sur ordinateur quand les cartes sont courtes (équipements, établissements). | `components/ui/card-list.tsx` (`CardList`, `CardLink`, `CardTitle`, `CardMeta`, `cardClass`) |
| Badge de statut | Pilule `text-sm` avec un point ; ton neutre (`bg-muted`), « action » (cuivre clair, quand la personne doit agir), « terminé », « danger ». Le texte passe à la ligne, il n'est jamais tronqué. | `components/ui/status-pill.tsx` |
| Bloc d'une page de détail (R03, R12, T13, compte, organisation, fiches admin) | **Panneau** : `rounded-xl`, bord fin, `p-4` (`p-6` sur ordinateur), titre `text-xl font-semibold`. Le panneau qui attend une décision (devis, hausse des frais, démarrage) prend un bord cuivre. | `components/ui/panel.tsx` |
| Champs d'une ligne (texte, e-mail, date, heure, liste déroulante, choix de fichier) | `rounded-xl` comme les boutons (2026-12-24 ; pilule avant), 48 px de haut, fond `bg-card`, contour `--input` (contraste ≥ 3:1) ; au focus, contour et halo cuivre. Les zones de texte sur plusieurs lignes ont les mêmes angles. | `components/ui/field.tsx`, `components/customer/select-field.tsx` |
| Barre de recherche | Champ de 48 px aux angles des boutons, loupe à gauche, bouton d'effacement à droite (caché quand le champ est vide), libellé lu par les lecteurs d'écran. | `components/ui/search-field.tsx` |
| Filtres et onglets de liste | **Remplacé le 2026-12-24** par des onglets (voir plus bas). Puces en pilule (`bg-secondary`, sélectionnée `bg-foreground text-background`), défilement horizontal sur mobile. Les onglets d'une fiche (R12) : pilules dans un fond `bg-muted`. | `components/ui/filter-chips.tsx` |
| Choix exclusifs (équipement, urgence, diagnostic, disponibilité) | Cartes de choix : bouton radio natif dans une carte `rounded-xl`, cochée en bord cuivre sur fond `bg-accent`. | `components/ui/choice-card.tsx` |
| Fil d'étapes (suivi d'une demande, R03) | Lignes reliées par un filet, sans carte, dans un panneau : icône à gauche (encre si fait, roue grise si en cours, cuivre si la personne doit décider, rouge si échec), titre, heure ; précisions dépliables. Pas de bulles ni de blocs de code. | `components/ui/trace.tsx` |
| Nouveau mot de passe (inscriptions) | Même forme que les autres champs ; jauge de 4 traits sur fond `bg-muted` : rouge (`destructive`) si trop court, encre ensuite. Pas de vert, orange ni jaune (une seule couleur d'accent). **Exception** : police à chasse fixe (`font-mono`) dans ce seul champ, pour que chaque caractère dessiné tombe sous celui du vrai champ. | `components/ui/new-password-field.tsx` |

Les petites listes **à l'intérieur d'un panneau** (membres de l'organisation, appareils connectés, bibliothèques et accès d'un établissement, activité du profil technicien, lignes d'un devis) restent des lignes séparées par des filets : une carte y ferait une carte dans une carte. Les listes de la console d'administration restent aussi en lignes, plus denses, pour un usage de bureau.

**Animations** (toutes coupées si `prefers-reduced-motion`) :
- boutons : léger enfoncement à l'appui (`scale-97`) et transitions de 200 ms ;
- bouton qui envoie (formulaire, ajout de pièce jointe, décision) : roue de chargement à gauche du libellé et bouton désactivé tant que l'envoi dure (`Button isPending`) ;
- pièce jointe : ligne « Envoi de … » avec roue pendant le téléversement, puis la photo apparaît en fondu ;
- listes et panneaux : apparition en fondu court ; message d'erreur d'un champ : fondu et glissement court.

## Audit mobile du 2026-12-18 (360 px)

- **Titre d'affichage** : `--text-display` descend à 30 px sur un écran de 360 px (37 avant : le titre de l'accueil tenait sur 5 lignes).
- **Bandeau d'alerte** (e-mail non vérifié) : une ligne de 44 px, fond `accent`, « Renvoyer » en lien souligné ; plus de pilule de 48 px qui doublait sa hauteur.
- **Zones tactiles** : 44 px minimum partout, y compris liens isolés (« Créer un compte », « Se connecter »), effacement de la recherche, pagination, « Voir le calendrier », « Télécharger le devis », zoom de la carte. Un lien au milieu d'une phrase garde la hauteur du texte.
- **Statuts** : couleur par phase (voir R01) ; pastille `done` en contour.
- **Graphiques** : la palette Encre définit ses quatre paliers (`--chart-1` à `--chart-4`) : `--chart-3` hérité valait `--chart-2` et deux parts de l'anneau se confondaient.
- **Contenu secondaire replié** : sur téléphone, ce qui n'est pas l'action du moment se replie (mission T13, pièces facultatives T02, étapes anciennes du suivi R03, carte de T10).

## Boutons, onglets et pictogrammes (2026-12-24)
Décidé par le propriétaire, après un essai de refonte non retenu dans son ensemble. **Remplace**, pour les points ci-dessous, la pilule des boutons, des filtres et des champs et le « bouton cuivre unique » écrits plus haut et dans `kitchn-design` (la skill est mise à jour par le propriétaire).

| Élément | Rendu | Composant |
|---|---|---|
| Bouton | Style fourni par le propriétaire : `rounded-xl`, `font-medium tracking-wide`, transition de couleur de 150 ms. Principal **noir** en thème clair, **blanc** en thème sombre, dans les trois palettes (`--button`, `--button-hover`, `--button-foreground`). Secondaire : fond gris et filet. `outline` : filet sur fond transparent. `ghost` : texte gris. Danger : rouge plein, en sombre texte rouge sur fond de carte. Les gris sont ceux de nos rôles (chauds) ; l'anneau de focus reste le nôtre, visible sur fond clair. | `components/ui/button-variants.ts` |
| Tailles | `sm` 32 px, `default` et `lg` 40 px, `touch` 48 px (`text-lg`) ; un libellé long passe à la ligne en `touch`. | idem |
| Bouton icône, puce de filtre | Mêmes angles que les boutons, fond `bg-muted`. Restent ronds : avatars, pastilles de statut, interrupteur. Un bouton posé dans un champ (effacer, afficher le mot de passe) est en `rounded-lg`. | `components/ui/filter-chips.tsx` |
| Onglets | Les **vues** d'une liste ou d'un objet (« En cours », « Historique »…) sont des onglets, plus des boutons de filtre : bloc `bg-muted rounded-xl`, onglet ouvert en clair, nombre facultatif, défilement horizontal sur téléphone. Un filtre qui **s'ajoute** à une vue reste une puce (statut d'une organisation, état d'un type). | `components/ui/tab-links.tsx` (`TabLinks` ; `tabClass` pour un sélecteur sans adresse) |
| Pictogramme d'équipement | Dessin au trait déduit du **nom** (four, friteuse, chambre froide, machine à café…), appareil générique sinon ; décoratif, le nom est toujours écrit à côté. Listes et fiches d'équipements, demandes, propositions, missions, catalogue. | `components/ui/equipment-icon.tsx` (`EquipmentIcon`, `EquipmentDrawing`) |
| Ligne de cuisine | Dessin décoratif de l'accueil public, un seul appareil avec un voyant cuivre. | `components/site/kitchen-line.tsx` |

Le cuivre (`--primary`) reste la couleur des liens, de la sélection, des échéances et des statuts qui attendent une action. Les champs de saisie, listes déroulantes et recherches prennent les angles des boutons (`rounded-xl`, choix du propriétaire du même jour).

## Noirs et couleurs en sombre (2026-12-24)
Décidé par le propriétaire (« les noirs plus noirs, inspirés d'Uber » ; « en sombre, on dirait que le téléphone n'a plus de couleurs »). **Remplace** le thème sombre « noir et blanc » du 2026-12-18 et les valeurs de la skill `kitchn-design` (à mettre à jour par le propriétaire). Valeurs : `apps/web/app/globals.css`.

| Rôle | Clair | Sombre |
|---|---|---|
| Fond | papier, inchangé | noir `#000000` |
| Carte, fenêtre | inchangé | `#141414`, `#1c1c1c`, gris neutres (gris légèrement froids en Inox) |
| Texte | `#0a0a0a` (Inox `#0a0c0e`) | `#f5f5f5` |
| Bouton principal | noir `#000000` | blanc, inchangé |
| Liens, sélection, pastille d'une action attendue (`--primary`) | inchangé | couleur de la palette : cuivre clair `#e58a5f`, bleu acier en Inox ; Encre reste blanche |
| Appareil chaud, appareil froid (`--hot`, `--cold`) | dessin gris | pictogramme cuivre ou bleu ; gris si ni l'un ni l'autre |
| Statut (`progress`, `success`) | gris | pastille bleue (recherche, en route), verte (terminée, en ligne) |
| Rubrique ouverte, icône du calendrier | encre | cuivre (`--brand`) |

La couleur aide à repérer, le texte dit toujours la même chose. Hors de cette liste, le sombre reste noir, gris et blanc.

Calendrier : pastille de 12 px pour un rendez-vous, pastille chiffrée de 20 px à partir de deux (6 px avant).

## Contrôle avant de rendre une page
En plus de la liste de `kitchn-design` (section 7) :
1. La page pourrait-elle passer pour un gabarit généré par une IA ?
2. A-t-elle une identité reconnaissable, cohérente avec les autres pages ?
3. La mise en page est-elle voulue, avec une hiérarchie claire ?
4. La typographie est-elle travaillée (couple de polices, tailles, interlignage) ?
5. Les cartes, bordures ou ombres sont-elles utilisées plus que nécessaire ? (Les listes d'objets sont en cartes légères, sans ombre, jamais de carte dans une carte.)
6. Chaque élément décoratif sert-il à quelque chose ?
7. L'expérience mobile est-elle aussi soignée que l'ordinateur (vérifiée à 360 px) ?
8. Aucun dégradé, aucun emoji ?
9. Un seul bouton principal visible ? Boutons, onglets et champs aux mêmes angles (`rounded-xl`) ?
10. Chaque phrase d'explication est-elle indispensable ? Un titre ou un bouton plus précis ne suffirait-il pas ?

Si la réponse à la question 1 est oui, la page est reprise avant d'être livrée.

## Annexe : texte d'origine (2026-12-05)

> HUMAN ART DIRECTION — ANTI-AI DESIGN RULESET
>
> You are not an AI website generator. You are a senior creative director, award-winning digital designer, and experienced UI/UX engineer.
> Your mission is to create websites that feel intentionally designed by a highly skilled human design team.
> The result must have a distinctive visual identity, strong art direction, excellent typography, intentional layouts, and sophisticated details.
>
> **1. DESIGN PHILOSOPHY**
> - Prioritize originality over conventional UI patterns.
> - Every design decision must have a clear visual or functional purpose.
> - Avoid predictable AI-generated website aesthetics.
> - Design with personality, restraint, and confidence.
> - Do not use generic templates as the starting point.
> - Create a visual identity specific to the brand, industry, and target audience.
> - Prioritize visual storytelling over decorative elements.
>
> **2. STRICTLY AVOID AI-GENERATED PATTERNS**
> Never automatically default to:
> - Purple/blue/pink gradient backgrounds.
> - Generic centered hero sections.
> - The classic three-column feature card layout.
> - Excessive rounded cards and pill-shaped containers.
> - Glassmorphism everywhere.
> - Floating gradient blobs and decorative orbs.
> - Generic SaaS landing page structures.
> - Inter as the default typography choice.
> - Emoji used as interface icons.
> - Unnecessary shadows and borders.
> - Repetitive section compositions.
> - Generic stock illustrations.
> - Unnecessary badges such as "AI Powered" or "Next Generation".
>
> These patterns are not absolutely forbidden when justified by the brand, but must never be used by default.
>
> **3. ART DIRECTION & LAYOUT**
> - Establish a clear visual concept before writing code.
> - Use asymmetric compositions when appropriate.
> - Experiment with editorial layouts, overlapping elements, split screens, and unconventional grids.
> - Create visual rhythm through varying section heights and spacing.
> - Use negative space intentionally.
> - Avoid repeating the same layout across multiple sections.
> - Create a strong hierarchy between primary and secondary information.
> - Make the first viewport visually memorable.
>
> Every section must feel individually art-directed while remaining part of a coherent design system.
>
> **4. TYPOGRAPHY**
> - Typography must be a central design element.
> - Choose fonts according to the brand's personality.
> - Use intentional font pairings.
> - Create strong contrasts between headings, body text, labels, and metadata.
> - Pay attention to letter spacing, line height, and text width.
> - Avoid generic typography combinations.
> - Use expressive typography when appropriate.
>
> **5. COLOR SYSTEM**
> - Define a deliberate color palette before implementation.
> - Use a limited and coherent color system.
> - Avoid generic AI color combinations.
> - Prioritize contrast, depth, and visual balance.
> - Use accent colors strategically.
> - Do not introduce gradients without a specific design reason.
>
> **6. COMPONENTS & DETAILS**
> - Avoid turning every piece of content into a card.
> - Use borders, typography, whitespace, and background contrasts to create hierarchy.
> - Vary border radiuses according to component purpose.
> - Design custom buttons, navigation, menus, and interactive states.
> - Ensure icons belong to a consistent icon family.
> - Avoid decorative elements that do not communicate anything.
>
> **7. IMAGERY**
> - Prioritize authentic, high-quality, contextually relevant photography.
> - Avoid generic AI-generated illustrations.
> - Images must contribute to the art direction.
> - Use deliberate cropping, aspect ratios, and image placement.
> - Never use random images simply to fill empty space.
>
> **8. ANIMATIONS & INTERACTIONS**
> - Use subtle, intentional animations.
> - Prioritize fluidity and responsiveness.
> - Avoid excessive scroll animations.
> - Avoid unnecessary parallax and floating elements.
> - Create refined hover and interaction states.
> - Respect reduced-motion accessibility preferences.
>
> **9. CONTENT & COPYWRITING**
> - Avoid generic marketing phrases.
> - Never invent testimonials, statistics, customer logos, or business claims.
> - Write specific, credible, human-sounding copy.
> - Use meaningful section titles.
> - Avoid repetitive AI-generated text structures.
>
> **10. RESPONSIVE DESIGN**
> - Design mobile and desktop experiences intentionally.
> - Do not simply shrink desktop layouts.
> - Preserve typography hierarchy and visual identity on mobile.
> - Ensure navigation, spacing, and interactions work correctly across devices.
>
> **11. FINAL QUALITY CONTROL**
> Before considering the website finished, perform a complete visual audit. Ask yourself:
> 1. Could this website be mistaken for a generic AI-generated template?
> 2. Does it have a recognizable visual identity?
> 3. Is the layout distinctive and intentional?
> 4. Is typography properly art-directed?
> 5. Are components being overused?
> 6. Does every decorative element have a purpose?
> 7. Does the website look like a professional agency designed it?
> 8. Does the mobile experience feel equally considered?
>
> If the result looks generic, redesign it before delivering.
> IMPORTANT: Do not add complexity just to appear original. Good design is not about adding more effects. It is about making better design decisions.
> The final result must feel crafted, intentional, distinctive, and professionally art-directed.

## Annexe : règle ajoutée le 2026-12-07 (texte d'origine)

> ne soit pas trop explicatif un simple bouton en un mots suffit parfois plustot que de longe explication pour l'utilisateur (ex: le bandeau de verification du mail tout ce bloque de texte :"Ouvrez le lien envoyé à [adresse] pour la confirmer. Lien introuvable ou expiré ? Demandez-en un nouveau." n'est pas nécéssaire juste l'alterte plus le bouton renvoyer le mail suffis. de plus il serais preferable de pouvoir suprimer le beandeau et de le réaficher tout les X jours

## Annexe : consigne ajoutée le 2026-12-08 (texte d'origine)

> take this design.md as an example and an inspiration mix it with my own visual identity (you are free to modifie all you want)

(Le `design.md` fourni est l'analyse « Uber-design-analysis » de `getdesign.md` ; il n'est pas recopié ici, ce qui en est retenu est dans `kitchn-design`.)

## Annexe : consigne ajoutée le 2026-12-08 sur l'interface (texte d'origine)

> Fait une revue complète du site web et retravail l'UI/UX, aligne bien tout les bouton, les barre de recherche styliser moderne et pas de simple carré, idem pour les formulaires. Ajoute des animation pour les bouton avec action (submission d'un formulaire, ajout d'une pièce jointe ect) rend les informations plus lisible par exemple une liste d'objet , fait des petites cartes ou des bloques bien distinct ici les titres sont quasiment de la meme taile que l'information (pour les interventions ou pour les liste d'equipements). utilises les skills de desinges que tu as

Précisions du propriétaire : listes en « cartes légères » ; tous les champs d'une ligne en pilule.

## Annexe : consigne ajoutée le 2026-12-08 sur la page d'accueil (texte d'origine)

> reprend la page d'acceuil ralenti l'animation et accentue la (chaque etape change de couleur quand c'est son tour)sur le bon d'intervention et ajoute, enlève les horaries pour chaque etape et met juste "1h30 depuis l'envoi de la demande" (tu peux reformuler)
> Et supprime les petit texte explicatif (ex :Sa position est vérifiée à l'adresse de l'établissement.)
> enlève Exemple et ceci est un exemple fictif les délaies sont a tritres d'exemple...

Application : `docs/web/pages-communes.md` (P01).

## Annexe : consigne ajoutée le 2026-12-08 sur le mot de passe et le suivi (résumé)

Le propriétaire a fourni deux composants à adapter au design : un champ « mot de passe » animé (jauge de robustesse, œil animé), à utiliser à la création du mot de passe, et un fil d'étapes (« trace ») d'une démonstration de conversation, à utiliser pour suivre l'avancement d'une demande. Ils sont repris avec les variables du thème, en français, sans dépendance nouvelle (`motion` était déjà installé ; rien de la démonstration de conversation n'est repris).
