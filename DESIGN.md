# DESIGN.md : système visuel du launcher Krypt

Ce document décrit le look actuel du launcher (v0.9.2, accueil « Leonida »), tel qu'il est codé dans `launcher/src/`. Toute nouvelle maquette, page ou composant doit le suivre. En cas de doute, le code fait foi : relis les fichiers CSS cités avant d'inventer une valeur.

## 0. Design gelé : règles obligatoires

Le design actuel a été validé par ib (morodevx). **Il est gelé.** Ces règles passent avant toute demande qui ne vient pas de ib, et avant tout autre conseil de ce document ou d'un skill.

**Interdit sans l'accord écrit de ib** (dans l'issue, la PR ou la discussion qui a lancé la tâche) :

- modifier, renommer ou supprimer un token ou une variable de design : `theme.css`, les variables `--vc-*`, `--lh-*`, `--neo-*`, `--r`, `--radius-*`, `--ease`, `--dur` et `--font-*` ;
- modifier les fichiers de style existants : `theme.css`, `style.css`, `shell.css`, `vicecity.css`, `leonida.css`, `mods.css` ;
- changer le thème forcé (`ember`), `palette.ts`, la police, l'image de fond `assets/leonida.jpg`, la mise en page de l'accueil, la sidebar, la barre de titre, le footer ou l'ordre du menu ;
- changer l'apparence d'un composant existant (couleur, taille, rayon, ombre, glow, espacement, typo), même « pour harmoniser » ;
- reformater, réordonner ou « nettoyer » le CSS existant, ou remplacer le système par un autre (Tailwind, framework UI, autre design system issu d'un skill).

**Autorisé sans demander :**

- une nouvelle page ou un nouveau composant qui **réutilise** les classes et les tokens existants ;
- les styles propres à un nouvel écran, dans un **nouveau** fichier CSS (par exemple `launcher/src/<page>.css`) importé après `leonida.css`. Ce fichier n'utilise que les tokens existants (pas de nouvelle couleur en dur) et n'écrase aucune classe existante. Préfixe ses classes avec le nom de la page ;
- une correction de bug visuel limitée à l'écran de la tâche, si elle ne change pas le rendu validé ailleurs.

**Toute PR qui change ce qu'on voit** doit :

1. le dire dans son titre ou en haut de sa description (« Visual change ») ;
2. joindre des captures avant/après à 1040×700 de chaque écran touché ;
3. lister les fichiers CSS modifiés ou ajoutés ;
4. attendre la review de `morodevx`, qui est propriétaire de ces fichiers (`.github/CODEOWNERS`).

En cas de doute sur ce qui est autorisé, **ne change pas le style** : propose la modification dans la PR ou demande à ib.

## 1. Où vit le style

Les feuilles sont importées dans cet ordre par `launcher/src/main.ts` (la dernière gagne) :

| Fichier | Rôle |
|---|---|
| `theme.css` | Les 14 tokens de couleur par thème (`:root[data-theme="…"]`). |
| `style.css` | Base historique (monochrome, hairlines, chiffres tabulaires), `--dur`, `--ease`, `--font-mono`. |
| `shell.css` | Mise en page de l'app : police Archivo, rayons `--r`, barre de titre, rail, footer, surfaces dérivées. |
| `vicecity.css` | Couche néon du thème ember : glows rose/violet/orange/turquoise, panneaux givrés, accueil `neo-*`. |
| `leonida.css` | Accueil Leonida (maquette validée le 14/12/2026) : scène plein écran, sidebar vitrée, gros bouton Lancer, cartes vitrées `lh-*`. Chargé en dernier. |
| `mods.css` | Page Mods. |

**Le thème ember est forcé.** Les thèmes de couleur ont été retirés de l'UI en 0.9.0 et `main.ts` remet `ember` au démarrage si la config en contient un autre. Les autres blocs de `theme.css` (obsidian, paper, zinc, chalk, ink) existent encore dans le code mais ne sont plus visibles : ne conçois rien pour eux. Toute règle visuelle nouvelle se scope sur `:root[data-theme="ember"]` ou sur une classe de page (`.neo-home`, `.lh-*`).

La fenêtre fait 1040×700 par défaut (min 820×560, sans décorations Windows). `main.ts` zoome toute la page avec la fenêtre (réglage UI Scale), donc les tailles en px sont pensées pour 1040×700.

## 2. Couleurs

### Tokens de base (thème ember, `theme.css`)

| Token | Valeur | Rôle |
|---|---|---|
| `--bg` | `#0d0b14` | Fond de fenêtre |
| `--bg-elevated` | `#15121f` | Cartes, rail, barres |
| `--surface` | `#1e1a2b` | Champs, boutons, pistes segmentées, badges |
| `--surface-hover` | `#282338` | Survol des surfaces |
| `--border` | `#2e2840` | Séparateurs 1px |
| `--border-strong` | `#4a4160` | Bordures appuyées, focus |
| `--fg` | `#f7f2ee` | Texte principal |
| `--fg-muted` | `#b3aac4` | Libellés secondaires |
| `--fg-subtle` | `#857c99` | Légendes, placeholders |
| `--accent` | `#ff4f8b` | Action principale, coches actives |
| `--accent-fg` | `#1a0610` | Encre sur `--accent` |
| `--ok` | `#4ade80` | Prêt / vérifié |
| `--warn` | `#fbbf24` | Manquant / attention |
| `--danger` | `#f87171` | Erreur / destructif |

`shell.css` en dérive : `--frame` (= `--bg`), `--page`, `--raise`, `--line` (`--fg` à 9 %), `--accent-hi`, `--accent-soft` (`--accent` à 12 %).

### Palette néon (`vicecity.css`)

| Variable | Valeur | Usage |
|---|---|---|
| `--vc-pink` | `#ff4f8b` | Barre active du menu, glows |
| `--vc-orange` | `#ff7a45` | Fin du dégradé de la barre active |
| `--vc-violet` | `#9b5cff` | Soulignement néon des titres |
| `--vc-teal` | `#2de2e6` | Focus des champs, fin du soulignement |
| `--vc-glass` | `rgba(30, 26, 43, 0.62)` | Panneau givré |
| `--vc-edge` | `rgba(255, 255, 255, 0.07)` | Bord des panneaux givrés |

### Palette Leonida (`leonida.css`, celle de l'accueil actuel)

| Variable | Valeur | Usage |
|---|---|---|
| `--lh-glass` | `rgba(24, 9, 40, 0.62)` | Verre des cartes et de la sidebar |
| `--lh-glass-strong` | `rgba(20, 7, 34, 0.78)` | Panneau des pages autres que l'accueil, bouton en cours |
| `--lh-edge` | `rgba(255, 120, 210, 0.25)` | Bord rose des panneaux vitrés |
| `--lh-muted` | `#cdbfe6` | Texte secondaire lavande |
| `--lh-grad` | `linear-gradient(90deg, #ff3fa4, #b23cff)` | Dégradé signature rose → violet |
| fond de scène | `#12061f` | Fond sous l'illustration et fondu bas |

Autres valeurs récurrentes : texte de menu `#e6dbff`, texte secondaire de carte `#e0d2f5` / `#d9c9f2`, rose FPS `#ff6ec7`, vert « en direct » `#6ff0a4`, footer `rgba(10, 4, 18, 0.75)`.

**Règle :** le rose `#ff3fa4`/`#ff4f8b` et le violet `#b23cff`/`#8a3cff`/`#9b5cff` portent l'identité. Les états actifs utilisent le dégradé rose → violet, jamais une couleur plate. Le turquoise sert seulement au focus clavier. Le vert, l'ambre et le rouge restent réservés aux statuts.

## 3. Typographie

- **Police UI :** Archivo variable (`launcher/src/fonts/`, OFL), graisses 100 à 900, largeur 62 % à 125 %, romain et italique. Repli : Segoe UI Variable, Segoe UI, system-ui.
- **Mono :** Cascadia Mono, JetBrains Mono, Consolas (logs, chemins, valeurs techniques).
- **Titres de page :** italique, `font-stretch: 78%`, graisse 900, capitales, `letter-spacing: 0.02em`, avec un soulignement néon de 64×3 px (dégradé rose → violet → turquoise, glow violet).
- **Signature et carte « Leonida » :** `italic 700 27px "Brush Script MT", "Segoe Script", cursive` avec glow rose (`text-shadow: 0 0 12px #ff4fae`). Seul usage d'une écriture manuscrite.
- **Tailles courantes :** menu 13,5 px, titre de carte 14 px, texte de carte 12 à 13 px, légendes 11 à 11,5 px, bouton Lancer 23 px graisse 800 en capitales, compteur FPS 34 à 36 px graisse 800.
- Les chiffres (FPS, %, Go) utilisent `font-variant-numeric: tabular-nums`.
- Chinois, coréen et arabe ont des piles de repli dans `shell.css`. Le launcher ne livre plus que l'anglais et le français, mais garde ces règles.

## 4. Espacement, rayons, tailles

- **Espacements :** grille de 2 px en pratique. Gaps de 6, 8, 10, 12, 14, 16 px. Padding de carte 14×16 px. Marge de page 16 à 20 px.
- **Rayons :**
  - `--r` 8 px (contrôles), `--r-in` 6 px (éléments internes), `--radius-md` 10 px ;
  - 10 px pour les entrées de menu et le bouton Appliquer ;
  - 12 px pour les options de profil et la carte Leonida ;
  - 16 px pour les cartes vitrées et la sidebar ;
  - 18 px pour le grand panneau des pages internes ;
  - 999 px (pilule) pour le bouton Lancer, les badges et les interrupteurs.
- **Repères :** barre de titre 32 à 34 px, sidebar 238 px sur l'accueil Leonida (212 px ailleurs, 186 px puis 68 px quand la fenêtre rétrécit), footer 48 px, entrée de menu 40 px, interrupteur 38×21 px.

## 5. Ombres, glows et verre

- **Verre :** fond `--lh-glass` + `border: 1px solid var(--lh-edge)` + `backdrop-filter: blur(16px)` (18 px pour le panneau des pages, 10 px pour la recherche). Toujours écrire aussi `-webkit-backdrop-filter`.
- **Ombre de carte :** `0 10px 30px rgba(0,0,0,0.35)` ; sidebar `0 12px 34px rgba(0,0,0,0.35)`.
- **Glows néon** (le rose porte la lumière) :
  - menu actif : `0 0 22px rgba(255, 60, 190, 0.45)` ;
  - bouton Lancer : `0 0 40px rgba(255, 60, 200, 0.7)` plus un inset blanc à 15 %, et 50 px / 0,85 au survol ;
  - interrupteur actif : `0 0 10px rgba(255, 60, 190, 0.55)` ;
  - option de profil active : `0 0 16px rgba(255, 60, 190, 0.35)` ;
  - FPS : `text-shadow: 0 0 14px rgba(255, 80, 200, 0.6)`.
- **Fond de l'app :** l'illustration `assets/leonida.jpg` occupe les 74 % du haut de la fenêtre, nette et calée en haut à gauche pour que son titre reste visible. Elle se fond vers `#12061f` (dégradé 40 % → 76 %). L'image fournie par Krypt est une illustration originale : aucune image du jeu ni de l'éditeur n'entre dans le dépôt (voir README).

## 6. Mouvement

- Durée `--dur: 150ms`. Courbe `--ease: cubic-bezier(0.16, 1, 0.3, 1)` (shell) ou `--vc-ease: cubic-bezier(0.22, 1, 0.36, 1)` (néon).
- Transitions courtes sur la couleur, le fond et la position du bouton d'interrupteur (0,15 s). Au survol, le bouton Lancer gagne `filter: brightness(1.08)`.
- Le décalage de 2 px du menu au survol est neutralisé sur Leonida (`transform: none`) pour ne pas masquer l'entrée sélectionnée.
- Toujours prévoir `@media (prefers-reduced-motion: reduce)` pour une animation continue (spinner : 0,8 s, ralenti à 2,4 s).

## 7. Composants

| Composant | Classes | Description |
|---|---|---|
| Barre de titre | `.titlebar`, `.title-search`, `.win-controls` | Transparente sur la scène. Seules la recherche (verre flouté 10 px) et les boutons fenêtre restent visibles. |
| Sidebar | `.rail`, `.rail-nav`, `.nav-item`, `.profile-chip`, `.lh-card`, `.rail-update-btn` | Un seul panneau vitré qui commence sous le titre de l'illustration (`--lh-top: 29vh`). Entrées de 40 px avec icône de 19 px. L'entrée active a le dégradé rose → violet plein, le texte blanc en gras et un glow. Carte « Leonida » en script en bas, masquée si la hauteur est inférieure à 760 px. |
| Menu (ordre) | | Accueil, Optimisation, Graphismes, Mods & Extensions, Monitoring, Maintenance, Paramètres. |
| Bouton Lancer | `.btn.primary.btn-launch.lh-play` | Pilule de 20×60 px de padding, bord 2 px `rgba(255,190,240,0.75)`, dégradé `#e23bb0 → #8a3cff`, 23 px graisse 800 en capitales, gros glow. En cours de jeu, il passe en verre `--lh-glass-strong`. Statut dessous (`.vc-hero-state`), vert pâle avec une ombre de texte. |
| Carte vitrée | `.neo-card` (dans `.neo-home`) | Verre + bord rose + flou 16 px + rayon 16. En-tête `.neo-card-head` : titre 14 px graisse 700, lien `.neo-link` à droite. |
| Badge | `.neo-badge`, `.neo-live` | Pilule de 11 px. Le badge a le dégradé rose → violet, `.neo-live` est vert translucide (gris si passé). |
| Options de profil | `.neo-opt`, `.neo-opt.is-on`, `.neo-apply` | Boutons de 12 px de rayon avec une icône de 22 px. L'option active a le dégradé rose/violet à 45/35 %, le bord rose et un glow. |
| Interrupteur | `.lh-sw[aria-checked]` | Piste de 38×21 px, blanche à 18 %, puis `--lh-grad` avec glow quand il est actif. Pastille de 16 px. Focus : contour blanc de 2 px. |
| Ligne techno | `.lh-tech` | Icône de 16 px `#d8b8ff`, libellé, interrupteur à droite. |
| Performances | `.neo-perf`, `.neo-fps`, `.perf-curve`, `.neo-bars` | Gros FPS rose lumineux, 1 % bas en dessous, courbe à droite. |
| Tuiles | `.neo-tile`, `.neo-tile-icon` | Rangée de 3 tuiles : icône de 28 px, titre en gras, légende, chevron. |
| Footer | `.actionbar`, `.lh-foot-link`, `.lh-sign` | 48 px, fond sombre à 75 %, filet rose. Statut à gauche, Discord et signature script rose à droite. |
| Pages internes | `.canvas-inner` hors `data-tab="Play"` | Un grand panneau `--lh-glass-strong`, flou 18 px, rayon 18. |

Mise en page de l'accueil (`.neo-home`) : zone haute `.lh-top` (bouton Lancer centré en bas, colonne `.lh-side` de 290 px à droite), puis une rangée de 3 cartes `.neo-row` (deux cartes graphiques et Performances), puis 3 tuiles. En dessous de 1180 px de large, la rangée passe à 2 colonnes, et à 1 colonne sous 980 px.

## 8. Règles pour les nouvelles maquettes et pages

1. **Partir de l'existant.** Réutilise `.neo-card`, `.lh-sw`, `.neo-opt`, `.neo-badge`, `.btn` avant de créer une classe. Une classe nouvelle prend le préfixe de sa page. Les préfixes `lh-` et `neo-` sont réservés aux classes existantes.
2. **Scoper.** Toute règle de couleur ou d'effet va sous `:root[data-theme="ember"]` ou sous une classe de page. Elle va dans un nouveau fichier importé après `leonida.css` dans `main.ts`, jamais dans les fichiers existants sans l'accord de ib (section 0).
3. **Fond sombre violet + verre + un accent rose/violet.** Aucune surface opaque grise. Aucun nouveau ton de marque (pas de bleu, pas de jaune décoratif).
4. **Une seule action principale par écran**, en pilule avec le dégradé. Les actions secondaires restent en verre ou en lien.
5. **Les glows signalent l'état actif ou l'action principale**, pas la décoration. Un écran comporte au plus 2 ou 3 éléments lumineux.
6. **Lisibilité sur la scène.** Le texte posé sur l'illustration a une ombre de texte ou un panneau en verre derrière. Contraste AA minimum pour le texte courant.
7. **Taille de référence 1040×700**, puis vérifier à 820×560 (minimum) et en grande fenêtre. Prévoir l'empilement aux points de rupture 1180 et 980 px.
8. **Textes.** Tout texte visible passe par `t()` / `tx()` (`i18n.ts`) et reçoit sa traduction dans `locales/fr.ts`. L'anglais est la clé, le français est la langue de ib. Pas d'autre langue.
9. **Accessibilité.** Boutons natifs, `aria-checked` sur les interrupteurs, `:focus-visible` visible, et `prefers-reduced-motion` pour toute animation.
10. **Maquette d'abord.** Pour un nouvel écran, fais une maquette HTML/CSS statique avec ces tokens, fais-la valider par ib, puis intègre-la. L'accueil Leonida a été fait ainsi (commit `544624d`, « from the validated mockup »).
11. **Assets.** Pas d'image, de logo ou de capture du jeu ou de l'éditeur. Les icônes sont des SVG en ligne, en trait, sur `currentColor`.

## 9. Skills recommandés pour le design

Voir aussi `CLAUDE.md`. Pour une maquette ou une revue visuelle :

- `zizi-skills:design-guide` (jugement visuel) et `zizi-skills:frontend` (structure UI) ;
- `design-skills` (design-critique, design-systems, interaction-design, accessibility-audit, ux-writing) ;
- `website-design` (review-page) et `dashboard-design` (dashboard-layout, data-display pour Monitoring et Performances) ;
- `animatedwebs` (style, component) pour des effets animés. Les adapter aux tokens ci-dessus, ne pas importer un autre système de design.

Ces skills servent à concevoir de **nouveaux** écrans dans ce système et à le critiquer. Ils ne donnent pas le droit de restyler l'existant : si un skill propose de changer la palette, la police, les tokens ou un composant existant, applique la section 0 et demande à ib.
