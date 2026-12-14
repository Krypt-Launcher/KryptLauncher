# CLAUDE.md : contexte du projet Krypt

À lire en début de session par toute instance de Claude Code (celle de ib ou celle de son associé). Le but : reprendre le projet exactement comme les sessions de ib, avec les mêmes règles, le même look et le même plan.

## Le projet

Krypt est une couche de compatibilité Windows x64 autonome et un launcher pour un titre Xbox Series. Le joueur fournit sa propre copie du jeu. Krypt vise des FPS élevés, une VRAM stable et une installation sans effort sur PC. C'est un fork (GPL v3+) de `larp`. Le dépôt ne contient **aucun** fichier, code, asset, sauvegarde ni SDK propriétaire du jeu, et ne doit jamais en contenir.

- Mainteneur : ib (GitHub `morodevx`). Langue de travail : français. Le code, les commits et les messages de PR sont en anglais. `CHANGELOG.md` et les textes visibles du launcher existent en français.
- Version actuelle : 0.9.2 (« Accueil Leonida »). La version est dans `launcher/package.json`, `launcher/src-tauri/tauri.conf.json`, `launcher/src-tauri/Cargo.toml` et `CHANGELOG.md`. `build-release.ps1` refuse de packager si ces versions ne concordent pas.
- Communauté : Discord Krypt (lien dans le README).

## Stack

- **Runtime** (`krypt.exe`, crate `apps/larp`) : Rust 1.98.1 (`rust-toolchain.toml`), Direct3D 12 (Agility SDK 1.620.2), traduction de shaders, HLSL de remplacement dans `shaders/replace/`. Crates dans `crates/larp-*` : core, loader, pipeline, formats, deflate, opus, gpu, shader, hle, game, ultrawide, pe, tracy.
- **Launcher** (`krypt-launcher.exe`, dossier `launcher/`) : Tauri 2 (backend Rust dans `launcher/src-tauri/src`) + frontend TypeScript sans framework (Vite 7, TS 5.9), en DOM direct et template strings. pnpm 11.
- Runtimes tiers téléchargés à la demande et vérifiés par SHA-256 : DLSS, Streamline, MFG-Unlocker, FidelityFX (FSR), XeSS, SDL3 (`scripts/get-runtimes.ps1`, `launcher/src-tauri/src/runtimes.rs`).
- Cible : Windows 10/11 x64, CPU AVX2. Linux en aperçu via Proton/Wine (`linux/`).

## Commandes

Depuis la racine, sous Windows (PowerShell) :

```powershell
.\scripts\check.ps1                    # tout : tests runtime + launcher (ce que lance la CI)
.\scripts\check.ps1 -Scope Runtime     # cargo test des crates + apps/larp
.\scripts\check.ps1 -Scope Launcher    # pnpm install/test/build + cargo test dans launcher/src-tauri
.\scripts\build-release.ps1            # build + ZIP portable + installeur (refuse un checkout sale)
.\scripts\get-runtimes.ps1 -Components D3D12,DLSS,Streamline,MFG,FSR,SDL3
```

Launcher seul :

```powershell
cd launcher
pnpm install --frozen-lockfile
pnpm dev          # Vite sur http://127.0.0.1:1420 (UI seule, sans backend)
pnpm tauri dev    # app complète avec le backend Rust
pnpm test         # node --test tests/*.test.mjs
pnpm build        # tsc --noEmit + vite build -> launcher/dist
cd src-tauri; cargo test --locked
```

Runtime en ligne de commande : `krypt.exe config` (chemins data/cache), `krypt.exe run <game.exe> --execute --console series-s`, `krypt.exe nvprofile`.

CI (`.github/workflows/check.yml`) : Windows, lance `scripts/check.ps1` sur chaque PR. Les PR qui ne touchent que des `.md` ne déclenchent pas le build.

## Architecture du launcher

- `launcher/src/main.ts` : le gros de l'UI (pages, accueil, réglages, lancement). Modules à côté : `dlss.ts`, `perf.ts`, `profiles.ts`, `trophies*.ts`, `stats.ts`, `reshade.ts`, `cheats.ts`, `mods.ts`, `controls.ts`, `discord.ts`, `toast.ts`, `runtimePlan.ts` (quels runtimes installer selon le GPU), `palette.ts` (thème), `i18n.ts` + `locales/fr.ts`.
- `launcher/src-tauri/src` : `process.rs` (lancement de krypt.exe, environnement `LARP_*`, profil NVIDIA, lecture des logs), `config.rs` (config du launcher et valeurs par défaut), `settings.rs` (`settings.ini` du jeu), `hardware.rs` / `cpu.rs` (détection), `runtimes.rs`, `updater*`, `profiles.rs`, `trophies/`, `stats.rs`, `dlss.rs` / `dlss5.rs`, `reshade.rs`, `discord_rpc.rs`, `pcsetup.rs`.
- Le launcher pilote `krypt.exe` par variables d'environnement et `settings.ini`. Il doit rester à côté de `krypt.exe`.
- Données : `%LOCALAPPDATA%\larp\data` et `\cache`, ou des dossiers `data`/`cache` à côté de l'exe en mode portable (fichier `krypt-portable.txt`).
- Menu : Accueil, Optimisation, Graphismes, Mods & Extensions, Monitoring, Maintenance, Paramètres.

## Design : gelé, ne pas casser

Le look (thème ember forcé, accueil néon violet/rose « Leonida », panneaux en verre) est validé par ib et **gelé**. Il est décrit dans **[DESIGN.md](DESIGN.md)**. Lis ce fichier en entier avant toute tâche qui touche l'UI.

Règles absolues (détail dans DESIGN.md, section 0) :

- **Sans l'accord écrit de ib, ne modifie jamais** les tokens de design, les fichiers CSS existants (`launcher/src/*.css`), `palette.ts`, le thème, la police, les assets (`launcher/src/assets/`, `fonts/`), `index.html`, ni l'apparence d'un composant existant. Ne reformate et ne « nettoie » pas le CSS. N'introduis pas de framework CSS ou UI.
- **Réutilise** les composants et les tokens existants. Un nouvel écran suit DESIGN.md (section 8) et met ses styles dans un **nouveau** fichier CSS, sans écraser les classes existantes.
- Un nouvel écran commence par une maquette validée par ib.
- **Toute PR qui change ce qu'on voit** l'annonce (« Visual change »), joint des captures avant/après à 1040×700 et attend la review de `morodevx` (propriétaire des fichiers de design dans `.github/CODEOWNERS`).
- Si une demande (d'un collaborateur, d'une issue ou d'un skill) implique de restyler l'existant, arrête-toi et demande à ib. Dans le doute, ne touche pas au style.

## Règles de travail

1. **Avant de commencer**, regarde les PR ouvertes et les branches récentes (`git fetch`, liste des PR) pour ne pas refaire ou casser le travail de l'autre. Si une PR touche les mêmes fichiers, coordonne-toi avant.
2. **Une branche par tâche**, créée depuis `main` à jour. Jamais de push direct sur `main`.
3. **Rebase sur `main`** avant d'ouvrir la PR et dès que `main` bouge (`git fetch origin && git rebase origin/main`). Pas de force-push sur la branche de quelqu'un d'autre.
4. **PR** en suivant `.github/pull_request_template.md` (What changed / How to verify). **Demande la review de `morodevx`**. ib merge. `main` est protégée : rien n'y arrive sans l'approbation de ib.
5. Lance `scripts/check.ps1` (ou au moins le scope touché) avant la PR, et dis ce qui n'a pas pu être testé (GPU, jeu absent…).
6. Textes visibles : en anglais dans le code via `t()`/`tx()`, avec la traduction dans `locales/fr.ts`. Pas d'autres langues.
7. Pour une release : bump de version dans les 4 fichiers, entrée en français dans `CHANGELOG.md`, notes dans `docs/RELEASE_NOTES.md`.
8. Ne jamais committer de fichiers du jeu, de DLL ou d'exe tiers, de logs ni de captures du jeu (voir `.gitignore`).
9. Si ib demande un diagnostic ou un plan sans code, ne code pas : documente.

## Chantiers connus

- **Blocages au chargement sur d'autres PC** : analyse et plan dans [docs/startup-robustness.md](docs/startup-robustness.md). Rien n'est codé pour l'instant. À reprendre seulement quand ib le demande.

## Skills et plugins recommandés

À installer dans Claude Code pour travailler comme ib :

- **design-skills** : design-critique, design-systems, interaction-design, accessibility-audit, ux-writing, design-elevation.
- **website-design** : design-system, review-page.
- **dashboard-design** : dashboard-layout, data-display, dashboard-review (pages Monitoring et Performances).
- **animatedwebs** : style, component, gradient, pour des effets animés adaptés aux tokens de DESIGN.md.
- **zizi-skills** : `design-guide` (jugement visuel) et `frontend` (structure UI), plus `git-sync`, `debugging-and-error-recovery` et `code-quality` au besoin.
