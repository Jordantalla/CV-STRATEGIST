//! Import d'un CV existant (cahier des charges §4.2, proposition technique §7.1).
//!
//! Le type du fichier est déterminé par sa **signature binaire**, jamais par
//! son extension seule ; une extension qui contredit le contenu est refusée.
//! Les limites (taille, nombre d'entrées, taille décompressée) protègent contre
//! les fichiers piégés. Aucun nom de fichier ni contenu n'est journalisé.

mod docx;
mod text;

use std::io::Read;
use std::path::Path;

use serde::Serialize;

use crate::error::AppError;

/// Taille maximale d'un fichier importé (10 Mo).
pub const MAX_FILE_BYTES: u64 = 10 * 1024 * 1024;

const SIG_PDF: &[u8] = b"%PDF-";
const SIG_ZIP: &[u8] = b"PK\x03\x04";
/// Conteneur OLE : ancien .doc, ou .docx chiffré par mot de passe.
const SIG_OLE: &[u8] = &[0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];

pub(crate) fn refuse(code: &'static str) -> AppError {
    AppError::Validation { field: "import", code }
}

/// Paragraphe extrait d'un document Word ou d'un fichier texte.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Paragraph {
    pub text: String,
    /// Niveau de titre Word (1 = Titre 1…), si le paragraphe en est un.
    pub heading: Option<u8>,
    /// Élément d'une liste à puces ou numérotée.
    pub list_item: bool,
}

#[derive(Debug)]
pub enum Imported {
    /// Le texte d'un PDF est extrait par pdf.js côté interface.
    Pdf(Vec<u8>),
    Docx(Vec<Paragraph>),
    Txt { paragraphs: Vec<Paragraph>, encoding: &'static str },
}

fn extension(file_name: &str) -> String {
    Path::new(file_name)
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default()
}

/// Valide et interprète le contenu d'un fichier importé.
pub fn import_bytes(file_name: &str, bytes: Vec<u8>) -> Result<Imported, AppError> {
    if bytes.is_empty() {
        return Err(refuse("empty"));
    }
    if bytes.len() as u64 > MAX_FILE_BYTES {
        return Err(refuse("too_large"));
    }
    let ext = extension(file_name);
    let expect = |wanted: &str| if ext == wanted { Ok(()) } else { Err(refuse("extension_mismatch")) };

    if bytes.starts_with(SIG_PDF) {
        expect("pdf")?;
        return Ok(Imported::Pdf(bytes));
    }
    if bytes.starts_with(SIG_ZIP) {
        expect("docx")?;
        return docx::extract(&bytes).map(Imported::Docx);
    }
    if bytes.starts_with(SIG_OLE) {
        return Err(match ext.as_str() {
            "docx" => refuse("encrypted"),
            "doc" => refuse("legacy_doc"),
            _ => refuse("unsupported"),
        });
    }
    match ext.as_str() {
        "txt" => {
            let (content, encoding) = text::decode(&bytes)?;
            Ok(Imported::Txt { paragraphs: text::paragraphs(&content), encoding })
        }
        // Extension connue mais signature absente : fichier endommagé ou déguisé.
        "pdf" | "docx" => Err(refuse("malformed")),
        _ => Err(refuse("unsupported")),
    }
}

/// Lit un fichier choisi dans la boîte de dialogue, sans jamais lire plus que la limite.
pub fn read_limited(path: &Path) -> Result<Vec<u8>, AppError> {
    let io_error = |e: std::io::Error| {
        log::warn!("lecture du fichier importé impossible : {}", e.kind());
        refuse("unreadable")
    };
    let file = std::fs::File::open(path).map_err(io_error)?;
    if file.metadata().map_err(io_error)?.len() > MAX_FILE_BYTES {
        return Err(refuse("too_large"));
    }
    let mut bytes = Vec::new();
    // `take` protège contre un fichier qui grossirait entre le contrôle et la lecture.
    file.take(MAX_FILE_BYTES + 1).read_to_end(&mut bytes).map_err(io_error)?;
    if bytes.len() as u64 > MAX_FILE_BYTES {
        return Err(refuse("too_large"));
    }
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn code(r: Result<Imported, AppError>) -> &'static str {
        match r {
            Err(AppError::Validation { field: "import", code }) => code,
            other => panic!("refus attendu, obtenu {other:?}"),
        }
    }

    #[test]
    fn accepte_un_pdf_et_le_transmet_tel_quel() {
        let bytes = b"%PDF-1.7\n...".to_vec();
        assert!(matches!(import_bytes("cv.PDF", bytes), Ok(Imported::Pdf(b)) if b.starts_with(b"%PDF-")));
    }

    #[test]
    fn refuse_les_fichiers_vides_trop_gros_ou_non_pris_en_charge() {
        assert_eq!(code(import_bytes("cv.pdf", vec![])), "empty");
        let mut big = b"%PDF-".to_vec();
        big.resize(MAX_FILE_BYTES as usize + 1, b' ');
        assert_eq!(code(import_bytes("cv.pdf", big)), "too_large");
        assert_eq!(code(import_bytes("photo.png", b"\x89PNG\r\n".to_vec())), "unsupported");
        assert_eq!(code(import_bytes("cv", b"bonjour".to_vec())), "unsupported");
    }

    #[test]
    fn refuse_une_extension_trompeuse() {
        // Un exécutable renommé en .pdf n'a pas la signature PDF.
        assert_eq!(code(import_bytes("cv.pdf", b"MZ\x90\x00 programme".to_vec())), "malformed");
        assert_eq!(code(import_bytes("cv.docx", b"MZ\x90\x00".to_vec())), "malformed");
        // Un PDF renommé en .docx, une archive renommée en .pdf ou en .txt.
        assert_eq!(code(import_bytes("cv.docx", b"%PDF-1.7".to_vec())), "extension_mismatch");
        assert_eq!(code(import_bytes("cv.pdf", b"PK\x03\x04....".to_vec())), "extension_mismatch");
        assert_eq!(code(import_bytes("cv.txt", b"%PDF-1.7".to_vec())), "extension_mismatch");
        assert_eq!(code(import_bytes("cv.txt", b"PK\x03\x04".to_vec())), "extension_mismatch");
    }

    #[test]
    fn distingue_docx_chiffre_et_ancien_doc() {
        let mut ole = SIG_OLE.to_vec();
        ole.extend_from_slice(&[0; 64]);
        assert_eq!(code(import_bytes("cv.docx", ole.clone())), "encrypted");
        assert_eq!(code(import_bytes("cv.doc", ole.clone())), "legacy_doc");
        assert_eq!(code(import_bytes("cv.xls", ole)), "unsupported");
    }

    /// Vérifie un dossier de fichiers réels (créés hors du dépôt) :
    /// `CV_IMPORT_DIR=… cargo test fichiers_reels -- --ignored --nocapture`
    #[test]
    #[ignore = "nécessite CV_IMPORT_DIR"]
    fn fichiers_reels() {
        let dir = std::env::var("CV_IMPORT_DIR").expect("CV_IMPORT_DIR");
        let mut names: Vec<_> = std::fs::read_dir(dir).unwrap().map(|e| e.unwrap().path()).collect();
        names.sort();
        for path in names {
            let name = path.file_name().unwrap().to_string_lossy().into_owned();
            let started = std::time::Instant::now();
            let outcome = read_limited(&path).and_then(|b| import_bytes(&name, b));
            let summary = match outcome {
                Ok(Imported::Pdf(b)) => format!("PDF accepté ({} octets)", b.len()),
                Ok(Imported::Docx(p)) => format!("DOCX : {} paragraphes, 1er = {:?}", p.len(), p.first().map(|p| &p.text)),
                Ok(Imported::Txt { paragraphs, encoding }) => format!("TXT {encoding} : {:?}", paragraphs.iter().map(|p| &p.text).collect::<Vec<_>>()),
                Err(AppError::Validation { code, .. }) => format!("REFUSÉ : {code}"),
                Err(e) => format!("ERREUR : {e}"),
            };
            println!("{name:<20} {summary}  [{} ms]", started.elapsed().as_millis());
        }
    }

    #[test]
    fn lecture_bornee_sur_disque() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("gros.pdf");
        let f = std::fs::File::create(&path).unwrap();
        f.set_len(MAX_FILE_BYTES + 1).unwrap(); // fichier creux : rien n'est réellement écrit
        assert!(matches!(read_limited(&path), Err(AppError::Validation { code: "too_large", .. })));
        assert!(matches!(
            read_limited(&dir.path().join("absent.pdf")),
            Err(AppError::Validation { code: "unreadable", .. })
        ));
        std::fs::write(&path, b"%PDF-1.7").unwrap();
        assert_eq!(read_limited(&path).unwrap(), b"%PDF-1.7");
    }
}
