# CV Strategist

Application de bureau Windows pour concevoir, adapter et optimiser ses CV à partir d'un **profil maître**, sans jamais inventer d'information. Local-first, sans IA.

> **État :** version 0.5.0. Phases 1 à 4 terminées : profil, CV, import, export, sauvegarde ; offres, correspondance et score, CV ciblé, contrôle ATS avancé, comparaison des versions, parcours guidé ; suivi des candidatures (tableau, Kanban, relances) et tableau de bord ; CV en anglais et sept modèles. Aucune IA (D-033).
>
> **Licence :** propriétaire, © 2026 Jordantalla, tous droits réservés ([`LICENSE.txt`](LICENSE.txt)). Le code est consultable ; il ne peut être copié, modifié ni redistribué sans accord écrit.

## Documents

| Fichier | Contenu |
|---|---|
| [`STRATEGIST.md.txt`](STRATEGIST.md.txt) | Cahier des charges v1.0 |
| [`PROPOSITION_TECHNIQUE.md`](PROPOSITION_TECHNIQUE.md) | Architecture, modèle de données, stratégies, plan de tests |
| [`DECISIONS.md`](DECISIONS.md) | Journal des décisions |
| [`TASKS.md`](TASKS.md) | Avancement vérifié |
| [`docs/GUIDE_UTILISATEUR.md`](docs/GUIDE_UTILISATEUR.md) | Guide d'utilisation : installation, CV, sauvegarde, confidentialité, limites ATS |
| [`docs/TECHNIQUE.md`](docs/TECHNIQUE.md) | Documentation technique : architecture, données, sécurité, livraison |
| [`docs/RAPPORT_TESTS.md`](docs/RAPPORT_TESTS.md) | Tests exécutés et résultats, points non vérifiés |
| [`docs/LICENCES_TIERS.md`](docs/LICENCES_TIERS.md) | Dépendances livrées et licences |
| [`docs/CONDITIONS_UTILISATION.md`](docs/CONDITIONS_UTILISATION.md) | Conditions d'utilisation (aussi dans Paramètres → À propos) |
| [`docs/POC_REPORT.md`](docs/POC_REPORT.md) | Rapport de la preuve technique (Phase 0) |
| [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md) | Design system : jetons, composants, structure, accessibilité |
| [`CLAUDE.md`](CLAUDE.md) | Politique de design du projet |

## Prérequis (Windows 10/11 64 bits)

- Node.js 20 ou plus récent
- Rust (via rustup), toolchain MSVC
- Visual Studio Build Tools avec la charge « Développement Desktop en C++ »
- WebView2 (déjà présent sous Windows 11)

Référence : https://v2.tauri.app/start/prerequisites/

## Commandes

```powershell
npm install          # dépendances
npm run dev          # interface seule dans le navigateur (sans processus natif)
npm run tauri dev    # application de bureau (nécessite Rust)
npm test             # tests unitaires (Vitest)
npm run e2e          # tests de bout en bout, IPC simulé (Playwright + Edge)
npm run e2e:app      # tests de bout en bout sur l'application réelle (compile d'abord)
npm run lint         # ESLint
npm run typecheck    # vérification de types
npm run licences     # liste et textes des licences des dépendances livrées
npm run tauri build  # installateurs NSIS (recommandé) et MSI, en français
```

Tests Rust : `cargo test --manifest-path src-tauri/Cargo.toml`

Les tests de bout en bout utilisent Microsoft Edge, déjà installé sous Windows. `npm run e2e:app` lance l'application dans un environnement isolé (dossier de données, profil WebView2 et nom des secrets temporaires) : il ne touche ni à vos données ni à votre Gestionnaire d'identification.

## Structure

```
src/
  app/         structure de l'application : menu, navigation, pages
  core/        logique métier pure (aucune dépendance à React ni à Tauri)
  features/    écrans par module
  ui/          composants du design system
  styles.css   jetons du design system
  lib/ipc.ts   seul point d'accès au processus natif
src-tauri/
  src/         processus natif : commandes IPC, base, rendu Typst, import, export, sauvegarde, secrets
  migrations/  schéma de la base, une migration par fichier
  templates/   modèles de CV (Typst)
  capabilities permissions minimales
docs/          guide, documentation technique, rapport de tests
```

## Confidentialité

Les données restent sur le poste. Aucun compte, aucune télémétrie. Les données personnelles réelles (profil de démonstration, bases, sauvegardes) sont exclues du dépôt par `.gitignore`.

Sauvegarde, restauration, export JSON et suppression des données : voir le [guide](docs/GUIDE_UTILISATEUR.md#sauvegarder).

## Licence

Non décidée (voir `DECISIONS.md`, D-007). En l'absence de fichier `LICENSE`, tous droits réservés.
