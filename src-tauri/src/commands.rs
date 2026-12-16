//! Commandes IPC exposées au frontend.
//!
//! Règle : toute commande valide ses entrées et ne renvoie jamais
//! de détail interne (chemin, trace, SQL) dans ses erreurs.

use std::sync::Mutex;

use rusqlite::Connection;
use serde::Serialize;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

use crate::db::job_target::{self, JobTarget, JobTargetInput};
use crate::error::AppError;
use crate::render::{self, model::CvRenderData, Preview};

/// Connexion unique à la base, partagée entre les commandes.
pub struct Db(pub Mutex<Connection>);

impl Db {
    fn with<T>(&self, f: impl FnOnce(&mut Connection) -> Result<T, AppError>) -> Result<T, AppError> {
        let mut conn = self.0.lock().map_err(|_| {
            log::error!("verrou de la base empoisonné");
            AppError::Storage
        })?;
        f(&mut conn)
    }
}

/// Informations non sensibles sur l'application, utilisées pour vérifier
/// que le canal IPC fonctionne.
#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: &'static str,
    pub version: &'static str,
}

#[tauri::command]
pub fn app_info() -> AppInfo {
    AppInfo { name: "CV Strategist", version: env!("CARGO_PKG_VERSION") }
}

#[tauri::command]
pub fn job_target_list(db: State<'_, Db>) -> Result<Vec<JobTarget>, AppError> {
    db.with(|conn| job_target::list(conn))
}

#[tauri::command]
pub fn job_target_create(db: State<'_, Db>, input: JobTargetInput) -> Result<JobTarget, AppError> {
    let valid = input.validate()?;
    db.with(|conn| job_target::create(conn, valid))
}

#[tauri::command]
pub fn job_target_update(
    db: State<'_, Db>,
    id: String,
    input: JobTargetInput,
) -> Result<JobTarget, AppError> {
    let id = job_target::parse_id(&id)?;
    let valid = input.validate()?;
    db.with(|conn| job_target::update(conn, &id, valid))
}

#[tauri::command]
pub fn job_target_delete(db: State<'_, Db>, id: String) -> Result<(), AppError> {
    let id = job_target::parse_id(&id)?;
    db.with(|conn| job_target::delete(conn, &id))
}

/// Compile le CV et renvoie l'aperçu SVG, les problèmes détectés et les mesures.
/// Exécuté hors du fil principal : la compilation est coûteuse en calcul.
#[tauri::command]
pub async fn cv_preview(data: CvRenderData) -> Result<Preview, AppError> {
    tauri::async_runtime::spawn_blocking(move || render::preview(&data))
        .await
        .map_err(|e| {
            log::error!("tâche d'aperçu interrompue : {e}");
            AppError::Render
        })?
}

/// Renvoie les octets du PDF (sans l'enregistrer), pour la relecture ATS
/// côté interface. Transmis en binaire brut, sans encodage JSON.
#[tauri::command]
pub async fn cv_pdf_bytes(data: CvRenderData) -> Result<tauri::ipc::Response, AppError> {
    let bytes = tauri::async_runtime::spawn_blocking(move || render::pdf(&data))
        .await
        .map_err(|e| {
            log::error!("tâche PDF interrompue : {e}");
            AppError::Render
        })??;
    Ok(tauri::ipc::Response::new(bytes))
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    /// `false` si l'utilisateur a annulé la boîte d'enregistrement.
    pub saved: bool,
    pub file_name: Option<String>,
}

/// Exporte en PDF. Le chemin vient exclusivement de la boîte de dialogue
/// native : le frontend ne fournit jamais de chemin de fichier.
#[tauri::command]
pub async fn cv_export_pdf(app: AppHandle, data: CvRenderData) -> Result<ExportResult, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = render::pdf(&data)?;
        let Some(path) = app
            .dialog()
            .file()
            .set_title("Exporter le CV en PDF")
            .set_file_name("CV.pdf")
            .add_filter("Document PDF", &["pdf"])
            .blocking_save_file()
        else {
            return Ok(ExportResult { saved: false, file_name: None });
        };
        let path = path.into_path().map_err(|_| AppError::Storage)?;
        std::fs::write(&path, bytes).map_err(|e| {
            log::error!("écriture du PDF impossible : {}", e.kind());
            AppError::Storage
        })?;
        Ok(ExportResult {
            saved: true,
            file_name: path.file_name().map(|n| n.to_string_lossy().into_owned()),
        })
    })
    .await
    .map_err(|e| {
        log::error!("tâche d'export interrompue : {e}");
        AppError::Render
    })?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_info_renvoie_le_nom_et_la_version_du_paquet() {
        let info = app_info();
        assert_eq!(info.name, "CV Strategist");
        assert_eq!(info.version, env!("CARGO_PKG_VERSION"));
    }

    #[test]
    fn les_erreurs_serialisees_ne_contiennent_aucun_detail_interne() {
        let json = serde_json::to_string(&AppError::from(rusqlite::Error::InvalidQuery)).unwrap();
        assert_eq!(json, r#"{"kind":"storage"}"#);
        let json = serde_json::to_string(&AppError::Validation { field: "title", code: "required" }).unwrap();
        assert_eq!(json, r#"{"kind":"validation","field":"title","code":"required"}"#);
    }
}
