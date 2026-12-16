# Suivi des tâches — CV Strategist

Règle : une case n'est cochée que lorsque le comportement est **réellement vérifié** (commande exécutée, résultat observé). Les vérifications sont indiquées entre parenthèses.

## Phase 0 — Preuve technique

### P0.1 — Squelette et chaîne de compilation
- [x] Projet Tauri 2 + React 19 + TypeScript 6 + Vite 8 généré avec le modèle officiel `create-tauri-app` (react-ts)
- [x] Démo du modèle retirée, plugin `opener` retiré (non nécessaire)
- [x] Sécurité de base : CSP stricte, `freezePrototype`, permissions minimales (`core:default`)
- [x] Fenêtre : titre, 1280×800, minimum 1024×640, installateurs NSIS et MSI ciblés
- [x] Tailwind CSS 4 avec jetons provisoires de la direction « Dossier » (D-004)
- [x] ESLint avec règle d'isolement de `src/core` (D-003) (vérifié : la règle se déclenche sur un import de React dans `src/core`)
- [x] Vitest : module `core/dates` (dates partielles) avec 10 tests (`npm test` : 10/10)
- [x] Vérification de types, lint et build du frontend (`npm run typecheck`, `npm run lint`, `npm run build` : OK)
- [x] Écran de vérification IPC avec états chargement / connecté / navigateur / erreur (vérifié visuellement dans le navigateur : état « navigateur », aucune erreur console)
- [x] Chaîne de compilation : Rust 1.100.1 (rustup, toolchain MSVC) + VS 2026 Build Tools avec charge C++ et Windows SDK 10.0.26100 (`rustc --version`, `cargo --version`)
- [x] `cargo test` : 1/1 (commande `app_info`)
- [x] `npm run tauri dev` : l'application démarre et affiche « Connecté — CV Strategist 0.1.0 » (texte lu dans la fenêtre via DevTools ; 1280×800 à 125 %)
- [x] `npm run tauri build` : `CV Strategist_0.1.0_x64-setup.exe` (NSIS, 1,37 Mo) et `.msi` (2,0 Mo) produits
- [ ] Installateurs en français (le MSI est actuellement en en-US) — à traiter avec P0.9
- [ ] Installation / désinstallation testées (P0.9, sur Windows 10 et 11 propres)

### P0.2 — SQLite
- [x] `rusqlite` 0.44 (SQLite embarqué) ; base dans `%APPDATA%\com.cvstrategist.app\cv-strategist.db`
- [x] Pragmas : clés étrangères, WAL, `synchronous=NORMAL`, délai d'attente de verrou 5 s
- [x] Migrations versionnées par `user_version`, une transaction par migration, refus d'une base plus récente que l'application (D-008) (4 tests)
- [x] Migration 0001 : table `job_target` en mode STRICT avec contraintes CHECK (défense en profondeur)
- [x] Entité « objectif professionnel » : validation (longueurs en caractères, listes fermées, champs inconnus refusés), dépôt, transactions (8 tests)
- [x] Commandes IPC `job_target_list/create/update/delete` ; erreurs sans détail interne (`{kind, field, code}`) (test)
- [x] Client IPC typé et validé (Zod) ; messages d'erreur en français, accordés, actionnables (3 tests)
- [x] `cargo test` 14/14 · `cargo clippy -D warnings` OK · Vitest 13/13 · lint et types OK
- [x] Vérifié dans l'application réelle : saisie vide refusée avec message ; création de 2 objectifs ; ordre du plus récent ; **arrêt forcé puis redémarrage : données conservées** ; suppression
- [x] Journaux techniques : aucune donnée saisie (vérifié par recherche dans le fichier)
- [ ] Copie de sauvegarde automatique avant migration — reportée au lot L13 (sauvegarde/restauration)
- [ ] Écran d'erreur si la base ne s'ouvre pas (aujourd'hui l'application s'arrête en journalisant l'erreur) — lot L1

### P0.3 à P0.9
- [ ] P0.3 — Typst : aperçu SVG + export PDF, latence, détection de débordement
- [ ] P0.4 — Relecture du PDF exporté (ordre de lecture, accents, liens)
- [ ] P0.5 — Export DOCX
- [ ] P0.6 — Import PDF/DOCX avec validation des fichiers
- [ ] P0.7 — Secret dans le Gestionnaire d'identification Windows
- [ ] P0.8 — Tests Playwright (IPC simulé + application réelle)
- [ ] P0.9 — Installation sur Windows 10 et 11 propres
- [ ] Rapport `docs/POC_REPORT.md` et confirmation de D-001 / D-002
