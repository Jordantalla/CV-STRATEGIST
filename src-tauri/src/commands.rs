//! Commandes IPC exposées au frontend.
//!
//! Règle : toute commande valide ses entrées et ne renvoie jamais
//! de détail interne (chemin, trace, SQL) dans ses erreurs.

use std::sync::Mutex;

use rusqlite::Connection;
use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::db::job_target::{self, JobTarget, JobTargetInput};
use crate::db::education::{self, Education, EducationInput};
use crate::db::experience::{self, Experience, ExperienceInput};
use crate::db::certification::{self, Certification, CertificationInput};
use crate::db::demo::{self, DemoStatus, MissingNote};
use crate::db::cv_version::{self, CvVersion, CvVersionInput, CvVersionSummary};
use crate::db::cv::{self, Cv, CvCreateInput, CvInput, CvSummary};
use crate::db::language::{self, Language, LanguageInput};
use crate::db::project::{self, Project, ProjectInput};
use crate::db::skill::{self, Skill, SkillInput};
use crate::db::profile::{self, Profile, ProfileInput};
use crate::db::profile_import::{self, ImportInput, ImportResult};
use crate::error::AppError;
use crate::export;
use crate::import::{self, Imported, Paragraph};
use crate::secrets::{SecretName, SecretStatus, Secrets};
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

/// Profil maître (vide si rien n'a encore été enregistré).
#[tauri::command]
pub fn profile_get(db: State<'_, Db>) -> Result<Profile, AppError> {
    db.with(|conn| profile::get(conn))
}

/// Enregistre tout le profil (identité, coordonnées, présentation) en une transaction.
#[tauri::command]
pub fn profile_save(db: State<'_, Db>, input: ProfileInput) -> Result<Profile, AppError> {
    let valid = input.validate()?;
    db.with(|conn| profile::save(conn, valid))
}

/// Formations, les plus récentes d'abord.
#[tauri::command]
pub fn education_list(db: State<'_, Db>) -> Result<Vec<Education>, AppError> {
    db.with(|conn| education::list(conn))
}

#[tauri::command]
pub fn education_create(db: State<'_, Db>, input: EducationInput) -> Result<Education, AppError> {
    let valid = input.validate()?;
    db.with(|conn| education::create(conn, valid))
}

#[tauri::command]
pub fn education_update(db: State<'_, Db>, id: String, input: EducationInput) -> Result<Education, AppError> {
    let valid = input.validate()?;
    db.with(|conn| education::update(conn, &id, valid))
}

#[tauri::command]
pub fn education_delete(db: State<'_, Db>, id: String) -> Result<(), AppError> {
    db.with(|conn| education::delete(conn, &id))
}

/// Expériences avec leurs éléments, les plus récentes d'abord.
#[tauri::command]
pub fn experience_list(db: State<'_, Db>) -> Result<Vec<Experience>, AppError> {
    db.with(|conn| experience::list(conn))
}

#[tauri::command]
pub fn experience_create(db: State<'_, Db>, input: ExperienceInput) -> Result<Experience, AppError> {
    let valid = input.validate()?;
    db.with(|conn| experience::create(conn, valid))
}

/// Enregistre l'expérience et tous ses éléments en une transaction.
#[tauri::command]
pub fn experience_update(db: State<'_, Db>, id: String, input: ExperienceInput) -> Result<Experience, AppError> {
    let valid = input.validate()?;
    db.with(|conn| experience::update(conn, &id, valid))
}

#[tauri::command]
pub fn experience_delete(db: State<'_, Db>, id: String) -> Result<(), AppError> {
    db.with(|conn| experience::delete(conn, &id))
}

// --- Compétences, certifications, projets, langues (L4) ---

#[tauri::command]
pub fn skill_list(db: State<'_, Db>) -> Result<Vec<Skill>, AppError> {
    db.with(|conn| skill::list(conn))
}

#[tauri::command]
pub fn skill_create(db: State<'_, Db>, input: SkillInput) -> Result<Skill, AppError> {
    let valid = input.validate()?;
    db.with(|conn| skill::create(conn, valid))
}

#[tauri::command]
pub fn skill_update(db: State<'_, Db>, id: String, input: SkillInput) -> Result<Skill, AppError> {
    let valid = input.validate()?;
    db.with(|conn| skill::update(conn, &id, valid))
}

#[tauri::command]
pub fn skill_delete(db: State<'_, Db>, id: String) -> Result<(), AppError> {
    db.with(|conn| skill::delete(conn, &id))
}

#[tauri::command]
pub fn certification_list(db: State<'_, Db>) -> Result<Vec<Certification>, AppError> {
    db.with(|conn| certification::list(conn))
}

#[tauri::command]
pub fn certification_create(db: State<'_, Db>, input: CertificationInput) -> Result<Certification, AppError> {
    let valid = input.validate()?;
    db.with(|conn| certification::create(conn, valid))
}

#[tauri::command]
pub fn certification_update(db: State<'_, Db>, id: String, input: CertificationInput) -> Result<Certification, AppError> {
    let valid = input.validate()?;
    db.with(|conn| certification::update(conn, &id, valid))
}

#[tauri::command]
pub fn certification_delete(db: State<'_, Db>, id: String) -> Result<(), AppError> {
    db.with(|conn| certification::delete(conn, &id))
}

#[tauri::command]
pub fn project_list(db: State<'_, Db>) -> Result<Vec<Project>, AppError> {
    db.with(|conn| project::list(conn))
}

#[tauri::command]
pub fn project_create(db: State<'_, Db>, input: ProjectInput) -> Result<Project, AppError> {
    let valid = input.validate()?;
    db.with(|conn| project::create(conn, valid))
}

#[tauri::command]
pub fn project_update(db: State<'_, Db>, id: String, input: ProjectInput) -> Result<Project, AppError> {
    let valid = input.validate()?;
    db.with(|conn| project::update(conn, &id, valid))
}

#[tauri::command]
pub fn project_delete(db: State<'_, Db>, id: String) -> Result<(), AppError> {
    db.with(|conn| project::delete(conn, &id))
}

#[tauri::command]
pub fn language_list(db: State<'_, Db>) -> Result<Vec<Language>, AppError> {
    db.with(|conn| language::list(conn))
}

#[tauri::command]
pub fn language_create(db: State<'_, Db>, input: LanguageInput) -> Result<Language, AppError> {
    let valid = input.validate()?;
    db.with(|conn| language::create(conn, valid))
}

#[tauri::command]
pub fn language_update(db: State<'_, Db>, id: String, input: LanguageInput) -> Result<Language, AppError> {
    let valid = input.validate()?;
    db.with(|conn| language::update(conn, &id, valid))
}

#[tauri::command]
pub fn language_delete(db: State<'_, Db>, id: String) -> Result<(), AppError> {
    db.with(|conn| language::delete(conn, &id))
}

/// Taille maximale d'un fichier de profil : un profil réel en fait quelques kilo-octets.
const DEMO_FILE_MAX: u64 = 1024 * 1024;

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(tag = "outcome", rename_all = "snake_case")]
pub enum DemoLoad {
    Cancelled,
    Loaded(DemoStatus),
}

/// Choisit un fichier de profil (boîte de dialogue native : le frontend ne
/// fournit jamais de chemin), le valide entièrement et l'enregistre en une
/// transaction. Réservé à un profil vide.
#[tauri::command]
pub async fn demo_load(app: AppHandle) -> Result<DemoLoad, AppError> {
    let worker = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let Some(path) = worker
            .dialog()
            .file()
            .set_title("Charger un profil de démonstration")
            .add_filter("Profil CV Strategist (JSON)", &["json"])
            .blocking_pick_file()
        else {
            return Ok(DemoLoad::Cancelled);
        };
        let invalid = |code| AppError::Validation { field: "demoFile", code };
        let path = path.into_path().map_err(|_| invalid("unreadable"))?;
        let bytes = read_small(&path, DEMO_FILE_MAX).map_err(invalid)?;
        let file = demo::parse(&bytes)?;
        let status = worker.state::<Db>().with(|conn| demo::load(conn, file))?;
        Ok(DemoLoad::Loaded(status))
    })
    .await
    .map_err(|e| {
        log::error!("tâche de chargement interrompue : {e}");
        AppError::Storage
    })?
}

/// Lit au plus `max` octets ; au-delà, le fichier est refusé.
fn read_small(path: &std::path::Path, max: u64) -> Result<Vec<u8>, &'static str> {
    use std::io::Read;
    let file = std::fs::File::open(path).map_err(|e| {
        log::warn!("lecture du profil impossible : {}", e.kind());
        "unreadable"
    })?;
    let mut bytes = Vec::new();
    file.take(max + 1).read_to_end(&mut bytes).map_err(|_| "unreadable")?;
    if bytes.len() as u64 > max {
        return Err("too_large");
    }
    Ok(bytes)
}

#[tauri::command]
pub fn demo_status(db: State<'_, Db>) -> Result<DemoStatus, AppError> {
    db.with(|conn| demo::status(conn))
}

#[tauri::command]
pub fn demo_remove(db: State<'_, Db>) -> Result<DemoStatus, AppError> {
    db.with(demo::remove)
}

#[tauri::command]
pub fn missing_note_list(db: State<'_, Db>) -> Result<Vec<MissingNote>, AppError> {
    db.with(|conn| demo::notes(conn))
}

#[tauri::command]
pub fn missing_note_delete(db: State<'_, Db>, id: String) -> Result<(), AppError> {
    db.with(|conn| demo::delete_note(conn, &id))
}

// --- CV (L6) -------------------------------------------------------------------

#[tauri::command]
pub fn cv_list(db: State<'_, Db>) -> Result<Vec<CvSummary>, AppError> {
    db.with(|conn| cv::list(conn))
}

#[tauri::command]
pub fn cv_get(db: State<'_, Db>, id: String) -> Result<Cv, AppError> {
    let id = job_target::parse_id(&id)?;
    db.with(|conn| cv::get(conn, &id))
}

#[tauri::command]
pub fn cv_create(db: State<'_, Db>, input: CvCreateInput) -> Result<Cv, AppError> {
    let valid = input.validate()?;
    db.with(|conn| cv::create(conn, valid))
}

#[tauri::command]
pub fn cv_save(db: State<'_, Db>, id: String, input: CvInput) -> Result<Cv, AppError> {
    let id = job_target::parse_id(&id)?;
    let valid = input.validate()?;
    db.with(|conn| cv::save(conn, &id, valid))
}

#[tauri::command]
pub fn cv_delete(db: State<'_, Db>, id: String) -> Result<(), AppError> {
    db.with(|conn| cv::delete(conn, &id))
}

// --- Duplication et versions (L9) ------------------------------------------------

#[tauri::command]
pub fn cv_duplicate(db: State<'_, Db>, id: String) -> Result<Cv, AppError> {
    let id = job_target::parse_id(&id)?;
    db.with(|conn| cv::duplicate(conn, &id))
}

#[tauri::command]
pub fn cv_version_list(db: State<'_, Db>, cv_id: String) -> Result<Vec<CvVersionSummary>, AppError> {
    let cv_id = job_target::parse_id(&cv_id)?;
    db.with(|conn| cv_version::list(conn, &cv_id))
}

#[tauri::command]
pub fn cv_version_create(db: State<'_, Db>, cv_id: String, input: CvVersionInput) -> Result<CvVersionSummary, AppError> {
    let cv_id = job_target::parse_id(&cv_id)?;
    let valid = input.validate()?;
    db.with(|conn| cv_version::create(conn, &cv_id, valid))
}

#[tauri::command]
pub fn cv_version_get(db: State<'_, Db>, id: String) -> Result<CvVersion, AppError> {
    let id = job_target::parse_id(&id)?;
    db.with(|conn| cv_version::get(conn, &id))
}

#[tauri::command]
pub fn cv_version_delete(db: State<'_, Db>, id: String) -> Result<(), AppError> {
    db.with(|conn| cv_version::delete(conn, &id))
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

/// Boîte d'enregistrement native puis écriture : le chemin vient
/// exclusivement de la boîte de dialogue, le frontend ne propose qu'un nom.
fn save_with_dialog(app: &AppHandle, bytes: &[u8], stem: &str, format: export::Format) -> Result<ExportResult, AppError> {
    let (title, filter) = match format {
        export::Format::Pdf => ("Exporter le CV en PDF", "Document PDF"),
        export::Format::Docx => ("Exporter le CV au format Word", "Document Word"),
    };
    let Some(path) = app
        .dialog()
        .file()
        .set_title(title)
        .set_file_name(export::file_name(stem, format))
        .add_filter(filter, &[format.extension()])
        .blocking_save_file()
    else {
        return Ok(ExportResult { saved: false, file_name: None });
    };
    let path = path.into_path().map_err(|_| AppError::Storage)?;
    export::write(&path, bytes)?;
    let file_name = path.file_name().map(|n| n.to_string_lossy().into_owned());
    app.state::<export::LastExport>().set(path, format)?;
    Ok(ExportResult { saved: true, file_name })
}

/// Exporte en PDF sous le nom proposé (nettoyé par Rust).
#[tauri::command]
pub async fn cv_export_pdf(app: AppHandle, data: CvRenderData, file_name: Option<String>) -> Result<ExportResult, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = render::pdf(&data)?;
        save_with_dialog(&app, &bytes, file_name.as_deref().unwrap_or("CV"), export::Format::Pdf)
    })
    .await
    .map_err(|e| {
        log::error!("tâche d'export interrompue : {e}");
        AppError::Render
    })?
}

/// Octets du dernier PDF exporté, **relus sur le disque** : le contrôle après
/// export porte sur le fichier réellement écrit.
#[tauri::command]
pub fn export_last_pdf_bytes(last: State<'_, export::LastExport>) -> Result<tauri::ipc::Response, AppError> {
    let (path, format) = last.path()?;
    if format != export::Format::Pdf {
        return Err(AppError::NotFound);
    }
    Ok(tauri::ipc::Response::new(export::read_back(&path)?))
}

/// Ouvre le dernier fichier exporté avec l'application associée.
#[tauri::command]
pub fn export_open_last(last: State<'_, export::LastExport>) -> Result<(), AppError> {
    export::show(&last.path()?.0, false)
}

/// Affiche le dernier fichier exporté, sélectionné dans l'Explorateur.
#[tauri::command]
pub fn export_reveal_last(last: State<'_, export::LastExport>) -> Result<(), AppError> {
    export::show(&last.path()?.0, true)
}

/// Taille maximale acceptée pour un .docx de CV.
const DOCX_MAX_BYTES: usize = 10 * 1024 * 1024;

/// Vérifie qu'un contenu reçu du frontend ressemble bien à un .docx : archive
/// ZIP contenant les parties obligatoires d'un document Word. On n'écrit pas
/// sur le disque un contenu arbitraire sous une extension trompeuse.
pub fn validate_docx(bytes: &[u8]) -> Result<(), AppError> {
    let invalid = |code| AppError::Validation { field: "docx", code };
    if bytes.is_empty() || bytes.len() > DOCX_MAX_BYTES {
        return Err(invalid("size"));
    }
    if !bytes.starts_with(b"PK\x03\x04") {
        return Err(invalid("not_zip"));
    }
    let contains = |needle: &[u8]| bytes.windows(needle.len()).any(|w| w == needle);
    if !contains(b"[Content_Types].xml") || !contains(b"word/document.xml") {
        return Err(invalid("not_docx"));
    }
    Ok(())
}

/// Enregistre un .docx produit par le frontend. Le contenu arrive en binaire
/// brut ; le chemin vient exclusivement de la boîte de dialogue native.
#[tauri::command]
pub async fn cv_save_docx(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<ExportResult, AppError> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(AppError::Validation { field: "docx", code: "not_binary" });
    };
    validate_docx(bytes)?;
    let bytes = bytes.clone();
    // Nom proposé : en-tête facultatif, encodé par `encodeURIComponent`.
    let stem = request
        .headers()
        .get("x-file-name")
        .and_then(|v| v.to_str().ok())
        .and_then(export::decode_header)
        .unwrap_or_else(|| "CV".into());
    tauri::async_runtime::spawn_blocking(move || save_with_dialog(&app, &bytes, &stem, export::Format::Docx))
        .await
        .map_err(|e| {
            log::error!("tâche d'export DOCX interrompue : {e}");
            AppError::Render
        })?
}

/// PDF importé en attente d'extraction par pdf.js (un seul à la fois).
#[derive(Default)]
pub struct PendingPdf(pub Mutex<Option<Vec<u8>>>);

#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum ImportPick {
    Cancelled,
    #[serde(rename_all = "camelCase")]
    Pdf { file_name: String, size: u64 },
    #[serde(rename_all = "camelCase")]
    Docx { file_name: String, size: u64, paragraphs: Vec<Paragraph> },
    #[serde(rename_all = "camelCase")]
    Txt { file_name: String, size: u64, paragraphs: Vec<Paragraph>, encoding: &'static str },
}

/// Ouvre la boîte de dialogue, lit et valide le fichier choisi. Le frontend
/// ne fournit jamais de chemin. Rien n'est enregistré dans le profil ici.
#[tauri::command]
pub async fn cv_import_pick(app: AppHandle) -> Result<ImportPick, AppError> {
    let worker = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let Some(path) = worker
            .dialog()
            .file()
            .set_title("Importer un CV existant")
            .add_filter("CV (PDF, Word, texte)", &["pdf", "docx", "txt"])
            .blocking_pick_file()
        else {
            return Ok(ImportPick::Cancelled);
        };
        let path = path.into_path().map_err(|_| import::refuse("unreadable"))?;
        let file_name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        let bytes = import::read_limited(&path)?;
        let size = bytes.len() as u64;
        let result = import::import_bytes(&file_name, bytes);
        match &result {
            Ok(_) => log::info!("import validé ({size} octets)"),
            Err(AppError::Validation { code, .. }) => log::info!("import refusé : {code}"),
            Err(_) => {}
        }
        Ok(match result? {
            Imported::Pdf(bytes) => {
                let pending = worker.state::<PendingPdf>();
                *pending.0.lock().map_err(|_| AppError::Storage)? = Some(bytes);
                ImportPick::Pdf { file_name, size }
            }
            Imported::Docx(paragraphs) => ImportPick::Docx { file_name, size, paragraphs },
            Imported::Txt { paragraphs, encoding } => ImportPick::Txt { file_name, size, paragraphs, encoding },
        })
    })
    .await
    .map_err(|e| {
        log::error!("tâche d'import interrompue : {e}");
        AppError::Storage
    })?
}

/// Enregistre dans le profil ce que l'utilisateur a validé dans l'écran de revue
/// de l'import (jamais automatiquement) : une transaction, sans rien écraser.
#[tauri::command]
pub fn profile_import_save(db: State<'_, Db>, input: ImportInput) -> Result<ImportResult, AppError> {
    db.with(|conn| profile_import::save(conn, input))
}

/// Remet (une seule fois) au frontend les octets du PDF validé par `cv_import_pick`.
#[tauri::command]
pub fn cv_import_pdf_bytes(pending: State<'_, PendingPdf>) -> Result<tauri::ipc::Response, AppError> {
    let bytes = pending.0.lock().map_err(|_| AppError::Storage)?.take().ok_or(AppError::NotFound)?;
    Ok(tauri::ipc::Response::new(bytes))
}

/// Coffre de secrets ; `None` si le Gestionnaire d'identification est inaccessible.
pub struct SecretsState(pub Option<Secrets>);

impl SecretsState {
    fn get(&self) -> Result<&Secrets, AppError> {
        self.0.as_ref().ok_or(AppError::SecretStore)
    }
}

/// Présence de la clé d'API (jamais sa valeur).
#[tauri::command]
pub fn api_key_status(secrets: State<'_, SecretsState>) -> Result<SecretStatus, AppError> {
    secrets.get()?.status(SecretName::AiApiKey)
}

/// Enregistre ou remplace la clé d'API. La valeur reçue est effacée de la mémoire après usage.
#[tauri::command]
pub fn api_key_save(
    secrets: State<'_, SecretsState>,
    value: zeroize::Zeroizing<String>,
) -> Result<SecretStatus, AppError> {
    secrets.get()?.save(SecretName::AiApiKey, &value)
}

/// Supprime la clé d'API ; renvoie `false` si aucune n'était enregistrée.
#[tauri::command]
pub fn api_key_delete(secrets: State<'_, SecretsState>) -> Result<bool, AppError> {
    secrets.get()?.delete(SecretName::AiApiKey)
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
    fn valide_le_contenu_d_un_docx() {
        let err = |code| Err(AppError::Validation { field: "docx", code });
        assert_eq!(validate_docx(b""), err("size"));
        assert_eq!(validate_docx(b"%PDF-1.7 ..."), err("not_zip"));
        assert_eq!(validate_docx(b"PK\x03\x04 une archive quelconque"), err("not_docx"));
        assert_eq!(validate_docx(&vec![b'P'; DOCX_MAX_BYTES + 1]), err("size"));
        assert!(validate_docx(b"PK\x03\x04 [Content_Types].xml ... word/document.xml").is_ok());
    }

    #[test]
    fn les_erreurs_serialisees_ne_contiennent_aucun_detail_interne() {
        let json = serde_json::to_string(&AppError::from(rusqlite::Error::InvalidQuery)).unwrap();
        assert_eq!(json, r#"{"kind":"storage"}"#);
        let json = serde_json::to_string(&AppError::Validation { field: "title", code: "required" }).unwrap();
        assert_eq!(json, r#"{"kind":"validation","field":"title","code":"required"}"#);
        assert_eq!(serde_json::to_string(&AppError::SecretStore).unwrap(), r#"{"kind":"secret_store"}"#);
    }

    #[test]
    fn l_etat_d_une_cle_ne_contient_jamais_sa_valeur() {
        let status = SecretStatus { present: true, hint: Some("…wxyz".into()) };
        assert_eq!(serde_json::to_string(&status).unwrap(), r#"{"present":true,"hint":"…wxyz"}"#);
    }
}
