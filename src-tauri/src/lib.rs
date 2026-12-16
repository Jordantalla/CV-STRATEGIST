//! Point d'entrée du processus natif de CV Strategist.

mod commands;
mod db;
mod error;
mod import;
mod render;
mod secrets;

use std::sync::Mutex;

use tauri::Manager;

const DB_FILE: &str = "cv-strategist.db";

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
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let conn = db::open(&dir.join(DB_FILE)).map_err(|e| {
                log::error!("ouverture de la base impossible : {e}");
                e
            })?;
            app.manage(commands::Db(Mutex::new(conn)));
            app.manage(commands::PendingPdf::default());
            let secrets = secrets::Secrets::windows()
                .inspect_err(|_| log::error!("Gestionnaire d'identification Windows indisponible"))
                .ok();
            app.manage(commands::SecretsState(secrets));
            log::info!("base ouverte");
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::job_target_list,
            commands::job_target_create,
            commands::job_target_update,
            commands::job_target_delete,
            commands::cv_preview,
            commands::cv_export_pdf,
            commands::cv_pdf_bytes,
            commands::cv_save_docx,
            commands::cv_import_pick,
            commands::cv_import_pdf_bytes,
            commands::api_key_status,
            commands::api_key_save,
            commands::api_key_delete,
        ])
        .run(tauri::generate_context!())
        .expect("échec du démarrage de l'application");
}
