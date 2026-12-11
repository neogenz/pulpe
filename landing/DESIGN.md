---
name: Pulpe Landing
description: Une vitrine éditoriale premium qui transforme la planification budgétaire en preuve tangible.
colors:
  primary: "#006E25"
  primary-hover: "#2B883B"
  background: "#F7F6F3"
  surface: "#FFFEFA"
  surface-alt: "#EAF6E6"
  text: "#1A1C19"
  text-secondary: "#454744"
  accent: "#0061A6"
  marker: "#C2F3B5"
  marker-strong: "#AAEC96"
  marker-proof: "#F4DF8A"
  ambient-leaf: "oklch(88% 0.09 145)"
  ambient-mint: "oklch(90% 0.072 164)"
typography:
  display:
    fontFamily: "Poppins, system-ui, sans-serif"
    fontSize: "clamp(2.2rem, 4.4vw, 3.5rem)"
    fontWeight: 800
    lineHeight: 1.06
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "Poppins, system-ui, sans-serif"
    fontSize: "clamp(2rem, 9vw, 3rem)"
    fontWeight: 700
    lineHeight: 1.08
    letterSpacing: "-0.035em"
  title:
    fontFamily: "Poppins, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Poppins, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.7
  label:
    fontFamily: "Poppins, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.25
rounded:
  card: "16px"
  large: "20px"
  full: "9999px"
spacing:
  gutter-mobile: "16px"
  gutter-tablet: "24px"
  gutter-desktop: "32px"
  section-mobile: "40px"
  section-desktop: "60px"
  boundary-mobile: "80px"
  boundary-desktop: "120px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "12px 20px"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "12px 20px"
    height: "48px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "12px 20px"
    height: "48px"
  badge-primary:
    backgroundColor: "{colors.surface-alt}"
    textColor: "{colors.primary}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "4px 12px"
  editorial-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.large}"
    padding: "32px"
---

# Design System: Pulpe Landing

> **Hiérarchie documentaire :** [PRODUCT.md](../PRODUCT.md) définit la vérité produit, [DESIGN.md](../DESIGN.md) la direction visuelle commune, ce fichier l'expression marketing Next.js, et [frontend/DESIGN.md](../frontend/DESIGN.md) ainsi que [ios/DESIGN.md](../ios/DESIGN.md) les expériences produit.

## Overview

**Creative North Star: "Un grand bol d'air frais après avoir fermé Excel."**

La landing transforme cette promesse en une publication produit premium : beaucoup d'air, une typographie assurée, des preuves concrètes et des gestes éditoriaux rares. Elle persuade par la clarté de son récit et par la démonstration du produit, jamais par une accumulation de slogans ou d'effets.

La précision suisse reste chaleureuse. Les alignements, contrastes, transitions et états tactiles sont méticuleux, tandis que la palette naturelle et le surligneur feutre empêchent l'ensemble de devenir institutionnel. Le résultat doit paraître fini jusque dans les détails, sans devenir luxueux, brillant ou démonstratif.

**Key Characteristics:**

- Une seule famille, Poppins, modulée par l'échelle, le poids et l'espacement.
- Un champ atmosphérique vert très diffus sur desktop, remplacé par des halos locaux performants sur mobile.
- Un tableau de l'année large et cliquable comme preuve principale, visible dès le rendu serveur.
- Des surfaces éditoriales plates ou légèrement soulevées, jamais une grille de cartes génériques.
- Un surligneur feutre animé comme signature narrative, toujours décoratif et compatible avec la réduction de mouvement.
- Un CTA dominant par moment de conversion, avec retour tactile précis ; la démo n'y apparaît qu'en action secondaire.

## Colors

La palette repose sur la Forêt Pulpe, une toile chaude et des accents naturels. Les teintes ambiantes créent une atmosphère, mais ne remplacent jamais le contraste des surfaces et du texte.

### Primary

- **Forêt Pulpe** : CTA, progression, liens prioritaires et grands panneaux de plateforme.
- **Forêt vive** : survol du CTA principal sur dispositifs capables de hover.

### Tertiary

- **Lac informatif** : variante de badge et information secondaire ; il ne concurrence jamais le CTA vert.

### Neutral

- **Toile chaude** : fond éditorial continu.
- **Porcelaine chaude** : surfaces et cartes, légèrement teintées plutôt que blanches.
- **Menthe de regroupement** : panneaux positifs et démonstrations calmes.
- **Encre végétale** et **encre secondaire** : texte principal et explications ; aucun gris froid.

### Atmospheric and Editorial Accents

- **Feuille diffuse** et **menthe diffuse** : champs atmosphériques de fond, jamais surfaces de contenu.
- **Surligneur menthe** : emphase narrative standard.
- **Surligneur feuille** : promesse ou phrase décisive.
- **Surligneur preuve** : témoignages authentiques, distincts de la promesse marketing.

### Named Rules

**The Proof Color Rule.** Le jaune doux du surligneur preuve est réservé aux témoignages ; une promesse de marque utilise les verts de la palette.

**The Ambient-not-Surface Rule.** Les teintes `ambient-*` construisent un champ lumineux derrière le contenu. Elles ne deviennent ni fond de carte, ni texte, ni CTA.

**The Contrast-before-Atmosphere Rule.** Un effet ambiant est supprimé ou affaibli dès qu'il dégrade la lisibilité d'un texte, d'une preuve ou d'une action.

## Typography

**Display Font:** Poppins, avec repli système.

**Body Font:** Poppins, avec repli système.

**Character:** La famille unique donne au récit une cohérence éditoriale forte. Les titres deviennent premium par leur rythme serré et leurs lignes équilibrées ; le corps reste généreux, lisible et direct.

### Hierarchy

- **Display** : promesse du héros, échelle fluide jusqu'à `3.5rem`, graisse 800, interligne `1.06`, interlettrage `-0.035em`.
- **Headline** : titres de sections, échelle fluide jusqu'à `3rem`, graisse 700.
- **Title** : titres des cartes de preuve et plateformes, autour de `1.875rem`, graisse 600.
- **Body** : récit et explications, généralement `1rem` à `1.25rem`, interligne relâché.
- **Label** : navigation, badges et micro-preuves, `0.875rem`, graisse 500–600.

Les titres utilisent `text-wrap: balance` et les paragraphes éditoriaux `text-wrap: pretty`. Les lignes de texte longues restent entre 65 et 75 caractères lorsque la composition le permet. Tous les montants utilisent des chiffres tabulaires.

### Named Rules

**The Single-Family Rule.** Poppins porte tout le landing. La hiérarchie vient de l'échelle et du rythme, jamais d'une seconde police.

**The Editorial Wrap Rule.** Un titre est équilibré et une phrase narrative évite les veuves ; aucune largeur arbitraire ne force une cassure fragile.

## Layout

Le canevas central mesure au maximum `72rem` avec des gouttières de `16px`, `24px` et `32px`. Les sections contribuent chacune la moitié d'une frontière verticale : `40px` sur mobile et `60px` sur desktop, soit un rythme réel de `80px / 120px` entre deux sections ordinaires.

Le héros reste centré sur un seul axe calme (desktop et mobile) : la promesse équilibrée sur deux lignes, le sous-titre sur une mesure courte, le CTA dominant et le bouton démo secondaire sur une même ligne, puis la réassurance. Sous le texte, l'illustration du Cervin occupe toute la largeur, sans fondu sur les côtés ; le tableau de l'année la suit sur la largeur du canevas (`72rem`). Les trois témoignages suivent au scroll en bandeau, sans titre visible, séparés du héros par la frontière partagée normale (`80px / 120px`). Les sections suivantes alternent texte, démonstrations et compositions asymétriques ; les grilles égales ne sont utilisées que lorsque le contenu est réellement pair, comme les trois témoignages ou les cartes navigateur, Android et assistants. La comparaison tableur, app de suivi et Pulpe tient en quelques pastilles sous le titre de « Comment ça marche », la pastille Pulpe en vert plein.

Sur desktop, sept gradients radiaux forment un champ continu sur toute la page. Sous `768px`, le fond global disparaît au profit de halos locaux autour du tableau de l'année et du bandeau de témoignages qui le suit ; le haut du héros garde son propre ciel. Ces halos sont dessinés en gradients radiaux superposés plutôt qu'avec un flou coûteux, afin de préserver Safari mobile.

La navigation flotte dans les safe areas. Le CTA persistant apparaît sous `lg` dès que le CTA du héros passe sous la navigation, et disparaît avant le CTA final ; au-dessus, l'action vit dans la barre de navigation.

### Named Rules

**The Shared Boundary Rule.** Une section apporte la moitié de l'espace qui la sépare de sa voisine ; deux sections ne cumulent jamais deux rythmes complets.

**The Visible Default Rule.** Le contenu marketing et les preuves existent dans le HTML serveur. Le scroll peut embellir un détail, jamais décider si l'information est lisible.

**The Mobile Performance Rule.** Une ambiance visuelle mobile doit rester équivalente sans imposer de grande couche floutée hors écran.

## Elevation & Depth

Le landing reste plat par défaut. Les surfaces se distinguent par leur ton, un filet très léger ou une ombre verte courte. La profondeur est plus forte uniquement pour la capture produit, la barre devenue translucide au scroll et le CTA mobile flottant.

### Shadow Vocabulary

- **Organic** : deux niveaux verts diffus pour les cartes éditoriales qui doivent se détacher du champ ambiant.
- **Screenshot** : profondeur plus nette pour le tableau de l'année, traité comme preuve tangible et non comme carte ordinaire.
- **Glass** : ombre large et légère pour la coque du CTA mobile flottant.
- **Scrolled navigation** : ombre neutre courte sous la barre translucide, active uniquement après le seuil de scroll.

### Named Rules

**The Flat Editorial Rule.** Une carte commence par un ton et un filet. L'ombre organique n'est ajoutée que si la composition exige une séparation réelle.

**The Navigation Glass Rule.** Le backdrop blur appartient à la navigation après scroll. Les cartes de contenu restent opaques.

## Shapes

Les cartes éditoriales emploient `16px`, les grandes preuves et panneaux `20px`, les deux bandes pleine largeur (plateformes et CTA final) `32px`, les actions et badges une capsule complète. Les petits contrôles natifs utilisent des angles de `8–12px`. Les formes restent douces mais nettes, sans blobs décoratifs répétés.

Les panneaux imbriqués réduisent leur rayon pour conserver des courbes concentriques. Une carte combine au maximum un filet et une ombre courte ; elle n'empile pas bordure forte, halo et verre.

## Components

### Buttons

- **Primary** : capsule Forêt Pulpe, texte clair, hauteur minimale `48px` et `56px` sur grand desktop.
- **Secondary** : porcelaine chaude, filet d'encre à 10 %, texte principal.
- **Ghost** : texte vert sur fond transparent, soulignement au hover.
- **Inverse** : blanc sur fond vert, réservé aux surfaces primaires.
- L'état pressé réduit l'échelle à `0.96`; le hover desktop monte de `2px` au maximum. La réduction de mouvement supprime ces transformations.

### Navigation

La barre mesure `56px` sur mobile et `72px` sur desktop. Sur l’accueil, un fond opaque masque le texte qui défile sous la barre jusqu’au bord supérieur de l’écran. Sur les autres pages, la barre devient translucide et floutée après `20px`. Le menu mobile repose sur `<details>` et un panneau plein écran utilisable sans attendre l'hydratation.

### Badges

Les badges sont des capsules petites et informatives, en vert ou bleu à faible opacité. Ils ne servent ni de titres de section ni de décoration répétitive.

### Editorial Cards

Les cartes associent un récit et une micro-maquette utile. Les panneaux pairs alignent leurs rangées de texte et de preuve avec subgrid ; les surfaces alternent porcelaine et menthe selon le rôle, pas pour créer un damier.

### FAQ

`AccordionItem` utilise `<details>` et `<summary>` natifs. La réponse est présente au rendu serveur, la cible conserve son focus visible, et l'animation de hauteur est supprimée avec `prefers-reduced-motion`.

### Year Board

Le tableau de l'année est la signature visuelle principale : douze barres de disponible, la part hachurée des dépenses ponctuelles, et le détail du mois choisi avec son grand montant. Il s'ouvre sur juillet, le mois des impôts. Son rayon de `20px` et son ombre screenshot le font lire comme un produit réel. Ses chiffres viennent de `lib/yearPlan.ts`, partagé avec les visuels « comment ça marche », et la devise s'adapte au visiteur. La section plateformes montre une vraie capture iPhone, prise sur un compte de test dédié.

### Hero au Cervin

Un ciel chaud en dégradé, trois nuages qui dérivent lentement (un seul sur téléphone), puis l'illustration du Cervin au ciel détouré. Au défilement, le Cervin remonte plus vite que le texte et les nuages. Le trait et ses étiquettes restent ancrés dans le paysage. La réassurance s’efface à l’approche du sommet, qui s’arrête sous les boutons. Sur les écrans de moins de `34rem` de haut, seuls les nuages se décalent pour laisser le temps de lire la réassurance. Sans prise en charge des animations liées au défilement, les plans restent solidaires. Le chemin peint dans l'image est l'année : un trait vert fin, mêlé à la peinture et plus fin au loin, s'y dessine de janvier à décembre, et les étiquettes de juillet et décembre se lèvent sur leur tige avec le disponible du mois, tirés de `lib/yearPlan.ts`. Août n'a pas d'étiquette : elle cachait le panneau en bois peint. Le texte du héros reste court pour que l'étiquette de juillet tienne dans le premier écran d'un téléphone ; le trait se dessine dès que le départ ou le point de juillet entre à l’écran, au plus tôt 1,1 s après le chargement. Sous `760px` de scène, les libellés sont courts ; sur téléphone, un seul trait suit le chemin en continu, derrière le petit talus, masqué uniquement par le poteau du panneau. L'image suit la saison du mois, choisie au rendu serveur. Avec la réduction de mouvement, rien ne bouge et le trait est déjà dessiné.

### Marker Highlight

Le surligneur feutre suit le texte sans modifier son flux. Il se dessine une fois de gauche à droite lorsque visible ; sans JavaScript ou avec réduction de mouvement, le trait final reste immédiatement présent. Son usage est rare et hiérarchisé par trois couleurs sémantiques.

## Do's and Don'ts

### Do:

- **Do** faire de la démonstration produit la preuve principale du récit.
- **Do** conserver une seule action dominante par moment de conversion.
- **Do** utiliser Poppins, les chiffres tabulaires et des lignes équilibrées sur toute la page.
- **Do** préserver le rendu serveur, les safe areas, le focus visible et la réduction de mouvement.
- **Do** réserver les détails expressifs aux endroits qui racontent quelque chose : surligneur, tableau de l'année, navigation.

### Don't:

- **Don't** cacher une promesse, une preuve ou un témoignage derrière une animation de scroll.
- **Don't** transformer chaque section en grille de cartes égales avec badge et icône.
- **Don't** utiliser de verre, grain, grande ombre noire ou gradient saturé sur les cartes de contenu.
- **Don't** ajouter une deuxième famille typographique ou un thème sombre au landing.
- **Don't** employer le surligneur jaune pour une affirmation marketing non prouvée.
- **Don't** introduire une grande couche floutée sur mobile lorsque des gradients locaux produisent le même résultat.
