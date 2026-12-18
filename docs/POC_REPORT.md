# Rapport de preuve technique — Phase 0

**Projet :** CV Strategist · **Version :** 0.1.0 · **Date :** 16/12/2026
**Poste de mesure :** Windows 11 Professionnel 10.0.26300 (64 bits), WebView2 159, affichage à 125 %.

Ce rapport confronte la preuve technique aux dix critères de validation de `PROPOSITION_TECHNIQUE.md` §12. Chaque résultat renvoie à une vérification réellement exécutée (détails dans `TASKS.md`). Les points non vérifiés sont signalés comme tels.

## Synthèse

| # | Critère | Résultat |
|---|---|---|
| 1 | L'application démarre ; installation et désinstallation propres sur Windows 10 et 11 | **Atteint sous Windows 11**, y compris sur un Windows 11 **vierge** (Windows Sandbox) pour NSIS et MSI ; parcours fonctionnel complet vérifié sur ce poste seulement ; **Windows 10 : non testé** (voir détail) |
| 2 | CRUD SQLite via IPC, migration, persistance après redémarrage | **Atteint** (modification vérifiée par tests Rust, pas encore exposée dans l'interface) |
| 3 | Aperçu mis à jour en moins de 300 ms (CV de 2 pages) | **Atteint** : médiane 14,6 ms, maximum 20,8 ms ; 19 à 50 ms aller-retour complet dans l'application |
| 4 | PDF identique à l'aperçu, texte sélectionnable, ordre de lecture et accents | **Atteint** |
| 5 | Débordement et page presque vide détectés automatiquement | **Atteint** (débordement vérifié dans l'application ; page presque vide par tests) |
| 6 | DOCX ouvert dans Word, modifiable, styles de titres, contenu complet | **Atteint** dans Word 365 ; LibreOffice non testé |
| 7 | Import PDF et DOCX ; fichiers malformés, trop gros, à extension trompeuse refusés | **Atteint** |
| 8 | Secret écrit puis relu dans le Gestionnaire d'identification, sans passer par l'interface | **Atteint** |
| 9 | Test Playwright sur l'interface et test de fumée sur l'application réelle | **Atteint** : 27 + 6 scénarios |
| 10 | Taille de l'installateur et mémoire au repos mesurées | **Mesuré** : installateur NSIS 15,4 Mo, MSI 21,8 Mo ; mémoire au repos ≈ 194 Mo privés (dont WebView2 177 Mo) |

**Conclusion :** les critères 2 à 10 sont atteints. Le critère 1 est atteint sous Windows 11, sur ce poste et sur un Windows 11 vierge (Windows Sandbox) ; il reste à le confirmer sous Windows 10 (procédure fournie ci-dessous). Aucun résultat ne remet en cause l'architecture : **D-001 et D-002 sont confirmées**, sous cette seule réserve pour D-001.

## Détail par critère

### 1. Démarrage, installation, désinstallation
Installateur NSIS (`CV Strategist_0.1.0_x64-setup.exe`) testé sur ce poste, en mode silencieux, pour l'utilisateur courant, sans droits administrateur :

| Étape | Résultat |
|---|---|
| Installation | 3,4 s ; dossier `%LOCALAPPDATA%\CV Strategist` (44,4 Mo) ; entrée « Applications installées » (nom, version 0.1.0, éditeur) ; raccourci dans le menu Démarrer |
| Lancement de la version installée | fenêtre « CV Strategist », interface chargée depuis les fichiers embarqués (`http://tauri.localhost`), canal natif connecté, base ouverte, aperçu Typst affiché |
| Désinstallation | 7,4 s ; dossier, entrée et raccourci supprimés |
| Données de l'utilisateur | **conservées** après la désinstallation (`%APPDATA%\com.cvstrategist.app`), comme attendu ; l'effacement des données sera proposé par l'application elle-même (lot correspondant) |

- Les deux installateurs sont **en français** : NSIS limité au français (configuration `languages: ["French"]`, sans sélecteur) ; MSI en langue 1036, assistant « Bienvenue dans l'Assistant Installation de CV Strategist » (lu dans la base MSI). Les écrans NSIS n'ont pas été affichés pendant le test, qui était silencieux.
- WebView2 : s'il manque, l'installateur télécharge et installe silencieusement le programme d'amorçage de Microsoft (`downloadBootstrapper`). Ce cas ne se produit pas sous Windows 11 ni sous Windows 10 à jour ; **non testé**.
- Le MSI s'installe pour toute la machine (`ALLUSERS=1`, droits administrateur nécessaires) : installé seulement dans Windows Sandbox (voir ci-dessous). NSIS (utilisateur courant, sans droits administrateur) est l'installateur recommandé pour la distribution.
- Installateurs **non signés** (A11) : Windows SmartScreen affichera un avertissement au premier téléchargement, et une stratégie de contrôle d'application peut refuser l'installateur (constaté dans Windows Sandbox, voir ci-dessous).
- La version livrable **ignore** les variables d'isolement des tests (D-014) : leurs noms sont absents de l'exécutable livrable, présents dans celui de développement (vérifié par recherche dans les binaires).

**Windows 11 vierge (Windows Sandbox).** Windows 11 Entreprise 10.0.26100, session administrateur, WebView2 159.0.4402.55 déjà présent, aucune donnée de l'application avant l'installation. Test automatisé, exécuté deux fois avec des résultats concordants (valeurs du second passage) :

| Étape | Résultat |
|---|---|
| NSIS, installation silencieuse | code 0, 4,7 s ; entrée « Applications installées », exécutable et raccourci du menu Démarrer présents |
| Lancement | l'application et ses processus WebView2 démarrent ; base de données créée |
| NSIS, désinstallation | 6,1 s ; dossier, entrée et raccourci supprimés ; données de l'utilisateur conservées |
| MSI, installation silencieuse | code 0, 123,6 s ; exécutable présent |
| MSI, désinstallation | code 0, 3,2 s ; dossier supprimé |

Limites de ce test :
- **Parcours fonctionnel non vérifié dans le Sandbox** : le contrôle à distance de WebView2 (utilisé pour piloter l'interface) y est ignoré ; l'affichage de l'interface n'a pas non plus pu être capturé. Ce parcours est vérifié sur ce poste.
- Seul le premier écran de l'installateur NSIS a été vu, et il est en français.
- L'installation du MSI est lente dans le Sandbox, environ 2 minutes.

**Correction et nouveau test (18/12/2026).**
- *Clé de registre laissée par la désinstallation NSIS* : elle faisait installer le MSI dans le dossier de l'utilisateur au lieu de `Program Files`. Corrigé par un crochet de désinstallation (D-015). Vérifié sur ce poste : clé présente avant, supprimée après la désinstallation, données de l'utilisateur conservées. Vérifié dans le Sandbox : le MSI s'installe désormais dans `C:\Program Files\CV Strategist\`.
- *Raccourci du MSI « introuvable »* : erreur du script de test, pas de l'installateur. Le MSI crée le raccourci dans un sous-dossier, `Menu Démarrer\Programmes\CV Strategist\`, ainsi qu'un raccourci sur le Bureau public. Les deux sont vérifiés présents après l'installation et supprimés par la désinstallation (code 0, 2,0 s).
- **Nouveau point bloquant pour la diffusion** : dans le Sandbox, l'installateur NSIS recompilé a été **refusé** par Windows (« Une stratégie de contrôle d'application a bloqué ce fichier »), deux fois de suite. La version précédente, non signée elle aussi, avait été acceptée. La règle exacte n'a pas pu être identifiée : le diagnostic n'a pas pu s'exécuter dans le Sandbox. La cause la plus probable est un contrôle de réputation des exécutables non signés. La signature de code (A11) devient donc nécessaire avant toute diffusion.

**Non fait : Windows 10.** Procédure à suivre dans une machine vierge (machine virtuelle avec une image d'évaluation de Microsoft) :

1. Copier `CV Strategist_0.1.0_x64-setup.exe` dans la machine et le lancer ; vérifier que les écrans sont en français et accepter l'avertissement SmartScreen.
2. Lancer l'application depuis le menu Démarrer : « Connecté », aperçu du CV affiché.
3. Créer un objectif, fermer, relancer : l'objectif est toujours là.
4. Exporter le PDF et le document Word ; importer l'un des deux ; enregistrer puis supprimer une clé fictive.
5. Désinstaller depuis « Applications installées » : plus de dossier dans `%LOCALAPPDATA%\CV Strategist`, plus de raccourci.
6. Recommencer avec le MSI (session administrateur).

### 2. SQLite
- Entité « objectif professionnel » : création, lecture, modification, suppression (8 tests Rust du dépôt, commandes IPC). L'interface de la Phase 0 expose la création, la liste et la suppression ; la modification sera exposée au lot L1.
- Migrations par `PRAGMA user_version`, une transaction par migration, refus d'une base plus récente (4 tests, D-008).
- Persistance : arrêt forcé puis redémarrage, données conservées (vérifié dans l'application en P0.2, et à chaque passage du test de bout en bout « objectif persistant après rechargement »).

### 3. Latence de l'aperçu
- 20 modifications de texte d'un CV de 2 pages : médiane **14,6 ms**, maximum **20,8 ms** pour compilation Typst + SVG (version de développement avec dépendances optimisées ; la version livrable est au moins aussi rapide).
- Dans l'application : 19 à 50 ms entre la modification et l'affichage (IPC compris), avec une temporisation de saisie de 150 ms.
- Marge par rapport au seuil de 300 ms : un facteur 6 à 15.

### 4. Fidélité et lisibilité du PDF
- Un seul moteur (Typst) et un seul document compilé pour l'aperçu SVG et le PDF ; comparaison visuelle côte à côte : mise en page identique.
- Texte relu par pdf.js : 0 élément absent, 0 désordre, 0 accent ni espace altéré, liens `mailto:` et `https://` présents (fixture fictive de 2 pages, test automatique).
- La relecture a révélé et fait corriger trois défauts réels : adresse web coupée en fin de ligne, nom et titre lus collés, faux positif « téléphone ».
- PDF déterministe : un test échoue si le PDF de référence ne correspond plus au modèle.

### 5. Détection des problèmes de mise en page
Débordement du nombre de pages visé, dernière page presque vide (< 15 %), police < 9 pt, texte hors marges : 5 tests ; le débordement est aussi vérifié dans l'application réelle (test de bout en bout).

### 6. Export Word
Ouvert dans Word 365 : 2 pages, Titre 1 + 5 Titre 2, 33 paragraphes en liste Word, 0 tableau, 3 liens, langue française, 0 faute signalée. Le texte du DOCX passe le même contrôle de lecture que le PDF. LibreOffice et Google Docs : non testés.

### 7. Import
Fichiers réels : `.docx` chiffré par Word, zip bomb zip64 de 200 Mo (refusée en 1 ms), exécutable renommé en `.pdf`, PDF renommé en `.docx`, fichier de 11 Mo : tous **refusés avec un message clair**. PDF, DOCX et texte Windows-1252 : texte restitué avec les accents. PDF sans texte : signalé comme probablement scanné. Limite : ordre de lecture des PDF en colonnes non traité (lot L11).

### 8. Secret
Écriture, relecture, remplacement et suppression dans le vrai Gestionnaire d'identification (test Rust et test de bout en bout). Persistance « ordinateur local ». La valeur n'est jamais renvoyée à l'interface (seulement sa présence et ses 4 derniers caractères) ni journalisée. La saisie transite une fois par l'interface : c'est inévitable.

### 9. Tests de bout en bout
27 scénarios avec IPC simulé (tous les états, erreurs et refus), 0 violation WCAG 2.0 à 2.2 A/AA détectée par axe-core, navigation au clavier complète ; 6 scénarios sur l'application réelle dans un environnement isolé. Stabilité : 81/81 et 12/12 sur plusieurs passages.

### 10. Mesures
| Mesure | Valeur |
|---|---|
| Installateur NSIS | 15,4 Mo |
| Installateur MSI | 21,8 Mo |
| Exécutable livrable | 44,3 Mo (installé : 44,4 Mo) |
| Mémoire au repos, 20 s après le lancement : processus de l'application | 16,5 Mo privés (66,6 Mo d'ensemble de travail) |
| Mémoire au repos : WebView2 (6 processus) | 177,4 Mo privés (358,9 Mo d'ensemble de travail, en partie partagée avec Windows) |
| Compilation livrable complète | environ 16 min sur ce poste |

L'exécutable est gros surtout à cause des polices embarquées par `typst-assets` (mathématiques, etc.), inutiles pour un CV : le lot L7 n'embarquera que les polices retenues (D-009), ce qui devrait réduire nettement la taille. Les mémoires mesurées sont indicatives (une seule mesure, sans seuil).

## Bilan des tests (à la clôture de la Phase 0)

| Suite | Résultat |
|---|---|
| Rust (`cargo test`) | 44 réussis, 4 ignorés volontairement (tests manuels) |
| Clippy (`-D warnings`) | aucun avertissement |
| Vitest | 44 réussis, 1 ignoré volontairement (test manuel) |
| Playwright, IPC simulé | 27/27 (81/81 sur 3 passages) |
| Playwright, application réelle | 6/6 (12/12 sur 2 passages) |
| ESLint, TypeScript, build | OK |
| `npm audit` | 0 vulnérabilité |

## Décisions confirmées

- **D-001 (architecture Tauri 2 + React + SQLite)** : **confirmée**, sous réserve du test d'installation sur Windows 10. L'application démarre, persiste, rend, exporte, importe et protège les secrets comme prévu ; l'installateur pèse 15 Mo
- **D-002 (Typst embarqué pour l'aperçu et le PDF)** : **confirmée**. Les critères 3 à 5 sont atteints avec une large marge ; l'alternative HTML/CSS + impression WebView2 n'est pas nécessaire.

## Risques et points ouverts

| Point | Gravité | Suite |
|---|---|---|
| Installation sur Windows 10 non vérifiée | Moyenne | Procédure ci-dessus, à exécuter dans une machine vierge |
| Installateur NSIS non signé bloqué par une stratégie de contrôle d'application (Windows vierge) | Haute pour la diffusion | Signature de code (A11) |
| Taille de l'exécutable (polices inutiles) | Faible | Lot L7 (D-009) |
| Ordre de lecture des PDF en colonnes à l'import | Moyenne | Lot L11, corpus d'au moins 10 CV |
| Pas de copie de sauvegarde avant migration ; pas d'écran d'erreur si la base ne s'ouvre pas | Moyenne | Lots L13 et L1 |
| DOCX non testé dans LibreOffice ni Google Docs | Faible | À tester avant la diffusion |
| Boîtes de dialogue natives hors tests automatiques | Faible | Vérifiées manuellement (P0.5, P0.6) |
| Licence du projet non décidée | À trancher | D-007 |
| Intégration continue absente | Faible | Lot L0/L1 |
