//! Export des CV (L10, D-025) : nom de fichier proposé, écriture du fichier
//! choisi dans la boîte de dialogue native, puis actions sur ce seul fichier
//! (relecture, ouverture, affichage dans le dossier).
//!
//! Le frontend ne fournit jamais de chemin : il propose seulement un nom, que
//! Rust nettoie. Le dernier fichier exporté est retenu côté Rust ; les actions
//! « Ouvrir » et « Afficher dans le dossier » ne portent que sur lui.

use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use crate::error::AppError;

/// Longueur maximale (en caractères) du nom proposé, extension non comprise.
const STEM_MAX: usize = 100;
/// Taille maximale relue pour le contrôle après export.
pub const READ_BACK_MAX: u64 = 20 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    Pdf,
    Docx,
}

impl Format {
    pub fn extension(self) -> &'static str {
        match self {
            Format::Pdf => "pdf",
            Format::Docx => "docx",
        }
    }
}

/// Dernier fichier exporté pendant cette session (jamais conservé sur disque).
#[derive(Default)]
pub struct LastExport(pub Mutex<Option<(PathBuf, Format)>>);

impl LastExport {
    pub fn set(&self, path: PathBuf, format: Format) -> Result<(), AppError> {
        *self.0.lock().map_err(|_| AppError::Storage)? = Some((path, format));
        Ok(())
    }

    /// Chemin du dernier export, s'il existe encore.
    pub fn path(&self) -> Result<(PathBuf, Format), AppError> {
        let last = self.0.lock().map_err(|_| AppError::Storage)?.clone().ok_or(AppError::NotFound)?;
        if last.0.is_file() {
            Ok(last)
        } else {
            Err(AppError::NotFound)
        }
    }
}

/// Nom de fichier proposé, sûr pour Windows : caractères interdits et de
/// contrôle remplacés, points et espaces de fin retirés, noms réservés
/// (CON, NUL, COM1…) évités, longueur bornée. « CV » si rien ne reste.
pub fn file_name(stem: &str, format: Format) -> String {
    let cleaned: String = stem
        .chars()
        .map(|c| if c.is_control() || matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') { ' ' } else { c })
        .collect();
    let mut name = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    if name.chars().count() > STEM_MAX {
        name = name.chars().take(STEM_MAX).collect();
    }
    let name = name.trim_end_matches(['.', ' ']).trim_start();
    let base = name.split('.').next().unwrap_or("").to_ascii_uppercase();
    let reserved = matches!(base.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || ((base.starts_with("COM") || base.starts_with("LPT")) && base.len() == 4 && base.as_bytes()[3].is_ascii_digit());
    let name = if name.is_empty() {
        "CV".to_string()
    } else if reserved {
        format!("CV {name}")
    } else {
        name.to_string()
    };
    format!("{name}.{}", format.extension())
}

/// Décode un nom transmis dans un en-tête (encodé par `encodeURIComponent`).
/// Toute séquence invalide donne `None` : le nom par défaut s'applique.
pub fn decode_header(value: &str) -> Option<String> {
    let bytes = value.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let hex = std::str::from_utf8(bytes.get(i + 1..i + 3)?).ok()?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

/// Écrit le fichier. Un refus d'accès (fichier ouvert dans Word ou un lecteur
/// PDF, dossier protégé) a son propre message.
pub fn write(path: &Path, bytes: &[u8]) -> Result<(), AppError> {
    std::fs::write(path, bytes).map_err(|e| {
        log::error!("écriture de l'export impossible : {}", e.kind());
        match e.kind() {
            std::io::ErrorKind::PermissionDenied => AppError::Validation { field: "export", code: "locked" },
            _ => AppError::Storage,
        }
    })
}

/// Relit le fichier écrit (taille bornée), pour le contrôle après export.
pub fn read_back(path: &Path) -> Result<Vec<u8>, AppError> {
    let file = std::fs::File::open(path).map_err(|e| {
        log::error!("relecture de l'export impossible : {}", e.kind());
        AppError::NotFound
    })?;
    let mut bytes = Vec::new();
    file.take(READ_BACK_MAX + 1).read_to_end(&mut bytes).map_err(|_| AppError::Storage)?;
    if bytes.len() as u64 > READ_BACK_MAX {
        return Err(AppError::Validation { field: "export", code: "too_large" });
    }
    Ok(bytes)
}

/// Ouvre le fichier avec l'application associée, ou l'affiche sélectionné dans
/// l'Explorateur. Aucun interpréteur de commandes : l'Explorateur reçoit le
/// chemin en argument (un chemin Windows ne peut pas contenir de guillemet).
#[cfg(windows)]
pub fn show(path: &Path, reveal: bool) -> Result<(), AppError> {
    use std::os::windows::process::CommandExt;
    let mut cmd = std::process::Command::new("explorer.exe");
    if reveal {
        cmd.raw_arg(format!("/select,\"{}\"", path.display()));
    } else {
        cmd.arg(path);
    }
    cmd.spawn().map(|_| ()).map_err(|e| {
        log::error!("ouverture de l'Explorateur impossible : {}", e.kind());
        AppError::Storage
    })
}

#[cfg(not(windows))]
pub fn show(_path: &Path, _reveal: bool) -> Result<(), AppError> {
    Err(AppError::NotFound)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nom_de_fichier_sur_pour_windows() {
        assert_eq!(file_name("Camille Exemple - CV Analyste GRC — Stage", Format::Pdf), "Camille Exemple - CV Analyste GRC — Stage.pdf");
        assert_eq!(file_name("CV : R&D / Sécurité?*", Format::Docx), "CV R&D Sécurité.docx");
        assert_eq!(file_name("..\\..\\Windows\\system32\\x", Format::Pdf), ".. .. Windows system32 x.pdf");
        assert_eq!(file_name("  fin avec points... ", Format::Pdf), "fin avec points.pdf");
        assert_eq!(file_name("ligne\nnouvelle\ttab", Format::Pdf), "ligne nouvelle tab.pdf");
        assert_eq!(file_name("", Format::Pdf), "CV.pdf");
        assert_eq!(file_name("<>|", Format::Pdf), "CV.pdf");
        assert_eq!(file_name("nul", Format::Pdf), "CV nul.pdf");
        assert_eq!(file_name("COM1.cv", Format::Pdf), "CV COM1.cv.pdf");
        assert_eq!(file_name("Commercial", Format::Pdf), "Commercial.pdf");
        let long = "é".repeat(300);
        assert_eq!(file_name(&long, Format::Pdf).chars().count(), STEM_MAX + 4);
    }

    #[test]
    fn decode_l_en_tete_et_refuse_l_invalide() {
        assert_eq!(decode_header("Camille%20Exemple%20-%20CV%20%C3%A9t%C3%A9").as_deref(), Some("Camille Exemple - CV été"));
        assert_eq!(decode_header("CV").as_deref(), Some("CV"));
        assert_eq!(decode_header("%E9"), None); // pas de l'UTF-8
        assert_eq!(decode_header("%4"), None);
        assert_eq!(decode_header("%zz"), None);
    }

    #[test]
    fn ecrit_relit_et_retient_le_dernier_export() {
        let dir = std::env::temp_dir().join(format!("cvs-export-{}", uuid::Uuid::now_v7()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("CV.pdf");
        let last = LastExport::default();
        assert_eq!(last.path(), Err(AppError::NotFound));
        write(&path, b"%PDF-1.7 fictif").unwrap();
        last.set(path.clone(), Format::Pdf).unwrap();
        assert_eq!(last.path().unwrap(), (path.clone(), Format::Pdf));
        assert_eq!(read_back(&path).unwrap(), b"%PDF-1.7 fictif");
        // Fichier déplacé ou supprimé depuis : plus d'action possible.
        std::fs::remove_file(&path).unwrap();
        assert_eq!(last.path(), Err(AppError::NotFound));
        assert_eq!(read_back(&path), Err(AppError::NotFound));
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
