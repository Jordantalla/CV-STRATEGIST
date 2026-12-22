# Phase 4 — CV en anglais et modèles du cahier des charges : découpage

**Statut : lancée le 22/12/2026 à la demande de l'utilisateur (« fais ce qui est nécessaire »), sans IA (D-033, D-041). L28 à L32 faits ; installateurs 0.5.0 construits et vérifiés, installation sur le poste en attente d'accord. L'avancement est dans [`TASKS.md`](../TASKS.md).**

Sources : cahier des charges §5 (CV), §6 (modèles 4 à 7), §9 (tableau de bord) ; [`PROPOSITION_TECHNIQUE.md`](../PROPOSITION_TECHNIQUE.md) A5 ; D-022, D-033, D-035.

## Objectif

Terminer ce que le cahier des charges demande sans IA : un CV en anglais dont l'application traduit tout ce qui est fixe et dont l'utilisateur écrit lui-même les textes, et les quatre modèles qui manquaient.

## Ce que la phase 4 ne fera pas

- **Traduire les textes de l'utilisateur** : il les écrit (D-033). L'application dit seulement quels textes sont restés ceux du profil.
- **Vérifier l'orthographe ou la grammaire anglaises.**
- **Signer l'installateur** : il faut un certificat payant, au nom de l'auteur ; c'est sa décision.

## Lots

| Lot | Contenu | Terminé quand |
|---|---|---|
| **L28 — Langue du CV** | Chaque CV est en français ou en anglais. En anglais : titres de rubrique par défaut, mois, « Present », statuts (« In progress », « Planned »…), niveaux de langue, libellés « Tools: » et « Technologies: », coupure des mots. Les contrôles ATS reconnaissent les titres anglais ; les règles de rédaction propres au français ne s'appliquent pas. | Changer de langue change tout ce qui est fixe, sans toucher aux textes de l'utilisateur ni aux titres qu'il a modifiés. L'aperçu, le PDF, le Word et les versions le respectent. |
| **L29 — Textes propres en anglais** | En plus de l'intitulé, de la présentation et des missions (D-035) : intitulé de chaque expérience, formation, projet et certification, nom de chaque compétence et langue, propres au CV. Pour un CV en anglais, la liste des textes restés ceux du profil. | Le profil n'est jamais modifié. Chaque texte propre suit la règle D-035 (texte d'origine gardé, changement du profil signalé). |
| **L30 — Modèles 4 à 7** | Technique / Ingénierie, Management / GRC, Expérience confirmée, International (§6). Chacun : ordre conseillé des rubriques, mise en page propre, niveau de compatibilité ATS affiché. | Chaque modèle est rendu et son texte extrait dans le bon ordre (tests). |
| **L31 — Tableau de bord filtrant** | Les chiffres « En cours », « Avec entretien », « Relances à faire » ouvrent la page Candidatures déjà filtrée. | Le filtre est visible et s'efface comme les autres. |
| **L32 — Livraison 0.5.0** | Guide, rapport de tests, installateurs ; installation avec l'accord de l'utilisateur. | Les tests passent ; le rapport dit ce qui n'est pas vérifié. |

## Règles

1. Le profil reste en une seule langue ; un CV en anglais ne le modifie jamais.
2. Rien n'est présenté comme traduit par l'application : seuls les libellés fixes le sont.
3. Une migration qui reconstruit une table garde toutes ses lignes et ses liens ; l'application fait sa copie automatique avant (D-031).
