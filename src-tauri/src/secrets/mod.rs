//! Coffre de secrets : Gestionnaire d'identification Windows.
//!
//! Le réglage « clé d'API » a été retiré (D-039) : il n'y a plus d'IA. Seul
//! reste l'effacement d'une clé laissée par une version précédente, au
//! démarrage et lors de la suppression de toutes les données. Un secret n'est
//! jamais lu, renvoyé à l'interface ni écrit dans les journaux.

use std::collections::HashMap;
use std::sync::Arc;

use keyring_core::{CredentialStore, Entry, Error as KeyringError};

use crate::error::AppError;

/// Préfixe des identifiants de l'application dans le Gestionnaire d'identification.
pub const DEFAULT_NAMESPACE: &str = "CV Strategist";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SecretName {
    /// Clé d'API des versions 0.1 à 0.2 : n'est plus utilisée.
    AiApiKey,
}

impl SecretName {
    fn id(self) -> &'static str {
        match self {
            SecretName::AiApiKey => "ai-api-key",
        }
    }
}

pub struct Secrets {
    store: Arc<CredentialStore>,
    /// Préfixe du nom des identifiants (« CV Strategist/ai-api-key »).
    namespace: String,
}

fn store_error(context: &str, error: KeyringError) -> AppError {
    // Le type d'erreur seulement : jamais le contenu d'un secret.
    let kind = match &error {
        KeyringError::NoStorageAccess(_) => "accès refusé",
        KeyringError::PlatformFailure(_) => "échec de la plateforme",
        KeyringError::BadEncoding(_) | KeyringError::BadDataFormat(..) => "contenu illisible",
        _ => "autre",
    };
    log::error!("coffre de secrets ({context}) : {kind}");
    AppError::SecretStore
}

impl Secrets {
    pub fn new(store: Arc<CredentialStore>, namespace: impl Into<String>) -> Self {
        Self { store, namespace: namespace.into() }
    }

    /// Coffre de l'application : Gestionnaire d'identification Windows.
    #[cfg(windows)]
    pub fn windows(namespace: &str) -> Result<Self, AppError> {
        let store = windows_native_keyring_store::Store::new().map_err(|e| store_error("ouverture", e))?;
        Ok(Self::new(store, namespace))
    }

    fn entry(&self, name: SecretName) -> Result<Entry, AppError> {
        let target = format!("{}/{}", self.namespace, name.id());
        let modifiers = HashMap::from([("target", target.as_str()), ("persistence", "Local")]);
        Entry::new_in_store_with_modifiers(&self.store, &self.namespace, name.id(), &modifiers)
            .map_err(|e| store_error("entrée", e))
    }

    /// Supprime le secret ; `false` s'il n'existait pas.
    pub fn delete(&self, name: SecretName) -> Result<bool, AppError> {
        match self.entry(name)?.delete_credential() {
            Ok(()) => {
                log::info!("secret « {} » supprimé", name.id());
                Ok(true)
            }
            Err(KeyringError::NoEntry) => Ok(false),
            Err(e) => Err(store_error("suppression", e)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Dans le vrai Gestionnaire d'identification Windows, sous un espace de
    /// noms réservé aux tests : une clé laissée par une ancienne version s'efface.
    #[cfg(windows)]
    #[test]
    fn efface_une_ancienne_cle_dans_le_gestionnaire_windows() {
        let store = windows_native_keyring_store::Store::new().unwrap();
        let secrets = Secrets::new(store, format!("CV Strategist tests {}", std::process::id()));
        let name = SecretName::AiApiKey;
        secrets.entry(name).unwrap().set_password("sk-fictive-cle-de-test-0123456789wxyz").unwrap();
        assert!(secrets.delete(name).unwrap());
        assert!(!secrets.delete(name).unwrap(), "déjà effacée");
        assert!(matches!(secrets.entry(name).unwrap().get_password(), Err(KeyringError::NoEntry)));
    }
}
