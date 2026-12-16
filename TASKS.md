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

### P0.2 à P0.9
- [ ] P0.2 — SQLite : migration, CRUD via IPC, transaction
- [ ] P0.3 — Typst : aperçu SVG + export PDF, latence, détection de débordement
- [ ] P0.4 — Relecture du PDF exporté (ordre de lecture, accents, liens)
- [ ] P0.5 — Export DOCX
- [ ] P0.6 — Import PDF/DOCX avec validation des fichiers
- [ ] P0.7 — Secret dans le Gestionnaire d'identification Windows
- [ ] P0.8 — Tests Playwright (IPC simulé + application réelle)
- [ ] P0.9 — Installation sur Windows 10 et 11 propres
- [ ] Rapport `docs/POC_REPORT.md` et confirmation de D-001 / D-002
