//! Secrets (clé d'API) dans le Gestionnaire d'identification Windows.
//!
//! Règles (proposition technique §8) :
//! - un secret n'est jamais renvoyé à l'interface ; seuls sa présence et ses
//!   4 derniers caractères (pour reconnaître la clé) sont exposés ;
//! - il n'apparaît jamais dans les journaux ni dans les erreurs ;
//! - persistance « locale » : la clé reste sur ce PC et ne suit pas un
//!   profil itinérant ;
//! - les copies en mémoire sont effacées après usage (`Zeroizing`).

use std::collections::HashMap;
use std::sync::Arc;

use keyring_core::{CredentialStore, Entry, Error as KeyringError};
use serde::Serialize;
use zeroize::Zeroizing;

use crate::error::AppError;

/// Préfixe des identifiants de l'application dans le Gestionnaire d'identification.
pub const DEFAULT_NAMESPACE: &str = "CV Strategist";

/// Longueur maximale acceptée (les clés d'API usuelles font moins de 200 caractères).
pub const MAX_SECRET_CHARS: usize = 512;
/// En dessous de cette longueur, aucun caractère n'est montré.
const HINT_MIN_CHARS: usize = 16;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SecretName {
    AiApiKey,
}

impl SecretName {
    fn id(self) -> &'static str {
        match self {
            SecretName::AiApiKey => "ai-api-key",
        }
    }
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SecretStatus {
    pub present: bool,
    /// « …abcd » pour une clé assez longue, sinon rien.
    pub hint: Option<String>,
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

fn invalid(code: &'static str) -> AppError {
    AppError::Validation { field: "api_key", code }
}

/// Contrôle d'une clé saisie : ni vide, ni trop longue, sans espace ni caractère de contrôle.
pub fn validate(value: &str) -> Result<&str, AppError> {
    let v = value.trim();
    if v.is_empty() {
        return Err(invalid("required"));
    }
    if v.chars().count() > MAX_SECRET_CHARS {
        return Err(invalid("too_long"));
    }
    if v.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err(invalid("format"));
    }
    Ok(v)
}

fn hint(value: &str) -> Option<String> {
    let n = value.chars().count();
    (n >= HINT_MIN_CHARS).then(|| format!("…{}", value.chars().skip(n - 4).collect::<String>()))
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

    pub fn save(&self, name: SecretName, value: &str) -> Result<SecretStatus, AppError> {
        let value = validate(value)?;
        self.entry(name)?.set_password(value).map_err(|e| store_error("écriture", e))?;
        log::info!("secret « {} » enregistré", name.id());
        Ok(SecretStatus { present: true, hint: hint(value) })
    }

    /// Réservé au code Rust (appel d'un service d'IA) : jamais exposé par une commande.
    pub fn read(&self, name: SecretName) -> Result<Option<Zeroizing<String>>, AppError> {
        match self.entry(name)?.get_password() {
            Ok(v) => Ok(Some(Zeroizing::new(v))),
            Err(KeyringError::NoEntry) => Ok(None),
            Err(e) => Err(store_error("lecture", e)),
        }
    }

    pub fn status(&self, name: SecretName) -> Result<SecretStatus, AppError> {
        Ok(match self.read(name)? {
            Some(v) => SecretStatus { present: true, hint: hint(&v) },
            None => SecretStatus { present: false, hint: None },
        })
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

    #[test]
    fn valide_la_saisie() {
        assert_eq!(validate("  sk-test-0123456789  ").unwrap(), "sk-test-0123456789");
        assert!(matches!(validate("   "), Err(AppError::Validation { code: "required", .. })));
        assert!(matches!(validate("sk test"), Err(AppError::Validation { code: "format", .. })));
        assert!(matches!(validate("sk-\u{7}"), Err(AppError::Validation { code: "format", .. })));
        let long = "a".repeat(MAX_SECRET_CHARS + 1);
        assert!(matches!(validate(&long), Err(AppError::Validation { code: "too_long", .. })));
    }

    #[test]
    fn indice_limite_aux_quatre_derniers_caracteres() {
        assert_eq!(hint("sk-fictive-0123456789abcd").as_deref(), Some("…abcd"));
        assert_eq!(hint("court-1234"), None);
    }

    /// Cycle complet dans le vrai Gestionnaire d'identification Windows,
    /// sous un espace de noms réservé aux tests, nettoyé à la fin.
    #[cfg(windows)]
    #[test]
    fn ecrit_relit_et_supprime_dans_le_gestionnaire_windows() {
        let store = windows_native_keyring_store::Store::new().unwrap();
        let secrets = Secrets::new(store, format!("CV Strategist tests {}", std::process::id()));
        let name = SecretName::AiApiKey;
        let fictive = "sk-fictive-cle-de-test-0123456789wxyz";

        assert_eq!(secrets.status(name).unwrap(), SecretStatus { present: false, hint: None });
        assert_eq!(secrets.save(name, fictive).unwrap().hint.as_deref(), Some("…wxyz"));
        assert_eq!(secrets.read(name).unwrap().as_deref().map(String::as_str), Some(fictive));
        // Remplacement : la nouvelle valeur écrase l'ancienne.
        secrets.save(name, "sk-fictive-autre-cle-0123456789abcd").unwrap();
        assert_eq!(secrets.status(name).unwrap().hint.as_deref(), Some("…abcd"));
        assert!(secrets.delete(name).unwrap());
        assert!(!secrets.delete(name).unwrap());
        assert!(secrets.read(name).unwrap().is_none());
    }
}
