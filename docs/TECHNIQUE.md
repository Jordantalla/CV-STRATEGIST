# Documentation technique

État au 22/12/2026 : version 0.5.0, qui clôt la phase 4 (`docs/PHASE_4.md`, L28 à L32), version 0.5.1 avec les finitions L33 (commande `cv_layout_check` : compilation sans SVG pour le tableau de bord ; glisser-déposer du Kanban) — langue du CV (`cv_document.language`, libellés dans `src/core/cv/language.ts`), intitulés propres aux CV (`cv_entry.title_text`/`title_base`), modèles Technique, Management, Expérience confirmée et International (`templates/single.typ`), chiffres du tableau de bord qui filtrent les candidatures ; la migration 0017 reconstruit `cv_document` sans contrôle des clés étrangères puis vérifie `foreign_key_check`. Version 0.4.0, qui clôt la phase 3 (lots L24 à L27) ; la 0.3.0 a clos la phase 2 (lots L15 à L23). Licence propriétaire (`LICENSE.txt`), conditions d'utilisation dans `docs/CONDITIONS_UTILISATION.md`. Phase 3 (suivi des candidatures, `docs/PHASE_3.md`) : L24 à L26 sont dans les installateurs 0.4.0 ; la page d'accueil est le tableau de bord (`src/core/dashboard`, recalculé à chaque ouverture). Le lien d'une offre s'ouvre par `ShellExecuteW` (`web_link.rs`), sur identifiant seulement, après relecture et nouveau contrôle de l'adresse. Le raisonnement complet est dans [`PROPOSITION_TECHNIQUE.md`](../PROPOSITION_TECHNIQUE.md) (prévision) et [`DECISIONS.md`](../DECISIONS.md) (choix retenus) ; ce document décrit ce qui existe.

## Architecture

```
Interface (WebView2) : React + TypeScript        Processus natif : Rust (Tauri 2)
  src/features  écrans                             commands.rs   commandes IPC, validation
  src/core      règles métier pures      ── IPC ─▶ db/           SQLite, migrations
  src/lib/ipc   seul accès au natif                render/       Typst : aperçu et PDF
  src/lib/docx  création du fichier Word           import/       lecture PDF, Word, texte
  src/lib/pdf   lecture du texte d'un PDF          backup.rs     sauvegarde, restauration
                                                   export.rs     fichiers exportés
                                                   secrets/      coffre Windows (effacement d'une ancienne clé)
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
- Plus de clé d'API (D-039) : une clé laissée par la 0.2 dans le Gestionnaire d'identification Windows est effacée au démarrage, sans être lue ni journalisée.
- Parcours guidé : seuls l'offre suivie et les étapes cochées à la main sont gardés, dans le stockage local de WebView2 (`cv-strategist.parcours`), relus et validés comme une donnée externe ; une valeur abîmée est ignorée. La suppression totale l'efface.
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
