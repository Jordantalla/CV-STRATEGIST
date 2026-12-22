# Rapport de tests — version 0.5.1

Exécuté le 22/12/2026 sous Windows 11 Pro (10.0.26300), sur le code livré. Toutes les données de test sont fictives.

## Conclusion

Tous les tests automatisés passent. **Un point bloque la diffusion : Windows refuse d'exécuter l'application non signée sur la machine vierge de test** (constaté avec la 0.2.0 ; la 0.5.0 n'est pas signée non plus). La 0.4.0 ajoute le suivi des candidatures et le tableau de bord (phase 3, L24 à L26) ; ses parcours ont été vérifiés avec l'exécutable de développement, issu du même code. Sur le poste de développement, la 0.4.0 est installée et démarre. Windows 10 n'a pas été testé.

## Tests automatisés

| Suite | Commande | Résultat |
|---|---|---|
| Règles métier et lecture des fichiers | `npx vitest run` | 406 réussis, 1 ignoré |
| Processus natif (base, migrations, import, rendu, sauvegarde) | `cargo test --lib` | 147 réussis, 5 ignorés |
| Parcours dans l'interface, processus natif simulé | `npm run e2e` | 162 ; sous forte charge, des dépassements de délai, tous réussis relancés seuls |
| Application réelle, données isolées | `npm run e2e:app` | 21 réussis |
| Accessibilité automatique (axe, WCAG A/AA) | comprise dans `npm run e2e` | 0 violation |
| Lint, types, Clippy | `npm run lint`, `npm run typecheck`, `cargo clippy` | 0 erreur |

Les tests ignorés produisent des fichiers à examiner à la main ou demandent un environnement particulier.

## Installateurs

| Fichier | Taille | SHA-256 |
|---|---|---|
| `CV Strategist_0.5.1_x64-setup.exe` | 13,4 Mio | `328EDB36FAEC654093BFFCE17D59BDDE8A7A4BBB90EDBCCCE83668F7D8D371E0` |
| `CV Strategist_0.5.1_x64_fr-FR.msi` | 18,4 Mio | `880F1CF35D2FE905A4B06980C8D87492119338FCD83171AFD39B9E475B2BDA93` |
| `CV Strategist_0.5.0_x64-setup.exe` | 13,4 Mio | `04E244925376605C7EBBF9CFBABA8F33ED1D171485D821A405E43FF8284335CD` |
| `CV Strategist_0.5.0_x64_fr-FR.msi` | 18,4 Mio | `614E225E8120131C682EB2E63B0A0C339AC03E2B3BC4F3C33498AC69545E4135` |
| `CV Strategist_0.4.0_x64-setup.exe` | 13,4 Mio | `B71424753DFE73FE3171631C11A46469EB3E37EC59B63E8DBCD157186FE7FA24` |
| `CV Strategist_0.4.0_x64_fr-FR.msi` | 18,4 Mio | `FEC3724B081AB7C4B76CC32FAEFAD0054D0A0C4A656AF78A6B5A8E6B6BC3B9AE` |
| `CV Strategist_0.3.0_x64-setup.exe` | 13,4 Mio | `C734804C811F1B4CC3E2D6D2E2D955C4DA862B8CC37BE21170106453E38DE610` |
| `CV Strategist_0.3.0_x64_fr-FR.msi` | 18,3 Mio | `6666C6384EBF2E2DCBC06F4A0C25A0B31BD21275FDB14D2E0D8A84FADAE1E93F` |
| `CV Strategist_0.2.1_x64-setup.exe` | 13,4 Mio | `52DEB9D634F702078D86BA5F01297BDA667843737DAA4D2BF2AFA41F58F38578` |
| `CV Strategist_0.2.1_x64_fr-FR.msi` | 18,3 Mio | `16A16719AE1DB94BE29DD44C762B92E23A4D6737D41BDFEDD2678FCAFD077E5E` |

### Version 0.5.1

Finitions L33 (nombre de pages au tableau de bord, glisser-déposer du Kanban) et dossier à envoyer (D-042).

| Vérification | Résultat |
|---|---|
| Contenu du MSI, extrait sans installation | ✅ exécutable 0.5.1 et licences tierces ; variables réservées aux tests absentes |
| Nombre de pages et glisser-déposer, données fictives isolées, exécutable de développement | ✅ vérifiés ; glisser-déposer déclenché par événements simulés, pas à la souris |
| Ouverture réelle du lien d'une offre | ✅ adresse fictive ouverte dans le navigateur par défaut |
| Dossier à envoyer (`npm run livraison`) | ✅ archive rouverte : installateur identique (même SHA-256), LISEZ-MOI en UTF-8 avec fins de ligne Windows, guide PDF de 5 pages relu |
| Installation NSIS silencieuse par-dessus la 0.5.0, poste de développement, avec accord et après copie de la base | ✅ code 0 ; version 0.5.1 et licences présentes ; fenêtre ouverte |
| Base réelle | ✅ schéma 17 inchangé (pas de migration) ; intégrité vérifiée ; aucune table n'a perdu de ligne |
| Installation sur un autre PC | ⏳ non faite |

### Version 0.5.0

| Vérification | Résultat |
|---|---|
| Contenu du MSI, extrait sans installation | ✅ exécutable 0.5.0 et licences tierces ; variables réservées aux tests absentes |
| Dépendances | ✅ aucune ajoutée ; `npm audit` : 0 vulnérabilité ; licences : 534 composants, inchangé |
| Migration 0017 (reconstruction de `cv_document`) | ✅ test Rust sur une base au schéma 16 : lignes, versions et suppression en cascade gardées ; langue « fr » par défaut |
| CV en anglais, modèle International, données fictives isolées, exécutable de développement | ✅ aperçu Typst vérifié à l'écran : « SUMMARY », « PROFESSIONAL EXPERIENCE », « March 2022 – Present », « Tools: » ; avis des textes repris du profil |
| Tableau de bord vers candidatures filtrées | ✅ vérifié à l'écran (« Avec entretien » : 1 sur 2) |
| Coupure des mots anglaise sur un long texte | ⏳ non vérifiée à l'œil |
| Installation NSIS silencieuse par-dessus la 0.4.0, poste de développement, avec accord et après copie de la base | ✅ code 0 ; version 0.5.0 et licences présentes |
| Lancement de l'exécutable livrable | ✅ fenêtre ouverte |
| Base réelle, schéma 16 vers 17 (reconstruction de `cv_document`) | ✅ copie automatique avant migration (`backups/avant-mise-a-niveau-v16.cvsbackup`) ; intégrité vérifiée ; aucune table n'a perdu de ligne |
| Installation sur Windows vierge | ⏳ non faite |

### Version 0.4.0

| Vérification | Résultat |
|---|---|
| Contenu du MSI, extrait sans installation | ✅ exécutable 0.4.0 et licences tierces ; variables réservées aux tests (`CV_STRATEGIST_DATA_DIR`, `CV_STRATEGIST_SECRET_NAMESPACE`, `CV_STRATEGIST_NO_BROWSER`) absentes |
| Dépendances | ✅ une seule ajoutée en direct, `windows-sys`, déjà présente par Tauri ; `npm audit` : 0 vulnérabilité ; liste des licences tierces inchangée |
| Candidatures, Kanban, relances, tableau de bord, données fictives isolées, exécutable de développement | ✅ vérifiés à l'écran ; aussi en test automatique sur l'application réelle (base SQLite isolée) |
| Lien d'une offre : adresse non http(s) refusée par Rust | ✅ test automatique sur l'application réelle (`file:///…` refusé) et tests Rust |
| Ouverture réelle d'un navigateur | ⏳ non déclenchée : les tests l'empêchent volontairement |
| Installation NSIS silencieuse par-dessus la 0.3.0, poste de développement, avec accord et après copie de la base | ✅ code 0 ; version 0.4.0 et licences présentes |
| Lancement de l'exécutable livrable | ✅ fenêtre ouverte |
| Base réelle, schéma 15 vers 16 | ✅ copie automatique avant migration (`backups/avant-mise-a-niveau-v15.cvsbackup`) ; intégrité vérifiée ; aucune table n'a perdu de ligne |
| Installation sur Windows vierge | ⏳ non faite |

### Version 0.3.0

| Vérification | Résultat |
|---|---|
| Contenu du MSI, extrait sans installation | ✅ exécutable 0.3.0 et licences tierces ; variables d'isolement des tests absentes |
| Parcours guidé, données fictives isolées, exécutable de développement | ✅ étapes lues dans la base, coches gardées après rechargement (aussi en test automatique sur l'application réelle) |
| Ancienne clé d'API effacée au démarrage | ✅ clé fictive déposée dans le Gestionnaire d'identification avant le lancement, absente ensuite (application réelle, espace de noms de test) |
| Installation NSIS silencieuse par-dessus la 0.2.1, poste de développement, avec accord et après copie de la base | ✅ code 0 ; version 0.3.0 et licences présentes |
| Lancement de l'exécutable livrable | ✅ fenêtre ouverte ; ancienne clé d'API absente du Gestionnaire d'identification |
| Base réelle, schéma 11 vers 15 | ✅ copie automatique avant migration ; intégrité vérifiée ; aucune table n'a perdu de ligne |
| Installation sur Windows vierge | ⏳ non faite |

### Version 0.2.1

| Vérification | Résultat |
|---|---|
| Contenu du MSI, extrait sans installation | ✅ exécutable 0.2.1 et licences ; variables d'isolement des tests absentes |
| Même code et interface intégrée, exécutable de développement, données isolées | ✅ base au format de la 0.2.0 : copie automatique, puis migrations 10 et 11 ; objectif conservé |
| Ajout d'une offre, vérification des exigences, correspondance | ✅ dans ce même exécutable |
| Installation NSIS silencieuse par-dessus la 0.2.0, poste de développement, avec accord et après copie de la base | ✅ code 0 ; version 0.2.1, licences et raccourci présents |
| Lancement de l'exécutable livrable | ✅ Profil et Offres affichés ; les parcours complets ont été vérifiés avec l'exécutable de développement |
| Base réelle, schéma 9 vers 11 | ✅ copie automatique ; intégrité vérifiée ; contenu des tables existantes identique (empreintes comparées) |
| Installation du MSI, Windows vierge | ⏳ non faits |

### Version 0.2.0

Windows 11 vierge (Windows Sandbox 10.0.26100, sans réseau) :

| Étape | Résultat |
|---|---|
| Installation NSIS | ❌ bloquée : « Une stratégie de contrôle d'application a bloqué ce fichier » |
| Installation MSI | ✅ code 0, exécutable et licences présents |
| Lancement après le MSI | ❌ bloqué par la même stratégie |
| Désinstallation MSI | ✅ code 0, dossier supprimé |

L'installateur 0.1.0, accepté dans ce même environnement le 16/12/2026, y est maintenant refusé aussi : le blocage vient de l'absence de signature, pas de cette version. La protection n'a pas été désactivée pour contourner le problème.

Poste de développement (Windows 11 Pro 10.0.26300), avec l'accord de l'utilisateur, après copie de sa base :

| Étape | Résultat |
|---|---|
| Installation NSIS silencieuse | ✅ code 0, 3,3 s ; version 0.2.0, licences et raccourci présents |
| Lancement de la version livrable | ✅ fenêtre et interface affichées, passage du Profil aux Paramètres |
| Base laissée par la 0.1.0 (schéma 1, vide) | ✅ copie automatique faite, puis 8 migrations appliquées ; intégrité vérifiée |
| Fermeture par la croix | ✅ processus terminé |

Ce poste accepte l'application non signée ; cela ne dit rien des autres. La consultation s'est limitée à ces deux pages : les parcours complets ont été vérifiés avec l'exécutable de développement, issu du même code. Les variables d'isolement des tests sont absentes de l'exécutable livrable.

## Vulnérabilités connues des dépendances

Recherche du 21/12/2026, faite pour la 0.2.0 ; les dépendances de la 0.2.1 et de la 0.3.0 sont identiques (seul le numéro de version change dans les fichiers de verrouillage). `npm audit` refait le 22/12/2026 : 0 vulnérabilité. Elle ne couvre que les failles publiées à cette date.

| Outil | Résultat |
|---|---|
| `npm audit` | 0 vulnérabilité |
| `cargo audit` 0.23.0 (694 paquets) | 2 vulnérabilités, 7 paquets signalés comme non maintenus |

**Les deux vulnérabilités** (RUSTSEC-2026-0194 et RUSTSEC-2026-0195, gravité 7,5) touchent `quick-xml` 0.38.4 : un fichier XML piégé peut bloquer l'application ou saturer la mémoire. Ce paquet est imposé par Typst, pour lire les styles de bibliographie.

- **Non atteignables dans l'application, d'après la lecture du code** : les modèles n'utilisent aucune bibliographie, et les textes de l'utilisateur sont transmis à Typst comme données, jamais comme code.
- L'import de CV Word lit du XML venu de l'extérieur, mais avec `quick-xml` 0.42.0, qui n'est pas concerné.
- **Pas de correctif possible pour l'instant** : `citationberg` 0.7.0, utilisé par Typst 0.15.1, exige la version 0.38. À revoir à chaque mise à jour de Typst, et avant d'ajouter une bibliographie à un modèle.

**Paquets non maintenus**, sans faille signalée : `basic-toml` (par `age`) ; `bincode`, `paste`, `rustybuzz`, `ttf-parser`, `unsafe-libyaml`, `yaml-rust` (par Typst). Aucun n'est une dépendance directe.

## Critères d'acceptation (cahier des charges, §18)

| # | Critère | État |
|---|---|---|
| 1 | Installation sous Windows 10/11 | ⚠️ **Partiel** : réussie sur le poste de développement, bloquée sans signature sur Windows 11 vierge ; Windows 10 non testé |
| 2 | Démarrage sans erreur | ✅ version livrable, sur le poste de développement |
| 3, 4 | Profil maître, enregistrement | ✅ |
| 5 | Import avec validation humaine | ✅ corpus fictif seulement |
| 6, 7 | Plusieurs CV, modèles | ✅ |
| 8 | Aperçu fidèle à l'export | ✅ même moteur pour le PDF ; le Word est proche, pas identique |
| 9, 10 | PDF sélectionnable, Word modifiable | ✅ |
| 11 | Problèmes de mise en page détectés | ✅ |
| 12 | L'analyse des offres fonctionne | ✅ par règles, sans IA : 125 exigences sur 125 sur 15 offres fictives après correction, 53 sur 56 à l'aveugle (L16) ; chaque exigence montre sa phrase d'origine et le mot déclencheur ; textes fictifs seulement |
| 13 | Le moteur de correspondance est explicable | ✅ chaque résultat cite la preuve du profil ou dit ce qui manque ; le score détaille chaque critère, son poids et ses points ; le CV ciblé et le contrôle des mots-clés donnent une raison pour chaque proposition (tests unitaires et e2e) |
| 14 | Propositions de l'IA à valider | ⏳ phase IA |
| 15, 16 | Sans IA, données locales | ✅ |
| 17 | Pas de perte de données en cas d'erreur | ✅ cas testés : échec d'enregistrement, fermeture immédiate, restauration en échec ou interrompue, base illisible |
| 18 | Tests exécutés et documentés | ✅ ce rapport |

## Non vérifié

- **Installation de la 0.4.0 sur Windows vierge**, et page de licence de l'installateur NSIS (installation faite en mode silencieux).
- **Ouverture d'un lien d'offre dans un vrai navigateur** : même code que celui testé, mais l'ouverture est empêchée pendant les tests.
- **Suivi des candidatures avec de vraies données** : seulement des candidatures fictives.
- **Conditions d'utilisation** : non relues par un juriste.
- **Mise à niveau vers la 0.2.1 d'une base bien remplie** : la base du poste ne contient ni expérience, ni formation, ni compétence.
- **Analyse et correspondance avec de vraies offres** : seulement des textes fictifs, surtout en informatique et cybersécurité.
- **Installation de la 0.2.0 par-dessus une 0.1.0 encore installée** : seule la mise à niveau de sa base a été vérifiée, avec une base vide ; les tests Rust couvrent une base remplie.
- Lecteur d'écran réel, zoom du texte à 200 % : l'accessibilité n'est vérifiée qu'automatiquement et au clavier.
- Ouverture des fichiers Word dans LibreOffice et Google Docs.
- Import de CV réels variés (données personnelles exclues du dépôt).
- Vraie coupure de courant pendant une restauration.
