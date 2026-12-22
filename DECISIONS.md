# Journal des décisions — CV Strategist

Format : une entrée par décision, la plus récente en bas. Une décision révisée n'est pas effacée : une nouvelle entrée la remplace et la cite.

---

## D-001 — Architecture générale (15/12/2026)

**Statut :** confirmée par la preuve technique (`docs/POC_REPORT.md`, 16/12/2026), sous réserve du test d'installation sur Windows 10 et 11 vierges.

**Décision :** application de bureau **Tauri 2** (Rust) avec un frontend **React + TypeScript + Vite + Tailwind CSS**, stockage **SQLite** (`rusqlite`), le tout local-first.

**Raisons :** installateur léger, WebView2 déjà présent sous Windows 10/11, frontière de sécurité nette entre l'interface et le système (le frontend n'accède ni au disque ni au réseau), aucun serveur requis.

**Alternative écartée :** Electron. Il est plus lourd, et le cahier des charges ne l'autorise qu'en cas de besoin technique avéré.

**Référence :** `PROPOSITION_TECHNIQUE.md` §4.

## D-002 — Moteur de rendu des CV : Typst embarqué (15/12/2026)

**Statut :** confirmée (`docs/POC_REPORT.md`) : critères 3 à 5 atteints (aperçu en 15 à 50 ms pour un seuil de 300 ms).

**Décision :** Typst (crate Rust) produit **à la fois** l'aperçu (SVG) et l'export PDF.

**Raisons :** un moteur unique garantit que l'aperçu correspond au PDF. Typst gère la pagination nativement et permet de détecter débordements et pages presque vides. Le rendu est identique d'une machine à l'autre.

**Repli prévu :** HTML/CSS + impression PDF de WebView2.

## D-003 — Répartition de la logique (15/12/2026)

**Statut :** validée.

**Décision :** la logique métier pure (correspondance, score, règles ATS, dates) vit dans `src/core` en TypeScript, sans dépendance à React ni à Tauri. Tout ce qui touche au système (fichiers, base, rendu, secrets, réseau IA) est en Rust.

**Raison :** logique testable en isolation, réutilisable plus tard par une console web, et clés API jamais exposées au frontend.

## D-004 — Direction visuelle « Dossier » (15/12/2026)

**Statut :** validée.

**Décision :** direction A « Dossier » (`PROPOSITION_TECHNIQUE.md` §13.3) : fond clair et chaud, texte encre, un seul accent, peu de cartes, séparateurs fins. On y ajoute un panneau de propriétés dans l'éditeur et des tableaux pour l'analyse d'offres.

## D-005 — Données personnelles hors du dépôt (15/12/2026)

**Statut :** validée.

**Décision :** les données réelles du profil de démonstration (§15 du cahier) vivent dans `seed/demo-profile.local.json`, **exclu de git**. Seul un exemple anonymisé est versionné.

## D-006 — Choix par défaut des points ambigus (15/12/2026)

**Statut :** validés tels que proposés dans `PROPOSITION_TECHNIQUE.md` §2 (A1 à A15).

## D-007 — Licence (15/12/2026)

**Statut :** **non décidée.** Tant qu'aucun fichier `LICENSE` n'existe, le code est « tous droits réservés ». Seules des dépendances sous licence permissive sont acceptées (MIT, Apache-2.0, BSD, ISC, OFL pour les polices).

## D-008 — Migrations SQLite maison plutôt que `rusqlite_migration` (16/12/2026)

**Statut :** validée (P0.2).

**Décision :** un gestionnaire de migrations d'environ 30 lignes (`src-tauri/src/db/migrations.rs`), fondé sur `PRAGMA user_version`. Chaque migration et la mise à jour de version s'appliquent dans une même transaction. Une base plus récente que l'application est refusée, sans tentative de rétrogradation.

**Raison :** `rusqlite_migration` 2.9 exige `rusqlite` 0.43, incompatible avec `rusqlite` 0.44 (conflit sur la bibliothèque native `sqlite3`). Le besoin est simple ; une dépendance de moins.

**Règle :** une migration publiée n'est jamais modifiée ; on en ajoute une nouvelle.

## D-009 — Polices provisoires du rendu (16/12/2026)

**Statut :** remplacée par D-022 (L7).

**Décision :** la preuve technique utilise les polices fournies par `typst-assets` (Libertinus Serif notamment, licence OFL), embarquées dans l'exécutable.

**À revoir :** `typst-assets` embarque aussi des polices inutiles pour un CV (mathématiques, Foxit), ce qui alourdit l'exécutable. Au lot L7, on n'embarquera que les fichiers des polices retenues (par exemple Source Sans 3 / Source Serif 4, OFL), via `include_bytes!`.

## D-010 — Optimisation des dépendances en mode développement (16/12/2026)

**Statut :** validée (P0.3).

**Décision :** `[profile.dev.package."*"] opt-level = 2`. Sans optimisation, Typst est trop lent pour juger l'aperçu en développement. Le code du projet reste en `opt-level = 0` pour que les recompilations restent rapides.

**Coût :** la toute première compilation prend environ 6 minutes ; les suivantes ne recompilent que le projet.

## D-011 — Export DOCX généré côté interface, validé côté Rust (16/12/2026)

**Statut :** validée (P0.5).

**Décision :** le `.docx` est construit dans l'interface avec la bibliothèque `docx` 9.17 (licence MIT, dépendances `fflate` et `nanoid`, 0 vulnérabilité connue), chargée à la demande. Il part des mêmes données (`CvRenderData`) que le PDF. Rust reçoit les octets bruts (commande `cv_save_docx`) et vérifie qu'il s'agit d'une archive Word plausible (signature ZIP, parties obligatoires, au plus 10 Mo) avant d'écrire. Le chemin d'enregistrement vient uniquement de la boîte de dialogue native.

**Raison :** il n'existe pas de crate Rust d'écriture DOCX aussi complète et maintenue ; `docx` produit des styles Word natifs, de vraies listes et des liens. La validation côté Rust empêche d'écrire un contenu arbitraire sur le disque.

**Règles de structure (ATS) :** Titre 1 pour le nom, Titre 2 pour les rubriques, listes Word natives, langue déclarée, aucun tableau, aucune zone de texte, aucune image ; la période est alignée par une tabulation.

**Fidélité :** la mise en forme est proche du PDF, pas identique. La police est Cambria, installée avec Office, pour que le document s'affiche pareil sur un autre poste ; elle sera revue avec les polices du PDF au lot L7 (D-009).

## D-012 — Import : Rust valide, pdf.js extrait le PDF (16/12/2026)

**Statut :** validée (P0.6).

**Décision :**
- Le fichier est choisi dans la boîte de dialogue native et **lu par Rust** : l'interface ne fournit jamais de chemin. La lecture est bornée à 10 Mo, même si le fichier grossit pendant la lecture.
- Le type est établi par la **signature binaire**. Une extension qui contredit le contenu est refusée (`extension_mismatch`), tout comme une extension connue sans la signature attendue (`malformed`). Le conteneur OLE est reconnu : `.docx` chiffré par mot de passe (`encrypted`) ou ancien `.doc` (`legacy_doc`).
- **DOCX** : extraction en Rust (`zip` 9.9 sans fonctions par défaut, `quick-xml` 0.42, licences MIT). Limites : 1 000 entrées, 100 Mo décompressés annoncés, 20 Mo réellement lus pour `word/document.xml` (protège même si l'archive ment sur les tailles). Aucune DTD ni entité externe n'est résolue.
- **TXT** : UTF-8 (avec ou sans BOM), UTF-16 avec BOM, sinon Windows-1252 ; un octet nul signale un binaire renommé.
- **PDF** : Rust valide puis conserve les octets en mémoire (un seul import en attente). L'interface les récupère une seule fois et pdf.js en extrait le texte (même extracteur que la relecture ATS, P0.4). Un mot de passe donne `encrypted`. Un document sans texte est signalé comme probablement scanné ; l'OCR est reporté.
- Le journal ne contient que la taille et le code de refus, jamais le nom du fichier ni son contenu.

**Limites connues :** ordre de lecture des PDF en colonnes non traité (heuristiques prévues au lot L11) ; rien n'est encore enregistré dans le profil (écran de validation au lot L11).

## D-013 — Clé d'API dans le Gestionnaire d'identification Windows (16/12/2026)

**Statut :** validée (P0.7).

**Décision :** `keyring-core` 1.1 et `windows-native-keyring-store` 1.1 (licences MIT ou Apache-2.0), utilisés directement plutôt que la méta-bibliothèque `keyring` 4.2, qui embarque aussi les coffres macOS et Linux. La clé est un identifiant **générique** nommé `CV Strategist/ai-api-key`, avec la persistance **« ordinateur local »** : elle ne suit pas un profil itinérant d'entreprise.

**Règles :**
- La valeur n'est **jamais renvoyée** à l'interface. Les commandes (`api_key_status`, `api_key_save`, `api_key_delete`) ne renvoient que la présence de la clé et ses 4 derniers caractères (et seulement pour une clé d'au moins 16 caractères), pour que l'on reconnaisse quelle clé est enregistrée.
- La valeur n'apparaît ni dans les journaux ni dans les erreurs ; seul le type d'échec du coffre est journalisé.
- Les copies en mémoire côté Rust sont effacées après usage (`zeroize`).
- La lecture de la valeur (`Secrets::read`) n'est accessible qu'au code Rust, pour le futur appel au service d'IA.
- La saisie est contrôlée : non vide, au plus 512 caractères, sans espace ni caractère de contrôle.

**Limite :** la clé transite une fois par l'interface au moment de la saisie (inévitable). Le champ est de type mot de passe, sans saisie automatique, et il est vidé dès l'enregistrement.

## D-014 — Tests de bout en bout : Playwright, deux niveaux (16/12/2026)

**Statut :** validée (P0.8).

**Décision :** Playwright 1.66 (Apache-2.0) avec Microsoft Edge déjà installé (`channel: "msedge"`) : aucun navigateur n'est téléchargé. Les contrôles d'accessibilité automatiques utilisent `@axe-core/playwright` (MPL-2.0, outil de développement uniquement).

1. **IPC simulé** (`npm run e2e`, `e2e/mock`) : l'interface tourne dans Edge, et un faux processus natif remplace `window.__TAURI_INTERNALS__`. Il est piloté depuis Node, ce qui permet de simuler chaque état : erreurs, annulations, refus d'import, coffre inaccessible. Ces tests contrôlent aussi les règles WCAG 2.0 à 2.2 A/AA, l'ordre de tabulation et le focus visible.
2. **Application réelle** (`npm run e2e:app`, `e2e/app`) : l'exécutable de développement est lancé, puis piloté par le protocole de débogage de WebView2. Il tourne avec un dossier de données, un profil WebView2 et un nom de secrets temporaires, nettoyés à la fin, y compris les identifiants Windows.

**Isolement :** l'application lit `CV_STRATEGIST_DATA_DIR` et `CV_STRATEGIST_SECRET_NAMESPACE` **uniquement dans une version de développement** (`cfg(debug_assertions)`). La version livrée les ignore : elle ne peut pas être redirigée vers un autre dossier ou un autre coffre.

**Non couvert automatiquement :** les boîtes de dialogue natives de Windows (export, import), qui sont hors de la page. Elles ont été vérifiées par pilotage du bureau en P0.5 et P0.6, et leurs résultats (enregistré, annulé, refusé) sont simulés dans les tests IPC.

## D-015 — Installateurs : NSIS recommandé, français seul (16/12/2026)

**Statut :** validée (P0.9).

**Décision :** deux installateurs en français. **NSIS** est l'installateur recommandé : il installe pour l'utilisateur courant, sans droits administrateur, dans `%LOCALAPPDATA%\CV Strategist`. Le **MSI** (langue 1036) installe pour toute la machine et sert au déploiement en entreprise. Si WebView2 manque, le programme d'amorçage de Microsoft est téléchargé silencieusement.

**Raisons :** CV Strategist est une application personnelle (un profil par session Windows, A7). Une installation sans droits administrateur évite une invite UAC et convient aux postes verrouillés. La désinstallation conserve les données de l'utilisateur : l'effacement sera une action explicite dans l'application.

**Complément (18/12/2026) :** la désinstallation NSIS supprime aussi la clé `HKCU\Software\CV Strategist\CV Strategist` (dossier d'installation mémorisé), sauf pendant une mise à jour, via le crochet `src-tauri/windows/installer-hooks.nsh`. Par défaut, Tauri ne la supprime que si l'utilisateur efface aussi ses données ; la clé restante faisait installer un MSI ultérieur dans le dossier de l'utilisateur au lieu de `Program Files`. Les données de l'utilisateur restent conservées.

**À revoir :** signature de code (A11) et mises à jour automatiques, avant toute diffusion. La signature devient nécessaire : dans un Windows 11 vierge (Windows Sandbox), une stratégie de contrôle d'application a bloqué l'installateur NSIS non signé recompilé le 18/12/2026, alors que la version précédente, non signée elle aussi, s'y était installée.

## D-016 — Design system et navigation (18/12/2026)

**Statut :** validée (L1).

**Décision :**
- **Navigation par l'adresse** (`#/objectifs`), avec un petit module maison (`src/app/routing.ts`) plutôt qu'une bibliothèque de routage. Quatre pages ne justifient pas une dépendance ; Retour, Suivant et rechargement fonctionnent dans WebView2 comme dans un navigateur.
- **Polices** : Segoe UI, police du système Windows, pour l'interface (rendu natif, rien à charger) ; **Source Serif 4** (`@fontsource-variable/source-serif-4`, OFL-1.1) embarquée pour les titres, limitée aux jeux latin et latin étendu (93 ko).
- **Icônes** : `lucide-react` (ISC), une seule famille.
- **Jetons** dans `src/styles.css` (`@theme` de Tailwind 4), couleurs par défaut de Tailwind retirées. Les contrastes des paires utilisées sont vérifiés par un test.
- Le menu ne montre que les pages qui fonctionnent ; chaque lot ajoute les siennes (`src/app/navigation.ts`).

**Raisons :** application hors ligne (aucune police distante), dépendances minimales, accessibilité vérifiable automatiquement. Détail : `docs/DESIGN_SYSTEM.md`.

## D-017 — Profil maître : un enregistrement explicite, une validation des deux côtés (18/12/2026)

**Statut :** validée (L2).

**Décision :**
- **Un seul profil** par installation (contrainte `id = 1`, A7), enregistré en entier en une transaction : une panne laisse l'état précédent intact.
- **Coordonnées en table séparée**, une ligne par type (modèle de PROPOSITION §6.1), pour permettre le choix par CV (L6) sans migration.
- **Enregistrement explicite** (bouton et Ctrl+S) plutôt qu'automatique : l'utilisateur sait ce qui est enregistré ; quitter avec des modifications demande confirmation.
- **Validation dans le processus natif** (autorité, défense en profondeur avec les contraintes SQLite) **et dans l'interface** (toutes les erreurs signalées d'un coup). Les deux suivent les mêmes cas de test.
- **Liens** limités à `http` et `https` : un lien `javascript:` ou `file:` placé dans un CV PDF serait dangereux pour le lecteur.
- **Rien n'est obligatoire** : ce qui manque pour un CV est signalé, jamais imposé (§4.1).

**Raisons :** intégrité des données, sécurité des documents produits, respect du choix de l'utilisateur. La photo (A14) attend le lot L6.

## D-018 — Formations et expériences : dates partielles, éléments à identifiant stable, rubriques en onglets (18/12/2026)

**Statut :** validée (L3).

**Décision :**
- **Dates partielles** stockées en texte ISO 8601 : « 2023 » ou « 2023-03 ». La précision se déduit de la longueur, ce qui remplace la colonne `date_precision` prévue (PROPOSITION §6) : une colonne de moins, et un tri qui reste correct. Le jour n'est pas demandé, un CV ne le porte presque jamais. Une date absente est inconnue (« à compléter », L5).
- **Éléments détaillés** dans une table à part, un par ligne. Leur **identifiant est conservé** quand l'expérience est modifiée (mise à jour, ajout, retrait ; jamais « tout supprimer puis tout recréer »), parce que les CV (L6) et les reformulations (L9) les référenceront.
- **Statut de formation obligatoire**, sans valeur par défaut : un diplôme ne doit jamais paraître obtenu sans que l'utilisateur l'ait dit (STRATEGIST §15.2).
- **Rubriques du profil en onglets** sous le titre plutôt qu'en entrées du menu principal : avec L4 (compétences, certifications, projets, langues), le menu en aurait compté huit de plus. Les onglets sont horizontaux plutôt que dans une colonne à gauche (PROPOSITION §13.2) pour laisser toute la largeur aux formulaires à 1366 px.
- **Réordonnancement par boutons** Monter / Descendre, sans glisser-déposer : utilisable au clavier et au lecteur d'écran, sans dépendance.

## D-019 — Compétences, justificatifs, certifications, projets, langues (18/12/2026)

**Statut :** validée (L4).

**Décision :**
- **Justificatifs** dans une table `skill_evidence` avec **une colonne de clé étrangère par type de source** (expérience, projet, formation, certification) et une contrainte « exactement une renseignée », plutôt qu'un couple générique `source_type` / `source_id`. Raison : SQLite garantit alors l'intégrité (une source inexistante est refusée) et **supprime le justificatif avec sa source** (`ON DELETE CASCADE`), sans code applicatif. Des index uniques partiels empêchent de citer deux fois la même source. 20 justificatifs au plus par compétence.
- **Niveau déclaré et pratique réelle séparés** : le niveau (débutant → expert) est facultatif ; la pratique réelle (étudiée, laboratoire, projet, professionnelle, en apprentissage) est **obligatoire**, sans valeur par défaut. Un niveau élevé sans pratique déclenche un avertissement, pas un refus : l'utilisateur reste maître de sa déclaration (STRATEGIST §4.1 E, §15).
- **Langues dans leur propre rubrique** (niveau général, dont « langue maternelle », et détail CECRL par activité), pas dans une catégorie de compétences : le CECRL a sa propre échelle et les CV les présentent à part.
- **Statut de certification obligatoire** (obtenue, en cours, prévue), sans valeur par défaut, comme pour les formations ; le sens de la date suit le statut (obtention, début, date prévue).
- **Noms uniques sans tenir compte de la casse, accents compris**, pour les compétences et les langues. `COLLATE NOCASE` de SQLite ne replie que l'ASCII (« COMPÉTENCE » ≠ « compétence ») : la vérification est faite en Rust (`to_lowercase`, Unicode) ; l'index `NOCASE` reste le garde-fou de la base. Défaut trouvé par le test en application réelle.
- **Projets en rubrique propre** (personnel ou académique, état facultatif « en développement / terminé / abandonné ») : ils ne sont jamais présentés comme des emplois.

**Point ouvert :** les types d'expérience « projet académique » et « projet personnel » (L3) recoupent la rubrique Projets. Les deux coexistent pour l'instant ; le choix (fusion, ou conversion proposée à l'utilisateur) sera fait avec la sélection des éléments par CV (L6), sans perte de données.

## D-020 — Profil de démonstration chargé depuis un fichier ; informations à compléter calculées (18/12/2026)

**Statut :** validée (L5).

**Décision :**
- **Le profil de démonstration n'est pas embarqué dans l'application.** Il se charge depuis un fichier JSON choisi dans la boîte de dialogue native (le chemin ne transite jamais par l'interface). Le profil réel (§15) reste dans `seed/demo-profile.local.json`, hors dépôt (D-005). Un exemple fictif est versionné et chargé par les tests. Raisons : il ne doit pas devenir « un jeu de données générique pour les autres utilisateurs » (§15), et un exécutable distribué ne doit contenir aucune donnée personnelle.
- **Chargement réservé à un profil vide, en une transaction.** Tout est validé par les règles de saisie ; à la moindre erreur rien n'est enregistré, et le code d'erreur nomme la section fautive. Pas de fusion avec des données existantes : elle aurait été silencieuse et ambiguë.
- **Retrait précis** : la table `demo_item` recense ce qui a été chargé. « Retirer » supprime ces entrées (même modifiées depuis), remet l'identité à vide et efface les notes ; ce que l'utilisateur a ajouté reste.
- **Informations à compléter** (§15.8) :
  - Ce qui se déduit des données est **calculé, jamais stocké** : date absente, diplôme sans libellé, expérience sans mission, compétence sans justificatif, langue sans niveau, rubrique vide. Le calcul est partagé (`core/profile/gaps.ts`) et ne peut pas se désynchroniser.
  - Ce que les données ne peuvent pas révéler (libellé officiel à vérifier, résultats à confirmer) est une **note** (`missing_info`), fournie avec le profil chargé. L'utilisateur la retire par « C'est fait ».
  - La note d'une entrée supprimée disparaît de la liste.
- **Les postes visés de §15.7** sont chargés comme **objectifs** et retirés avec le reste.
- **Statuts prudents dans le profil réel** : certifications « en cours » et pratique « étudiée théoriquement » quand rien n'atteste davantage. Une note invite à ajuster ; rien n'est présenté comme obtenu ou pratiqué sans preuve (§15.4, §15.5).

## D-021 — Un CV est une sélection ordonnée du profil ; recoupement « projets » tranché (18/12/2026)

**Statut :** validée (L6). Clôt le point ouvert de D-019.

**Décision :**
- **Le CV ne copie pas le profil.** Il enregistre une sélection : les sept rubriques (incluses ou non, titre propre au CV, ordre), les entrées choisies dans chacune (ordre) et les coordonnées affichées.
  - Chaque entrée pointe vers sa source par **une vraie clé étrangère par type**, comme les justificatifs (D-019). Supprimer une entrée du profil la retire des CV (`ON DELETE CASCADE`) : aucune référence orpheline.
  - Corriger le profil corrige donc tous les CV qui s'en servent. Les instantanés figés, qui ne bougent plus, viendront avec les versions (L9).
  - Une entrée conservée garde son identifiant d'un enregistrement à l'autre : les reformulations par CV (L9) s'y rattacheront.
- **Éléments détaillés d'une expérience** : le CV enregistre ceux qui sont **masqués**. Un élément ajouté ensuite au profil apparaît donc dans les CV qui montrent l'expérience. Une entrée nouvelle du profil, elle, n'est jamais ajoutée d'office à un CV existant : c'est un choix.
- **Recoupement des types « projet » (D-019)** : pas de fusion ni de conversion des données.
  - Une expérience de type « projet académique » ou « projet personnel » est proposée dans la rubrique **Projets** du CV, avec les projets ; les autres types, dans **Expérience**.
  - Une même source figure au plus **une fois par CV**, toutes rubriques confondues (vérifié côté natif).
- **Coordonnées affichées par défaut** : adresse e-mail, téléphone, ville et LinkedIn, l'en-tête attendu d'un CV. Le pays, GitHub, le portfolio et le site personnel s'ajoutent d'un clic (§4.1 A : rien d'inutile n'est imposé). Ville et pays s'affichent sur une ligne ; les liens sans `https://`.
- **Présentation honnête** : une formation en cours ou interrompue, une certification en cours ou prévue, un projet en développement le disent toujours sur le CV. Une information absente reste absente.
- **Enregistrement explicite** (« Enregistrer le CV »), en une transaction validée côté natif ; quitter avec des modifications demande confirmation. La sauvegarde automatique viendra avec l'éditeur (L8).
- **Aperçu** : le modèle ATS existant, avec une mise en page par défaut (2 pages visées) jusqu'aux réglages de l'éditeur (L8). La limite d'éléments par entrée du rendu passe de 20 à 30, celle du profil.
- La page de démonstration « Aperçu et export » (CV fictif) est conservée pour l'instant ; elle sera retirée ou fondue dans l'éditeur en L8.

## D-022 — Trois modèles de CV, polices embarquées réduites, relecture ATS par modèle (19/12/2026)

**Statut :** validée (L7). Remplace D-009 ; précise D-011 pour le document Word.

**Décision :**
- **Trois modèles** (§6 de la spécification), choisis CV par CV (`cv_document.template`, migration 0007, « ATS minimaliste » par défaut pour les CV existants). Le même contenu se rend avec n'importe lequel ; changer de modèle ne touche ni le contenu ni l'ordre des rubriques.
  - **ATS minimaliste** (par défaut, recommandé) : une colonne, titres classiques avec filet, aucun élément graphique porteur d'information.
  - **Professionnel moderne** : nom et titres de rubrique en Libertinus Serif, titres dans une marge à gauche, couleur réservée au titre visé et aux titres de rubrique. Classé « moins sûr pour certains ATS anciens » : un **avertissement** s'affiche quand il est choisi (§6).
  - **Étudiant / Junior** : une colonne compacte, en-tête centré, compétences et langues en ligne. Il **conseille** un ordre (présentation, formation, projets, expériences, compétences, certifications, langues) : appliqué à la création d'un CV avec ce modèle, proposé ensuite par un bouton « Ranger les rubriques dans cet ordre », jamais imposé.
- **Fichiers** : `templates/main.typ` choisit le modèle ; `common.typ` partage les coordonnées (liens `mailto:`/`https://` seulement), l'en-tête d'entrée et l'entrée complète. Tous sont compilés dans l'exécutable : aucun modèle n'est lu sur le disque, aucune chaîne du CV n'est évaluée comme du Typst (test d'injection sur chaque modèle).
- **Polices** : seules 8 polices sont embarquées, toutes OFL, avec leur licence dans `src-tauri/fonts/` : **Source Sans 3** (Adobe, 4 graisses, téléchargée depuis le dépôt officiel avec l'accord de l'utilisateur) pour le texte, et **Libertinus Serif** (4 graisses, reprise de `typst-assets`) pour les titres du modèle moderne. La fonction `fonts` de `typst-assets` n'est plus activée : l'exécutable de débogage passe de 73,2 à 64,8 Mo. Un test vérifie que les deux familles couvrent les caractères usuels (accents européens, guillemets, symboles, grec, cyrillique), puisqu'il n'y a plus de police de secours. Liberation Sans, livrée avec pdf.js, a été écartée : sa licence (GPL v2 avec exception) n'est pas dans la liste admise (D-007).
- **Word (D-011)** : une seule colonne pour tous les modèles (modifiable, lisible par les ATS). Le modèle y change les polices d'Office (Calibri pour le texte, Cambria pour les titres du modèle moderne), l'alignement de l'en-tête, la couleur du titre visé et les listes courtes (sur une ligne pour Moderne et Junior).
- **Relecture ATS par modèle** (§6 et §17.2) : un PDF de référence par modèle (`tests/fixtures/cv-sample*.pdf`) est relu avec pdf.js à chaque test : texte complet, ordre de lecture, accents, espaces, liens, coordonnées en première page. Le contrôle d'ordre accepte désormais les détails d'en-tête d'une entrée (organisme, période, lieu) dans n'importe quel ordre, entre le titre de l'entrée et ses puces : leur place sur la ligne dépend du modèle. Le reste de l'ordre reste strict (une colonne lue avant l'autre est toujours signalée).
- **Analyse de mise en page** : le débordement en bas de page se mesure sur la ligne de base. Typst pose la dernière ligne sur la marge et les jambages descendants y entrent normalement ; l'ancienne mesure signalait à tort une puce en bas de page avec Source Sans 3.
- Les couleurs, polices et marges réglables par l'utilisateur viendront avec l'éditeur (L8) ; les modèles 4 à 7 de la spécification sont hors MVP (le modèle International dépend de A5).


## D-023 — Éditeur : réglages fermés, enregistrement automatique, historique local, glisser-déposer natif (19/12/2026)

**Statut :** validée (L8). Précise D-021 (page de démonstration retirée) et D-022 (réglages par CV).

**Décision :**
- **Réglages de mise en page par CV** (§5.1, migration 0008) : taille du texte (9 à 12 pt par demi-points), marges (12, 15, 18, 20 ou 25 mm), police du texte (Source Sans 3 ou Libertinus Serif, D-022), espacement (serré, normal, aéré : facteur 0,8 / 1 / 1,25 sur les espaces verticaux), pages visées (1 ou 2) et couleur d'accent parmi **six couleurs nommées**, toutes à un contraste d'au moins 4,5:1 sur blanc (test). Des **listes fermées** plutôt que des valeurs libres : rien d'illisible ni d'inimprimable, et la même liste est vérifiée trois fois (interface, Rust, contrainte CHECK de SQLite). Une couleur libre a été écartée : elle ouvrirait des titres illisibles pour un gain faible.
- **Saut de page** avant une rubrique (`cv_section.page_break_before`), rendu par `pagebreak(weak: true)` : sans effet en haut de page, jamais de page blanche.
- **Alertes de mise en page** (§5.2) : nouvelle alerte « page peu remplie avant la suivante » (moins de 60 % de la hauteur utile) pour un saut de page mal placé ou une mauvaise répartition. Le texte coupé est couvert par « texte hors marges ». L'« incohérence » de style n'a pas d'objet tant que les modèles imposent un style unique.
- **Enregistrement automatique** à la place du bouton « Enregistrer » : 0,8 s après la dernière modification, **seulement si le CV est valide** (proposition technique : jamais d'état partiellement invalide). Un seul envoi à la fois ; la réponse ne remplace pas le brouillon (une saisie faite pendant l'envoi n'est pas perdue) ; un échec s'affiche avec « Réessayer » et n'est pas retenté en boucle ; en quittant l'écran, la dernière modification valide est envoyée. Quitter un CV invalide demande confirmation. Limite connue : fermer la fenêtre dans les 0,8 s peut perdre la dernière modification.
- **Annuler / rétablir** : historique **pur** dans `core/cv/history.ts` (100 étapes) plutôt que Zustand, prévu par la proposition mais inutile ici : un seul écran, un seul état. Les frappes d'un même champ à moins d'une seconde d'intervalle forment une étape. Ctrl+Z / Ctrl+Y remplacent l'annulation native des champs dans l'éditeur (celle-ci ne connaît pas les cases, l'ordre ni la mise en page). L'historique vit le temps de l'écran ; les versions enregistrées viendront en L9.
- **Glisser-déposer** en HTML natif (aucune dépendance), par une poignée réservée à la souris ; les boutons Monter / Descendre restent l'accès clavier et lecteur d'écran (WCAG 2.5.7). Le **dépôt de fichiers de Tauri est désactivé** (`dragDropEnabled: false`) : sous Windows il capte les événements de glissement et bloque le glisser-déposer HTML. L'application ne reçoit aucun fichier par glisser-déposer (l'import passe par la boîte de dialogue).
- **Page « Aperçu et export » retirée** : l'aperçu, les exports et la relecture ATS sont dans l'écran du CV ; le CV d'exemple codé en dur (`sampleCv.ts`) disparaît avec elle.

## D-024 — Duplication indépendante, versions figées et immuables (19/12/2026)

**Statut :** validée (L9). Applique A2 et le modèle `cv_version` de la proposition (§6.3).

**Décision :**
- **Dupliquer** crée un nouveau CV indépendant : même sélection, même ordre, même mise en page, nouvelles entrées. Modifier l'un ne touche jamais l'autre (§5.3). La copie reste une sélection du profil (D-021) : elle suit le profil comme l'original. Les versions ne sont pas copiées, elles documentent l'histoire de l'original.
- **Une version est un instantané figé** (table `cv_version`, migration 0009) qui contient deux choses :
  - l'**état enregistrable** du CV (forme de `cv_save`), lu **dans la base** par Rust au moment de l'enregistrement. L'interface ne le fournit pas, ce qui évite de figer un état différent de celui enregistré. L'enregistrement d'une version n'est donc proposé que lorsque tout est enregistré.
  - le **contenu résolu** prêt à rendre (`CvRenderData`). Il est fourni par l'interface (la résolution du profil vit dans `core/cv/resolve.ts`), validé par Rust contre le modèle de rendu et ses limites, puis gardé **à l'identique** : le JSON reçu est stocké tel quel, car le modèle Rust se sérialise en snake_case pour Typst.
- **Immuable** : aucune commande ne modifie une version, et un déclencheur SQLite refuse tout `UPDATE` (défense en profondeur). Une version peut être supprimée (après confirmation) et disparaît avec son CV (`ON DELETE CASCADE`). Il y a au plus 100 versions par CV, et le nom et les tailles sont bornés (base et Rust).
- **Afficher une version** remplace l'aperçu du CV en cours par le contenu figé. Les exports PDF et Word et la relecture ATS portent alors sur la version : c'est le document envoyé à une candidature.
- **Restaurer une version** reprend la sélection, l'ordre et la mise en page dans le CV. C'est une modification comme une autre : enregistrée automatiquement et annulable par Ctrl+Z, donc sans boîte de confirmation. Le texte est celui du profil actuel (A2 : le profil reste la source). Les éléments supprimés du profil depuis (entrée, élément détaillé, objectif) ne peuvent plus figurer sur le CV : ils sont retirés et signalés, au lieu de faire échouer l'enregistrement.
- La **comparaison entre versions** est en phase 2 (§16) ; les candidatures (phase 3) se rattacheront à une version (`application.cv_version_id`).

## D-025 — Export finalisé : nom proposé, contrôle du fichier écrit, actions sur le seul dernier export (20/12/2026)

**Statut :** validée (L10). Complète §7.2 de la proposition et A1.

**Décision :**
- **Nom proposé** « Prénom Nom - Titre du CV » (plus « (version) » quand une version est affichée). Le frontend ne fait que le proposer ; Rust le nettoie (`export::file_name`) : caractères interdits par Windows et caractères de contrôle remplacés, noms réservés évités, longueur bornée, « CV » à défaut. Pour le Word, dont le contenu voyage en binaire brut, le nom passe dans l'en-tête `x-file-name` encodé par `encodeURIComponent` ; un encodage invalide donne « CV ». Le **chemin** vient toujours de la seule boîte de dialogue native.
- **Contrôle après export** : le PDF relu est celui **écrit sur le disque** (`export_last_pdf_bytes`, taille bornée), pas un nouveau rendu. On contrôle ainsi le fichier envoyé, même si Typst est déterministe.
- **Dernier export retenu côté Rust** (en mémoire, pour la session). « Ouvrir le fichier » et « Afficher dans le dossier » ne portent que sur lui ; aucune commande n'accepte de chemin venant de l'interface. L'Explorateur est lancé directement, sans interpréteur de commandes (un chemin Windows ne peut pas contenir de guillemet). Pas de nouvelle dépendance (greffon « opener » non nécessaire).
- **Word et mise en page** : le .docx suit taille, marges, couleur, police (avec empattements → Cambria), espacement (facteur des modèles Typst) et sauts de page. Il reste « proche, pas identique » au PDF (A1), et l'interface le dit après l'export.
- **Erreurs** : un accès refusé à l'écriture (fichier ouvert dans Word ou un lecteur PDF) a son propre message ; un fichier déplacé depuis l'export rend les actions impossibles, avec un message qui invite à exporter de nouveau.

## D-026 — Import de CV : analyse locale explicable, revue élément par élément, enregistrement en une transaction sans remplacement (20/12/2026)

**Statut :** validée (L11). Complète §4.2 du cahier des charges et §7.1 de la proposition.

**Décision :**
- **Analyse locale et explicable** (`src/core/import/parse.ts`, fonctions pures) : dictionnaire de titres de rubriques FR/EN, expressions régulières pour les coordonnées et les dates (mois français et anglais, « aujourd'hui », « présent », « depuis », mois numériques), découpage des entrées sur les périodes et les puces. Pas d'IA ni de réseau. Chaque proposition porte ses **raisons de vérifier**, écrites en clair (nom introuvable, organisation absente, fin avant début, début dans le futur, chevauchement, niveau déduit d'un mot, catégorie à confirmer, texte raccourci). Rien n'est perdu : ce qui n'a pas d'équivalent (centres d'intérêt) ou n'est pas classé est montré dans « Non repris ».
- **Revue obligatoire** : rien n'est enregistré sans « Enregistrer dans mon profil ». Chaque élément est modifiable, à importer ou à écarter ; les champs obligatoires et les dates sont contrôlés avant l'envoi (même règles que Rust), l'erreur est signalée sur le champ, avec le focus dessus.
- **Aucun remplacement** : l'identité ne remplit que les champs encore vides ; une valeur différente déjà présente est conservée et montrée à côté de celle du CV. Une compétence ou une langue déjà présente (casse ignorée) n'est pas ajoutée. Une expérience, formation, certification ou un projet qui semble déjà présent (même intitulé…) est décoché par défaut, mais reste importable.
- **Une seule transaction** (`profile_import_save`, `db/profile_import.rs`) : tout ou rien, 300 entrées au plus, champs inconnus refusés, chaque entrée validée par la même fonction que la saisie manuelle. Une erreur indique la rubrique en cause (`importEntry`), jamais le contenu ; la revue reste à l'écran pour corriger.
- **Compétences sans justificatif** à l'import : le lien vers une expérience ou un projet se fait ensuite dans le profil (le niveau « utilisée professionnellement » n'est qu'une proposition à confirmer).
- **PDF en colonnes** : pour l'import seulement, une lecture tenant compte des colonnes (`layoutLines`) lit une colonne latérale puis la colonne principale ; elle n'est retenue que si une vraie gouttière existe (aucun fragment ne la traverse, assez de texte de chaque côté, lignes non alignées deux à deux). Sinon, l'ordre du flux, déjà vérifié pour la relecture ATS, est gardé. La relecture « comme un ATS » garde l'ordre du flux.
- **Hors périmètre** : OCR des documents scannés (plus tard) ; aucune donnée du CV importé n'est journalisée.

## D-027 — Contrôles ATS de base : règles explicites sur le CV final, score de structure seulement (20/12/2026)

**Statut :** validée (L12). Complète §7.1 et §7.5 du cahier des charges.

**Décision :**
- **Le CV final, pas le profil** : les règles (`src/core/ats/structure.ts`, fonctions pures) portent sur le contenu résolu (`CvRenderData`, celui qui est rendu et exporté) et sur les rubriques cochées du CV. Une version figée est contrôlée telle quelle, sans lien de correction.
- **Règles explicites, trois niveaux** : bloquant (25 points), avertissement (8), suggestion (2) ; score de structure = 100 − pénalités, jamais négatif. Chaque constat dit ce qui ne va pas et quoi faire. Le score est nommé « structure » ; il n'est présenté ni comme une probabilité d'embauche ni comme le score d'un logiciel réel. Mots-clés et rédaction sont affichés « non évalués » plutôt que d'inventer une note.
- **Titres usuels** : le dictionnaire des titres de l'import (`headingOf`) sert de référence, avec la rubrique attendue pour chaque type ; un titre reconnu mais d'une autre rubrique (« Formations » pour les langues) est signalé.
- **Dates** : relues sur la période affichée (`findDates`, même analyse que l'import), donc ce que l'ATS lit réellement.
- **Texte extrait** : la relecture du PDF (L4, D-022) entre dans le diagnostic seulement si elle porte sur le contenu affiché (clé du contenu) ; après une modification, elle est caduque et l'écran invite à relire. Elle est partagée avec l'export : un export PDF la relance sur le fichier écrit.
- **Pas d'enregistrement** du rapport pour l'instant (table `ats_report` différée) : le calcul est instantané et toujours à jour ; l'historique viendra avec les analyses d'offres.
- **Mention obligatoire** (§7.5) toujours visible en tête du contrôle.

## D-028 — Sauvegarde vérifiée avant remplacement, chiffrement facultatif, suppression par base neuve (21/12/2026)

**Statut :** validée (L13). Complète §13 du cahier des charges et la section stockage de la proposition.

**Décision :**
- **Format** `.cvsbackup` : archive ZIP de deux entrées exactement, la base (`VACUUM INTO`) et `manifest.json`. Les entrées sont lues en mémoire sous des noms attendus, avec des tailles bornées : aucune extraction par nom.
- **Chiffrement facultatif** avec `age` 0.13 (MIT/Apache-2.0), phrase de passe et scrypt. Coût fixe (2^18) plutôt que calibré sur la machine, pour qu'une sauvegarde s'ouvre aussi sur un ordinateur plus lent ; coût accepté à la lecture plafonné (2^20). Phrase perdue : sauvegarde illisible, et l'écran le dit.
- **L'empreinte détecte une altération, pas une falsification** : une sauvegarde non chiffrée peut être refabriquée. Le schéma restauré doit donc être identique à celui de l'application (déclencheur, vue ou table ajoutés : refus).
- **Rien n'est touché avant la confirmation** : `backup_pick` → `backup_check` → `backup_restore`. L'ancienne base est mise de côté (`cv-strategist.db.avant-remplacement`) puis supprimée après succès ; `recover` termine au démarrage un remplacement interrompu.
- **Copie avant mise à niveau** du schéma, au même format, la dernière seulement. Son échec est journalisé sans bloquer le démarrage : les migrations sont transactionnelles.
- **Suppression totale par une base neuve** plutôt que table par table : rien ne peut être oublié et les pages libérées ne subsistent pas dans le fichier. Mot vérifié côté Rust. Les fichiers enregistrés par l'utilisateur ne sont pas touchés.
- **Export JSON distinct** de la sauvegarde : portabilité, non réimportable.

## D-029 — Livraison 0.2.0 : fermeture sans perte, démarrage expliqué, licences tierces installées (21/12/2026)

**Statut :** validée (L14) ; exception MPL-2.0 acceptée par le porteur du projet le 21/12/2026.

**Décision :**
- **Fermeture de la fenêtre** (`src/app/closing.ts`) : la modification en attente est enregistrée avant de fermer (3 s au plus) ; si c'est impossible, ou si un formulaire n'est pas enregistré, l'application demande confirmation. La fermeture passe par la commande `app_close` plutôt que par une permission générale accordée au frontend.
- **Base illisible au démarrage** : message natif qui explique quoi faire, puis arrêt. Aucune réparation ni suppression automatique.
- **Licences tierces** : `npm run licences` parcourt les dépendances réellement livrées, écrit la liste (`docs/LICENCES_TIERS.md`) et les textes (`LICENCES-TIERS.txt`, installé avec l'application), et échoue sur toute licence non admise (D-007).
- **Exception MPL-2.0** : cinq paquets (`cssparser`, `cssparser-macros`, `dtoa-short`, `option-ext`, `selectors`) sont imposés par Tauri. La MPL-2.0 ne s'applique qu'à leurs propres fichiers, utilisés sans modification, et leur code source est indiqué. Ils sont admis nommément, pas la licence en général.
- **Version 0.2.0** : numéro distinct de la preuve technique (0.1.0), pour que Windows traite l'installation comme une mise à jour. Pas de 1.0 tant que l'installateur n'est pas signé et que Windows 10 n'est pas testé.
- **Pas de `.env.example`** (§19) : l'application livrée ne lit aucune variable d'environnement ni fichier `.env`.

## D-030 — Offres d'emploi : texte conservé, trois façons d'ajouter, lecture partagée (21/12/2026)

**Statut :** validée (L15).

**Décision :**
- **Le texte de l'offre est obligatoire** (50 000 caractères au plus) : c'est lui que l'analyse lira (L16). Collage et saisie utilisent le même formulaire.
- **Le texte reste modifiable** après l'enregistrement, pour corriger une mauvaise lecture. L'origine (collé, PDF, Word, texte) est fixée à la création. L16 devra signaler qu'une analyse est dépassée si le texte change.
- **Aucune interprétation** : texte affiché comme du texte ; seuls les caractères de contrôle sont retirés.
- **Lecture de fichier partagée** avec l'import de CV : mêmes contrôles de signature et de taille côté Rust, même extraction (`features/import/readDocument.ts`). Le fichier lui-même n'est pas conservé.
- **Champs du poste saisis à la main** pour l'instant ; leur extraction automatique est l'objet de L16.
- **Le compteur `offers`** s'ajoute au contenu des sauvegardes. Une sauvegarde plus ancienne reste restaurable (elle est mise à niveau) ; l'export JSON garde sa version de format, car l'ajout ne casse rien.

## D-031 — Exigences d'une offre : règles écrites, doute affiché, vérification obligatoire (21/12/2026)

**Statut :** validée (L16).

**Décision :**
- **Analyse dans l'interface**, en TypeScript pur (`src/core/offers/analyze.ts`), sans IA ni réseau. Le processus natif n'enregistre que ce que l'utilisateur a validé, et refuse si le texte a changé entre-temps.
- **L'importance n'est affirmée que si l'offre l'écrit** : « obligatoire », « souhaité », « un plus »… ou le titre de la rubrique. Sinon « à confirmer ». Deux indications contraires donnent aussi « à confirmer ».
- **« Vous maîtrisez », « vous justifiez de », « au moins » comptent comme obligatoires** : choix d'interprétation, affiché à côté de la phrase.
- **« Souhaité / apprécié / idéalement » = souhaitée ; « un plus / un atout / facultatif / non obligatoire » = complémentaire.**
- **Un terme inconnu n'est pas deviné** : la phrase est montrée dans « Phrases à relire ».
- **Les outils cités dans la présentation de l'entreprise, les avantages ou le processus de recrutement sont ignorés.**
- **Un libellé corrigé ou ajouté devient un terme de l'utilisateur**, reconnu ensuite dans les autres offres (60 caractères au plus).
- **Nouvelle analyse** : ajouts et importances corrigées conservés ; une exigence automatique disparue du texte est retirée ; une exigence retirée à la main mais toujours écrite dans le texte réapparaît.
- **Longueur bornée** : une phrase de plus de 600 caractères est découpée. Un texte répétitif bloquait l'analyse pendant le développement ; un test l'interdit désormais.

## D-032 — Correspondance : preuve d'usage, doute affiché, rien d'enregistré (21/12/2026)

**Statut :** validée (L17).

**Décision :**
- **Calcul à la demande**, en TypeScript pur (`src/core/offers/match.ts`), à partir du profil actuel et des exigences vérifiées. Aucune table : le rapport ne peut pas être périmé.
- **Directe** : utilisée dans une expérience ou un projet, ou compétence déclarée rattachée à l'un d'eux. Un projet compte, mais il est nommé comme projet.
- **Partielle** : vue en formation ou certifiée sans utilisation décrite, projet abandonné, niveau débutant, compétence étudiée, en laboratoire ou en apprentissage. **Le statut déclaré par l'utilisateur l'emporte** sur une simple citation.
- **Transférable** : outil ou méthode du même usage réellement utilisé, selon une liste courte et lisible (`related.ts`).
- **À confirmer** : déclarée sans justificatif, qualité sans exemple, phrase que l'application ne sait pas comparer, durée ou niveau impossible à établir.
- **Absente** : aucune trace. Un diplôme de niveau inférieur ou une certification prévue donnent aussi « absente », avec l'explication.
- **Expérience** : seuls les emplois et missions indépendantes atteignent la durée demandée ; stages et alternances sont indiqués à part. Une année sans mois donne la durée minimale. Un emploi sans mot commun avec le domaine n'est ni compté ni cité.
- **Langues** : « courant » = C1, « professionnel » = B2, « bilingue » = C2, « technique » = B1. Équivalences de ce projet, affichées dans la raison.
- **Une exigence à plusieurs termes** prend le résultat du terme le moins couvert.

## D-033 — Périmètre : pas d'IA, pas de fonction qui exige Internet (21/12/2026)

**Statut :** demandée par l'utilisateur.

**Décision :**
- **Aucune fonction d'IA** pour le moment : ni reformulation, ni génération, ni traduction automatique. Évolution possible plus tard.
- **Traduction** : une traduction automatique hors ligne de qualité utile repose sur un modèle de langue, donc sur de l'IA, avec un fichier volumineux à installer. Écartée. Reste faisable sans IA : un **CV en anglais** dont l'application traduit les titres de rubriques, les dates et les libellés fixes, et dont l'utilisateur saisit lui-même les textes dans des champs anglais facultatifs (A5). À découper après la phase 2.
- **Suivi des candidatures** (§8) et **tableau de bord** (§9) : ils ne demandent ni IA ni Internet. Conservés, après la phase 2. *Interprétation du message de l'utilisateur : à écarter seulement s'ils en avaient besoin.*
- **Licence du projet et conditions d'utilisation** : à écrire avant une diffusion large, dans L23. Le choix de la licence revient à l'utilisateur.

**À revoir :** le réglage « clé d'API » n'a plus d'usage dans ce périmètre ; le retirer de l'écran des paramètres est à décider en L23.

## D-034 — Score de compatibilité : prudent et refaisable à la main (21/12/2026)

**Statut :** validée (L18).

**Décision :**
- **Critères et poids conseillés** du §4.5 (30, 25, 15, 15, 10, 5). « Outils et technologies » réunit les deux catégories. Qualités et missions ne comptent pas.
- **Points d'une exigence** = coefficient × valeur. Coefficient : obligatoire 3, souhaitée ou à confirmer 2, complémentaire 1. Valeur : directe 1, transférable ou partielle 0,5, à confirmer ou absente 0.
- **Le doute ne rapporte rien** : le maximum possible, si tout se vérifiait, est affiché à part.
- **Critère sans exigence** (A15) : retiré, son poids se répartit sur les autres, et c'est écrit.
- **Arrondi à l'entier inférieur.** Moins de cinq exigences : le score est annoncé comme peu significatif.
- **Les obligatoires absentes** précèdent le score et sont rappelées à côté. Elles ne plafonnent pas le total : une règle cachée empêcherait de le refaire à la main.
- **Seules les pondérations sont enregistrées** (table `score_weights`, une ligne), communes à toutes les offres ; comprises dans la sauvegarde et l'export JSON. Le score est recalculé, contrairement à la table `match_result` prévue au départ.

## D-035 — Textes propres à un CV : une surcharge, jamais une copie du profil (21/12/2026)

**Statut :** validée (L19).

**Décision :**
- **Trois textes adaptables** : l'intitulé sous le nom, la présentation, et chaque mission, réalisation ou résultat d'une expérience. Les **intitulés de poste, employeurs, dates, diplômes et niveaux ne le sont pas** : ce sont des faits, ils se corrigent dans le profil. Les descriptions de projets ne le sont pas non plus pour l'instant.
- **Sans adaptation, le CV suit toujours le profil.** Rien n'est copié d'avance.
- **Chaque texte adapté garde le texte du profil au moment de l'écriture** (`base`). S'il diffère du profil actuel, le CV le signale ; il garde le texte de l'utilisateur jusqu'à sa décision : « Garder mon texte » ou « Revenir au texte du profil ». Rien n'est remplacé en silence.
- **Texte vide refusé** : pour ne pas afficher un élément, on le décoche.
- **Un seul point de remplacement** (`resolveCv`) : aperçu, PDF, Word, contrôles ATS et versions reçoivent le même contenu.
- **Versions et copies** : elles emportent les textes propres. Une version antérieure à L19 reste lisible. Un élément supprimé du profil supprime son texte adapté, ce qui est compté dans le message de restauration.

**Limite :** l'application ne vérifie pas que le texte adapté reste fidèle au parcours ; elle affiche le texte du profil à côté et le rappelle.

## D-036 — CV ciblé : des propositions, pas une génération (21/12/2026)

**Statut :** validée (L20).

**Décision :**
- **Point de départ au choix** : tout le profil, ou une copie d'un CV existant, qui n'est pas modifié. Un nouveau CV est créé en une seule transaction, rattaché à l'offre (`offer_id`). Supprimer l'offre garde le CV.
- **Rien n'est accepté d'avance.** Une proposition sans réponse n'est pas appliquée. Chacune donne sa raison et les exigences concernées.
- **Ajouts** : seulement une entrée du profil qui prouve au moins en partie une exigence. Une compétence déclarée sans justificatif n'est pas proposée ; c'est écrit.
- **Ordre** : compétences, projets et certifications selon les exigences couvertes ; rubriques de même, présentation en tête. **Expériences et formations restent de la plus récente à la plus ancienne**, quelle que soit l'offre.
- **Retraits** : projets, certifications et compétences sans lien reconnu. **Jamais un emploi, un stage ou une formation** : un trou dans le parcours tromperait le recruteur. Rien n'est proposé dans une rubrique où aucun lien n'est reconnu.
- **Intitulé** : le poste visé, nettoyé de « H/F », avec un avertissement si aucune expérience ne porte ce titre. **Pas de proposition si l'offre annonce un niveau absent du parcours** (senior, responsable, chef…).
- **Textes** : aucune rédaction (D-033). La présentation et les missions s'adaptent à la main dans l'éditeur (D-035).
- **Comparaison** initial, proposé, retenu : avant la création, sur l'écran. Les réponses ne sont pas enregistrées ; comparer après coup relève de L22.

## D-037 — Contrôle ATS face à une offre : trois notes, et un manque reste un manque (21/12/2026)

**Statut :** validée (L21).

**Décision :**
- **Trois notes séparées** (structure, mots-clés, rédaction), jamais additionnées ni moyennées (§7.5). Une note sans matière est « non évaluée », pas nulle.
- **Quatre états pour un terme de l'offre absent ou fragile** : à ajouter si le profil le prouve (la preuve est citée) ; à justifier d'abord s'il est déclaré sans preuve ; manque réel sinon, avec la consigne de ne pas l'écrire ; et, pour un terme déjà écrit mais non prouvé, un signalement. La preuve vient du même calcul que la correspondance (L17), pas d'une seconde règle.
- **Note des mots-clés** : part des termes écrits, pondérée comme le score de compatibilité (3, 2, 2, 1), arrondie vers le bas. Un terme écrit sans preuve compte comme écrit, car c'est ce que lit un ATS ; il est signalé à côté.
- **Hors mots-clés** : diplôme, durée d'expérience, qualités et missions. Le niveau d'une langue n'est pas jugé ici ; la correspondance le fait.
- **Rédaction par règles sûres** : répétitions, mots doublés, phrases de plus de 35 mots, formules vagues, ponctuation, majuscules, présentation trop courte ou longue, expérience sans mission. Une règle ne pèse qu'une fois par rubrique. **Orthographe et grammaire non vérifiées, et c'est écrit** (P2).
- **Les seuils sont des choix de l'application**, pas des normes d'ATS.
- **Rapport figé avec la version** (migration 15) : calculé par l'interface, forme et taille vérifiées par Rust, contenu vérifié à la lecture. Un rapport illisible est traité comme absent : le CV figé s'ouvre toujours. Une version plus ancienne affiche un rapport calculé sur le moment, et le dit.
- **Offre comparée** : celle du CV ciblé, ou une autre au choix. Ce choix n'est pas enregistré avec le CV.

## D-038 — Comparer des versions : ce qui s'affiche, écrit en mots (22/12/2026)

**Statut :** validée (L22).

**Décision :**
- **Comparer le contenu affiché**, pas l'état interne : c'est ce que le recruteur a reçu, et une version figée le garde même si le profil a changé depuis.
- **Deux états au choix** : deux versions, ou une version et le CV en cours tel qu'il s'affiche, même pas encore enregistré. Par défaut : la version choisie, puis le CV en cours.
- **Rubriques rapprochées par nature** (un titre renommé reste la même rubrique) ; **entrées par intitulé et organisation**. Une entrée renommée apparaît donc comme retirée puis ajoutée.
- **Lignes et éléments comparés comme des listes** : ajouts, retraits (doublons comptés) et ordre modifié, signalé seulement si des éléments restés en place ont changé de place.
- **Un texte modifié est montré en entier, avant puis après**, sans surlignage mot à mot : plus sûr à lire, et sans dépendre de la couleur.
- **Sans couleur** : chaque différence commence par un mot ; `del` et `ins` donnent le sens aux lecteurs d'écran.
- **Lecture seule** : rien n'est enregistré ni modifié.

## D-039 — Parcours guidé, licence propriétaire, fin du réglage de clé d'API (22/12/2026)

**Statut :** licence et clé d'API décidées par l'utilisateur ; parcours validé (L23).

**Décision :**
- **Licence propriétaire**, © 2026 Jordantalla, tous droits réservés (`LICENSE.txt`). Utilisation gratuite ; copie, modification et redistribution du logiciel soumises à accord écrit. Les CV produits appartiennent à l'utilisateur. Les composants tiers gardent leur licence ; les cinq MPL-2.0, utilisées sans modification, restent compatibles. Le dépôt public reste consultable, ce qui ne donne aucun droit de réutilisation.
- **Conditions d'utilisation** dans `docs/CONDITIONS_UTILISATION.md`, affichées dans Paramètres → À propos depuis ce même fichier. Elles n'ont pas été relues par un juriste, et ne désignent ni droit applicable ni juridiction.
- **Réglage « clé d'API » retiré** : écran, commandes et lecture supprimés. Une clé laissée par la 0.2 est effacée au démarrage et lors de la suppression totale. Il reviendra avec une fonction d'IA, si elle est un jour décidée.
- **Parcours guidé** (§10.3) : neuf étapes qui mènent aux écrans existants, sans en dupliquer aucun. L'état se lit dans la base quand c'est possible (offre, contrat, texte, exigences vérifiées, CV préparé pour l'offre) ; les étapes 5, 7, 8 et 9, que rien ne prouve, se cochent à la main. Seuls l'offre suivie et ces coches sont gardés, dans le stockage local de WebView2 ; ils ne sont pas dans la sauvegarde, sont effacés par la suppression totale, et une offre disparue ramène simplement à l'étape 1.

## D-040 — Suivi des candidatures : phase 3 sans IA (22/12/2026)

**Statut :** choix de l'utilisateur ; découpage dans `docs/PHASE_3.md`.

**Décision :**
- **Lettre de motivation** : texte collé dans la candidature (A3). Elle suit les données : sauvegarde, export JSON, suppression totale.
- **Lien de l'offre** : ouvert à la demande dans le navigateur par défaut, seulement s'il s'agit d'une adresse http(s) bien formée, vérifiée dans Rust. L'application elle-même ne se connecte toujours pas à Internet (D-033).
- **CV utilisé** : une version figée (D-024), pas le CV en cours. Sans version, un lien mène au CV pour en enregistrer une.
- **Lots** : L24 candidatures et vue tableau, L25 Kanban, relances et lien, L26 tableau de bord, L27 livraison 0.4.0.

## D-041 — Phase 4 : CV en anglais saisi par l'utilisateur, modèles 4 à 7 (22/12/2026)

**Statut :** proposée et appliquée par Claude, l'utilisateur ayant demandé de « faire ce qui est nécessaire » ; découpage dans `docs/PHASE_4.md`.

**Décision :**
- **Langue par CV** (français ou anglais), pas par profil : on décline le même profil en plusieurs CV, comme pour les modèles. L'application traduit les libellés fixes ; l'utilisateur écrit ses textes en anglais comme textes propres au CV (D-035), étendus aux intitulés des entrées, aux compétences et aux langues. Pas de champ anglais dans le profil : il faudrait doubler chaque champ de chaque rubrique, pour un seul usage.
- **Modèles 4 à 7** ajoutés à la liste fermée des modèles. La contrainte de la base sur le modèle oblige à reconstruire la table `cv_document` : la migration le fait clés étrangères suspendues, puis vérifie toutes les références avant de valider.
- **Modèle International** : une colonne, sans photo ni date de naissance, ordre anglo-saxon ; il conseille l'anglais mais ne l'impose pas.

## D-042 — Diffusion à des camarades, sans signature (22/12/2026)

**Statut :** décidée par l'utilisateur : faire utiliser l'application par des camarades, sans acheter de certificat de signature.

**Décision :**
- L'auteur envoie lui-même un `.zip` : installateur NSIS, `LISEZ-MOI.txt`, guide en PDF. `npm run livraison` le produit dans `livraison/`, ignoré par git : aucun binaire dans le dépôt.
- La licence (D-039) le permet : l'auteur diffuse ; les utilisateurs installent et utilisent, mais ne redistribuent pas. Le LISEZ-MOI le rappelle.
- Installateur non signé : le LISEZ-MOI explique « Exécuter quand même » et dit de ne jamais désactiver le contrôle des applications de Windows.
- Pas de mise à jour automatique (pas d'Internet, D-033) : chaque nouvelle version est renvoyée, installée par-dessus, données gardées.
- Aucune publication en ligne (page GitHub « Releases ») sans accord explicite de l'utilisateur.
