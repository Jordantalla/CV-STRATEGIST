# Documentation technique

État au 21/12/2026 : version 0.2.1, qui comprend les lots L15 à L17 de la phase 2 ; L18 (score), L19 (textes propres à un CV), L20 (CV ciblé), L21 (contrôle ATS face à une offre) et L22 (comparaison des versions) sont dans le code, pas encore dans un installateur. Le raisonnement complet est dans [`PROPOSITION_TECHNIQUE.md`](../PROPOSITION_TECHNIQUE.md) (prévision) et [`DECISIONS.md`](../DECISIONS.md) (choix retenus) ; ce document décrit ce qui existe.

## Architecture

```
Interface (WebView2) : React + TypeScript        Processus natif : Rust (Tauri 2)
  src/features  écrans                             commands.rs   commandes IPC, validation
  src/core      règles métier pures      ── IPC ─▶ db/           SQLite, migrations
  src/lib/ipc   seul accès au natif                render/       Typst : aperçu et PDF
  src/lib/docx  création du fichier Word           import/       lecture PDF, Word, texte
  src/lib/pdf   lecture du texte d'un PDF          backup.rs     sauvegarde, restauration
                                                   export.rs     fichiers exportés
                                                   secrets/      coffre Windows
```

- L'interface n'accède ni aux fichiers, ni au réseau, ni à la base. Elle appelle des commandes, dont les réponses sont vérifiées par un schéma (Zod).
- Les commandes valident chaque entrée. Leurs erreurs contiennent une catégorie et un code, jamais de chemin ni de SQL.
- L'aperçu et le PDF sortent du même moteur (Typst).

## Données

Dossier `%APPDATA%\com.cvstrategist.app` : `cv-strategist.db` (SQLite, mode WAL) et `backups/` (copie faite avant une mise à niveau du schéma). Les journaux techniques, sans donnée personnelle, sont dans `%LOCALAPPDATA%\com.cvstrategist.app\logs`.

| Tables | Contenu |
|---|---|
| `user_profile`, `contact_item` | Identité et coordonnées (un seul profil) |
| `experience`, `experience_item`, `education`, `certification`, `project`, `language` | Parcours |
| `skill`, `skill_evidence` | Compétences et justificatifs |
| `job_target` | Objectifs professionnels |
| `job_offer` | Offres d'emploi : texte d'origine, coordonnées du poste, objectif lié (depuis L15), date de vérification des exigences (L16) |
| `job_requirement` | Exigences et missions vérifiées d'une offre, avec la phrase d'origine ; supprimées avec l'offre (depuis L16) |
| `cv_document`, `cv_contact`, `cv_section`, `cv_entry`, `cv_hidden_item` | Sélection et mise en page de chaque CV (le texte reste dans le profil) |
| `cv_version` | Versions figées, avec leur rapport ATS (absent avant L21) |
| `demo_item`, `missing_info` | Profil de démonstration, informations à compléter |

Le schéma exact est dans `src-tauri/migrations/`. **Changer le schéma :** ajouter un fichier numéroté et l'inscrire dans `src-tauri/src/db/migrations.rs` ; ne jamais modifier une migration publiée. Au démarrage, chaque migration s'applique dans sa propre transaction, après une copie de la base.

## Sécurité

- Interface limitée par une politique de contenu stricte et par `core:default` pour seules permissions.
- Les chemins viennent des boîtes de dialogue natives, jamais de l'interface.
- Fichiers importés et sauvegardes : taille bornée, signature vérifiée, aucune extraction d'archive sous le nom fourni.
- Clé d'API dans le Gestionnaire d'identification Windows, jamais renvoyée à l'interface ni journalisée.
- Sauvegarde : format, chiffrement et contrôles dans D-028.
- Non couvert : la base n'est pas chiffrée (protégée par la session Windows), et l'application n'est pas signée.

## Compiler et livrer

Prérequis et commandes : [`README.md`](../README.md). Pour publier une version :

1. Changer le numéro dans `package.json`, `src-tauri/Cargo.toml` et `src-tauri/tauri.conf.json`.
2. Lancer `npm run licences` ; il échoue si une licence n'est pas admise.
3. Lancer `npm audit` et `cargo audit` (dans `src-tauri`), puis comparer avec les failles déjà analysées dans le rapport de tests.
4. Lancer tous les tests (voir [`RAPPORT_TESTS.md`](RAPPORT_TESTS.md)).
5. Lancer `npm run tauri build`. Les installateurs sont dans `src-tauri/target/release/bundle/`.
6. Installer sur une machine vierge, puis par-dessus la version précédente, et vérifier que les données sont conservées.

L'installateur NSIS (`-setup.exe`) est recommandé : il s'installe pour l'utilisateur, sans droits d'administrateur. Le MSI s'installe pour toute la machine.
