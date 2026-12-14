# Robustesse du démarrage : blocages au chargement sur d'autres PC

Statut : **analyse et plan validés, rien n'est codé.** Ne pas implémenter sans demande explicite de ib. Analyse du 14/12/2026 sur la v0.9.2.

## Symptôme

Sur certaines configurations, le jeu reste bloqué au chargement après « Lancer Krypt », alors que la même version fonctionne sur la config de référence (i5-14400F, RTX 4060 8 Go, 32 Go de RAM). Les configs en échec ne sont pas encore toutes identifiées : récupérer le GPU exact, le driver et les logs `krypt.exe` avant de conclure.

## Points faibles relevés dans le code

1. **Toute carte NVIDIA est traitée comme une RTX.** `launcher/src/runtimePlan.ts`, `vendor()` / `runtimePlan()` : `rtx = target === 'nvidia'`. Une GTX (sans tensor cores ni DLSS) se voit proposer DLSS, DLSS Frame Generation, Streamline et MFG-Unlocker.
2. **Le préréglage « meilleur » active tout sans vérifier la capacité réelle.** `applyBestPreset()` dans `launcher/src/main.ts` et les interrupteurs de l'accueil : sur NVIDIA, DLSS Quality + DLSS FG 2× + Reflex, et MFG-Unlocker activé hors RTX 50. `use_mfg_unlocker` vaut `true` par défaut (`launcher/src-tauri/src/config.rs`). Rien ne vérifie la génération du GPU, la VRAM ni la présence et la version du driver.
3. **Aucun watchdog sur le processus du jeu.** `launcher/src-tauri/src/process.rs`, `execute()` : la boucle lit stdout/stderr par tranches de 60 ms et attend la fin du processus sans limite de temps. Si `krypt.exe` se fige (création du device, compilation de pipeline, deadlock), le launcher reste sur « Game running » indéfiniment, sans diagnostic.
4. **`ensure_nvprofile` est synchrone et sans timeout.** Appelé avant chaque lancement sur NVIDIA (`process.rs`), il lance `krypt.exe nvprofile` puis, si le code de sortie vaut 2, une élévation UAC (`run_nvprofile_elevated`, PowerShell `-Wait`). Un prompt UAC caché ou ignoré, ou un blocage dans l'API du driver, bloque le lancement entier.
5. **Ray tracing matériel forcé.** `process.rs` passe toujours `LARP_RT=hardware`, même sans DXR 1.1 ou avec un driver instable.
6. **Les exigences GPU dures ne sont testées que dans `krypt.exe`.** SM 6.6, enhanced barriers, Resource Binding Tier 3, DXR 1.1, mesh shaders et waves de 32 ne sont vérifiés qu'au démarrage du runtime. L'état « Tout est prêt » du launcher ne vérifie que les chemins et les fichiers, donc le joueur reçoit le feu vert puis le jeu échoue ou se bloque.
7. **Réglages portables hérités d'un autre PC.** En mode portable, `settings.ini` (`data/7952987A/settings.ini`, `launcher/src-tauri/src/settings.rs`) et le cache de shaders sont à côté de l'exe. Un dossier copié depuis un autre PC emporte ses réglages (DLSS, FG, MFG) et son cache, qui peuvent ne pas convenir au nouveau matériel.

## Plan de correction (à faire plus tard, dans cet ordre)

1. **Sonde GPU au démarrage du launcher.** Ajouter une commande `krypt.exe` (ou une commande Tauri) qui crée un device D3D12 et renvoie en JSON : vendeur, nom, génération (GTX, RTX 20/30/40/50, RDNA…), VRAM, version du driver, SM max, enhanced barriers, tier de binding, tier DXR, mesh shaders, tailles de wave. La sonde a un timeout court. Son résultat est mis en cache par GPU + driver.
2. **Profils sûrs selon la capacité.** `runtimePlan.ts` et `applyBestPreset()` se basent sur la sonde, pas sur le vendeur. DLSS/FG/MFG seulement sur les RTX adaptées. FSR sur GTX et AMD. RT matériel seulement si DXR 1.1 est présent (sinon pas de `LARP_RT=hardware`). « Tout est prêt » affiche une erreur claire si une exigence dure manque.
3. **Mode sans échec automatique.** Si le lancement précédent n'a pas atteint le menu (marqueur écrit au lancement et effacé quand le jeu est prêt), proposer au lancement suivant un profil minimal : pas de FG, pas de MFG, upscaler natif ou FSR, RT désactivé si possible, cache de shaders isolé. Faire de même quand le GPU ou le driver change par rapport à celui qui a écrit `settings.ini` (cas du dossier portable copié).
4. **Watchdog et timeouts.** Timeout sur `ensure_nvprofile` et sur l'élévation UAC, en poursuivant le lancement sans profil. Watchdog dans `execute()` : sans ligne de log ni progression pendant N secondes en phase de chargement, afficher « Le jeu ne répond plus » avec les options Attendre, Arrêter et relancer en mode sans échec, ou Exporter un rapport.
5. **Bouton « Exporter un rapport ».** Un ZIP avec le résultat de la sonde, la config du launcher, `settings.ini`, les derniers logs `krypt.exe` (stdout/stderr) et la version du driver, sans chemins personnels superflus, à joindre sur Discord ou dans une issue (le workflow `issue-logs-check.yml` traite déjà les pièces jointes).

## Pour vérifier une correction

- Tester sur au moins une GTX (ou en simulant la sonde), une RTX 20/30/40, une RTX 50 et une AMD RDNA 2+.
- Tester avec un dossier portable copié depuis un autre PC.
- Tester un refus UAC sur le profil NVIDIA.
- Simuler un `krypt.exe` qui ne répond plus pour valider le watchdog.
- Ajouter des tests unitaires : `runtimePlan` dans `launcher/tests`, et le choix de profil côté Rust.
