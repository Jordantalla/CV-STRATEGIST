# Rapport de tests — version 0.2.0

Exécuté le 21/12/2026 sous Windows 11 Pro (10.0.26300), sur le code livré. Toutes les données de test sont fictives.

## Conclusion

Tous les tests automatisés passent. **Un point bloque la diffusion : Windows refuse d'exécuter l'application non signée sur la machine vierge de test.** Windows 10 n'a pas été testé.

## Tests automatisés

| Suite | Commande | Résultat |
|---|---|---|
| Règles métier et lecture des fichiers | `npx vitest run` | 240 réussis, 1 ignoré |
| Processus natif (base, migrations, import, rendu, sauvegarde) | `cargo test --lib` | 125 réussis, 5 ignorés |
| Parcours dans l'interface, processus natif simulé | `npm run e2e` | 114 réussis |
| Application réelle, données isolées | `npm run e2e:app` | 15 réussis |
| Accessibilité automatique (axe, WCAG A/AA) | comprise dans `npm run e2e` | 0 violation |
| Lint, types, Clippy | `npm run lint`, `npm run typecheck`, `cargo clippy` | 0 erreur |

Les tests ignorés produisent des fichiers à examiner à la main ou demandent un environnement particulier.

## Installateurs

| Fichier | Taille | SHA-256 |
|---|---|---|
| `CV Strategist_0.2.0_x64-setup.exe` | 13,3 Mio | `5C7760798446CE68590267429ACFACCC74ADD5B95AE2C46F8B75F0125108A59F` |
| `CV Strategist_0.2.0_x64_fr-FR.msi` | 18,2 Mio | `77A63FC8FD3597DE6F11D8F7C92F5DBBD4DAC757BBF3C031605D6D61CF724E06` |

Windows 11 vierge (Windows Sandbox 10.0.26100, sans réseau) :

| Étape | Résultat |
|---|---|
| Installation NSIS | ❌ bloquée : « Une stratégie de contrôle d'application a bloqué ce fichier » |
| Installation MSI | ✅ code 0, exécutable et licences présents |
| Lancement après le MSI | ❌ bloqué par la même stratégie |
| Désinstallation MSI | ✅ code 0, dossier supprimé |

L'installateur 0.1.0, accepté dans ce même environnement le 16/12/2026, y est maintenant refusé aussi : le blocage vient de l'absence de signature, pas de cette version. La protection n'a pas été désactivée pour contourner le problème.

La version livrable a été compilée, mais **jamais lancée** : le Sandbox la bloque, et sur ce poste elle ouvrirait la vraie base de l'utilisateur. Les parcours ont été vérifiés avec l'exécutable de développement, issu du même code. Les variables d'isolement des tests sont absentes de l'exécutable livrable.

## Critères d'acceptation (cahier des charges, §18)

| # | Critère | État |
|---|---|---|
| 1 | Installation sous Windows 10/11 | ⚠️ **Non atteint** : bloquée sans signature sur Windows 11 vierge ; Windows 10 non testé |
| 2 | Démarrage sans erreur | ✅ version de développement ; ⚠️ version livrable non lancée |
| 3, 4 | Profil maître, enregistrement | ✅ |
| 5 | Import avec validation humaine | ✅ corpus fictif seulement |
| 6, 7 | Plusieurs CV, modèles | ✅ |
| 8 | Aperçu fidèle à l'export | ✅ même moteur pour le PDF ; le Word est proche, pas identique |
| 9, 10 | PDF sélectionnable, Word modifiable | ✅ |
| 11 | Problèmes de mise en page détectés | ✅ |
| 12, 13 | Analyse des offres, correspondance | ⏳ phase 2 |
| 14 | Propositions de l'IA à valider | ⏳ phase IA |
| 15, 16 | Sans IA, données locales | ✅ |
| 17 | Pas de perte de données en cas d'erreur | ✅ cas testés : échec d'enregistrement, fermeture immédiate, restauration en échec ou interrompue, base illisible |
| 18 | Tests exécutés et documentés | ✅ ce rapport |

## Non vérifié

- **Mise à jour 0.1.0 → 0.2.0 par l'installateur** : bloquée elle aussi. La mise à niveau d'une ancienne base est couverte par les tests Rust.
- Vulnérabilités connues des dépendances (`npm audit`, `cargo audit`) : non recherchées.
- Lecteur d'écran réel, zoom du texte à 200 % : l'accessibilité n'est vérifiée qu'automatiquement et au clavier.
- Ouverture des fichiers Word dans LibreOffice et Google Docs.
- Import de CV réels variés (données personnelles exclues du dépôt).
- Vraie coupure de courant pendant une restauration.
