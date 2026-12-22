//! Point d'entrée du processus natif de CV Strategist.

mod backup;
mod commands;
mod db;
mod error;
mod export;
mod import;
mod render;
mod secrets;
mod web_link;

use std::sync::Mutex;

use tauri::Manager;

const DB_FILE: &str = "cv-strategist.db";

/// Remplacements réservés aux tests de bout en bout (`npm run e2e:app`).
/// Compilés uniquement en mode développement : la version livrée les ignore,
/// et ne peut donc pas être redirigée vers un autre dossier ou coffre.
#[cfg(debug_assertions)]
fn test_override(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|v| !v.trim().is_empty())
}

#[cfg(not(debug_assertions))]
fn test_override(_name: &str) -> Option<String> {
    None
}

/// Base illisible au démarrage : on l'explique dans une boîte de dialogue
/// native plutôt que de se fermer sans un mot. Rien n'est modifié ni supprimé.
fn explain_open_failure(error: &db::MigrationError, dir: &std::path::Path) {
    let text = match error {
        db::MigrationError::DatabaseTooNew { .. } => {
            "Vos données ont été enregistrées par une version plus récente de CV Strategist. \
             Elles n'ont pas été modifiées.\n\nInstallez la dernière version de l'application pour les ouvrir."
                .to_owned()
        }
        db::MigrationError::BrokenReferences { .. } => {
            "La mise à niveau de vos données a été annulée : elle aurait brisé des liens entre vos CV. \
             Vos données n'ont pas été modifiées.\n\nGardez la version précédente de l'application et signalez le problème."
                .to_owned()
        }
        db::MigrationError::Sqlite(_) => format!(
            "Vos données n'ont pas pu être ouvertes : le fichier est endommagé, protégé ou utilisé par un autre programme. \
             Il n'a pas été supprimé.\n\n\
             1. Fermez les autres fenêtres de CV Strategist, puis réessayez.\n\
             2. Si le problème persiste et que vous avez une sauvegarde : déplacez le fichier {DB_FILE} hors du dossier ci-dessous, \
             relancez l'application, puis restaurez la sauvegarde dans Paramètres.\n\n{}",
            dir.display()
        ),
    };
    rfd::MessageDialog::new()
        .set_level(rfd::MessageLevel::Error)
        .set_title("CV Strategist ne peut pas démarrer")
        .set_description(text)
        .show();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                // Journaux techniques uniquement : aucune donnée personnelle (SECURITY).
                .max_file_size(1_000_000)
                .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepSome(5))
                .build(),
        )
        .setup(|app| {
            let dir = match test_override("CV_STRATEGIST_DATA_DIR") {
                Some(d) => {
                    log::warn!("dossier de données de test utilisé");
                    std::path::PathBuf::from(d)
                }
                None => app.path().app_data_dir()?,
            };
            std::fs::create_dir_all(&dir)?;
            // Un remplacement de base interrompu (coupure) est terminé avant l'ouverture.
            backup::recover(&dir, DB_FILE);
            backup::before_migration(&dir, DB_FILE);
            let conn = match db::open(&dir.join(DB_FILE)) {
                Ok(conn) => conn,
                Err(e) => {
                    log::error!("ouverture de la base impossible : {e}");
                    log::logger().flush();
                    explain_open_failure(&e, &dir);
                    std::process::exit(1);
                }
            };
            app.manage(commands::Db(Mutex::new(conn)));
            app.manage(commands::DbPath(dir.join(DB_FILE)));
            app.manage(commands::PendingBackup::default());
            app.manage(commands::PendingPdf::default());
            app.manage(export::LastExport::default());
            let namespace = test_override("CV_STRATEGIST_SECRET_NAMESPACE")
                .unwrap_or_else(|| secrets::DEFAULT_NAMESPACE.to_owned());
            let secrets = secrets::Secrets::windows(&namespace)
                .inspect_err(|_| log::error!("Gestionnaire d'identification Windows indisponible"))
                .ok();
            // Le réglage « clé d'API » a été retiré (D-039) : une clé laissée par une version précédente est effacée.
            if let Some(s) = &secrets {
                match s.delete(secrets::SecretName::AiApiKey) {
                    Ok(true) => log::info!("ancienne clé d'API effacée"),
                    Ok(false) => {}
                    Err(_) => log::error!("ancienne clé d'API : effacement impossible"),
                }
            }
            app.manage(commands::SecretsState(secrets));
            log::info!("base ouverte");
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::app_close,
            commands::backup_create,
            commands::backup_pick,
            commands::backup_check,
            commands::backup_restore,
            commands::backup_cancel,
            commands::data_export_json,
            commands::data_delete_all,
            commands::job_target_list,
            commands::job_target_create,
            commands::job_target_update,
            commands::job_target_delete,
            commands::application_list,
            commands::application_create,
            commands::application_update,
            commands::application_delete,
            commands::application_open_url,
            commands::job_offer_list,
            commands::job_offer_create,
            commands::job_offer_update,
            commands::job_offer_delete,
            commands::offer_import_pick,
            commands::job_offer_review_get,
            commands::job_offer_review_save,
            commands::job_requirement_terms,
            commands::score_weights_get,
            commands::score_weights_save,
            commands::profile_get,
            commands::profile_save,
            commands::education_list,
            commands::education_create,
            commands::education_update,
            commands::education_delete,
            commands::experience_list,
            commands::experience_create,
            commands::experience_update,
            commands::experience_delete,
            commands::skill_list,
            commands::skill_create,
            commands::skill_update,
            commands::skill_delete,
            commands::certification_list,
            commands::certification_create,
            commands::certification_update,
            commands::certification_delete,
            commands::project_list,
            commands::project_create,
            commands::project_update,
            commands::project_delete,
            commands::language_list,
            commands::language_create,
            commands::language_update,
            commands::language_delete,
            commands::demo_load,
            commands::demo_status,
            commands::demo_remove,
            commands::missing_note_list,
            commands::missing_note_delete,
            commands::cv_list,
            commands::cv_get,
            commands::cv_create,
            commands::cv_save,
            commands::cv_delete,
            commands::cv_duplicate,
            commands::cv_create_for_offer,
            commands::cv_version_list,
            commands::cv_version_create,
            commands::cv_version_get,
            commands::cv_version_delete,
            commands::cv_preview,
            commands::cv_layout_check,
            commands::cv_export_pdf,
            commands::export_last_pdf_bytes,
            commands::export_open_last,
            commands::export_reveal_last,
            commands::cv_pdf_bytes,
            commands::cv_save_docx,
            commands::cv_import_pick,
            commands::cv_import_pdf_bytes,
            commands::profile_import_save,
        ])
        .run(tauri::generate_context!())
        .expect("échec du démarrage de l'application");
}
