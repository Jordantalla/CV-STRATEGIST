//! Point d'entrée du processus natif de CV Strategist.
//!
//! Les modules `db`, `render`, `import`, `backup`, `secrets` et `ai`
//! seront ajoutés lot par lot (voir `TASKS.md`).

mod commands;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![commands::app_info])
        .run(tauri::generate_context!())
        .expect("échec du démarrage de l'application");
}
