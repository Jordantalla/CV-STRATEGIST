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
- [x] Installateurs en français : traité en P0.9
- [x] Installation / désinstallation : testées en P0.9 sous Windows 11, y compris vierge (Windows 10 : voir P0.9)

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
- [x] Copie de sauvegarde automatique avant migration : faite en L13
- [x] Message d'erreur si la base ne s'ouvre pas : fait en L14

### P0.3 — Rendu Typst (aperçu et export)
- [x] Typst 0.15.1 embarqué via `typst-as-lib` 0.18 (MIT) ; moteur construit une seule fois, cache incrémental
- [x] Modèle `templates/ats-minimal.typ` : une colonne, titres conventionnels, données JSON insérées comme **texte** (test : du balisage Typst dans les données n'est pas exécuté)
- [x] Données de rendu validées côté Rust (champs inconnus refusés, longueurs, nombres d'éléments, couleur hexadécimale)
- [x] Aperçu SVG par page et export PDF depuis le même document compilé
- [x] Analyse de mise en page : débordement du nombre de pages visé, dernière page presque vide (< 15 %), police < 9 pt, texte hors marges (5 tests)
- [x] Commandes `cv_preview` (hors fil principal) et `cv_export_pdf` (chemin fourni **uniquement** par la boîte de dialogue native)
- [x] **Latence (critère 3, < 300 ms)** : CV de 2 pages, 20 modifications de texte : **médiane 14,6 ms, max 20,8 ms** (build dev, dépendances optimisées) ; dans l'application, aller-retour complet IPC + affichage : 19 à 50 ms
- [x] **Aperçu = PDF (critère 4)** : même CV rendu en SVG et en PDF, comparaison visuelle côte à côte : mise en page identique (même moteur, même document) ; SVG sans script ni `foreignObject`, dimensions A4 exactes
- [x] **Détection automatique (critère 5)** : vérifiée dans l'application (« Le CV fait 2 pages pour 1 visée(s) ») et par tests pour les 4 types de problèmes
- [x] `cargo test` 22/22 (+ 2 tests manuels ignorés) · clippy OK · Vitest 13/13 · lint et types OK
- [x] Bouton « Exporter en PDF » : boîte de dialogue native vérifiée à la main en L10 (nom proposé, enregistrement, annulation)
- [x] Texte sélectionnable et ordre de lecture du PDF : vérifiés en P0.4
- [ ] Polices définitives (Libertinus Serif provisoire) et poids de l'exécutable : voir D-009
- [ ] Première compilation longue (environ 6 min) à cause de l'optimisation des dépendances en dev : à surveiller

### P0.4 — Relecture du PDF comme un ATS
- [x] pdf.js 6.5 (Apache-2.0), chargé à la demande dans un Web Worker ; `isEvalSupported: false`, limite de 20 pages, ressources libérées même en cas d'erreur
- [x] Commande `cv_pdf_bytes` : PDF transmis en binaire brut (sans JSON)
- [x] Contrôle pur `core/ats/extraction` : fragments attendus présents, dans l'ordre, accents intacts, espaces intacts, **aucun mot collé à son voisin**, liens `mailto:`/`https://` cliquables, coordonnées renseignées lisibles en page 1
- [x] Extraction tenant compte des changements de ligne (position verticale), pas seulement des indicateurs de fin de ligne de pdf.js
- [x] Liens cliquables dans le modèle (e-mail → `mailto:`, adresses web → `https://` uniquement)
- [x] Jeu de test fictif de 2 pages (`tests/fixtures/cv-sample.json` + PDF) ; un test Rust échoue si le PDF commité est périmé (Typst produit un PDF déterministe)
- [x] Test d'intégration : le vrai PDF Typst relu par pdf.js → 0 absent, 0 désordre, 0 accent ni espace altéré, tous les liens présents, « Œnologie » conservé
- [x] Défauts réels trouvés et corrigés grâce au contrôle : **adresse web coupée en fin de ligne** (coordonnées rendues insécables) ; **nom et titre lus collés** (extraction par position) ; **faux positif « téléphone »** sur « ISO 27005 » (contrôle fondé sur les coordonnées renseignées)
- [x] Vérifié dans l'application : relecture en 120 à 300 ms, rapport et texte extrait affichés
- [x] Métadonnées PDF : titre, auteur et langue (`fr`) renseignés
- [x] `cargo test` 24/24 · clippy OK · Vitest 29/29 · lint et types OK
- [ ] Mise en page en deux colonnes : à tester quand un modèle deux colonnes existera (L7) ; le contrôle d'ordre est déjà testé sur un cas simulé
- [ ] Relecture avec d'autres extracteurs (pdftotext, etc.) : non faite ; pdf.js seul

### P0.5 — Export Word (DOCX)
- [x] Générateur `src/lib/docx/build.ts` (bibliothèque `docx` 9.17, MIT), mêmes données que le PDF (D-011)
- [x] Styles Word natifs : Titre 1 (nom), Titre 2 (rubriques) ; vraies listes à puces ; liens `mailto:`/`https://` ; langue `fr-FR` ; marges et format A4 identiques au PDF
- [x] Aucun tableau, zone de texte ni image ; période alignée par tabulation ; séparateur de coordonnées jamais seul en début de ligne
- [x] Commande `cv_save_docx` : octets bruts, contenu validé (ZIP, parties Word, ≤ 10 Mo), chemin choisi uniquement dans la boîte de dialogue native
- [x] Tests : parties obligatoires, styles, nombre de puces, absence de tableau/image, langue, liens, échappement des caractères spéciaux, **relecture du texte avec le même contrôle ATS que le PDF** (0 défaut) ; 4 contenus invalides refusés (Rust)
- [x] Vérifié dans Word 365 (ouverture en lecture seule par automatisation) : fixture de 2 pages, Titre 1 + 5 Titre 2, 33 paragraphes en liste, 0 tableau, 3 liens, langue française, 0 faute d'orthographe signalée ; rendu visuel contrôlé
- [x] Vérifié dans l'application : bouton « Exporter en Word (.docx) » → boîte de dialogue → fichier enregistré, message « Document Word enregistré », fichier rouvert dans Word ; contenus invalides refusés avant toute boîte de dialogue
- [x] `cargo test` 25/25 · clippy OK · Vitest 36/36 · lint, types et build OK · `npm audit` 0 vulnérabilité
- [ ] Ouverture dans LibreOffice et Google Docs : non testée (non installés)
- [ ] Mise en forme identique au PDF : volontairement « proche », police à harmoniser au lot L7

### P0.6 — Import d'un CV existant (PDF, Word, texte)
- [x] Sélection par la boîte de dialogue native ; fichier lu par Rust, lecture bornée à 10 Mo (D-012)
- [x] Type établi par signature binaire ; refus propres et expliqués : vide, trop gros, type non pris en charge, **extension trompeuse**, **document protégé par mot de passe**, ancien `.doc`, fichier endommagé, **archive piégée (zip bomb)**
- [x] DOCX : paragraphes, niveaux de titre (Heading/Titre), listes, tabulations, sauts de ligne, tableaux, entités ; texte supprimé (suivi des modifications) et codes de champs ignorés ; aucune DTD ni entité externe résolue
- [x] TXT : UTF-8, UTF-16, Windows-1252 ; binaire renommé en `.txt` refusé
- [x] PDF : extraction par pdf.js ; PDF protégé → message dédié ; PDF sans texte → « probablement scanné », l'OCR viendra plus tard
- [x] Journal sans nom de fichier ni contenu (vérifié : seuls la taille et le code de refus apparaissent)
- [x] Tests Rust (15) : signatures, extensions trompeuses, OLE, zip bomb, lecture bornée du document, trop d'entrées, XML tronqué, entités DTD, encodages, fichier creux de 11 Mo, relecture du DOCX produit par l'application
- [x] Fichiers réels (créés hors du dépôt) : `.docx` chiffré par Word → refusé ; zip bomb zip64 de 200 Mo → refusée en 1 ms ; exécutable renommé `.pdf` → refusé ; PDF renommé `.docx` → refusé ; fichier de 11 Mo → refusé ; texte Windows-1252 → accents restitués
- [x] Vérifié dans l'application : import du PDF (2 pages, 62 paragraphes), du DOCX (60 paragraphes, 6 titres reconnus), du document protégé (message clair), du PDF sans texte (avertissement)
- [x] `cargo test` 40/40 · clippy OK · Vitest 43/43 · lint, types, build OK · `npm audit` 0 vulnérabilité
- [x] Ordre de lecture des PDF en colonnes : heuristique de gouttière et corpus de 11 CV fictifs variés (fait au lot L11)
- [ ] PDF protégé par mot de passe : vérifié par test unitaire de classification, pas avec un vrai PDF chiffré
- [x] Analyse en rubriques, écran de validation et enregistrement dans le profil (fait au lot L11)

### P0.7 — Clé d'API dans le Gestionnaire d'identification Windows
- [x] Module `secrets` (`keyring-core` + coffre Windows natif, D-013) : enregistrer, remplacer, état, supprimer ; lecture de la valeur réservée au code Rust
- [x] Identifiant générique `CV Strategist/ai-api-key`, persistance « ordinateur local » (vérifié avec `cmdkey /list`)
- [x] Commandes IPC : la valeur n'est jamais renvoyée (présence + 4 derniers caractères seulement) ; valeur reçue effacée de la mémoire (`zeroize`)
- [x] Saisie contrôlée (vide, > 512 caractères, espaces ou caractères de contrôle refusés) avec messages en français
- [x] Test Rust dans le **vrai** Gestionnaire d'identification : écriture, relecture, remplacement, suppression, sous un nom réservé aux tests et nettoyé
- [x] Vérifié dans l'application avec une clé fictive : saisie invalide refusée ; enregistrement → champ vidé, « se termine par wxyz » ; état conservé après rechargement ; suppression avec étape de confirmation → identifiant absent de Windows
- [x] Clé fictive absente de tous les journaux (vérifié)
- [x] `cargo test` 44/44 · clippy OK · Vitest 44/44 · lint, types, build OK · `npm audit` 0 vulnérabilité
- [ ] Bouton « Tester la clé » (clé invalide, quota, réseau) : avec l'intégration de l'IA (lot IA)
- [x] Effacement de la clé lors de la « suppression totale des données » : fait en L13

### P0.8 — Tests de bout en bout (Playwright)
- [x] Playwright 1.66 avec Edge installé (aucun téléchargement) ; contrôles d'accessibilité axe-core (D-014)
- [x] Faux processus natif injecté dans la page, piloté depuis Node (états, erreurs, octets binaires)
- [x] 27 scénarios avec IPC simulé : mode navigateur, canal connecté, objectifs (vide, validation, création, suppression, panne), aperçu (pages, débordement, erreur, temporisation), export PDF (enregistré, annulé), export Word (archive transmise), relecture ATS (écarts listés), import (annulé, Word, PDF, scanné, endommagé, 4 refus), clé d'API (enregistrement non réaffiché, saisie invalide conservée, suppression confirmée ou annulée, coffre inaccessible)
- [x] Accessibilité : 0 violation WCAG 2.0 à 2.2 A/AA détectée automatiquement (états ordinaires et d'erreur) ; tous les contrôles atteignables au clavier, dans l'ordre, avec un focus visible
- [x] 6 scénarios sur l'application réelle (WebView2 + Rust) : démarrage, objectif persistant après rechargement, rendu Typst réel et débordement, relecture ATS du vrai PDF, clé écrite puis supprimée dans le vrai Gestionnaire d'identification, données de l'utilisateur intactes
- [x] Isolement par dossier, profil WebView2 et nom de secrets temporaires, réservé aux versions de développement ; vérifié : aucun processus, identifiant ni dossier restant après les tests
- [x] Stabilité : 81/81 (IPC simulé, 3 passages) et 12/12 (application réelle, 2 passages)
- [x] Code de test vérifié par TypeScript et ESLint
- [ ] Boîtes de dialogue natives (export, import) : hors de portée de Playwright ; vérifiées manuellement par pilotage du bureau (P0.5, P0.6)
- [ ] Intégration continue (GitHub Actions sous Windows) : à décider avec le lot L0/L1

### P0.9 — Installateurs et rapport de preuve technique
- [x] Installateurs en français : NSIS (français seul, utilisateur courant, sans droits administrateur) et MSI (langue 1036, assistant en français, vérifié dans la base MSI)
- [x] WebView2 absent : programme d'amorçage Microsoft téléchargé silencieusement (configuré, cas non rencontré)
- [x] Compilation livrable : NSIS 15,4 Mo, MSI 21,8 Mo, exécutable 44,3 Mo
- [x] Variables d'isolement des tests absentes de l'exécutable livrable (vérifié dans le binaire)
- [x] Sous Windows 11 (ce poste) : installation silencieuse en 3,4 s → entrée « Applications installées », raccourci menu Démarrer ; lancement de la version installée → interface embarquée, canal connecté, aperçu affiché ; désinstallation en 7,4 s → dossier, entrée et raccourci supprimés, données de l'utilisateur conservées
- [x] Mémoire au repos mesurée : 16,5 Mo (application) + 177 Mo (WebView2), mémoire privée
- [x] Rapport `docs/POC_REPORT.md` : 10 critères évalués ; D-001 et D-002 confirmées
- [x] **Windows 11 vierge (Windows Sandbox)** : NSIS installé en 4,7 s, lancé (processus WebView2, base créée), désinstallé en 6,1 s proprement ; MSI installé (code 0, 124 s) puis désinstallé (3,2 s) ; deux passages concordants
- [ ] Parcours fonctionnel dans l'interface sur machine vierge : impossible à automatiser dans le Sandbox (contrôle à distance de WebView2 ignoré) ; vérifié sur ce poste seulement
- [x] Clé `HKCU\Software\CV Strategist` laissée par la désinstallation NSIS : supprimée par un crochet (`src-tauri/windows/installer-hooks.nsh`), sauf en mise à jour ; vérifié sur ce poste ; dans le Sandbox, le MSI s'installe désormais dans `Program Files`
- [x] Raccourcis du MSI : présents (menu Démarrer, sous-dossier « CV Strategist », et Bureau) et supprimés à la désinstallation ; l'absence signalée venait du script de test
- [ ] Installateur NSIS recompilé **bloqué** dans le Sandbox par une stratégie de contrôle d'application (non signé) : à résoudre par la signature de code (A11)
- [ ] **Windows 10 vierge** : non testé ; procédure écrite dans le rapport
- [ ] Écrans de l'installateur NSIS : seul le premier vu (en français)
- [ ] Signature de code (SmartScreen) : décision A11

## Phase 1 — MVP

### L1 — Design system et structure de l'application
- [x] Jetons « Dossier » centralisés dans `src/styles.css` (couleurs sémantiques, typographie, rayons, ombres) ; couleurs par défaut de Tailwind retirées
- [x] Contrastes WCAG 2.2 AA vérifiés automatiquement pour chaque paire utilisée : texte ≥ 4,5:1, contours ≥ 3:1 (`src/core/color/contrast.test.ts`, 38 tests)
- [x] Polices : Segoe UI (système) pour l'interface, Source Serif 4 embarquée pour les titres (OFL, 93 ko, chargée hors ligne : vérifié dans la vraie fenêtre WebView2)
- [x] Icônes Lucide (ISC), toujours avec libellé, masquées aux lecteurs d'écran
- [x] Composants de base `src/ui/` : bouton (6 variantes, 2 tailles, chargement), champs texte/liste/zone de texte (libellé, aide, facultatif, erreur reliée), message d'état (4 tons, icône + texte), en-tête de page, section, état vide, « navigateur seul »
- [x] Structure : menu latéral regroupé par intention (Préparer, Produire, Paramètres), lien d'évitement, zone de contenu défilante
- [x] Navigation par l'adresse (`#/objectifs`…) sans bibliothèque : Retour/Suivant, rechargement, page introuvable, titre de fenêtre (5 tests unitaires, 6 tests de bout en bout)
- [x] Clavier : lien d'évitement en premier, puis menu, puis contenu ; focus sur le titre après changement de page ; focus visible partout (tests de bout en bout)
- [x] Écrans de la Phase 0 répartis en pages avec les composants : Objectifs, Importer un CV, Aperçu et export, Paramètres (clé d'API, À propos)
- [x] axe-core WCAG A/AA : 0 violation sur les 4 pages et sur les états d'erreur
- [x] Aucun débordement horizontal, menu entièrement visible à 1024×640, 1366×768 et 1920×1080 (tests) ; captures revues à 1366×768 (100 % et 125 %) et 1920×1080, et dans la vraie fenêtre (1280×800 à 125 %)
- [x] `docs/DESIGN_SYSTEM.md` : principes, jetons, structure, composants, rédaction, accessibilité, limites
- [x] Vérifications : Vitest 87 réussis (1 ignoré) · e2e simulés 40/40 · e2e application réelle 6/6 · lint et types OK · build OK
- [ ] Lecteur d'écran réel (NVDA, Narrateur) et zoom du texte à 200 % : non testés
- [ ] Suppression d'un objectif sans confirmation ni annulation : à revoir quand les CV y seront rattachés

### L2 — Profil maître : identité, coordonnées, présentation
- [x] Migration `0002_user_profile.sql` : profil unique (`id = 1`), coordonnées une par type (e-mail, téléphone, ville, pays, LinkedIn, GitHub, portfolio, site), contraintes de longueur et de type en base
- [x] Dépôt Rust `db/profile.rs` : lecture (profil vide si rien n'est enregistré), enregistrement complet en une transaction ; champs inconnus refusés ; tous les champs facultatifs (§4.1 : rien n'est imposé, pas d'adresse postale)
- [x] Validation native : longueurs en caractères ; e-mail ; téléphone (6 à 15 chiffres) ; liens `http`/`https` seulement (`javascript:`, `file:`, `data:` refusés), `https://` ajouté si absent ; LinkedIn et GitHub sur leur domaine
- [x] Même validation côté interface (`src/core/profile/validate.ts`) pour signaler toutes les erreurs avant l'envoi ; mêmes cas de test qu'en Rust
- [x] Commandes `profile_get` et `profile_save`, client typé Zod
- [x] Page « Profil » (première du menu, page d'accueil) : Identité, Coordonnées, Présentation professionnelle (intitulé, situation, domaine, objectif, résumé, type de poste, mobilité, disponibilité)
- [x] États : chargement, échec de chargement (aucun formulaire vide trompeur), jamais enregistré, modifications non enregistrées, enregistrement en cours, réussi (date du dernier enregistrement), erreurs par champ (focus sur la première), refus du processus natif, panne de stockage (saisie conservée)
- [x] Éléments utiles à un CV encore vides signalés (nom, moyen de contact, intitulé) sans être imposés
- [x] Quitter la page avec des modifications non enregistrées demande confirmation (menu et bouton Précédent) ; Échap = rester ; Ctrl+S enregistre
- [x] Tests : Rust 56 réussis (dont 11 pour le profil : transaction annulée sur panne, réouverture du fichier, contraintes en base) · Vitest 125 réussis (1 ignoré) · e2e simulés 53/53 (dont 12 pour le profil) · e2e application réelle 7/7 (persistance SQLite, normalisation native, confirmation de sortie) · Clippy, lint et types OK
- [x] axe-core : 0 violation sur la page Profil ; aucun débordement à 1024×640, 1366×768, 1920×1080 ; captures revues (dont la vraie fenêtre WebView2)
- [ ] Photo facultative : non incluse (désactivée par défaut, A14) ; toujours absente après L7 (aucun des trois modèles ne la prévoit)
- [x] Choix, CV par CV, des coordonnées affichées : fait en L6
- [x] Export et suppression des données (§13) : faits en L13
- [ ] Lecteur d'écran réel et zoom du texte à 200 % : non testés

### L3 — Formations et expériences
- [x] Migration `0003_education_experience.sql` : formations, expériences, éléments détaillés (une ligne par élément), dates partielles « 2023 » ou « 2023-03 », contraintes en base (types, statuts, période cohérente, « en cours » sans date de fin, suppression en cascade)
- [x] Formations : établissement, diplôme, spécialité, début, fin (« fin prévue » si en cours), lieu, description, statut obtenu / en cours / interrompu **obligatoire** (un diplôme ne paraît jamais obtenu par défaut)
- [x] Expériences : 7 types (expérience professionnelle, stage, alternance, projet académique, projet personnel, bénévolat, mission indépendante), intitulé, organisation, contrat (pour un emploi), période ou « en cours », lieu, outils
- [x] Éléments détaillés (mission, responsabilité, réalisation, résultat mesurable) : ajout, modification, réordonnancement au clavier (Monter / Descendre), retrait ; 30 au plus ; **identifiant conservé** à chaque modification (pour le choix et la reformulation par CV, L6) ; un élément d'une autre expérience est refusé
- [x] Validation native (autorité) et côté interface (toutes les erreurs d'un coup) avec les mêmes cas de test ; dates et périodes testées des deux côtés
- [x] Rubriques du profil en onglets (`#/profil`, `#/profil/formations`, `#/profil/experiences`) ; le menu principal reste sur « Profil »
- [x] Listes triées : en cours d'abord, puis les plus récentes, sans date en dernier ; périodes lisibles (« mars 2024 – aujourd'hui »)
- [x] Une seule entrée modifiée à la fois ; suppression confirmée (Annuler a le focus) ; quitter un formulaire modifié demande confirmation ; focus replacé après chaque action
- [x] Tests : Rust 68 réussis · Vitest 142 réussis (1 ignoré) · e2e simulés 63/63 (dont 7 pour L3 et l'accessibilité des formulaires ouverts) · e2e application réelle 8/8 (persistance SQLite, ordre des éléments, suppression en cascade) · Clippy, lint et types OK
- [x] axe-core : 0 violation sur les deux rubriques, vides et avec formulaires ouverts en erreur ; captures revues à 1366×768 et 1024×640
- [x] Rattachement des compétences aux expériences (justificatifs) : fait en L4
- [x] Choix des éléments affichés dans chaque CV : fait en L6
- [ ] Lecteur d'écran réel et zoom du texte à 200 % : non testés

### L4 — Compétences, certifications, projets, langues
- [x] Migration `0004_skills_certifications_projects_languages.sql` : compétences, justificatifs, certifications, projets, langues ; contraintes en base (valeurs permises, liens http(s), un seul type de source par justificatif, suppression en cascade)
- [x] Compétences : nom, catégorie (technique, informatique, métier, organisationnelle, comportementale), niveau déclaré facultatif, **pratique réelle obligatoire**, contexte d'utilisation ; liste regroupée par catégorie ; avertissement si niveau élevé sans pratique
- [x] Justificatifs : expériences, projets, formations, certifications du profil, cochés dans l'éditeur ; affichés en clair dans la liste ; compétence **sans justificatif signalée** ; source supprimée → justificatif retiré, compétence conservée ; source disparue entre-temps → refus expliqué
- [x] Certifications : nom, organisme, date (sens selon le statut), durée, numéro, lien de vérification ; statut obtenue / en cours / prévue **obligatoire**
- [x] Projets : personnel ou académique (obligatoire), état facultatif, objectif, contexte, description, contributions, résultats, technologies, dépôt, démonstration ; jamais présentés comme des emplois
- [x] Langues : niveau général (langue maternelle, A1 à C2 avec intitulés CECRL, ou non précisé), détail par activité (compréhension et expression, orales et écrites), certification
- [x] Noms de compétences et de langues uniques, casse et **accents** compris (défaut NOCASE corrigé, voir D-019)
- [x] Pages Formations et Expériences reconstruites sur les briques partagées `EntriesPage` / `useEntryForm`, sans changement de comportement (tests e2e antérieurs inchangés et réussis)
- [x] Tests : Rust 84 réussis · Vitest 147 réussis (1 ignoré) · e2e simulés 75/75 (dont 12 pour L4 : rubriques, justificatifs, doublons, accessibilité des quatre formulaires ouverts) · e2e application réelle 9/9 (justificatifs, doublon accentué refusé, cascade, relecture SQLite) · Clippy, lint et types OK
- [x] axe-core : 0 violation sur les quatre rubriques, vides et avec formulaires ouverts en erreur ; captures revues à 1366 et 1024 px
- [x] Recoupement des types d'expérience « projet » (L3) et de la rubrique Projets : tranché en L6 (D-021), sans fusion
- [ ] Lecteur d'écran réel et zoom du texte à 200 % : non testés

### L5 — Profil de démonstration et informations à compléter
- [x] Migration `0005_demo_and_missing_info.sql` : entrées chargées (`demo_item`) et notes à compléter (`missing_info`)
- [x] Chargement d'un profil JSON depuis la boîte de dialogue native : profil vide exigé, validation complète par les règles de saisie, une seule transaction, section fautive nommée en cas de refus, 1 Mo et 200 entrées au plus
- [x] Justificatifs et notes reliés par des clés propres au fichier ; postes visés (§15.7) chargés comme objectifs
- [x] Retrait du profil de démonstration après confirmation : entrées chargées supprimées, ajouts de l'utilisateur conservés
- [x] `seed/demo-profile.example.json` fictif versionné, `seed/demo-profile.local.json` réel (§15) **hors dépôt**, format décrit dans `seed/README.md` ; le fichier réel est validé par un test qui ne s'exécute que là où il existe
- [x] Rubrique « À compléter » : points calculés depuis les données (identité, dates, libellés, missions, justificatifs, niveaux de langue, rubriques vides) et notes du profil chargé, regroupés par rubrique et par entrée, avec lien vers la rubrique ; « C'est fait » retire une note ; ton non culpabilisant
- [x] Le bandeau « À compléter pour un CV » de la page Identité renvoie vers cette rubrique
- [x] Tests : Rust 91 réussis · Vitest 153 réussis (1 ignoré) · e2e simulés 80/80 · e2e application réelle 10/10 · Clippy, lint et types OK ; axe 0 violation (rubrique et Paramètres)
- [x] Vérifié dans l'application réelle, instance isolée : vraie boîte de dialogue Windows, chargement de l'exemple (15 entrées), rubrique « À compléter », retrait (retour au profil vide)
- [ ] Chargement du profil réel dans votre propre base : à faire par vous (Paramètres), non fait par l'assistant

### L6 — Création manuelle d'un CV
- [x] Migration `0006_cv.sql` : CV, coordonnées affichées, rubriques, entrées et éléments masqués ; un CV **sélectionne** dans le profil (une clé étrangère par type de source, suppression en cascade), il ne copie rien (D-021)
- [x] Commandes `cv_list`, `cv_get`, `cv_create`, `cv_save`, `cv_delete` ; validation complète côté Rust (7 rubriques, source unique par CV, rubrique compatible, élément appartenant à son expérience, 60 entrées et 80 compétences ou langues au plus) ; enregistrement dans une transaction, identifiants des entrées conservés
- [x] Écran « Mes CV » : liste, création (tout le profil ou CV vide, objectif facultatif qui propose le titre), suppression après confirmation
- [x] Écran d'un CV : titre et objectif, coordonnées affichées, rubriques à afficher, renommer et réordonner, entrées à ajouter, retirer et réordonner, éléments d'expérience à masquer ; tout au clavier (Monter / Descendre), annonces pour lecteur d'écran, garde contre la perte des modifications
- [x] Aperçu Typst réel à côté de l'éditeur, mis à jour à chaque changement ; export PDF et Word du CV
- [x] Expériences de type « projet » proposées dans la rubrique Projets ; une source n'apparaît qu'une fois par CV (D-021, ferme le point ouvert de D-019)
- [x] Tests : Rust 99 réussis · Vitest 169 réussis (1 ignoré) · e2e simulés 87/88, puis le test en échec rejoué seul et réussi · e2e application réelle 11/11 · Clippy, lint et types OK ; axe 0 violation sur l'écran d'un CV
- [x] Vérifié dans l'application réelle, instance isolée et profil fictif : création depuis le profil, aperçu Typst d'une page, déplacement d'une expérience, rubrique masquée et coordonnée ajoutée, enregistrement relu dans SQLite après rechargement ; 1280 et 1024 px sans débordement horizontal
- [ ] Test instable : « langue … niveaux CECRL … doublon refusé » (sections.spec) a échoué une fois sous charge dans la suite complète, réussi seul ; à surveiller
- [ ] Enregistrement automatique : prévu en L8 (enregistrement explicite pour l'instant)
- [ ] Lecteur d'écran réel : non testé

### L7 — Trois modèles de CV
- [x] Migration `0007_cv_template.sql` : modèle choisi pour chaque CV (« ATS minimaliste » par défaut, CV existants compris) ; validé côté Rust, valeur inconnue refusée
- [x] Modèles Typst **ATS minimaliste** (une colonne, recommandé), **Professionnel moderne** (titres en marge, nom en Libertinus Serif) et **Étudiant / Junior** (compact, en-tête centré, compétences et langues en ligne) ; éléments communs dans `common.typ` ; aucune chaîne du CV évaluée (test d'injection par modèle)
- [x] Choix du modèle à la création et dans la rubrique « Mise en page » du CV, aperçu Typst mis à jour aussitôt ; avertissement de compatibilité pour le modèle moderne (§6) ; modèle affiché dans la liste des CV
- [x] Ordre conseillé du modèle Junior : appliqué à la création, proposé ensuite par « Ranger les rubriques dans cet ordre » (jamais imposé)
- [x] Export Word décliné par modèle (polices Office, en-tête, listes courtes), toujours en une colonne, sans tableau ni zone de texte
- [x] Polices réduites à Source Sans 3 et Libertinus Serif (8 fichiers OFL, licences dans `src-tauri/fonts/`) ; exécutable de débogage 73,2 → 64,8 Mo ; couverture des caractères usuels testée
- [x] Relecture ATS par modèle avec pdf.js (texte, ordre, accents, espaces, liens, coordonnées) sur un PDF de référence par modèle ; contrôle d'ordre ajusté aux détails d'en-tête d'une entrée (D-022)
- [x] Analyse de mise en page : débordement bas mesuré sur la ligne de base (faux signalement corrigé)
- [x] Tests : Rust 103 réussis · Vitest 183 réussis (1 ignoré) · e2e simulés CV, accessibilité, rendu et import 42/42 (nouveau scénario « modèles ») · e2e application réelle 11/11 (changement de modèle enregistré dans SQLite, rendu Typst réel) · Clippy, lint et types OK ; axe 0 violation sur l'écran d'un CV
- [x] Vérifié dans l'application réelle, instance isolée et profil fictif : création avec le modèle Junior (ordre conseillé, une page), passage au modèle moderne (avertissement, aperçu), relecture visuelle des trois modèles ; 1366 et 1024 px
- [x] Rendu du .docx dans Word : vérifié en L10 (pages rendues par Word lui-même pour les trois modèles et une variante réglée)
- [ ] Suite e2e simulée complète : non relancée en entier (suites touchées seulement)
- [x] Couleur, polices et marges réglables : faits en L8 ; modèles 4 à 7 de la spécification : hors MVP

### L8 — Éditeur : aperçu en direct, mise en page, annuler/rétablir, enregistrement automatique
- [x] Migration `0008_cv_layout.sql` : taille du texte, marges, couleur d'accent, police, espacement, pages visées pour chaque CV ; saut de page avant une rubrique ; valeurs fermées vérifiées par SQLite (CHECK) et par Rust (valeur hors liste refusée, champ inconnu refusé)
- [x] Réglages de mise en page dans l'écran du CV, aperçu Typst mis à jour aussitôt ; six couleurs d'accent toutes à un contraste ≥ 4,5:1 sur blanc (testé) ; Junior vise une page par défaut
- [x] Modèles Typst : police du texte, facteur d'espacement et saut de page (`pagebreak(weak: true)`) ; PDF de référence inchangés avec les réglages par défaut
- [x] Enregistrement automatique 0,8 s après la dernière modification, seulement si le CV est valide ; un envoi à la fois ; la réponse n'écrase pas une saisie faite pendant l'envoi ; échec affiché sans nouvelle tentative en boucle, « Réessayer » ; envoi de la dernière modification en quittant l'écran ; confirmation avant de quitter un CV invalide
- [x] Annuler / Rétablir (boutons, Ctrl+Z, Ctrl+Y, Ctrl+Maj+Z) : historique pur de 100 étapes, frappes d'un même champ regroupées
- [x] Glisser-déposer des rubriques et des entrées (poignée, repère de dépôt, annonce) ; Monter / Descendre conservés pour le clavier ; dépôt de fichiers de Tauri désactivé (`dragDropEnabled: false`), sans quoi WebView2 bloque le glisser-déposer HTML
- [x] Alerte « page peu remplie avant la suivante » (saut de page mal placé, mauvaise répartition) en plus du débordement, de la dernière page presque vide, de la police trop petite et du texte hors marges
- [x] Page de démonstration « Aperçu et export » retirée (D-021) : exports et relecture ATS dans l'écran du CV ; tests correspondants réécrits sur l'éditeur
- [x] Tests : Rust 106 réussis · Vitest 192 réussis (1 ignoré) · e2e simulés **suite complète** 90/90 · e2e application réelle 10/10 (réglages relus depuis SQLite après rechargement, saut de page Typst réel → 2 pages, débordement et page peu remplie signalés, Ctrl+Z, relecture ATS) · Clippy, lint et types OK ; axe 0 violation sur l'écran d'un CV, état invalide compris
- [x] Vérifié dans l'application réelle, instance isolée et profil fictif : réglages et aperçu, glisser-déposer natif de WebView2 (souris pilotée par le protocole de débogage, glissement natif intercepté), ordre et réglages relus depuis SQLite après rechargement ; 1366 et 1024 px
- [ ] Glisser-déposer avec la vraie souris de Windows : non fait (seul le pipeline de glissement de WebView2 a été piloté)
- [x] Fermer la fenêtre dans les 0,8 s qui suivent une modification ne la perd plus : corrigé en L14
- [ ] Alerte « incohérence » de §5.2 (styles incohérents entre entrées) : non couverte, les modèles imposent un style unique
- [x] Duplication et historique des versions : faits en L9

### L9 — Duplication, versions, historique
- [x] Duplication d'un CV (§5.1, §5.3) : copie indépendante (sélection, ordre, mise en page, coordonnées), titre « Copie de … », nouvelles entrées ; depuis la liste « Mes CV » et depuis l'écran du CV ; la copie s'ouvre aussitôt ; les versions de l'original ne sont pas copiées
- [x] Migration `0009_cv_version.sql` : versions figées (état enregistrable + contenu résolu), **immuables** (déclencheur SQLite qui refuse toute modification), supprimées avec leur CV ; nom 1 à 80 caractères, 100 versions au plus par CV, tailles bornées
- [x] L'état d'une version est lu **dans la base** (jamais fourni par l'interface) ; le contenu résolu est validé contre le modèle de rendu Rust puis gardé à l'identique
- [x] Écran du CV, rubrique « Versions enregistrées » : nommer et enregistrer (seulement quand tout est enregistré), afficher une version figée dans l'aperçu (exports et relecture ATS portent sur elle), restaurer (sélection, ordre, mise en page ; annulable par Ctrl+Z), supprimer avec confirmation
- [x] Restauration sûre : les éléments supprimés du profil depuis (entrées, éléments détaillés, objectif) sont retirés et signalés, au lieu de faire échouer l'enregistrement
- [x] Tests : Rust 110 réussis (duplication indépendante, version figée et immuable, cascade, limites) · Vitest 195 réussis (1 ignoré) · e2e simulés **suite complète** 93/93 (duplication, versions, restauration avec éléments supprimés) · e2e application réelle 11/11 (version relue depuis SQLite, rendue par Typst et relue comme un ATS, restauration enregistrée, copie sans versions, cascade) · Clippy, lint et types OK ; axe 0 violation avec une version affichée
- [x] Vérifié dans l'application réelle, instance isolée et profil fictif : version enregistrée puis affichée (aperçu figé dans l'ancienne couleur pendant que le CV a changé) ; 1366 px
- [ ] Comparaison entre versions : phase 2 de la spécification
- [ ] Une version garde le texte d'origine pour l'aperçu et l'export ; la **restaurer** reprend la sélection et la mise en page, avec le texte actuel du profil (les reformulations propres à un CV viendront plus tard)

### L10 — Export PDF et DOCX finalisé
- [x] Nom de fichier proposé : « Prénom Nom - Titre du CV », plus « (nom de la version) » quand une version est affichée ; nettoyé par Rust (caractères interdits par Windows, caractères de contrôle, noms réservés CON/NUL/COM1…, points finaux, 100 caractères) ; le chemin vient toujours de la seule boîte de dialogue native
- [x] Le Word suit les réglages de mise en page : police avec empattements → Cambria, espacement serré / aéré (même facteur que les modèles Typst), « commencer sur une nouvelle page » → saut de page Word
- [x] Contrôle après export : le PDF **réellement écrit** est relu sur le disque (taille bornée) puis contrôlé comme par un ATS, automatiquement
- [x] « Ouvrir le fichier » et « Afficher dans le dossier » : ne portent que sur le dernier fichier exporté, retenu côté Rust (le frontend ne donne jamais de chemin) ; Explorateur appelé sans interpréteur de commandes ; fichier déplacé depuis → message clair
- [x] Messages : fichier ouvert dans un autre programme (accès refusé) ; problèmes de mise en page de l'aperçu rappelés à l'export ; Word « proche du PDF, pas identique » (A1) ; annulation explicite
- [x] Tests : Rust 113 réussis (nom de fichier, décodage de l'en-tête, écriture, relecture, fichier disparu) · Vitest 200 réussis (Word : police, espacement, saut de page ; nom proposé) · e2e simulés **suite complète** 94/94 (nom proposé, contrôle du fichier écrit, ouvrir/afficher, fichier déplacé, fichier verrouillé, problèmes signalés, Word et son en-tête) · e2e application réelle 12/12 (actions sans export : rien n'est relu ni ouvert, un chemin fourni est ignoré) · axe 0 violation après un export · Clippy, lint et types OK
- [x] Vérifié dans l'application réelle, instance isolée et profil fictif : boîte d'enregistrement avec le nom proposé, PDF écrit puis relu depuis le disque (52 éléments, ordre, accents et liens intacts), « Afficher dans le dossier » sélectionne le fichier (espaces et tiret long dans le nom), boîte Word avec le nom décodé, annulation signalée
- [x] Rendu dans Word vérifié : pages produites par Word lui-même pour les trois modèles et une variante (Cambria, aéré, saut de page) : styles de titres, puces, dates alignées, liens
- [ ] « Ouvrir le fichier » : couvert par les tests simulés et le même code que « Afficher dans le dossier » ; non déclenché à la main (il aurait ouvert le lecteur PDF de l'utilisateur)
- [ ] Relecture du .docx exporté : contrôlée par les tests (même contrôle ATS) mais pas après chaque export dans l'application

### L11 — Import de CV avec écran de validation
- [x] Analyse locale (`src/core/import/parse.ts`) : rubriques FR/EN (titres Word, capitales, « : »), identité (NOM en capitales, nom trouvé hors de l'en-tête), coordonnées (e-mail, téléphone, LinkedIn, GitHub, site, ville), dates (mois FR/EN, numériques, « aujourd'hui », « présent », « depuis », année seule), expériences (intitulé, organisation, lieu, type : stage, alternance, bénévolat, indépendant), formations (statut en cours / obtenue), certifications (organisme, en cours, prévue), projets (technologies, personnel / académique), compétences (catégorie selon le libellé, mise en pratique proposée), langues (CECRL, niveau déduit des mots)
- [x] Points à vérifier écrits en clair : nom, organisation ou établissement introuvable, fin avant début, début dans le futur, chevauchement de périodes, niveau ou statut déduit, texte raccourci aux limites ; rien n'est perdu (« Non repris »)
- [x] Corpus de 11 CV fictifs (`tests/fixtures/import/`) : classique, période avant l'intitulé, anglais, étudiant, titres Word, colonne latérale lue en premier, sans puces, reconversion, certifications et langues, incohérences, NOM en capitales
- [x] PDF en colonnes : lecture par colonnes pour l'import (gouttière détectée), ordre du flux sinon ; les trois modèles Typst restent lus dans le bon ordre
- [x] Écran de revue : chaque élément modifiable, à importer ou à écarter (« Tout sélectionner »), texte d'origine consultable, contrôles avant envoi avec focus sur le premier champ à corriger, confirmation avant d'abandonner, résumé après enregistrement
- [x] Enregistrement en une transaction (`profile_import_save`) : tout ou rien, identité sans remplacement, compétences et langues déjà présentes ignorées, entrées semblables décochées par défaut, 300 entrées au plus
- [x] Libellés du profil regroupés (`features/profile/labels.ts`), partagés par les pages du profil et la revue
- [x] Tests : Rust 116 réussis (fusion sans remplacement, doublons, entrée refusée = rien d'enregistré, champ inconnu, trop d'entrées) · Vitest 230 réussis (dates, corpus, colonnes, modèle de revue) · e2e simulés **suite complète** 98/98 (revue, correction, choix, enregistrement, refus, abandon, document sans CV, PDF) · e2e application réelle 13/13 (transaction SQLite, pas de remplacement, doublon ignoré) · axe 0 violation sur la revue, avec erreurs et confirmation · Clippy, lint et types OK
- [x] Vérifié dans l'application réelle, instance isolée et profil fictif déjà rempli : CV fictif en deux colonnes produit par Word, importé en .docx puis en PDF par la boîte de dialogue native ; propositions exactes ; enregistrement dans SQLite sans remplacer le prénom, l'e-mail ni le niveau d'anglais existants ; second import : tout décoché par défaut
- [ ] OCR des documents scannés : hors périmètre (plus tard)
- [ ] Corpus limité à des CV fictifs écrits pour les tests et à un PDF Word : pas de CV réels variés (données personnelles, D-005) ; les mises en page très graphiques (blocs flottants, texte en image) restent à évaluer
- [ ] Mise en page en deux colonnes faite de zones de texte flottantes : non testée (le PDF Word de test utilise un tableau)

### L12 — Contrôles ATS de base
- [x] Règles explicites et testées (`src/core/ats/structure.ts`, fonctions pures) sur le CV final : **coordonnées** (nom, e-mail affiché, téléphone, ville, intitulé), **rubriques importantes** (expériences — ou projets pour un premier emploi —, formation, compétences ; rubrique cochée mais vide signalée une seule fois), **titres** (usuels selon le dictionnaire de l'import, doublons), **dates** (absentes, fin avant début, début futur, ordre antéchronologique, « en cours » compris), **mise en page** (modèle à titres en marge, police < 10 pt, plus de deux pages), **texte extrait** (relecture du PDF : passages absents, altérés ou en désordre, coordonnées hors de la page 1, liens non cliquables)
- [x] Trois niveaux : problème bloquant, avertissement, suggestion ; chaque constat dit quoi faire et mène à la rubrique ou au bloc de l'éditeur concerné (focus placé sur son titre)
- [x] « Contrôle ATS » dans l'écran du CV, sous l'aperçu : score de structure sur 100 (règles visibles), mots-clés et rédaction « non évalués » (offres en phase 2, orthographe plus tard), rubriques détectées, relecture du PDF et texte extrait dans l'ordre de lecture, mention obligatoire (§7.5) ; la relecture n'est comptée que pour le contenu relu (une modification la rend caduque) ; l'export PDF relance la relecture sur le fichier écrit
- [x] Tests : Vitest 240 réussis (10 sur les règles) · e2e simulés **suite complète** 103/103 (score, problèmes classés, titre peu usuel corrigé, liens vers la rubrique et les coordonnées, e-mail masqué, modèle moderne, relecture caduque) · e2e application réelle 13/13 (relecture du vrai PDF Typst comptée sans problème de texte) · axe 0 violation sur le contrôle ATS avec problèmes · lint et types OK
- [x] Vérifié dans l'application réelle, instance isolée et profil fictif importé : diagnostic conforme au profil (deux rubriques cochées mais vides signalées), relecture du vrai PDF ajoutée au score ; modèle « Professionnel moderne » : avertissement, aucun faux problème de texte
- [ ] Rapport non enregistré (table `ats_report` de la proposition) : recalculé à l'affichage ; à enregistrer avec les versions quand l'historique des analyses sera utile
- [ ] Mots-clés de l'offre (§7.2, phase 2) et qualité de rédaction (§7.3, orthographe) : non évalués
- [ ] Le document Word exporté n'est pas relu dans l'application (seul le PDF l'est)

### L13 — Sauvegarde, restauration, export JSON, suppression des données
- [x] Sauvegarde `.cvsbackup` (`src-tauri/src/backup.rs`) : copie cohérente de la base (`VACUUM INTO`), manifeste (versions, date, taille, SHA-256), chiffrement facultatif par phrase de passe (age, 12 caractères au moins) ; la clé d'API n'y figure pas
- [x] Restauration : contrôle complet avant toute modification (taille, contenu exact de l'archive, manifeste, empreinte, intégrité SQLite, clés étrangères, schéma identique à celui de l'application, version), mise à niveau des sauvegardes plus anciennes, contenu montré, confirmation, remplacement avec retour à l'ancienne base en cas d'échec ; remplacement interrompu repris au démarrage
- [x] Copie automatique avant mise à niveau du schéma (la dernière seulement, dossier `backups/`, restaurable comme une sauvegarde)
- [x] Export JSON lisible de toutes les données (profil, rubriques, notes, objectifs, CV et versions)
- [x] Suppression totale : mot `SUPPRIMER` exigé (revérifié par Rust), base remplacée par une base vide, copies automatiques et clé d'API effacées ; clé non supprimée signalée
- [x] Paramètres, rubrique « Vos données » ; messages propres à chaque refus
- [x] Tests : Rust 125 réussis (9 sur ce module) · Vitest 240 réussis · e2e simulés **suite complète** 110/110 · e2e application réelle 14/14 (suppression réelle : base vide, clé effacée du Gestionnaire d'identification) · axe 0 violation (erreurs et confirmations) · Clippy, lint et types OK
- [x] Vérifié dans l'application réelle, instance isolée et profil fictif, par les boîtes de dialogue natives : sauvegarde chiffrée illisible sans phrase, mauvaise phrase refusée, restauration effective (CV créé ensuite disparu), export JSON complet, aucun fichier temporaire restant, journaux sans donnée personnelle
- [ ] Coupure de courant pendant le remplacement : simulée par l'état des fichiers, pas par une vraie coupure
- [ ] Rappel ou sauvegarde périodique automatique : non prévu ; effacement sécurisé du disque : hors périmètre (les fichiers sont supprimés, pas réécrits)
- [x] Audit de vulnérabilités des dépendances Rust (`cargo audit`) : fait en L14

### L14 — Installateur, documentation, rapport de tests
- [x] Fermeture de la fenêtre sans perte : modification en attente enregistrée d'abord ; confirmation si un enregistrement échoue ou si un formulaire est en cours (test réel : WM_CLOSE, puis lecture de la base)
- [x] Base illisible ou trop récente au démarrage : message natif avec la marche à suivre, fichier intact (vérifié avec une base factice)
- [x] Licences tierces : `npm run licences` (534 composants livrés), textes installés avec l'application, échec sur licence non admise
- [x] Installateurs 0.2.0 en français : NSIS 13,3 Mio, MSI 18,2 Mio ; variables d'isolement des tests absentes de l'exécutable
- [x] [Guide d'utilisation](docs/GUIDE_UTILISATEUR.md), [documentation technique](docs/TECHNIQUE.md), [rapport de tests](docs/RAPPORT_TESTS.md), README à jour
- [x] Tests : Rust 125 · Vitest 240 · e2e simulés **suite complète** 114/114 · e2e application réelle 15/15 · Clippy, lint et types OK
- [x] MSI installé puis désinstallé proprement dans un Windows 11 vierge (Sandbox)
- [ ] **Lancement sur Windows 11 vierge : bloqué** par le contrôle d'application, faute de signature (A11). NSIS refusé dès l'installation
- [x] Version livrable installée et lancée sur le poste de développement : interface affichée, base du schéma 1 copiée puis mise à niveau, fermeture normale
- [ ] Installation par-dessus une 0.1.0 encore installée : non vérifiée
- [ ] Windows 10 : non testé
- [x] Exception MPL-2.0 pour cinq paquets imposés par Tauri (D-029) : acceptée le 21/12/2026
- [x] Vulnérabilités connues des dépendances recherchées : npm 0 ; Rust 2, dans `quick-xml` 0.38.4 imposé par Typst, non atteignables (voir le rapport de tests)
- [ ] Passer à une version de Typst qui utilise `quick-xml` 0.41 ou plus, dès qu'elle existe

## Phase 2 — Intelligence métier

Découpage validé le 21/12/2026 : [`docs/PHASE_2.md`](docs/PHASE_2.md) (lots L15 à L23).
### L15 — Offres d'emploi
- [x] Page « Offres » (menu « Postuler ») : ajout par collage, saisie ou fichier PDF, Word ou texte ; lecture, modification, suppression confirmée
- [x] Table `job_offer` (migration 0010), validation côté Rust, objectif facultatif (le supprimer garde l'offre)
- [x] Offres comprises dans la sauvegarde, l'export JSON et la suppression totale
- [x] Texte lu dans un fichier : montré avant l'enregistrement ; quitter demande confirmation ; aucun autre formulaire pendant la lecture
- [x] Texte trop long signalé, jamais coupé ; texte piégé (HTML, SQL, consignes) affiché tel quel
- [x] Tests : Rust 130 · Vitest 244 · e2e simulés **suite complète** 121/121 · e2e application réelle 16/16 · axe 0 violation · Clippy, lint et types OK
- [x] Vérifié dans l'application réelle isolée : base du schéma 9 copiée puis mise à niveau, vrai fichier Word choisi dans la boîte de dialogue Windows, titres et puces conservés
- [ ] Offres réelles : non testées (textes fictifs seulement)
- [ ] Fichier PDF ou texte choisi dans la vraie boîte de dialogue : couvert par les tests simulés et par le même code que l'import de CV, non refait à la main
- [x] Version installée sur le poste (0.2.0) : remplacée par la 0.2.1
### L16 — Exigences d'une offre
- [x] Analyse par règles, sans IA ni réseau : entreprise, lieu, contrat, niveau, missions, compétences, outils, technologies, certifications, diplômes, expérience, langues, qualités
- [x] Classement obligatoire / souhaitée / complémentaire / à confirmer, seulement d'après les mots de l'offre ; phrase d'origine et mot déclencheur affichés
- [x] Écran de vérification : corriger, retirer (et rétablir), ajouter, ajouter depuis une phrase non reconnue ; rien n'est enregistré avant validation
- [x] Texte modifié après la vérification : signalé, nouvelle analyse qui garde corrections et ajouts
- [x] Termes ajoutés à la main reconnus dans les offres suivantes
- [x] Intitulé du poste proposé dans le formulaire d'une offre (à accepter d'un clic)
- [x] Table `job_requirement` (migration 0011), comprise dans la sauvegarde, l'export JSON et la suppression totale
- [x] Mesure sur 15 offres fictives. **À l'aveugle** (7 offres, premier passage) : 53 exigences trouvées sur 56, 2 en trop, 47 importances justes sur 53 dont 5 affirmées à tort. **Après correction** (15 offres, dont ces 7) : 125 sur 125, 2 en trop, aucune importance affirmée à tort
- [x] Tests : Rust 134 · Vitest 265 · e2e simulés **suite complète** 126/126 · e2e application réelle 17/17 · axe 0 violation à trois largeurs · Clippy, lint et types OK
- [x] Vérifié dans l'application réelle isolée : base du schéma 10 mise à niveau, deux offres analysées, une vérification enregistrée
- [ ] Offres réelles : non mesurées ; attendre des résultats plus proches de la mesure à l'aveugle que du score après correction
- [ ] Vocabulaire limité à l'informatique, la cybersécurité, la GRC et la bureautique (choix P1)
- [ ] Test `ats.spec.ts` « relecture du PDF » : un échec ponctuel sur une suite complète, non reproduit en 25 répétitions ; cause non établie
### L17 — Correspondance avec le profil
- [x] Rapport « Comparer à mon profil » pour une offre vérifiée : directe, transférable, partielle, absente, à confirmer
- [x] Chaque résultat donne sa raison ; chaque preuve nomme l'entrée du profil, sa nature et son statut, avec un lien vers la rubrique
- [x] Obligatoires absentes en tête ; points forts, à renforcer, autres absences, éléments à valoriser, éléments secondaires, conseils
- [x] Règles de véracité testées : pas de « directe » sans preuve d'usage ; formation ou certification en cours jamais comptée comme obtenue, prévue jamais comptée ; projet jamais présenté comme un emploi ; durées minimales, sans double compte ; statut déclaré limité jamais relevé
- [x] Rapport recalculé à chaque ouverture, rien n'est enregistré ni modifié
- [x] Tests : Rust 134 · Vitest 311 · e2e simulés **suite complète** 129/129 · e2e application réelle 18/18 · axe 0 violation à trois largeurs · lint et types OK
- [x] Vérifié dans l'application réelle isolée avec un profil et une offre fictifs ; défaut trouvé et corrigé : un emploi sans rapport était compté comme expérience similaire
- [ ] Profil et offres réels : non testés
- [ ] Le lien entre une expérience et un domaine repose sur des mots communs : un intitulé formulé autrement donne « à confirmer »
- [ ] Missions de l'offre : affichées dans les exigences, pas encore comparées aux missions du profil

### Livraison intermédiaire 0.2.1 (L15 à L17)
- [x] Version 0.2.1, guide complété (offres, exigences, correspondance), licences vérifiées ; dépendances identiques à la 0.2.0
- [x] Tests : Rust 134 · Vitest 311 · e2e simulés 129/129 · e2e application réelle 18/18 · lint, types et Clippy OK
- [x] Installateurs construits : NSIS 13,4 Mio, MSI 18,3 Mio ; contenu du MSI contrôlé sans installation
- [x] Base au format 0.2.0 (fictive) : copie automatique puis mise à niveau, objectif conservé
- [x] Installée par-dessus la 0.2.0 sur le poste, avec accord et copie préalable ; démarre, tables existantes inchangées
- [ ] Installateur non signé ; Windows 10 non testé

### L18 — Score de compatibilité
- [x] Score sur 100 selon les six critères du §4.5, avec tableau par critère et points par exigence ; recalcul à la main vérifié sur un exemple dans l'application réelle
- [x] Critère sans exigence : poids réparti sur les autres, et indiqué
- [x] Mention « ni probabilité d'embauche, ni score d'un ATS » toujours visible ; obligatoires absentes avant le score et rappelées à côté
- [x] Pondérations réglables, communes à toutes les offres, conservées après rechargement ; valeurs invalides refusées par l'interface et par Rust ; retour aux valeurs conseillées
- [x] Migration 12 ; pondérations dans la sauvegarde et l'export JSON
- [x] Tests : Rust 136 · Vitest 319 · e2e simulés 130/130 · e2e application réelle 18/18 · axe 0 violation à trois largeurs · lint, types et Clippy OK
- [ ] Vraies offres et vrai profil : non testés ; les coefficients 3/2/1 et la valeur 0,5 sont des choix à confirmer à l'usage
- [x] Installé sur le poste avec la 0.3.0

### L19 — Textes propres à un CV
- [x] Intitulé, présentation et éléments d'expérience adaptables pour un seul CV ; le profil n'est jamais modifié (vérifié par les tests Rust, simulés et sur l'application réelle)
- [x] Aperçu, versions, duplication et relecture ATS du PDF utilisent le texte retenu ; retour au texte du profil et annulation possibles
- [x] Profil modifié depuis : signalé en tête du CV et à côté du texte, avec l'ancien texte cité
- [x] Migration 13 ; versions enregistrées avant L19 toujours lisibles
- [x] Corrigé au passage : deuxième barre de défilement quand un avertissement est affiché ; bouton de relecture ATS qui débordait à 480 px
- [x] Tests : Rust 140 · Vitest 325 · e2e simulés 133/133 · e2e application réelle 18/18 · axe 0 violation à trois largeurs · lint, types et Clippy OK
- [x] Test « fermeture de la fenêtre » : échec isolé expliqué en L20. `taskkill` visait parfois une fenêtre interne ; le test s'adresse maintenant à la fenêtre principale (28 réussites sur 28, processeur chargé)
- [ ] Export Word et sauvegarde : reçoivent les textes propres par construction (même contenu, copie de toute la base), sans test qui vise ce cas précis
- [ ] Intitulés et descriptions de projets non adaptables (D-035)
- [x] Installé sur le poste avec la 0.3.0

### L20 — CV ciblé
- [x] Écran « Préparer un CV » depuis la correspondance : intitulé, ajouts, ordre et retraits proposés, chacun avec sa raison, à accepter ou refuser
- [x] Aucun ajout sans preuve ; compétences sans justificatif et exigences absentes nommées ; aucun emploi ni formation proposé au retrait
- [x] Comparaison du point de départ, du CV proposé et du CV retenu
- [x] Départ de tout le profil ou d'un CV existant, laissé intact ; CV rattaché à l'offre (migration 14), conservé si l'offre est supprimée
- [x] Corrigé au passage : renommer un CV faisait sortir du champ à chaque enregistrement automatique
- [x] Tests : Rust 141 · Vitest 341 · e2e simulés 138/138 · e2e application réelle 19/19 · axe 0 violation à trois largeurs · lint, types et Clippy OK
- [ ] Vraies offres et vrai profil : non testés ; l'utilité de l'ordre proposé reste à juger à l'usage
- [ ] Réponses aux propositions non conservées si l'on quitte l'écran (une confirmation est demandée) ; pas de comparaison après la création (L22)
- [x] Installé sur le poste avec la 0.3.0

### L21 — Contrôle ATS avancé
- [x] Trois notes séparées : structure, mots-clés de l'offre, rédaction
- [x] Terme absent suggéré seulement si le profil le prouve, avec la preuve ; sinon « à justifier » ou « manque réel » ; terme écrit sans preuve signalé
- [x] Rédaction par règles : répétitions, longueurs, formules vagues, ponctuation ; orthographe et grammaire annoncées comme non vérifiées
- [x] Rapport enregistré et figé avec chaque version (migration 15) ; versions plus anciennes toujours lisibles
- [x] Calcul différé après la saisie : environ 48 ms mesurés sur un CV de 80 missions comparé à 15 termes
- [x] Tests : Rust 142 · Vitest 366 · e2e simulés 141/141 · e2e application réelle 19/19 · axe 0 violation à trois largeurs · lint, types et Clippy OK
- [ ] Vraies offres et vrai profil : non testés ; seuils de rédaction à ajuster à l'usage
- [ ] Offre choisie dans le contrôle non enregistrée avec le CV (sauf CV créé depuis une offre)
- [x] Installé sur le poste avec la 0.3.0

### L22 — Comparer les versions
- [x] Deux versions, ou une version et le CV en cours : en-tête, mise en page, ordre et titres des rubriques, textes, entrées, lignes, éléments de liste
- [x] Chaque différence est écrite en mots (Ajouté, Retiré, Modifié, ordre modifié) ; la couleur ne fait que la doubler
- [x] Lecture seule : comparer ne modifie ni le CV ni les versions
- [x] Tests : Rust 142 · Vitest 372 · e2e simulés 143/143 · e2e application réelle 19/19 · axe 0 violation à trois largeurs · lint, types et Clippy OK
- [ ] Une entrée renommée apparaît comme retirée puis ajoutée ; un texte modifié est montré en entier, avant et après, sans détail mot à mot
- [x] Installé sur le poste avec la 0.3.0

### L23 — Parcours guidé et livraison 0.3.0
- [x] Parcours guidé (§10.3) : neuf étapes, progression écrite et barre, étape en cours signalée ; chaque étape ouvre l'écran existant
- [x] Étapes 1 à 4 et 6 lues dans la base ; 5, 7, 8 et 9 cochées à la main ; étapes verrouillées sans offre ou sans CV, avec la raison
- [x] Quitter et reprendre : offre suivie et coches gardées (stockage local de WebView2), valeur abîmée ignorée, offre supprimée signalée ; effacées par la suppression totale
- [x] Vérifié dans l'application réelle, données fictives isolées
- [x] Réglage « clé d'API » retiré ; une ancienne clé est effacée du Gestionnaire d'identification au démarrage (testé dans l'application réelle)
- [x] Licence propriétaire (`LICENSE.txt`), conditions d'utilisation (`docs/CONDITIONS_UTILISATION.md`), Paramètres → À propos
- [x] Guide d'utilisation, README, rapport de tests, D-039
- [x] Tests : Rust 139 · Vitest 379 · e2e simulés 143/143 · e2e application réelle 20/20 · axe 0 violation à trois largeurs · lint, types, Clippy et npm audit OK
- [ ] Conditions d'utilisation non relues par un juriste
- [ ] Page de licence de l'installateur NSIS (licenseFile) : non regardée, l'installateur n'a pas été lancé
- [x] 0.3.0 installée sur le poste, avec accord, après copie de la base : schéma 11 vers 15, intégrité vérifiée, aucune ligne perdue, ancienne clé d'API absente
- [x] Installateurs NSIS et MSI 0.3.0 produits ; MSI extrait : exécutable 0.3.0, licences, sans variables de test

## Phase 3 — Suivre ses candidatures (docs/PHASE_3.md, D-040)

### L24 — Candidatures
- [x] Table `application` (migration 0016) et historique des statuts `application_event` ; offre et version de CV rattachées, détachées si elles sont supprimées, nom du document envoyé gardé
- [x] Contrôles Rust : entreprise et poste obligatoires, dates réelles du calendrier, lien http(s) sans identifiants, champs inconnus refusés
- [x] Page « Candidatures » : création vide ou depuis une offre (champs vides complétés, saisie gardée), modification, suppression confirmée
- [x] Vue tableau, empilée quand la place manque ; filtres par entreprise et poste (sans casse ni accents), statut et dates de candidature
- [x] Relance dépassée ou du jour écrite en mots ; aucune pour une candidature close ; rien ne change tout seul
- [x] Lien « CV envoyé » : ouvre la version figée dans l'éditeur (`#/cv/<cv>/versions/<version>`) ; version supprimée signalée
- [x] Comprise dans la sauvegarde, l'export JSON et la suppression totale
- [x] Vérifié dans l'application réelle, données fictives isolées
- [x] Tests : Rust 144 · Vitest 383 · e2e simulés 148/148 · e2e application réelle 21/21 · axe 0 violation à trois largeurs · lint, types et Clippy OK
- [x] Lien de l'offre : ouvert en L25
- [x] Dans l'application installée (0.4.0)

### L25 — Kanban, relances et lien de l'offre
- [x] Vue Kanban : neuf colonnes par statut, passant à la ligne (jamais de défilement horizontal) ; filtres communs ; vue choisie gardée
- [x] Déplacement par la liste « Statut » de chaque carte, au clavier comme à la souris ; le focus suit la carte ; inscrit dans l'historique ; un refus laisse la carte en place et le dit ; aucun déplacement pendant une saisie
- [x] Bloc « À relancer » en tête : relances du jour et dépassées, les plus anciennes d'abord, avec la prochaine action ; jamais pour une candidature close
- [x] Lien de l'offre ouvert dans le navigateur par défaut (`ShellExecuteW`) : l'interface ne transmet que l'identifiant ; Rust relit l'adresse en base et revérifie http(s), hôte, absence d'identifiants
- [x] Tests de l'application réelle sans navigateur ouvert (variable réservée au mode développement)
- [x] Vérifié dans l'application réelle, données fictives isolées
- [x] Tests : Rust 145 · Vitest 385 · e2e simulés 151/151 · e2e application réelle 21/21 · axe 0 violation à trois largeurs · lint, types et Clippy OK
- [x] Ouverture réelle d'un navigateur : faite en L33 (instance isolée, lien fictif ouvert dans le navigateur par défaut)
- [x] Glisser-déposer ajouté en L33 ; la liste « Statut » reste le moyen au clavier
- [x] Dans l'application installée (0.4.0)

### L26 — Tableau de bord
- [x] Page d'accueil « Tableau de bord » (`#/accueil`), en tête du menu ; la page introuvable y ramène
- [x] Chiffres clés, chacun lien vers sa liste avec sa définition écrite : CV créés, candidatures, en cours, avec entretien (d'après l'historique), relances à faire
- [x] « À faire » : relances dues, informations du profil à compléter, offres non vérifiées ou modifiées depuis, CV avec bloquants ou avertissements au contrôle de structure, candidatures envoyées sans CV noté
- [x] Derniers CV modifiés, dernières offres vérifiées (vers la correspondance)
- [x] Compétences demandées par au moins deux offres vérifiées ; compétences à développer (obligatoires ou souhaitées, « absente du profil »), classées par nombre d'offres
- [x] Chaque bloc vide dit quoi faire, avec le lien ; un CV ou une offre illisible est signalé sans bloquer le reste ; échec général : « Réessayer »
- [x] Tout est recalculé à l'ouverture, rien n'est stocké ni estimé
- [x] Vérifié dans l'application réelle, données fictives isolées
- [x] Tests : Vitest 390 · e2e simulés 156/156 · e2e application réelle 21/21 · axe 0 violation à trois largeurs · lint et types OK
- [ ] Les chiffres « En cours », « Avec entretien » et « Relances » mènent à la page Candidatures sans la filtrer : le bloc « À relancer » et la vue Kanban montrent le détail
- [x] Nombre de pages et problèmes de mise en page ajoutés en L33
- [ ] Relecture du PDF comme un ATS : seulement dans l'éditeur du CV
- [x] Dans l'application installée (0.4.0)

### L27 — Livraison 0.4.0
- [x] Version 0.4.0 (application, interface, installateurs)
- [x] Guide : tableau de bord, suivi des candidatures, Kanban, relances, lien de l'offre
- [x] Toutes les vérifications relancées : Rust 145 · Vitest 390 · e2e simulés 156/156 · e2e application réelle 21/21 · lint, types, Clippy · `npm audit` 0 vulnérabilité
- [x] Installateurs NSIS et MSI construits ; MSI extrait sans installation : exécutable 0.4.0, licences tierces, aucune variable de test
- [x] Rapport de tests 0.4.0, empreintes SHA-256
- [x] Installé sur le poste avec accord, par-dessus la 0.3.0 : base copiée avant (identique), installateur code 0, schéma 15 → 16, intégrité ok, aucune ligne perdue, copie automatique avant migration présente
- [ ] Installation sur Windows vierge, signature de l'installateur

### Périmètre après la phase 2 (D-033)
- [x] CV en anglais, textes saisis par l'utilisateur : découpé en phase 4 (L28, L29)

## Phase 4 — CV en anglais et modèles 4 à 7 (`docs/PHASE_4.md`, D-041)

### L28 — Langue du CV
- [x] Langue par CV (français, anglais), choisie dans « Mise en page » ; migration 0017 (reconstruction de `cv_document`, lignes et liens gardés, test dédié)
- [x] En anglais : titres de rubrique par défaut, mois, « Present », statuts, « native », « Tools: », « Technologies: », langue du document (PDF et Word)
- [x] Changer de langue change les titres restés ceux par défaut, jamais un titre écrit par l'utilisateur ni ses textes
- [x] Contrôles ATS : titres anglais reconnus ; règles de rédaction propres au français (formulations vagues, première personne) non appliquées en anglais
- [x] Vérifié dans l'application réelle, données fictives isolées (aperçu Typst en anglais)
- [x] Coupure des mots : aucun modèle ne justifie le texte, donc aucun mot n'est coupé, en français comme en anglais ; long texte anglais vérifié à l'œil en L33 (aucun débordement)
- [ ] Pas de correcteur orthographique anglais (hors périmètre)

### L29 — Textes propres en anglais
- [x] Intitulé propre au CV pour chaque expérience, formation, projet, certification, compétence et langue (texte d'origine gardé, changement du profil signalé, D-035)
- [x] CV en anglais : avis qui compte les textes encore repris du profil ; le profil n'est jamais modifié (test)
- [x] Vérifié dans l'application réelle, données fictives isolées

### L30 — Modèles 4 à 7
- [x] Technique / Ingénierie, Management / GRC, Expérience confirmée, International : une colonne, ordre conseillé identique en Rust et en TypeScript, styles Word
- [x] PDF de référence générés et relus par les tests d'extraction ; e2e : modèles proposés, ordre appliqué à la création
- [x] Vérifié dans l'application réelle (International en anglais)

### L31 — Tableau de bord filtrant
- [x] « En cours », « Avec entretien », « Relances à faire » ouvrent `#/candidatures/…` déjà filtré, mêmes règles que les chiffres ; avis et lien « Voir toutes les candidatures »
- [x] Vérifié dans l'application réelle, données fictives isolées
- [x] Tests (L28 à L31) : Rust 146 · Vitest 406 · e2e simulés 158 (dont 2 relancés après modification en cours de course, puis passés) · e2e application réelle 21/21 · axe 0 violation · lint, types, Clippy OK

### L32 — Livraison 0.5.0
- [x] Version 0.5.0 (application, interface, installateurs) ; guide : CV en anglais, modèles 4 à 7, chiffres filtrants
- [x] Installateurs NSIS et MSI construits ; MSI extrait sans installation : exécutable 0.5.0, licences tierces, aucune variable de test
- [x] `npm audit` 0 vulnérabilité ; rapport de tests 0.5.0, empreintes SHA-256
- [x] Installé sur le poste avec accord, par-dessus la 0.4.0 : base copiée avant (identique), installateur code 0, schéma 16 → 17, intégrité ok, aucune ligne perdue, copie automatique avant migration présente
- [ ] Installation sur Windows vierge, signature de l'installateur

### L33 — Finitions après la 0.5.0 (non livrées dans un installateur)
- [x] Fiche `docs/ENVOYER_A_UN_TESTEUR.md` : quoi envoyer, empreinte, blocages possibles faute de signature
- [x] Lien d'une offre ouvert pour de vrai dans le navigateur par défaut (instance isolée, adresse fictive)
- [x] Coupure des mots en anglais vérifiée à l'œil sur un long texte
- [x] Tableau de bord : nombre de pages de chaque CV (« limite choisie » si dépassée) et problèmes de mise en page dans « À faire », par une compilation sans aperçu (`cv_layout_check`) ; un échec de compilation n'empêche pas le reste
- [x] Kanban : glisser une carte dans une autre colonne change son statut (même enregistrement que la liste « Statut ») ; désactivé pendant une saisie ou un enregistrement
- [x] Vérifié dans l'application réelle, données fictives isolées (glisser-déposer déclenché par événements simulés, pas à la souris)
- [x] Tests : Rust 147 · Vitest 406 · e2e simulés 162 (des échecs sous charge, tous réussis relancés seuls) · e2e application réelle 21/21 · lint, types, Clippy OK
- [ ] Glisser-déposer à la souris, à la main, dans l'application installée
- [x] Livré dans la 0.5.1

### L34 — Version 0.5.1 à envoyer aux camarades (D-042)
- [x] Version 0.5.1 : finitions L33 incluses
- [x] Installateurs NSIS et MSI construits ; MSI extrait sans installation : exécutable 0.5.1, licences tierces, aucune variable de test
- [x] `npm run livraison` : dossier et `.zip` (installateur, `LISEZ-MOI.txt` avec empreinte, guide PDF imprimé par Edge) ; archive rouverte : 3 fichiers, installateur identique
- [x] Installée sur le poste avec accord, par-dessus la 0.5.0 : base copiée avant (identique), installateur code 0, schéma 17 inchangé, intégrité ok, aucune ligne perdue
- [ ] Installation sur le PC d'un camarade, signature de l'installateur
