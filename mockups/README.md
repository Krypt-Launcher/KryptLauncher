# Maquettes du launcher

Maquettes statiques, un fichier HTML autonome par écran. Elles ne changent pas l'app : rien dans `launcher/src` ni `src-tauri`.

## Ouvrir

Ouvrir le fichier `.html` directement dans un navigateur, depuis ce dossier. La police Archivo et le fond Leonida sont chargés depuis `../launcher/src/` par chemin relatif, donc le dépôt doit être complet. Tailles de référence : 1040×700, vérifiées aussi à 820×560. Les captures `*.png` (1040×700) et `*-820.png` (820×560) sont à côté de chaque HTML. `avant/` contient les captures de l'écran actuel, pour comparer.

## Règles suivies

- Tokens recopiés de `theme.css` (thème ember), `vicecity.css` (`--vc-*`) et `leonida.css` (`--lh-*`). Pas de nouvelle palette, pas d'autre police, pas de framework.
- Coque reprise de l'app avec les mêmes classes (`.titlebar`, `.rail`, `.nav-item`, `.canvas-inner`, `.sub-nav`, `.actionbar`, `.btn-launch`, `.lh-sign`). Les classes propres à une page ont un préfixe (`mon-` pour Monitoring).
- Glow uniquement sur l'entrée de menu active et sur Jouer, la seule action principale.
- Textes en français. Données d'exemple uniquement.
- Contraste AA vérifié sur le rendu (fond réel échantillonné sous chaque texte). Focus clavier en `--vc-teal`. `prefers-reduced-motion` respecté.

## Monitoring

| Écran | Fichier |
|---|---|
| Statistiques | `monitoring-statistiques.html` |
| Trophées | `monitoring-trophees.html` |

Choix à valider :

1. Cartes internes en `--lh-glass` au lieu du verre gris-bleu actuel, et barres et jauges en `--lh-grad` au lieu du bleu : DESIGN.md exclut les surfaces grises et le bleu.
2. Le sous-menu (Statistiques / Trophées) passe sur la ligne du titre, et « Gérer les joueurs » devient un lien : les chiffres clés remontent au-dessus de la ligne de flottaison.
3. Carte « Performances de la dernière session » : nouvelle, elle demande un résumé par session côté backend (FPS médian, 1 % bas, VRAM max).
4. Coque commune (concerne tous les écrans) : le panneau n'est plus coupé à droite, et sous 980 px de large le menu passe en icônes (68 px) au lieu de garder 222 px.
5. Titre de page en 15/650 comme dans le code actuel, et non en capitales italiques comme dans DESIGN.md.
6. Pastille du joueur : initiale en `#1a0610` au lieu du blanc (3,1:1 sur le rose, sous AA).
