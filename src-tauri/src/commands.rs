//! Commandes IPC exposées au frontend.
//!
//! Règle : toute commande valide ses entrées et ne renvoie jamais
//! de détail interne (chemin, trace) dans ses erreurs.

use serde::Serialize;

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
    AppInfo {
        name: "CV Strategist",
        version: env!("CARGO_PKG_VERSION"),
    }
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
}
