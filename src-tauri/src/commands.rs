//! Commandes IPC exposées au frontend.
//!
//! Règle : toute commande valide ses entrées et ne renvoie jamais
//! de détail interne (chemin, trace, SQL) dans ses erreurs.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use rusqlite::Connection;
use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::db::job_offer::{self, JobOffer, JobOfferInput};
use crate::db::score_weights::{self, ScoreWeights};
use crate::db::job_requirement::{self, OfferReview, ReviewInput, UserTerm};
use crate::db::job_target::{self, JobTarget, JobTargetInput};
use crate::db::education::{self, Education, EducationInput};
use crate::db::experience::{self, Experience, ExperienceInput};
use crate::db::certification::{self, Certification, CertificationInput};
use crate::db::demo::{self, DemoStatus, MissingNote};
use crate::db::application::{self, Application, ApplicationInput};
use crate::db::cv_version::{self, CvVersion, CvVersionInput, CvVersionSummary};
use crate::db::cv::{self, Cv, CvCreateInput, CvInput, CvSummary};
use crate::db::language::{self, Language, LanguageInput};
use crate::db::project::{self, Project, ProjectInput};
use crate::db::skill::{self, Skill, SkillInput};
use crate::db::profile::{self, Profile, ProfileInput};
use crate::db::profile_import::{self, ImportInput, ImportResult};
use crate::backup::{self, BackupInfo};
use crate::error::AppError;
use crate::export;
use crate::import::{self, Imported, Paragraph};
use crate::secrets::{SecretName, Secrets};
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

/// Ferme la fenêtre une fois les modifications enregistrées (ou abandonnées
/// par l'utilisateur) : évite d'accorder au frontend la permission générale.
#[tauri::command]
pub fn app_close(window: tauri::WebviewWindow) -> Result<(), AppError> {
    window.destroy().map_err(|e| {
        log::error!("fermeture de la fenêtre impossible : {e}");
        AppError::Storage
    })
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

/// Offres d'emploi, les plus récemment modifiées d'abord.
#[tauri::command]
pub fn application_list(db: State<'_, Db>) -> Result<Vec<Application>, AppError> {
    db.with(|conn| application::list(conn))
}

#[tauri::command]
pub fn application_create(db: State<'_, Db>, input: ApplicationInput) -> Result<Application, AppError> {
    let valid = input.validate()?;
    db.with(|conn| application::create(conn, valid))
}

#[tauri::command]
pub fn application_update(db: State<'_, Db>, id: String, input: ApplicationInput) -> Result<Application, AppError> {
    let valid = input.validate()?;
    db.with(|conn| application::update(conn, &id, valid))
}

/// Ouvre le lien enregistré avec la candidature : l'interface ne transmet que
/// l'identifiant, jamais une adresse ; elle est relue et revérifiée ici.
#[tauri::command]
pub fn application_open_url(db: State<'_, Db>, id: String) -> Result<(), AppError> {
    let url = db.with(|conn| application::offer_url_of(conn, &id))?;
    crate::web_link::open(&url)
}

#[tauri::command]
pub fn application_delete(db: State<'_, Db>, id: String) -> Result<(), AppError> {
    db.with(|conn| application::delete(conn, &id))
}

#[tauri::command]
pub fn job_offer_list(db: State<'_, Db>) -> Result<Vec<JobOffer>, AppError> {
    db.with(|conn| job_offer::list(conn))
}

#[tauri::command]
pub fn job_offer_create(db: State<'_, Db>, input: JobOfferInput) -> Result<JobOffer, AppError> {
    let valid = input.validate()?;
    db.with(|conn| job_offer::create(conn, valid))
}

#[tauri::command]
pub fn job_offer_update(db: State<'_, Db>, id: String, input: JobOfferInput) -> Result<JobOffer, AppError> {
    let valid = input.validate()?;
    db.with(|conn| job_offer::update(conn, &id, valid))
}

#[tauri::command]
pub fn job_offer_delete(db: State<'_, Db>, id: String) -> Result<(), AppError> {
    db.with(|conn| job_offer::delete(conn, &id))
}

/// Offre et exigences déjà vérifiées (liste vide si aucune vérification).
#[tauri::command]
pub fn job_offer_review_get(db: State<'_, Db>, id: String) -> Result<OfferReview, AppError> {
    db.with(|conn| job_requirement::get_review(conn, &id))
}

/// Enregistre ce que l'utilisateur a vérifié ; remplace la vérification précédente.
#[tauri::command]
pub fn job_offer_review_save(db: State<'_, Db>, id: String, input: ReviewInput) -> Result<OfferReview, AppError> {
    db.with(|conn| job_requirement::save_review(conn, &id, input))
}

/// Termes ajoutés à la main dans d'autres offres, pour les reconnaître dans celle-ci.
#[tauri::command]
pub fn job_requirement_terms(db: State<'_, Db>) -> Result<Vec<UserTerm>, AppError> {
    db.with(|conn| job_requirement::user_terms(conn))
}

/// Pondérations choisies pour le score ; `null` si ce sont les valeurs conseillées.
#[tauri::command]
pub fn score_weights_get(db: State<'_, Db>) -> Result<Option<ScoreWeights>, AppError> {
    db.with(|conn| score_weights::get(conn))
}

#[tauri::command]
pub fn score_weights_save(db: State<'_, Db>, input: ScoreWeights) -> Result<ScoreWeights, AppError> {
    db.with(|conn| score_weights::save(conn, input))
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

/// CV ciblé (L20) : créé en une fois avec le contenu que l'utilisateur a retenu.
#[tauri::command]
pub fn cv_create_for_offer(db: State<'_, Db>, offer_id: String, input: CvInput) -> Result<Cv, AppError> {
    let offer_id = job_target::parse_id(&offer_id)?;
    let valid = input.validate()?;
    db.with(|conn| cv::create_for_offer(conn, &offer_id, valid))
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

/// Nombre de pages et problèmes de mise en page d'un CV, sans aperçu (tableau de bord).
#[tauri::command]
pub async fn cv_layout_check(data: CvRenderData) -> Result<render::LayoutCheck, AppError> {
    tauri::async_runtime::spawn_blocking(move || render::check(&data))
        .await
        .map_err(|e| {
            log::error!("tâche de contrôle de mise en page interrompue : {e}");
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
    pick_document(app, "Importer un CV existant", "CV (PDF, Word, texte)").await
}

/// Même lecture et mêmes contrôles pour le fichier d'une offre d'emploi. Le
/// texte d'un PDF se lit ensuite avec `cv_import_pdf_bytes`.
#[tauri::command]
pub async fn offer_import_pick(app: AppHandle) -> Result<ImportPick, AppError> {
    pick_document(app, "Importer une offre d'emploi", "Offre (PDF, Word, texte)").await
}

async fn pick_document(app: AppHandle, title: &'static str, filter: &'static str) -> Result<ImportPick, AppError> {
    let worker = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let Some(path) = worker
            .dialog()
            .file()
            .set_title(title)
            .add_filter(filter, &["pdf", "docx", "txt"])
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


/// Emplacement de la base en service (jamais transmis au frontend).
pub struct DbPath(pub PathBuf);

impl DbPath {
    fn dir(&self) -> Result<&Path, AppError> {
        self.0.parent().ok_or(AppError::Storage)
    }
}

/// Sauvegarde choisie par l'utilisateur, puis base vérifiée prête à être restaurée.
#[derive(Default)]
pub struct PendingBackup(Mutex<Pending>);

#[derive(Default)]
struct Pending {
    file: Option<Vec<u8>>,
    staged: Option<PathBuf>,
}

impl PendingBackup {
    fn lock(&self) -> Result<std::sync::MutexGuard<'_, Pending>, AppError> {
        self.0.lock().map_err(|_| AppError::Storage)
    }

    /// Oublie le fichier choisi et supprime la base préparée.
    fn clear(&self) -> Result<(), AppError> {
        let mut pending = self.lock()?;
        pending.file = None;
        if let Some(staged) = pending.staged.take() {
            backup::remove_staged(&staged);
        }
        Ok(())
    }
}

/// Tâche bloquante (chiffrement, boîte de dialogue, fichiers) hors du fil de l'interface.
async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, AppError> + Send + 'static) -> Result<T, AppError> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| {
        log::error!("tâche interrompue : {e}");
        AppError::Storage
    })?
}

/// Enregistre `bytes` à l'emplacement choisi dans la boîte de dialogue native.
/// Contrairement à un CV, ce fichier n'est pas « le dernier export » à ouvrir.
fn save_data_file(app: &AppHandle, title: &str, name: &str, filter: &str, extension: &str, bytes: &[u8]) -> Result<ExportResult, AppError> {
    let Some(path) = app
        .dialog()
        .file()
        .set_title(title)
        .set_file_name(format!("{name}.{extension}"))
        .add_filter(filter, &[extension])
        .blocking_save_file()
    else {
        return Ok(ExportResult { saved: false, file_name: None });
    };
    let path = path.into_path().map_err(|_| AppError::Storage)?;
    export::write(&path, bytes)?;
    Ok(ExportResult { saved: true, file_name: path.file_name().map(|n| n.to_string_lossy().into_owned()) })
}

/// Crée un fichier de sauvegarde, chiffré si une phrase de passe est donnée.
#[tauri::command]
pub async fn backup_create(app: AppHandle, passphrase: Option<zeroize::Zeroizing<String>>) -> Result<ExportResult, AppError> {
    let secret = backup::passphrase(passphrase.as_ref().map(|p| p.as_str()))?;
    blocking(move || {
        let db_path = app.state::<DbPath>();
        let (bytes, name) = app
            .state::<Db>()
            .with(|conn| Ok((backup::create(conn, db_path.dir()?, secret)?, backup::file_stem(conn, "Sauvegarde CV Strategist")?)))?;
        save_data_file(&app, "Enregistrer la sauvegarde", &name, "Sauvegarde CV Strategist", "cvsbackup", &bytes)
    })
    .await
}

#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case", rename_all_fields = "camelCase")]
pub enum BackupPick {
    Cancelled,
    Picked { file_name: String, encrypted: bool },
}

/// Choisit un fichier de sauvegarde ; son contenu reste côté Rust.
#[tauri::command]
pub async fn backup_pick(app: AppHandle) -> Result<BackupPick, AppError> {
    blocking(move || {
        let Some(path) = app
            .dialog()
            .file()
            .set_title("Choisir une sauvegarde")
            .add_filter("Sauvegarde CV Strategist", &["cvsbackup"])
            .blocking_pick_file()
        else {
            return Ok(BackupPick::Cancelled);
        };
        let invalid = |code| AppError::Validation { field: "backup", code };
        let path = path.into_path().map_err(|_| invalid("unreadable"))?;
        let bytes = read_small(&path, backup::BACKUP_MAX).map_err(invalid)?;
        let encrypted = backup::is_encrypted(&bytes);
        let state = app.state::<PendingBackup>();
        state.clear()?;
        state.lock()?.file = Some(bytes);
        Ok(BackupPick::Picked { file_name: path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(), encrypted })
    })
    .await
}

/// Déchiffre si besoin et vérifie entièrement la sauvegarde choisie. Rien n'est remplacé.
#[tauri::command]
pub async fn backup_check(app: AppHandle, passphrase: Option<zeroize::Zeroizing<String>>) -> Result<BackupInfo, AppError> {
    blocking(move || {
        let state = app.state::<PendingBackup>();
        let mut pending = state.lock()?;
        let file = pending.file.as_deref().ok_or(AppError::NotFound)?;
        let decrypted = if backup::is_encrypted(file) {
            let invalid = AppError::Validation { field: "backup", code: "passphrase" };
            let secret = passphrase.as_ref().filter(|p| !p.is_empty()).ok_or(invalid)?;
            Some(backup::decrypt(file, age::secrecy::SecretString::from(secret.to_string()))?)
        } else {
            None
        };
        let result = backup::stage(decrypted.as_deref().unwrap_or(file), app.state::<DbPath>().dir()?);
        // Le fichier choisi ne sert plus : base préparée, ou sauvegarde refusée.
        pending.file = None;
        let (staged, info) = result?;
        pending.staged = Some(staged);
        Ok(info)
    })
    .await
}

/// Remplace toutes les données par la sauvegarde vérifiée.
#[tauri::command]
pub async fn backup_restore(app: AppHandle) -> Result<(), AppError> {
    blocking(move || {
        let state = app.state::<PendingBackup>();
        let staged = state.lock()?.staged.take().ok_or(AppError::NotFound)?;
        let result = app.state::<Db>().with(|conn| backup::restore(conn, &app.state::<DbPath>().0, &staged));
        state.clear()?;
        result
    })
    .await
}

/// Abandonne la restauration : fichier oublié, base préparée supprimée.
#[tauri::command]
pub fn backup_cancel(pending: State<'_, PendingBackup>) -> Result<(), AppError> {
    pending.clear()
}

/// Exporte toutes les données en JSON lisible.
#[tauri::command]
pub async fn data_export_json(app: AppHandle) -> Result<ExportResult, AppError> {
    blocking(move || {
        let (bytes, name) = app
            .state::<Db>()
            .with(|conn| Ok((backup::export_json(conn)?, backup::file_stem(conn, "Données CV Strategist")?)))?;
        save_data_file(&app, "Exporter les données", &name, "Données (JSON)", "json", &bytes)
    })
    .await
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeleteAllResult {
    /// Aucune clé d'API (réglage retiré en L23, D-039) ne reste dans le coffre. `false` : le coffre n'a pas répondu.
    pub api_key_cleared: bool,
}

/// Efface toutes les données locales et la clé d'API. `confirmation` : mot
/// saisi par l'utilisateur, vérifié aussi ici.
#[tauri::command]
pub async fn data_delete_all(app: AppHandle, confirmation: String) -> Result<DeleteAllResult, AppError> {
    if confirmation.trim() != backup::DELETE_WORD {
        return Err(AppError::Validation { field: "confirmation", code: "mismatch" });
    }
    blocking(move || {
        app.state::<Db>().with(|conn| backup::wipe(conn, &app.state::<DbPath>().0))?;
        app.state::<PendingBackup>().clear()?;
        *app.state::<PendingPdf>().0.lock().map_err(|_| AppError::Storage)? = None;
        *app.state::<export::LastExport>().0.lock().map_err(|_| AppError::Storage)? = None;
        let api_key_cleared = app.state::<SecretsState>().get().and_then(|s| s.delete(SecretName::AiApiKey)).is_ok();
        Ok(DeleteAllResult { api_key_cleared })
    })
    .await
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
}
