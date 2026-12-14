# Changelog

## 0.9.3 - Moteur 0.7.3

- Moteur Krypt mis à jour en 0.7.3 : meilleures performances, gestion de la mémoire vidéo et stabilité.
- RTX 40 : corrige les carrés sombres de 16×16 pixels dans les zones au soleil, sans recompiler tout le cache de shaders.
- Moins de saccades en conduite : streaming des textures plus rapide (décompression BCPack 2× plus rapide, mémoire de travail GPU agrandie) et meilleur partage du processeur entre le jeu et le moteur.
- Son plus stable sur les processeurs à beaucoup de cœurs.
- Trophées et profils fonctionnels avec le nouveau moteur (événements de trophées, pseudo et dossier de sauvegardes par profil).
- DLSS 5 : l'interrupteur active le Neural Rendering du moteur (RTX 50, fichier signé NVIDIA).
- Mises à jour : les nouveaux fichiers de liaison des shaders (.cbvs, .srvs, .tsrvs, .tuavs) sont téléchargés et inclus dans les releases.
- Mise à jour automatique : le launcher reconnaît de nouveau la signature de build Krypt des releases (elle était refusée depuis le renommage).

## 0.9.2 - Accueil Leonida

- Nouvel accueil : la scène Leonida remplit toute la fenêtre, menu latéral vitré, gros bouton Lancer Krypt.
- Cartes Ta configuration (processeur, carte graphique, mémoire détectés), Actualités, Profils graphiques, Technologies graphiques et Performances en jeu (FPS en direct, 1 % bas, mémoire vidéo).
- Interrupteurs DLSS, FSR, XeSS et génération d'images directement sur l'accueil (un seul upscaler à la fois).
- Menu réorganisé : Accueil, Optimisation, Graphismes, Mods & Extensions, Monitoring, Maintenance, Paramètres. Toutes les pages existantes sont gardées.

## 0.9.1 - Boutons d'installation

- Chaque bouton « Installer » montre maintenant le téléchargement en cours (pourcentage), sur toutes les pages, et pas seulement dans Composants.
- RTX 50 : la génération d'images DLSS est native, Krypt installe seulement NVIDIA Streamline (plus de MFG-Unlocker inutile) et ne l'active plus.
- Pendant le jeu ou la préparation des shaders, les boutons « Installer » restent cliquables : l'installation se lance toute seule dès la fin.
- Si Krypt n'est pas encore configuré, un message l'explique au lieu d'un clic sans effet.

## 0.9.0 - Trophées, profils et statistiques

- Trophées : liste, progression, notifications Windows, mode Debug, astuces et règles de déclenchement.
- Statistiques : temps de jeu par jour, sessions, résumé des trophées.
- Profils joueurs : sauvegardes, trophées, statistiques et pseudo séparés.
- Carte « Ce qu'il faut pour ton PC » sur Jouer, selon la carte graphique.
- Statut Discord toujours actif, en français ou en anglais selon la langue du launcher.
- Launcher en anglais et en français uniquement (les autres traductions sont retirées).
- Menu allégé : 7 entrées, thèmes de couleur retirés, onglet Avancé masqué par défaut.
- DLSS 5 : import d'un fichier signé NVIDIA déjà présent sur le PC (RTX 50), activable et désactivable au clic.
- Limite d'images par seconde : 90 et 120 ajoutés (expérimental).

## 0.8.0 - Édition Vice City

- Nouveau look Vice City : néons rose, violet, orange et turquoise, panneaux givrés, navigation latérale lumineuse et transitions douces (désactivées si Windows demande moins d'animations).
- Tableau de bord : bannière coucher de soleil, gros bouton Lancer le jeu, état du jeu, des composants, du statut Discord et des mises à jour, nouveautés de la dernière version et accès rapide.
- ReShade : installation en un clic depuis le site officiel reshade.me (téléchargé sur ton PC, jamais fourni avec Krypt), détection du jeu et de l'API (Direct3D 12), 4 presets Krypt, désinstallation propre, sauvegardes et restauration.
- NVIDIA DLSS : versions réelles des fichiers installés, compatibilité de ta carte graphique, mise à jour depuis le GitHub officiel de NVIDIA, sauvegarde automatique avant chaque mise à jour et restauration. DLSS 5 est affiché comme non disponible : il doit être intégré par les développeurs du jeu.
- Discord Rich Presence : ton propre Application ID, textes, images et boutons personnalisables, temps de jeu, bouton Tester. Le statut passe tout seul en « en jeu » au lancement.
- Journal des installations dans logs/launcher-installs.log.

## 0.7.1 - Lancement facile

- Le launcher cherche tout seul le dossier du jeu (bureau, téléchargements, documents, XboxGames, Games sur chaque disque).
- Au premier démarrage, il installe tout seul les fichiers dont le jeu a besoin (Direct3D 12 et composants recommandés).
- Le Discord Krypt est mis en avant sur l'écran Jouer et doit être rejoint avant la première partie.

## 0.7.0 - Krypt

- First Krypt release.
- Updates now come from the Krypt GitHub releases.
- Community link now points to the Krypt Discord.

