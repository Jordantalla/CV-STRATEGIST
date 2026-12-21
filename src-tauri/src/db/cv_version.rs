//! Versions enregistrées d'un CV (lot L9, cahier des charges §5.3, D-024).
//!
//! Une version est un instantané figé : l'état enregistrable du CV, lu dans la
//! base au moment de l'enregistrement, et le contenu résolu prêt à rendre.
//! Aucune fonction ne la modifie ; la base le refuse aussi (déclencheur).

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::cv::{self, CvInput};
use super::text::{delete_row, required_text};
use crate::error::AppError;
use crate::render::model::CvRenderData;

pub const LABEL_MAX: usize = 80;
/// Versions conservées par CV : au-delà, il faut en supprimer.
pub const VERSIONS_MAX: i64 = 100;
/// Taille maximale du contenu résolu sérialisé (mêmes limites que la migration 0009).
const RENDER_BYTES_MAX: usize = 1_048_576;
const STATE_BYTES_MAX: usize = 262_144;
const REPORT_BYTES_MAX: usize = 262_144;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CvVersionSummary {
    pub id: String,
    pub cv_id: String,
    pub label: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CvVersion {
    pub id: String,
    pub cv_id: String,
    pub label: String,
    pub created_at: String,
    /// État du CV à restaurer (forme de `cv_save`).
    pub state: CvInput,
    /// Contenu figé, rendu tel quel (aperçu, export, relecture ATS) : le JSON
    /// reçu à l'enregistrement, validé contre `CvRenderData`, rendu à l'identique.
    pub render: serde_json::Value,
    /// Rapport ATS de ce moment-là (L21) ; `None` pour une version plus ancienne.
    pub report: Option<serde_json::Value>,
}

/// Demande d'enregistrement : non fiable tant que `validate` n'a pas réussi.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CvVersionInput {
    pub label: String,
    /// Forme de `CvRenderData` ; gardé tel quel pour être rendu à l'identique.
    pub render: serde_json::Value,
    /// Affiché tel quel, jamais interprété ici : seules sa forme (un objet) et
    /// sa taille sont vérifiées. L'interface contrôle le détail à la lecture.
    #[serde(default)]
    pub report: Option<serde_json::Value>,
}

#[derive(Debug, Clone)]
pub struct ValidVersion {
    label: String,
    render: String,
    report: Option<String>,
}

impl CvVersionInput {
    pub fn validate(self) -> Result<ValidVersion, AppError> {
        let label = required_text(self.label, "label", LABEL_MAX)?;
        let data: CvRenderData =
            serde_json::from_value(self.render.clone()).map_err(|_| AppError::Validation { field: "render", code: "invalid" })?;
        data.validate()?;
        let render = self.render.to_string();
        if render.len() > RENDER_BYTES_MAX {
            return Err(AppError::Validation { field: "render", code: "too_long" });
        }
        if self.report.as_ref().is_some_and(|r| !r.is_object()) {
            return Err(AppError::Validation { field: "report", code: "invalid" });
        }
        let report = self.report.map(|r| r.to_string());
        if report.as_ref().is_some_and(|r| r.len() > REPORT_BYTES_MAX) {
            return Err(AppError::Validation { field: "report", code: "too_long" });
        }
        Ok(ValidVersion { label, render, report })
    }
}

pub fn list(conn: &Connection, cv_id: &Uuid) -> Result<Vec<CvVersionSummary>, AppError> {
    let cv_id = cv_id.to_string();
    let exists: bool = conn.query_row("SELECT EXISTS (SELECT 1 FROM cv_document WHERE id = ?1)", [&cv_id], |r| r.get(0))?;
    if !exists {
        return Err(AppError::NotFound);
    }
    let mut stmt = conn.prepare(
        "SELECT id, cv_id, label, created_at FROM cv_version WHERE cv_id = ?1 ORDER BY created_at DESC, id DESC",
    )?;
    let rows = stmt
        .query_map([&cv_id], |r| Ok(CvVersionSummary { id: r.get(0)?, cv_id: r.get(1)?, label: r.get(2)?, created_at: r.get(3)? }))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

/// Enregistre une version du CV tel qu'il est **dans la base** (l'état n'est
/// pas fourni par l'interface), avec le contenu résolu fourni et validé.
pub fn create(conn: &mut Connection, cv_id: &Uuid, input: ValidVersion) -> Result<CvVersionSummary, AppError> {
    let tx = conn.transaction()?;
    let cv = cv::get(&tx, cv_id)?;
    let count: i64 = tx.query_row("SELECT count(*) FROM cv_version WHERE cv_id = ?1", [&cv.id], |r| r.get(0))?;
    if count >= VERSIONS_MAX {
        return Err(AppError::Validation { field: "versions", code: "too_many" });
    }
    let state = serde_json::to_string(&CvInput::from(&cv)).map_err(|_| AppError::Storage)?;
    if state.len() > STATE_BYTES_MAX {
        return Err(AppError::Validation { field: "state", code: "too_long" });
    }
    let id = Uuid::now_v7().to_string();
    tx.execute(
        "INSERT INTO cv_version (id, cv_id, label, state, render, report) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![id, cv.id, input.label, state, input.render, input.report],
    )?;
    let summary = tx.query_row("SELECT id, cv_id, label, created_at FROM cv_version WHERE id = ?1", [&id], |r| {
        Ok(CvVersionSummary { id: r.get(0)?, cv_id: r.get(1)?, label: r.get(2)?, created_at: r.get(3)? })
    })?;
    tx.commit()?;
    Ok(summary)
}

pub fn get(conn: &Connection, id: &Uuid) -> Result<CvVersion, AppError> {
    type Row = (String, String, String, String, String, String, Option<String>);
    let row: Option<Row> = conn
        .query_row(
            "SELECT id, cv_id, label, created_at, state, render, report FROM cv_version WHERE id = ?1",
            [id.to_string()],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?)),
        )
        .optional()?;
    let (id, cv_id, label, created_at, state, render, report) = row.ok_or(AppError::NotFound)?;
    let parse_err = |what: &str| {
        log::error!("version de CV illisible ({what})");
        AppError::Storage
    };
    Ok(CvVersion {
        id,
        cv_id,
        label,
        created_at,
        state: serde_json::from_str(&state).map_err(|_| parse_err("état"))?,
        render: serde_json::from_str::<serde_json::Value>(&render)
            .ok()
            .filter(|v| serde_json::from_value::<CvRenderData>(v.clone()).is_ok())
            .ok_or_else(|| parse_err("rendu"))?,
        report: report.map(|r| serde_json::from_str(&r)).transpose().map_err(|_| parse_err("rapport"))?,
    })
}

pub fn delete(conn: &Connection, id: &str) -> Result<(), AppError> {
    delete_row(conn, "cv_version", id)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::db::cv::{CvCreateInput, CvInput};
    use crate::db::job_target::parse_id;
    use crate::db::open_in_memory;

    fn new_cv(conn: &mut Connection, title: &str) -> Uuid {
        let input: CvCreateInput = serde_json::from_value(json!({ "title": title, "start": "empty" })).unwrap();
        parse_id(&cv::create(conn, input.validate().unwrap()).unwrap().id).unwrap()
    }

    fn render(name: &str) -> serde_json::Value {
        json!({
            "lang": "fr",
            "template": "modern",
            "person": { "name": name, "headline": "Analyste GRC junior", "contacts": ["camille@example.org"] },
            "layout": { "fontSize": 10.5, "marginMm": 18, "accent": "#1f4e79", "maxPages": 2, "bodyFont": "serif", "spacing": "airy" },
            "sections": [{ "kind": "list", "title": "Compétences", "items": ["Analyse de risques"], "breakBefore": true }]
        })
    }

    fn version(label: &str, name: &str) -> ValidVersion {
        CvVersionInput { label: label.into(), render: render(name), report: None }.validate().unwrap()
    }

    #[test]
    fn une_version_fige_l_etat_et_le_contenu_du_cv() {
        let mut conn = open_in_memory();
        let id = new_cv(&mut conn, "CV Analyste GRC — Stage");
        let saved = create(&mut conn, &id, version("  Envoyée à Société fictive  ", "Camille Exemple")).unwrap();
        assert_eq!(saved.label, "Envoyée à Société fictive");
        assert_eq!(saved.cv_id, id.to_string());

        // Le CV change ensuite : la version, elle, ne change pas.
        let before = cv::get(&conn, &id).unwrap();
        let mut changed = CvInput::from(&before);
        changed.title = "Titre modifié".into();
        changed.layout.font_size = 12.0;
        cv::save(&mut conn, &id, changed.validate().unwrap()).unwrap();

        let v = get(&conn, &parse_id(&saved.id).unwrap()).unwrap();
        assert_eq!(v.state, CvInput::from(&before), "état lu dans la base au moment de l'enregistrement");
        assert_eq!(v.state.title, "CV Analyste GRC — Stage");
        assert_eq!(v.render, render("Camille Exemple"), "contenu rendu à l'identique, champs compris");

        // La base refuse toute modification d'une version.
        let err = conn.execute("UPDATE cv_version SET label = 'autre' WHERE id = ?1", [&saved.id]).unwrap_err();
        assert!(err.to_string().contains("ne se modifie pas"), "{err}");
    }

    #[test]
    fn rapport_ats_fige_avec_la_version_ou_absent() {
        let mut conn = open_in_memory();
        let id = new_cv(&mut conn, "CV");
        let input = |report| CvVersionInput { label: "v".into(), render: render("Camille Exemple"), report };
        let report = json!({ "structure": { "score": 92 }, "offer": null });
        let saved = create(&mut conn, &id, input(Some(report.clone())).validate().unwrap()).unwrap();
        let read = |conn: &Connection, id: &str| get(conn, &parse_id(id).unwrap()).unwrap().report;
        assert_eq!(read(&conn, &saved.id), Some(report));
        assert!(conn.execute("UPDATE cv_version SET report = NULL", []).is_err(), "figé comme le reste");
        // Demande sans rapport (nom absent) et version d'avant L21.
        let without = create(&mut conn, &id, version("sans", "Camille Exemple")).unwrap();
        assert_eq!(read(&conn, &without.id), None);

        let refused = |r| input(Some(r)).validate().unwrap_err();
        assert_eq!(refused(json!([1])), AppError::Validation { field: "report", code: "invalid" });
        assert_eq!(refused(json!({ "x": "y".repeat(REPORT_BYTES_MAX) })), AppError::Validation { field: "report", code: "too_long" });
    }

    #[test]
    fn liste_supprime_et_disparait_avec_le_cv() {
        let mut conn = open_in_memory();
        let id = new_cv(&mut conn, "CV A");
        let other = new_cv(&mut conn, "CV B");
        let first = create(&mut conn, &id, version("Première", "Camille Exemple")).unwrap();
        let second = create(&mut conn, &id, version("Deuxième", "Camille Exemple")).unwrap();
        create(&mut conn, &other, version("Autre CV", "Camille Exemple")).unwrap();

        let labels = |conn: &Connection| list(conn, &id).unwrap().into_iter().map(|v| v.label).collect::<Vec<_>>();
        assert_eq!(labels(&conn), ["Deuxième", "Première"], "la plus récente d'abord, et seulement celles de ce CV");

        delete(&conn, &second.id).unwrap();
        assert_eq!(labels(&conn), ["Première"]);
        assert_eq!(delete(&conn, &second.id), Err(AppError::NotFound));
        assert_eq!(delete(&conn, "pas-un-id"), Err(AppError::Validation { field: "id", code: "invalid" }));

        cv::delete(&conn, &id.to_string()).unwrap();
        assert_eq!(get(&conn, &parse_id(&first.id).unwrap()).unwrap_err(), AppError::NotFound);
        assert_eq!(list(&conn, &id), Err(AppError::NotFound));
        assert_eq!(list(&conn, &other).unwrap().len(), 1);
        assert_eq!(create(&mut conn, &Uuid::now_v7(), version("x", "y")).unwrap_err(), AppError::NotFound);
    }

    #[test]
    fn refuse_un_nom_ou_un_contenu_invalide_et_borne_le_nombre() {
        let label = |l: &str| CvVersionInput { label: l.into(), render: render("Camille Exemple"), report: None }.validate().unwrap_err();
        assert_eq!(label("   "), AppError::Validation { field: "label", code: "required" });
        assert_eq!(label(&"x".repeat(LABEL_MAX + 1)), AppError::Validation { field: "label", code: "too_long" });
        // Contenu de rendu vérifié comme pour l'aperçu (ici : nom absent).
        assert!(CvVersionInput { label: "v".into(), render: render(""), report: None }.validate().is_err());
        // Forme invalide (champ inconnu dans le rendu) et champ inconnu dans la demande : refusés.
        let mut odd = render("Camille Exemple");
        odd["layout"]["lineHeight"] = json!(2);
        assert_eq!(
            CvVersionInput { label: "v".into(), render: odd, report: None }.validate().unwrap_err(),
            AppError::Validation { field: "render", code: "invalid" }
        );
        assert!(serde_json::from_value::<CvVersionInput>(json!({ "label": "v", "render": render("a"), "state": {} })).is_err());

        let mut conn = open_in_memory();
        let id = new_cv(&mut conn, "CV");
        for i in 0..VERSIONS_MAX {
            create(&mut conn, &id, version(&format!("v{i}"), "Camille Exemple")).unwrap();
        }
        assert_eq!(create(&mut conn, &id, version("de trop", "Camille Exemple")).unwrap_err(), AppError::Validation { field: "versions", code: "too_many" });
    }
}
