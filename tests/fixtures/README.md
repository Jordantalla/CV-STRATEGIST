# Jeux de test

Toutes les données sont **fictives**. Aucune donnée personnelle réelle ne doit être ajoutée ici.

| Fichier | Rôle |
|---|---|
| `cv-sample.json` | CV de 2 pages (accents variés, liens e-mail et web) au format `CvRenderData` |
| `cv-sample.pdf` | PDF produit par Typst à partir de `cv-sample.json`, modèle « ATS minimaliste » (sert aussi aux tests d'import) |
| `cv-sample-modern.pdf`, `cv-sample-junior.pdf` | Même CV avec les modèles « Professionnel moderne » et « Étudiant / Junior » (relecture ATS par modèle) |
| `cv-sample.docx` | Document Word produit par l'export DOCX à partir de `cv-sample.json` (sert au test d'import) |

Régénérer les trois PDF après une modification d'un modèle, des polices ou des données :

```powershell
cd src-tauri; cargo test regenere_fixture_pdf -- --ignored
```

Le test Rust `fixture_reste_coherente` échoue si le PDF commité ne correspond plus au modèle actuel.

Régénérer le DOCX après une modification de l'export Word :

```powershell
$env:CV_DOCX_OUT = "tests/fixtures/cv-sample.docx"; npx vitest run build.test; Remove-Item Env:CV_DOCX_OUT
```

## Offres d'emploi (`offers/`)

Offres **entièrement fictives** avec leur résultat attendu, pour mesurer l'analyse par règles (`src/core/offers`). En tête de chaque offre : entreprise, lieu, contrat, niveau, nombre de missions, puis les exigences (`M` obligatoire, `D` souhaitée, `C` complémentaire, `?` à confirmer).

| Fichier | Rôle |
|---|---|
| `reglage.txt` | 8 offres ayant servi à écrire les règles |
| `controle.txt`, `controle-2.txt` | 4 et 3 offres mesurées une première fois à l'aveugle, puis utilisées pour corriger |

Pour une nouvelle mesure neutre, ajouter des offres écrites **avant** de regarder ce que l'analyse en fait. Ne jamais y mettre une offre réelle.
