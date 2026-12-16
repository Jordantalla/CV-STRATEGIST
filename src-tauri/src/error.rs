//! Erreurs renvoyées au frontend.
//!
//! Elles ne contiennent jamais de détail interne (SQL, chemins, traces) :
//! seulement une catégorie et, pour la validation, le champ et un code
//! que l'interface traduit en message compréhensible.

use serde::Serialize;

#[derive(Debug, thiserror::Error, Serialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum AppError {
    #[error("donnée invalide : {field} ({code})")]
    Validation { field: &'static str, code: &'static str },

    #[error("élément introuvable")]
    NotFound,

    #[error("erreur de stockage")]
    Storage,

    #[error("erreur de mise en page")]
    Render,

    /// Le Gestionnaire d'identification Windows est inaccessible.
    #[error("coffre de secrets inaccessible")]
    SecretStore,
}

impl From<rusqlite::Error> for AppError {
    fn from(error: rusqlite::Error) -> Self {
        // Le détail reste dans les journaux techniques, jamais dans la réponse.
        log::error!("erreur SQLite : {error}");
        AppError::Storage
    }
}
