# Jeux de test

Toutes les données sont **fictives**. Aucune donnée personnelle réelle ne doit être ajoutée ici.

| Fichier | Rôle |
|---|---|
| `cv-sample.json` | CV de 2 pages (accents variés, liens e-mail et web) au format `CvRenderData` |
| `cv-sample.pdf` | PDF produit par Typst à partir de `cv-sample.json` |

Régénérer le PDF après une modification du modèle ou des données :

```powershell
cd src-tauri; cargo test regenere_fixture_pdf -- --ignored
```

Le test Rust `fixture_reste_coherente` échoue si le PDF commité ne correspond plus au modèle actuel.
