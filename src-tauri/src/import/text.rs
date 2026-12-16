//! Fichiers texte : UTF-8 (avec ou sans BOM), UTF-16 avec BOM, sinon Windows-1252.

use super::{refuse, Paragraph};
use crate::error::AppError;

/// Caractères Windows-1252 de 0x80 à 0x9F (les autres octets valent leur point de code Latin-1).
const CP1252_HIGH: [char; 32] = [
    '€', '\u{81}', '‚', 'ƒ', '„', '…', '†', '‡', 'ˆ', '‰', 'Š', '‹', 'Œ', '\u{8D}', 'Ž', '\u{8F}',
    '\u{90}', '‘', '’', '“', '”', '•', '–', '—', '˜', '™', 'š', '›', 'œ', '\u{9D}', 'ž', 'Ÿ',
];

fn utf16(bytes: &[u8], little_endian: bool) -> Result<String, AppError> {
    if !bytes.len().is_multiple_of(2) {
        return Err(refuse("malformed"));
    }
    let units = bytes.as_chunks::<2>().0.iter().map(|c| {
        if little_endian { u16::from_le_bytes([c[0], c[1]]) } else { u16::from_be_bytes([c[0], c[1]]) }
    });
    char::decode_utf16(units).collect::<Result<String, _>>().map_err(|_| refuse("malformed"))
}

/// Décode le texte et indique l'encodage reconnu.
pub fn decode(bytes: &[u8]) -> Result<(String, &'static str), AppError> {
    if let Some(rest) = bytes.strip_prefix(&[0xFF, 0xFE]) {
        return Ok((utf16(rest, true)?, "utf-16"));
    }
    if let Some(rest) = bytes.strip_prefix(&[0xFE, 0xFF]) {
        return Ok((utf16(rest, false)?, "utf-16"));
    }
    let bytes = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
    // Un octet nul n'apparaît pas dans un texte : c'est un fichier binaire renommé.
    if bytes.contains(&0) {
        return Err(refuse("unsupported"));
    }
    if let Ok(s) = std::str::from_utf8(bytes) {
        return Ok((s.to_owned(), "utf-8"));
    }
    let s = bytes
        .iter()
        .map(|&b| match b {
            0x80..=0x9F => CP1252_HIGH[(b - 0x80) as usize],
            _ => b as char,
        })
        .collect();
    Ok((s, "windows-1252"))
}

/// Une ligne non vide = un paragraphe.
pub fn paragraphs(content: &str) -> Vec<Paragraph> {
    content
        .lines()
        .map(str::trim_end)
        .filter(|l| !l.trim().is_empty())
        .map(|l| Paragraph { text: l.to_owned(), heading: None, list_item: false })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decode_les_encodages_courants() {
        assert_eq!(decode("Expérience".as_bytes()).unwrap(), ("Expérience".into(), "utf-8"));
        assert_eq!(decode(b"\xEF\xBB\xBFOK").unwrap(), ("OK".into(), "utf-8"));
        // « Expérience – Œuvre » enregistré par un ancien Bloc-notes (Windows-1252).
        assert_eq!(
            decode(b"Exp\xE9rience \x96 \x8Cuvre").unwrap(),
            ("Expérience – Œuvre".into(), "windows-1252")
        );
        let utf16le: Vec<u8> = [0xFF, 0xFE].into_iter().chain("Zoé".encode_utf16().flat_map(u16::to_le_bytes)).collect();
        assert_eq!(decode(&utf16le).unwrap(), ("Zoé".into(), "utf-16"));
    }

    #[test]
    fn refuse_un_binaire_deguise_en_texte() {
        assert!(matches!(decode(b"MZ\x90\x00\x03\x00"), Err(AppError::Validation { code: "unsupported", .. })));
        assert!(matches!(decode(&[0xFF, 0xFE, 0x41]), Err(AppError::Validation { code: "malformed", .. })));
    }

    #[test]
    fn decoupe_en_paragraphes_non_vides() {
        let p = paragraphs("Nom\r\n\r\n  \nExpérience  \n");
        assert_eq!(p.iter().map(|p| p.text.as_str()).collect::<Vec<_>>(), ["Nom", "Expérience"]);
    }
}
