# CV Strategist — Proposition technique initiale

**Référence :** cahier des charges `STRATEGIST.md.txt` v1.0, §20.5 « Première réponse obligatoire »
**Date :** 15 décembre 2026
**Statut :** proposition **à valider**. Aucun code n'est écrit avant validation.

Les versions citées ont été relevées le 15/12/2026 sur les registres npm et crates.io. Elles seront figées (lockfiles) pendant la Phase 0 après vérification de leur compatibilité mutuelle.

---

## 1. Synthèse du projet

CV Strategist est une application de bureau Windows 10/11 (64 bits), **local-first**, qui :

1. centralise le parcours du candidat dans un **profil maître**, seule source de vérité ;
2. analyse une offre d'emploi et la compare au profil de façon **explicable** ;
3. produit des **CV ciblés** à partir du profil, sans jamais inventer d'information ;
4. permet de les mettre en forme dans un éditeur avec un aperçu **fidèle à l'export** PDF ;
5. contrôle la qualité **ATS** et rédactionnelle, sans promettre de résultat ;
6. suit les candidatures.

L'IA est **facultative** : tout le cœur (profil, CV, modèles, export, contrôles structurels, candidatures) fonctionne hors ligne et sans clé API.

Le principe directeur de toute la conception est la **traçabilité** : chaque texte qui apparaît dans un CV doit pouvoir être rattaché à un élément du profil maître, et chaque transformation (règle ou IA) est une *proposition* que l'utilisateur accepte, modifie ou refuse.

---

## 2. Points ambigus à trancher

| # | Point | Proposition par défaut |
|---|---|---|
| A1 | **Fidélité aperçu / export.** Un DOCX ne peut pas être identique au pixel près à un PDF (rendu Word ≠ moteur de l'application). | La fidélité stricte s'applique au **PDF**. Le DOCX garantit la même structure et le même contenu, avec une mise en forme proche mais simplifiée. |
| A2 | **Lien CV ↔ profil.** Si l'utilisateur modifie une expérience dans le profil, les CV existants doivent-ils changer ? | Les **brouillons** de CV suivent le profil, avec un badge « source modifiée ». Les **versions** enregistrées sont des instantanés figés. Une reformulation propre à un CV n'est jamais écrasée. |
| A3 | **Lettre de motivation** citée dans le suivi des candidatures (§8), mais aucun module ne la produit. | En V1 : simple pièce jointe (fichier ou note). Un module de lettre pourra venir plus tard. |
| A4 | **Correction orthographique et grammaticale hors ligne** (§7.3). Les outils complets (LanguageTool) demandent Java ou un service distant. | MVP : orthographe par dictionnaire français local (Hunspell, licence à vérifier). La grammaire avancée passe par l'IA facultative ou par un LanguageTool local en option, en Phase 2/3. |
| A5 | **Modèle « International ».** Comment obtenir le contenu en anglais sans IA ? | Le profil accepte des **champs traduits facultatifs** par élément. La traduction IA arrive en Phase 3. Le modèle International n'est donc pas dans le MVP. |
| A6 | **Analyse d'offres sans IA.** Sa qualité dépend d'un référentiel de compétences. | Extraction par règles et dictionnaire, d'abord pour **IT / cybersécurité / GRC**, extensible. Étude de **ESCO** (référentiel européen multilingue) : licence et volume à vérifier. |
| A7 | **Un seul utilisateur par installation ?** | Oui : un seul profil maître par session Windows. Le multi-profil n'est pas prévu. |
| A8 | **Données du profil de démonstration (§15) dans le dépôt GitHub.** Ce sont vos données personnelles réelles. Si le dépôt est public, elles seront publiées. | Mettre les données de démonstration dans un fichier **exclu de git** (`seed/demo-profile.local.json`), avec un exemple anonymisé versionné. **À confirmer par vous.** |
| A9 | **Libellé exact IONIS-STM**, dates Creolink et Intelcia, niveau CECRL, etc. | Rubrique « Informations à compléter », comme le demande §15.8. Rien n'est inventé. |
| A10 | **Licence du projet** (« commercialisable », §10). Elle conditionne le choix des dépendances. | N'accepter que des licences permissives (MIT, Apache-2.0, BSD, OFL pour les polices). Licence du projet à décider par vous. |
| A11 | **Signature de code.** Sans certificat, Windows SmartScreen affiche un avertissement à l'installation. | Installateur non signé en Phase 0-1. Le certificat a un coût : décision différée. |
| A12 | **Mises à jour automatiques.** | Le module de mise à jour de Tauri peut s'appuyer sur GitHub Releases (gratuit). À activer après le MVP, avec signature des mises à jour. |
| A13 | **Chiffrement au repos de la base.** Le cahier impose une « sauvegarde chiffrée facultative », mais rien pour la base elle-même. | V1 : la base est protégée par le compte Windows (dossier utilisateur). Seules les **sauvegardes** sont chiffrables par phrase de passe. SQLCipher reste à étudier ensuite. |
| A14 | **Photo.** | Facultative et **désactivée par défaut**. Avertissement ATS quand elle est affichée. |
| A15 | **Score quand l'offre n'exprime aucune exigence dans un critère** (par exemple aucune certification demandée). | La pondération de ce critère est **redistribuée** sur les autres, et c'est indiqué dans l'explication du score. |

---

## 3. Risques techniques

| Risque | Impact | Mitigation |
|---|---|---|
| **Chaîne de compilation absente** sur ce poste : Rust/Cargo et MSVC Build Tools ne sont pas installés (Node 24 et WebView2 sont présents). | Bloquant pour Tauri | Installation guidée en début de Phase 0, par vous (environ 5 à 8 Go). |
| **Fidélité aperçu = export** et détection des problèmes de mise en page (débordement, sauts de page). | Élevé : c'est une exigence clé | Utiliser **un seul moteur** pour l'aperçu et l'export (Typst, voir §4). C'est le premier point validé par la preuve technique. Repli : HTML/CSS + impression PDF de WebView2. |
| **Intégration de Typst** en bibliothèque (API Rust encore en 0.x, évolutive). | Moyen | Version figée, encapsulée derrière une interface interne `CvRenderer`. |
| **Extraction PDF des CV importés** : mises en page en colonnes et ordre de lecture. | Moyen | Utiliser les positions du texte (pdf.js) et des heuristiques de colonnes, avec une validation humaine obligatoire. Corpus de test d'au moins 10 CV variés. |
| **Qualité de l'analyse d'offres hors IA.** | Moyen | Référentiel extensible, classification « à confirmer » par défaut, correction manuelle des exigences. |
| **Hallucinations et injection de prompt** via le texte des offres. | Élevé (véracité) | Voir §9 : sortie structurée validée, références obligatoires vers les sources, contrôle automatique des chiffres et des termes, validation humaine systématique. |
| **TypeScript 7** (compilateur natif récent) : compatibilité de l'outillage (ESLint, plugins). | Faible à moyen | Vérification en Phase 0. Repli sur la dernière 5.x/6.x si nécessaire. |
| **Tests E2E d'une application Tauri** sous Windows. | Moyen | Deux niveaux : Playwright sur le frontend avec l'IPC simulé (`@tauri-apps/api/mocks`), puis Playwright relié à WebView2 par CDP (ou `tauri-driver`) pour des tests de fumée de l'application réelle. |
| **Avertissement SmartScreen** sans signature. | Faible en V1 | Documenté (A11). |
| **Périmètre très large** pour un MVP. | Élevé | Découpage strict en lots (§10). Aucun lot ne commence tant que le précédent a une anomalie bloquante. |

---

## 4. Architecture proposée

### 4.1. Vue d'ensemble

```
┌───────────────────────────── Processus WebView2 (frontend) ─────────────────────────────┐
│  React + TypeScript                                                                     │
│  ┌──────────────┐  ┌───────────────────────────────┐  ┌──────────────────────────────┐  │
│  │ ui/          │  │ features/                     │  │ core/  (TS pur, sans React)  │  │
│  │ design system│→ │ profil, cv, editeur, offres,  │→ │ modèle CV, correspondance,   │  │
│  │ composants   │  │ candidatures, tableau de bord │  │ règles ATS, dates, scoring   │  │
│  └──────────────┘  └──────────────┬────────────────┘  └──────────────────────────────┘  │
│                                   │ appels IPC typés (commandes Tauri)                  │
└───────────────────────────────────┼─────────────────────────────────────────────────────┘
┌───────────────────────────────────┼──────── Processus Rust (Tauri) ─────────────────────┐
│  commands/  ← validation de toutes les entrées (serde + règles)                         │
│  ├─ db/        SQLite (rusqlite), dépôts, migrations, transactions                      │
│  ├─ render/    Typst → SVG (aperçu) / PDF (export) + détection des problèmes de page    │
│  ├─ import/    validation des fichiers, extraction DOCX                                 │
│  ├─ backup/    sauvegarde, restauration, chiffrement (age)                              │
│  ├─ secrets/   Gestionnaire d'identification Windows (keyring)                          │
│  └─ ai/        fournisseurs IA (HTTP) — les clés ne quittent jamais Rust                │
└─────────────────────────────────────────────────────────────────────────────────────────┘
```

### 4.2. Répartition des responsabilités

- **`src/core` (TypeScript pur)** contient la logique métier : modèle de document CV, moteur de correspondance, score, règles ATS et contrôles de dates. Il n'importe ni React ni Tauri (règle vérifiée par le lint). Il est testé avec Vitest et pourra servir à une future console web (Phase 4).
- **Rust** contient tout ce qui touche au système et à la sécurité : persistance, fichiers, rendu, secrets, réseau IA. Le frontend n'a **aucun accès direct** au système de fichiers ni au réseau.
- **Un dépôt unique, une seule application**, sans monorepo multi-paquets (principe KISS) :

```
CV-STRATEGIST/
├─ src/                 # frontend
│  ├─ core/             # logique métier pure
│  ├─ features/         # écrans par module
│  ├─ ui/               # design system
│  └─ lib/ipc.ts        # client IPC typé
├─ src-tauri/
│  ├─ src/{commands,db,render,import,backup,secrets,ai}/
│  ├─ migrations/       # SQL versionné
│  ├─ templates/        # modèles Typst (.typ) + polices OFL
│  └─ capabilities/     # permissions Tauri minimales
├─ tests/{e2e,ats-corpus,fixtures}/
└─ docs/ + README, ARCHITECTURE, DECISIONS, TASKS, TEST_PLAN, SECURITY, CHANGELOG…
```

### 4.3. Choix du moteur de rendu : Typst (décision clé, validée en Phase 0)

| Critère | **Typst embarqué (recommandé)** | HTML/CSS + impression PDF WebView2 | @react-pdf/renderer |
|---|---|---|---|
| Aperçu = export | ✅ même moteur (SVG pour l'aperçu, PDF pour l'export) | ✅ même moteur | ⚠️ aperçu via un lecteur PDF |
| Pagination et sauts de page | ✅ natifs, avec positions interrogeables | ⚠️ CSS paged media limité | ⚠️ |
| Détection débordement / page presque vide | ✅ par introspection de la mise en page | ❌ difficile | ⚠️ |
| Texte sélectionnable, polices embarquées | ✅ | ✅ | ✅ |
| Rendu identique quelle que soit la machine | ✅ | ⚠️ dépend de la version de WebView2 | ✅ |
| Coût | Modèles à écrire en langage Typst, API 0.x | Accès natif WebView2 à coder en Rust | Typographie limitée |

Les modèles reçoivent le CV sous forme de **données JSON** et ne contiennent aucune donnée en dur. C'est ce qui rend un même CV rendable avec n'importe quel modèle.

---

## 5. Bibliothèques envisagées

Toutes sous licence permissive. Versions relevées le 15/12/2026, à figer en Phase 0.

**Frontend**

| Rôle | Bibliothèque | Version | Licence |
|---|---|---|---|
| Shell desktop | Tauri (`@tauri-apps/cli`, `@tauri-apps/api`) | 2.13 | MIT / Apache-2.0 |
| UI | React | 19.3 | MIT |
| Langage | TypeScript | 7.0 (voir risques) | Apache-2.0 |
| Build | Vite | 8.4 | MIT |
| Styles | Tailwind CSS | 4.3 | MIT |
| Composants | shadcn/ui (Radix UI) — code copié dans le projet | — | MIT |
| Routage | React Router | 8.5 | MIT |
| Données asynchrones / cache IPC | TanStack Query | 5.108 | MIT |
| État de l'éditeur (annuler/rétablir) | Zustand + historique de commandes maison | 5.1 | MIT |
| Glisser-déposer accessible au clavier | dnd-kit | 6.3 | MIT |
| Validation des schémas | Zod | 4.6 | MIT |
| Extraction PDF (import) | pdf.js (`pdfjs-dist`) dans un Web Worker, `isEvalSupported: false` | 6.5 | Apache-2.0 |
| Export DOCX | `docx` | 9.16 | MIT |
| Tests | Vitest 5.1, Playwright 1.66, axe-core (accessibilité) | — | MIT / Apache-2.0 |

**Rust**

| Rôle | Crate | Version |
|---|---|---|
| Base de données | `rusqlite` (SQLite embarqué, `bundled`) + `rusqlite_migration` | 0.44 / 2.9 |
| Rendu | `typst` (+ `typst-as-lib` si sa version est compatible) | 0.15 / 0.18 |
| Secrets | `keyring` (Gestionnaire d'identification Windows) | 4.2 |
| HTTP IA | `reqwest` (rustls, délais d'expiration) | 0.13 |
| Import DOCX | `zip` + `quick-xml`, avec des limites explicites | 9.9 / 0.42 |
| Chiffrement des sauvegardes | `age` (phrase de passe, scrypt) | 0.13 |
| Sérialisation | `serde`, `serde_json` | 1.0 |
| Plugins Tauri | `tauri-plugin-dialog`, `tauri-plugin-log` | 2.9 / 2.10 |

**Polices :** Inter, Source Sans 3 et IBM Plex (licence OFL), embarquées dans les modèles.

**Volontairement exclus :** plugin shell, plugin fs générique (pas d'accès libre au disque), ORM, bibliothèque de graphiques lourde, tout service de télémétrie.

---

## 6. Modèle de données (SQLite)

**Conventions :**
- identifiants **UUID v7** (texte, stables et triables) ;
- dates `created_at` / `updated_at` en ISO 8601 UTC ;
- `PRAGMA foreign_keys = ON`, mode WAL ;
- contraintes `CHECK` sur toutes les énumérations ;
- dates partielles gérées par `date_precision` (`day | month | year | unknown`), parce qu'un CV porte souvent « 2023 » ou « mars 2023 ».

### 6.1. Profil maître

| Table | Champs principaux |
|---|---|
| `user_profile` (1 ligne) | first_name, last_name, headline, current_status, field, career_summary, sought_position_types, mobility, availability, photo_path |
| `contact_item` | profile_id, kind (`email, phone, city, country, linkedin, github, portfolio, website`), value, sort_order |
| `education` | institution, degree, specialty, start/end + precision, location, description, status (`obtained, in_progress, interrupted`) |
| `experience` | kind (`job, internship, apprenticeship, academic_project, personal_project, volunteer, freelance`), organization, title, contract_type, start/end, location, tools |
| `experience_item` | experience_id, kind (`mission, responsibility, achievement, result`), text, sort_order. **Un élément par ligne**, pour pouvoir sélectionner et reformuler chaque élément dans un CV. |
| `skill` | name, category (`technical, it, business, organizational, behavioral`), declared_level (`beginner … expert`), mastery_status (`theoretical, lab, project, professional, learning`), usage_context |
| `skill_evidence` | skill_id, source_type (`experience, project, education, certification`), source_id : **le justificatif** d'une compétence |
| `certification` | name, issuer, date, duration, credential_id, verification_url, status (`obtained, in_progress, planned`) |
| `project` | name, kind (`personal, academic`), status (`in_development, completed, abandoned`), goal, context, description, technologies, contributions, results, repo_url, demo_url |
| `language` | name, overall_level, cefr_listening, cefr_speaking, cefr_reading, cefr_writing (`A1…C2` ou NULL), certification |
| `missing_info` | entity_type, entity_id, field, note : la rubrique « Informations à compléter » |
| `translation` (Phase 3) | entity_type, entity_id, field, lang, text |

### 6.2. Offres et correspondance

| Table | Champs principaux |
|---|---|
| `job_target` | title, sector, experience_level, contract_type, location, description, expected_skills/tools/certifications (JSON) |
| `job_offer` | target_id?, source_type (`paste, pdf, docx, manual`), raw_text, file_sha256, title, company, location, contract_type, experience_level, analyzed_at |
| `job_requirement` | offer_id, category (`skill, tool, technology, certification, degree, language, quality, mission`), text, normalized_term, importance (`mandatory, desired, complementary, to_confirm`), origin (`rule, ai, user`) |
| `match_result` | offer_id, profile_fingerprint, weights (JSON), score, breakdown (JSON), created_at |
| `match_item` | match_id, requirement_id, match_type (`direct, transferable, partial, absent, to_confirm`), evidence_refs (JSON), explanation |

### 6.3. CV, versions, ATS

| Table | Champs principaux |
|---|---|
| `template` | key, name, ats_level (`safe, caution`), version. Les fichiers `.typ` sont livrés avec l'application. |
| `cv_document` | title, target_id?, offer_id?, template_id, layout (JSON : marges, polices, couleurs, espacements), contact_visibility (JSON), language |
| `cv_section` | cv_id, kind, title, sort_order, visible |
| `cv_entry` | section_id, source_type, source_id, sort_order, visible, override_text?. C'est le **lien vers le profil** : jamais de copie silencieuse. |
| `text_proposal` | cv_entry_id, field, original_text, proposed_text, final_text, origin (`rule, ai`), source_refs (JSON), status (`pending, accepted, rejected, edited`). Il porte le triptyque « initial / proposé / retenu ». |
| `cv_version` | cv_id, label, snapshot (JSON : contenu résolu et mise en page), created_at. **Immuable.** |
| `ats_report` | cv_version_id, scores (JSON), findings (JSON), extracted_text |

### 6.4. Candidatures et paramètres

| Table | Champs principaux |
|---|---|
| `application` | company, position, location, contract_type, offer_url, applied_at, cv_version_id, cover_letter_path, status (9 valeurs du §8), notes, follow_up_date, next_action |
| `application_event` | application_id, type, date, note |
| `ai_consent_log` | timestamp, provider, data_categories, purpose. Journal **local** de ce qui a été envoyé, pour la transparence. |
| `app_settings` | key, value (JSON) |

Le schéma SQL détaillé et le diagramme ER seront produits dans `docs/DATABASE_DESIGN.md` au lot correspondant.

---

## 7. Stratégie d'import et d'export

### 7.1. Import (CV et offres)

1. **Sélection** par la boîte de dialogue native. Rust lit le fichier : le frontend ne reçoit jamais de chemin arbitraire.
2. **Validation** :
   - taille ≤ 10 Mo ;
   - **signature binaire** vérifiée (`%PDF-` ; archive ZIP contenant `word/document.xml`), sans se fier à l'extension ;
   - pour le DOCX : nombre d'entrées, taille décompressée totale (protection contre les « zip bombs ») et délai maximal limités ;
   - refus des fichiers chiffrés, avec un message clair.
3. **Extraction** :
   - PDF : pdf.js dans un Worker, en conservant les positions pour reconstituer l'ordre de lecture et les colonnes ;
   - DOCX : `zip` + `quick-xml` côté Rust (paragraphes, styles de titres, tableaux) ;
   - TXT : décodage UTF-8, avec détection de Windows-1252.
4. **Analyse** dans `core/import` : détection des rubriques (dictionnaire de titres FR/EN), des coordonnées (e-mail, téléphone, URL), des dates (mois français, « aujourd'hui », « présent »), découpage en expériences, formations et compétences, avec un **score de confiance** par champ.
5. **Écran de revue** : chaque élément proposé est éditable et peut être accepté ou rejeté. Les incohérences (dates qui se chevauchent, fin avant début) sont signalées.
6. **Enregistrement** dans le profil uniquement après validation explicite, en une transaction.

Un PDF scanné (sans texte) est détecté et signalé. L'OCR est reporté à plus tard.

### 7.2. Export

- **PDF** : compilation Typst du modèle choisi à partir du JSON du CV. Texte sélectionnable, polices embarquées, métadonnées (titre, auteur). Les liens deviennent cliquables.
- **Contrôle automatique après export** : le PDF produit est relu avec pdf.js, puis le texte extrait et son ordre de lecture sont comparés au contenu attendu. Le résultat alimente le rapport ATS.
- **DOCX** : généré avec `docx` à partir du **même modèle de document**, avec de vrais styles Word (Titre 1, Titre 2, listes), sans zones de texte. Il reste modifiable.
- **Aperçu** : Typst rend en SVG, page par page. La recompilation est différée (environ 150 ms) pendant la frappe. Les problèmes de mise en page (débordement, page presque vide, police < 9 pt, orphelin de titre) sont détectés par introspection des positions.

---

## 8. Stratégie de stockage

- **Emplacement** : `%APPDATA%\<identifiant-app>\` (base `cv-strategist.db`, dossiers `photos/`, `attachments/`, `logs/`, `backups/`).
- **Intégrité** :
  - transactions pour toute opération multi-tables ;
  - migrations versionnées, embarquées et appliquées au démarrage, **avec copie de sauvegarde automatique avant chaque migration** ;
  - `PRAGMA integrity_check` lancé au démarrage s'il y a un doute (fermeture anormale).
- **Sauvegarde automatique** des saisies (délai court après la dernière frappe). L'éditeur n'enregistre jamais un état partiellement invalide.
- **Sauvegarde manuelle** : un fichier `.cvsbackup`, qui est une archive contenant une copie cohérente de la base (`VACUUM INTO`), les photos, les pièces jointes et un manifeste (version du schéma, date, empreintes). Il peut être chiffré par phrase de passe (`age`).
- **Restauration** : vérification du manifeste et des empreintes, puis contrôle d'intégrité, puis **remplacement atomique**, en conservant l'ancienne base jusqu'au succès.
- **Export des données** au format JSON lisible (portabilité).
- **Suppression totale** : confirmation renforcée (saisie d'un mot), qui efface aussi les clés API stockées.
- **Journaux** : rotation, niveau `info`, **aucune donnée personnelle** (identifiants techniques uniquement), en local seulement.

---

## 9. Stratégie IA

- **Désactivée par défaut.** Elle s'active dans les Paramètres avec une explication claire.
- **Couche d'abstraction** en Rust : une interface `AiProvider` avec deux implémentations initiales.
  1. **API compatible OpenAI** : couvre OpenAI, Mistral, et des modèles locaux comme Ollama ou LM Studio, ce qui ouvre la voie au « modèle local ».
  2. **API Anthropic.**

  Le fournisseur, l'URL et le modèle sont configurés par l'utilisateur : aucun nom de modèle n'est codé en dur.
- **Clé API** saisie dans l'application puis stockée dans le **Gestionnaire d'identification Windows**. Elle n'est jamais renvoyée au frontend ni écrite dans les journaux. Un bouton « Tester la clé » gère les erreurs (clé invalide, quota, réseau).
- **Consentement** : avant chaque envoi, une fenêtre montre **exactement** les données transmises. Le choix peut être mémorisé par fournisseur et par type de tâche. **Minimisation** : nom, e-mail, téléphone et adresse ne sont **jamais** envoyés. Chaque envoi est inscrit dans `ai_consent_log`.
- **Protection contre l'injection de prompt** : le texte de l'offre est transmis comme une donnée délimitée, et les consignes système précisent qu'il ne contient aucune instruction. La sortie est en **JSON imposé**, validé par schéma. Une réponse hors schéma est rejetée.
- **Protection contre les hallucinations**, appliquée **après** l'IA par du code déterministe :
  1. chaque proposition doit citer ses sources (`source_refs` vers des éléments du profil), sinon elle est rejetée ;
  2. **contrôle des chiffres** : tout nombre, pourcentage ou date absent des sources fait bloquer la proposition ;
  3. **contrôle des entités** : un outil, une certification ou un diplôme absent du profil est signalé ;
  4. le niveau et le statut d'une compétence ne peuvent pas être relevés ;
  5. tout arrive en `text_proposal` au statut `pending`, avec une vue comparative initial / proposé / retenu.
- **Fiabilité** : délai d'expiration, une seule nouvelle tentative (erreurs 429 et 5xx, avec attente croissante), bouton d'annulation, message clair et fonctionnement dégradé sans IA.
- **Analyse d'offres** : le moteur de règles tourne **toujours**. L'IA vient seulement l'enrichir, et ses ajouts sont marqués `origin = ai`.

---

## 10. Découpage du MVP

### Phase 0 — Preuve technique (lots courts, jetables si nécessaire)

| Lot | Contenu |
|---|---|
| P0.1 | Installation de la chaîne (Rust, MSVC Build Tools). Création du projet Tauri 2 + React + TS + Vite + Tailwind. Lint et formatage. |
| P0.2 | SQLite : migration, CRUD d'une entité via commande IPC typée, transaction, test Rust. |
| P0.3 | Typst : un modèle → aperçu SVG dans l'interface + export PDF. Mesure de latence. Détection d'un débordement. |
| P0.4 | Contrôle ATS : relecture du PDF exporté avec pdf.js et vérification de l'ordre de lecture, des accents et des liens. |
| P0.5 | Export DOCX du même document. Ouverture dans Word ou LibreOffice. |
| P0.6 | Import PDF et DOCX avec validation des fichiers (malformé, trop gros, extension trompeuse). |
| P0.7 | Lecture et écriture d'un secret dans le Gestionnaire d'identification Windows. |
| P0.8 | Playwright : un test E2E avec IPC simulé et un test de fumée sur l'application réelle. |
| P0.9 | Installateur NSIS/MSI, installation sur Windows 10 et 11 propres (machine virtuelle). |

**Livrable :** un rapport de preuve technique (`docs/POC_REPORT.md`) avec des mesures réelles, puis la décision définitive sur l'architecture, consignée dans `DECISIONS.md`.

### Phase 1 — MVP

| Lot | Contenu |
|---|---|
| L1 | Design system (jetons, typographie, composants de base, états) + structure de l'application (menu latéral, navigation au clavier, 1366×768). |
| L2 | Profil maître : identité, contacts, présentation. |
| L3 | Formations et expériences (avec éléments détaillés et types d'expérience). |
| L4 | Compétences avec justificatifs, certifications, projets, langues (CECRL). |
| L5 | Profil de démonstration (§15) et rubrique « Informations à compléter ». |
| L6 | Création manuelle d'un CV : sélection et ordre des sections et des éléments, visibilité des contacts. |
| L7 | Trois modèles : **ATS minimaliste** (par défaut), **Professionnel moderne**, **Étudiant / Junior**. |
| L8 | Éditeur : aperçu en direct, glisser-déposer, mise en page, annuler/rétablir, sauvegarde automatique, alertes de mise en page. |
| L9 | Versions, duplication, historique. |
| L10 | Export PDF et DOCX finalisé. |
| L11 | Import de CV avec écran de validation. |
| L12 | Contrôles ATS de base : structure, coordonnées, titres, dates, texte extrait. |
| L13 | Sauvegarde, restauration, export JSON, suppression des données. |
| L14 | Paquet d'installation, README, documentation utilisateur, rapport de tests. |

**Critère de réussite (cahier des charges) :** créer son profil et produire un CV professionnel **sans Internet et sans clé API**.

**Hors MVP** : analyse d'offres, correspondance, génération ciblée (Phase 2) ; IA, traduction, candidatures, tableau de bord (Phase 3) ; synchronisation et web (Phase 4).

> Suggestion à discuter : le **suivi des candidatures** est simple et utile. Il pourrait remonter en fin de Phase 1 si vous le souhaitez, ce qui ne remet pas en cause la règle du MVP fiable.

---

## 11. Plan de tests

| Niveau | Outil | Ce qui est testé |
|---|---|---|
| Unitaires métier | Vitest | Dates partielles et chronologie, règles ATS, score et redistribution des pondérations, correspondance, contrôles anti-hallucination, analyse d'import |
| Unitaires Rust | `cargo test` | Dépôts, migrations (y compris montée de version sur une base existante), validation des fichiers, sauvegarde et restauration, chiffrement |
| Intégration | `cargo test` sur base temporaire | Commandes IPC de bout en bout, transactions, interruption simulée pendant une sauvegarde |
| Composants / UI | Vitest + Testing Library + axe-core | États (vide, chargement, erreur, désactivé), formulaires, accessibilité |
| E2E | Playwright | Parcours du §17.1 : profil vide puis complet, CV, duplication, export, sauvegarde et restauration |
| Corpus ATS | script + pdf.js | Le §17.2 : une et deux colonnes, icônes, liens, deux pages, accents, ordre de lecture, coordonnées, sur chaque modèle |
| Sécurité | tests dédiés | Le §17.3 : fichier malformé, trop volumineux, extension trompeuse, injection dans une offre, clé invalide, coupure réseau, suppression des données ; vérification de l'absence de données personnelles dans les journaux |
| UX / visuel | Playwright (captures) + vérification manuelle | 1366×768, 1920×1080, mise à l'échelle 125 % et 150 %, redimensionnement, navigation au clavier, contraste AA |

Les résultats réels sont consignés dans `TEST_PLAN.md` et dans les rapports de lot. Une tâche n'est cochée dans `TASKS.md` qu'après vérification.

---

## 12. Critères de validation de la preuve technique

La Phase 0 est validée si **tous** les points suivants sont démontrés et mesurés :

1. L'application Tauri démarre sous Windows 11. L'installateur produit s'installe et se désinstalle proprement sur Windows 10 et 11 64 bits.
2. Une entité est créée, lue, modifiée et supprimée dans SQLite via IPC. Une migration s'applique. Les données survivent à un redémarrage.
3. L'aperçu Typst se met à jour en **moins de 300 ms** pour un CV de deux pages après une modification de texte (mesuré sur ce poste).
4. Le PDF exporté est **visuellement identique** à l'aperçu (comparaison des captures) et son texte est **sélectionnable**. L'extraction par pdf.js restitue l'ordre de lecture attendu, avec les accents.
5. Un débordement de page et une page presque vide sont **détectés automatiquement**.
6. Le DOCX exporté s'ouvre dans Word ou LibreOffice, reste modifiable, utilise les styles de titres et contient tout le contenu.
7. L'import d'un PDF et d'un DOCX de test restitue le texte. Les fichiers malformés, trop gros ou à extension trompeuse sont **refusés proprement**.
8. Un secret est écrit dans le Gestionnaire d'identification Windows puis relu, sans jamais transiter par le frontend.
9. Un test Playwright passe sur le frontend et un test de fumée passe sur l'application réelle.
10. Taille de l'installateur et mémoire au repos mesurées et consignées (pour information, sans seuil bloquant).

En cas d'échec des points 3 à 5, on passe à l'alternative HTML/CSS + impression PDF de WebView2 et la décision est documentée.

---

## 13. UX et direction visuelle

Cette section répond au §20 de `CLAUDE.md` (politique de design du projet). Elle est volontairement courte : le détail (`PRODUCT_BRIEF.md`, `UX_ARCHITECTURE.md`, `VISUAL_DIRECTION.md`, `DESIGN_TOKENS.md`) sera produit au lot L1, après votre choix.

### 13.1. Utilisateurs et tâches clés

- **Profils :** étudiants, jeunes diplômés, professionnels expérimentés, personnes en reconversion. L'aisance numérique varie beaucoup. L'usage est **épisodique mais intense** : de longues sessions de saisie au départ, puis des sessions courtes à chaque offre.
- **Tâches les plus fréquentes et les plus engageantes :**
  1. adapter un CV existant à une nouvelle offre ;
  2. compléter ou corriger le profil maître ;
  3. relire et exporter un CV ;
  4. suivre où en est chaque candidature.
- **Besoin dominant :** la **confiance**. Il faut voir d'où vient chaque phrase du CV, ce qui est proposé et ce qui est validé, et savoir que rien n'est envoyé sans accord. C'est un outil d'**édition et de comparaison**, pas un tableau de bord de surveillance.

### 13.2. Structure UX proposée

- **Menu latéral** du §10.2, **regroupé par intention** pour éviter 8 entrées à plat :
  - *Préparer* : Profil, Objectifs ;
  - *Produire* : Mes CV, Nouveau CV, Modèles ;
  - *Postuler* : Analyse d'offre, Candidatures ;
  - en pied de menu : Tableau de bord, Paramètres.
- **Profil maître** : une liste de rubriques à gauche, le formulaire au centre et un indicateur de complétude par rubrique. Il signale aussi les champs « à compléter » **sans culpabiliser**.
- **Éditeur de CV** : trois zones.
  1. Structure (sections et éléments, réordonnables).
  2. Contenu (édition et propositions).
  3. Aperçu paginé, fidèle à l'export.

  À 1366 px, l'aperçu passe dans un onglet ou un panneau repliable plutôt que de rétrécir.
- **Propositions (règles ou IA)** : présentées comme des **modifications à relire**, à la manière d'une revue de code : texte barré et ajouté, source citée, boutons Accepter / Modifier / Refuser. Jamais d'application silencieuse.
- **Correspondance avec une offre** : un **tableau** des exigences (importance, type de correspondance, preuve). Il convient mieux que des cartes pour comparer. Les exigences obligatoires absentes restent épinglées en haut.

### 13.3. Trois directions visuelles

| | **A — « Dossier »** (recommandée) | B — « Atelier » | C — « Console » |
|---|---|---|---|
| Concept | Le bureau d'un conseiller carrière : papier, annotations, pièces justificatives. Le **document** est au centre. | Un outil de création (type éditeur de mise en page) : panneaux, inspecteur de propriétés, manipulation directe. | Un outil d'analyse dense (type outil GRC ou SOC) : tableaux, statuts, sévérités. |
| Ton | Calme, sérieux, rassurant, éditorial | Créatif, précis, « pro » | Technique, efficace, factuel |
| Couleur | Fond chaud très clair (papier), texte encre, **un seul accent** (bleu encre ou vert sapin) ; couleurs sémantiques sobres | Gris neutres, accent vif pour la sélection | Interface sombre ou neutre, couleurs de statut fortes |
| Typographie | Sans-serif lisible pour l'interface (Source Sans 3 ou Inter) + **serif** pour titres et aperçu (Source Serif) | Une seule sans-serif, chiffres tabulaires | Sans-serif + monospace pour les données |
| Densité | Moyenne, aérée dans les formulaires | Élevée dans l'éditeur | Élevée partout |
| Surfaces | Peu de cartes, des **séparateurs fins**, rayon 4-6 px, ombres réservées aux superpositions (aperçu de page, dialogues) | Panneaux juxtaposés, bordures | Grilles, tableaux |
| Forces | Correspond à l'objet (un document) et au besoin de confiance. Accessible aux non-techniciens. Se démarque des modèles SaaS génériques. | Excellente pour l'éditeur | Excellente pour l'analyse d'offres |
| Risques | Peut paraître « austère » si mal dosée | Intimidante pour un étudiant, moins adaptée aux formulaires du profil | Inadaptée au grand public, très éloignée du ton « carrière » |

**Recommandation : A « Dossier »**, avec en plus la rigueur de B dans l'éditeur (panneau de propriétés) et les tableaux de C dans l'analyse d'offres. Le produit manipule des **documents personnels** et doit inspirer confiance à des profils variés. Une interface sombre ou très technique exclurait une partie du public.

### 13.4. Fondations du design system (lot L1)

- **Jetons centralisés** en variables CSS, déclarées dans la configuration Tailwind v4 : couleurs sémantiques (fond, surfaces, texte, bordure, focus, succès, avertissement, danger, info), échelle d'espacement de base 4 px, rayons (2 / 4 / 6 px), deux niveaux d'ombre, échelle typographique (12 → 28 px pour l'interface).
- **Icônes :** une seule famille (Lucide, licence ISC), toujours accompagnées d'un libellé sauf convention universelle.
- **Mouvement :** transitions de 120 à 200 ms limitées aux changements d'état. `prefers-reduced-motion` est respecté.
- **Accessibilité :** contraste AA vérifié pour chaque paire de jetons, focus visible de 2 px, statuts toujours accompagnés d'un texte ou d'une icône (jamais la couleur seule).
- **Thème sombre :** hors MVP (non demandé dans le cahier).

### 13.5. Validation visuelle

Captures réelles de l'application à 1366×768 et 1920×1080, à 100 %, 125 % et 150 %. Revue « anti-modèle » (§16 de `CLAUDE.md`) à la fin de chaque lot d'interface.

---

## 14. Décisions attendues de votre part

1. **Validation de l'architecture** (Tauri 2 + React + Rust + SQLite + **Typst** pour le rendu).
2. **Direction visuelle** : A « Dossier » (recommandée), B ou C.
3. **A8** : vos données personnelles de démonstration restent-elles hors du dépôt GitHub ? Le dépôt est-il public ?
4. **A10** : licence du projet (propriétaire, MIT, autre).
5. **Installation des prérequis** (Rust et Visual Studio Build Tools), à faire par vous au début de la Phase 0. Je fournirai les commandes exactes.
6. Le reste des choix par défaut du §2, sauf objection.
