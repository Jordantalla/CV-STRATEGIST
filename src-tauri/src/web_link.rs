//! Ouverture d'un lien d'offre dans le navigateur par défaut (L25, D-040).
//!
//! L'application ne se connecte pas elle-même à Internet : elle confie une
//! adresse http(s) déjà contrôlée au navigateur de l'utilisateur. Aucun
//! interpréteur de commandes n'intervient.

use crate::error::AppError;

/// Revérifie l'adresse juste avant l'ouverture : http(s), un nom d'hôte, aucun
/// identifiant. Renvoie la forme normalisée, sans espace ni guillemet.
pub fn checked(url: &str) -> Result<url::Url, AppError> {
    let invalid = || AppError::Validation { field: "offerUrl", code: "format" };
    let parsed = url::Url::parse(url).map_err(|_| invalid())?;
    let ok = matches!(parsed.scheme(), "http" | "https")
        && parsed.host_str().is_some_and(|h| !h.is_empty())
        && parsed.username().is_empty()
        && parsed.password().is_none();
    if ok { Ok(parsed) } else { Err(invalid()) }
}

/// Tests de l'application réelle : aucun navigateur n'est ouvert (mode développement seulement).
#[cfg(debug_assertions)]
fn suppressed() -> bool {
    std::env::var_os("CV_STRATEGIST_NO_BROWSER").is_some()
}

#[cfg(not(debug_assertions))]
fn suppressed() -> bool {
    false
}

#[cfg(windows)]
pub fn open(url: &str) -> Result<(), AppError> {
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let url = checked(url)?;
    if suppressed() {
        log::info!("lien d'offre non ouvert (tests)");
        return Ok(());
    }
    let wide = |s: &str| s.encode_utf16().chain(std::iter::once(0)).collect::<Vec<u16>>();
    let (verb, target) = (wide("open"), wide(url.as_str()));
    // SAFETY : chaînes UTF-16 terminées par zéro, vivantes pendant l'appel ;
    // pointeurs nuls admis pour la fenêtre, les paramètres et le dossier.
    let result = unsafe { ShellExecuteW(std::ptr::null_mut(), verb.as_ptr(), target.as_ptr(), std::ptr::null(), std::ptr::null(), SW_SHOWNORMAL) };
    // Une valeur supérieure à 32 signale la réussite (documentation de ShellExecuteW).
    if result as isize > 32 {
        log::info!("lien d'offre ouvert dans le navigateur");
        Ok(())
    } else {
        log::error!("ouverture du lien impossible (code {})", result as isize);
        Err(AppError::Validation { field: "offerUrl", code: "open_failed" })
    }
}

#[cfg(not(windows))]
pub fn open(url: &str) -> Result<(), AppError> {
    checked(url)?;
    Err(AppError::NotFound)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seules_les_adresses_web_sont_ouvertes() {
        assert_eq!(checked("https://exemple.fr/a,b?x=1").unwrap().as_str(), "https://exemple.fr/a,b?x=1");
        for bad in ["file:///C:/Windows/system32/calc.exe", "javascript:alert(1)", "ms-settings:", "https://moi:mdp@exemple.fr", "\\\\serveur\\partage", "C:\\x.exe"] {
            assert_eq!(checked(bad), Err(AppError::Validation { field: "offerUrl", code: "format" }), "{bad}");
        }
        assert!(!checked("https://exemple.fr/\"x\" y").unwrap().as_str().contains(['"', ' ']));
    }
}
