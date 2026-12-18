# Profils de démonstration

Un profil de démonstration se charge dans **Paramètres → Profil de démonstration → Charger un profil depuis un fichier…**, uniquement dans un profil vide. Il se retire en une fois au même endroit : seules les entrées chargées sont supprimées, ce que vous avez ajouté ensuite reste.

| Fichier | Versionné | Contenu |
|---|---|---|
| `demo-profile.example.json` | oui | Profil **fictif**, référence du format ; chargé par les tests Rust |
| `demo-profile.local.json` | **non** (`.gitignore`, D-005) | Profil réel du porteur du projet (cahier des charges §15) |

## Format (version 1)

Un objet JSON. Toutes les sections sont facultatives, sauf `version`. Un champ inconnu fait refuser le fichier.

- `profile` : identité et `contacts`, avec les mêmes champs que la page Identité.
- `education`, `experiences`, `certifications`, `projects`, `languages` : listes de `{ "ref": "clé", "data": { … } }`.
  - `data` reprend les champs des formulaires, en camelCase (`startDate`, `isCurrent`…).
  - `ref` est facultatif. C'est une clé propre au fichier.
- `skills` : liste de `{ "data": { … }, "evidence": ["clé", …] }`. Les justificatifs désignent par leur `ref` des expériences, projets, formations ou certifications du même fichier.
- `jobTargets` : postes visés, enregistrés comme objectifs.
- `notes` : points « à compléter » que les données ne révèlent pas, par exemple un libellé à vérifier ou des résultats à confirmer.
  - Forme : `{ "rubric": "education", "ref": "clé", "note": "…" }`.
  - Sans `ref`, la note porte sur toute la rubrique.

Ce qui se déduit des données n'a pas besoin de note : la page « Informations à compléter » le calcule déjà (date absente, compétence sans justificatif, niveau de langue inconnu…).

## Règles

- **Ne rien inventer.** Une information inconnue reste absente, ou fait l'objet d'une note.
- **Statuts prudents.** Une certification dont le statut est incertain est « en cours », jamais « obtenue ». Une formation en cours n'est jamais « obtenue ».
- **Validation complète.** Tout est validé par les mêmes règles que la saisie. À la moindre erreur, rien n'est chargé, et le message nomme la section fautive.
- **Taille.** 1 Mo et 200 entrées au plus.
