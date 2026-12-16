//! Extraction du texte d'un .docx : paragraphes, niveaux de titre, listes.
//!
//! Défenses : nombre d'entrées et taille décompressée déclarée limités,
//! lecture de `word/document.xml` bornée quelle que soit la taille annoncée,
//! entrées chiffrées refusées. L'analyseur XML ne charge aucune DTD et ne
//! résout aucune entité externe (pas d'attaque XXE ni « billion laughs »).

use std::io::{Cursor, Read};

use quick_xml::events::{BytesStart, Event};
use quick_xml::Reader;
use quick_xml::XmlVersion;
use zip::result::ZipError;
use zip::ZipArchive;

use super::{refuse, Paragraph};
use crate::error::AppError;

const MAX_ENTRIES: usize = 1_000;
/// Taille décompressée totale annoncée maximale (une « zip bomb » l'explose).
const MAX_TOTAL_UNCOMPRESSED: u64 = 100 * 1024 * 1024;
/// Taille maximale réellement lue pour le corps du document.
const MAX_DOCUMENT_XML: u64 = 20 * 1024 * 1024;

fn zip_error(e: ZipError) -> AppError {
    match e {
        ZipError::UnsupportedArchive(msg) if msg == ZipError::PASSWORD_REQUIRED => refuse("encrypted"),
        ZipError::InvalidPassword => refuse("encrypted"),
        ZipError::FileNotFound => refuse("malformed"),
        _ => refuse("malformed"),
    }
}

pub fn extract(bytes: &[u8]) -> Result<Vec<Paragraph>, AppError> {
    let mut archive = ZipArchive::new(Cursor::new(bytes)).map_err(zip_error)?;
    if archive.len() > MAX_ENTRIES {
        return Err(refuse("archive_too_large"));
    }
    let mut total: u64 = 0;
    for i in 0..archive.len() {
        let entry = archive.by_index_raw(i).map_err(zip_error)?;
        if entry.encrypted() {
            return Err(refuse("encrypted"));
        }
        total = total.saturating_add(entry.size());
    }
    if total > MAX_TOTAL_UNCOMPRESSED {
        return Err(refuse("archive_too_large"));
    }

    let mut xml = Vec::new();
    archive
        .by_name("word/document.xml")
        .map_err(zip_error)?
        // Borne réelle : protège même si la taille annoncée dans l'archive est fausse.
        .take(MAX_DOCUMENT_XML + 1)
        .read_to_end(&mut xml)
        .map_err(|_| refuse("malformed"))?;
    if xml.len() as u64 > MAX_DOCUMENT_XML {
        return Err(refuse("archive_too_large"));
    }
    let xml = String::from_utf8(xml).map_err(|_| refuse("malformed"))?;
    parse_document(&xml)
}

#[derive(Default)]
struct Builder {
    text: String,
    style: Option<String>,
    list_item: bool,
}

fn attr(e: &BytesStart, name: &str) -> Option<String> {
    e.try_get_attribute(name)
        .ok()
        .flatten()
        .and_then(|a| a.normalized_value(XmlVersion::Implicit1_0).ok())
        .map(|v| v.into_owned())
}

/// « Heading2 », « Titre2 », « heading 2 » → 2 ; « Title » / « Titre » → 1.
fn heading_level(style: &str) -> Option<u8> {
    let s: String = style.to_lowercase().chars().filter(|c| !c.is_whitespace()).collect();
    if s == "title" || s == "titre" {
        return Some(1);
    }
    let rest = s.strip_prefix("heading").or_else(|| s.strip_prefix("titre"))?;
    rest.parse::<u8>().ok().filter(|n| (1..=9).contains(n))
}

fn predefined_entity(name: &str) -> Option<char> {
    Some(match name {
        "lt" => '<',
        "gt" => '>',
        "amp" => '&',
        "apos" => '\'',
        "quot" => '"',
        _ => return None,
    })
}

pub fn parse_document(xml: &str) -> Result<Vec<Paragraph>, AppError> {
    let mut reader = Reader::from_str(xml);
    let mut stack: Vec<Builder> = Vec::new(); // paragraphes imbriqués (zones de texte)
    let mut out = Vec::new();
    let mut in_text = false;
    let mut in_ppr = false;

    loop {
        let event = reader.read_event().map_err(|_| refuse("malformed"))?;
        match event {
            Event::Start(e) => match e.local_name().as_ref() {
                "p" => stack.push(Builder::default()),
                "pPr" => in_ppr = true,
                "t" => in_text = true,
                "numPr" if in_ppr => {
                    if let Some(p) = stack.last_mut() {
                        p.list_item = true;
                    }
                }
                _ => {}
            },
            Event::Empty(e) => {
                let Some(p) = stack.last_mut() else { continue };
                match e.local_name().as_ref() {
                    "pStyle" if in_ppr => p.style = attr(&e, "w:val"),
                    "numPr" if in_ppr => p.list_item = true,
                    // Dans pPr, <w:tab> définit un taquet, pas une tabulation du texte.
                    "tab" if !in_ppr => p.text.push('\t'),
                    "br" | "cr" if !in_ppr => p.text.push('\n'),
                    _ => {}
                }
            }
            Event::End(e) => match e.local_name().as_ref() {
                "t" => in_text = false,
                "pPr" => in_ppr = false,
                "p" => {
                    if let Some(p) = stack.pop().filter(|p| !p.text.trim().is_empty()) {
                        out.push(Paragraph {
                            heading: p.style.as_deref().and_then(heading_level),
                            list_item: p.list_item,
                            text: p.text,
                        });
                    }
                }
                _ => {}
            },
            Event::Text(t) if in_text => {
                if let Some(p) = stack.last_mut() {
                    p.text.push_str(&t.xml10_content());
                }
            }
            Event::GeneralRef(r) if in_text => {
                let c = if r.is_char_ref() {
                    r.resolve_char_ref().ok().flatten()
                } else {
                    predefined_entity(&r.xml10_content())
                };
                if let (Some(p), Some(c)) = (stack.last_mut(), c) {
                    p.text.push(c);
                }
            }
            Event::Eof => break,
            _ => {}
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use zip::write::SimpleFileOptions;

    const DOC: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Zoé &amp; Co</w:t></w:r></w:p>
<w:p><w:pPr><w:tabs><w:tab w:val="right" w:pos="9000"/></w:tabs></w:pPr><w:r><w:t>Stage</w:t><w:tab/><w:t xml:space="preserve">2024 &#8211; 2025</w:t></w:r></w:p>
<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Analyse de risques</w:t></w:r></w:p>
<w:p><w:r><w:delText>texte supprimé</w:delText><w:instrText>HYPERLINK</w:instrText></w:r></w:p>
<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Cellule</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
</w:body></w:document>"#;

    fn docx(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut w = zip::ZipWriter::new(Cursor::new(Vec::new()));
        for (name, data) in entries {
            w.start_file(*name, SimpleFileOptions::default()).unwrap();
            w.write_all(data).unwrap();
        }
        w.finish().unwrap().into_inner()
    }

    #[test]
    fn extrait_paragraphes_titres_listes_tabulations_et_entites() {
        let p = extract(&docx(&[("[Content_Types].xml", b"<Types/>"), ("word/document.xml", DOC.as_bytes())])).unwrap();
        let texts: Vec<_> = p.iter().map(|p| p.text.as_str()).collect();
        assert_eq!(texts, ["Zoé & Co", "Stage\t2024 – 2025", "Analyse de risques", "Cellule"]);
        assert_eq!(p[0].heading, Some(1));
        assert!(p[2].list_item && !p[1].list_item);
    }

    #[test]
    fn niveaux_de_titre_francais_et_anglais() {
        assert_eq!(heading_level("Heading2"), Some(2));
        assert_eq!(heading_level("Titre3"), Some(3));
        assert_eq!(heading_level("heading 1"), Some(1));
        assert_eq!(heading_level("Title"), Some(1));
        assert_eq!(heading_level("Normal"), None);
        assert_eq!(heading_level("Heading0"), None);
    }

    #[test]
    fn refuse_une_zip_bomb() {
        // 120 Mo de zéros compressés en quelques centaines de ko.
        let mut w = zip::ZipWriter::new(Cursor::new(Vec::new()));
        w.start_file("word/document.xml", SimpleFileOptions::default()).unwrap();
        let chunk = vec![0u8; 1024 * 1024];
        for _ in 0..120 {
            w.write_all(&chunk).unwrap();
        }
        let bomb = w.finish().unwrap().into_inner();
        assert!(bomb.len() < 2 * 1024 * 1024);
        assert!(matches!(extract(&bomb), Err(AppError::Validation { code: "archive_too_large", .. })));
    }

    #[test]
    fn borne_la_lecture_du_document_meme_sous_la_limite_totale() {
        // 25 Mo : sous la limite totale de l'archive, au-dessus de celle du document.
        let mut w = zip::ZipWriter::new(Cursor::new(Vec::new()));
        w.start_file("word/document.xml", SimpleFileOptions::default()).unwrap();
        let chunk = vec![b' '; 1024 * 1024];
        for _ in 0..25 {
            w.write_all(&chunk).unwrap();
        }
        let big = w.finish().unwrap().into_inner();
        assert!(matches!(extract(&big), Err(AppError::Validation { code: "archive_too_large", .. })));
    }

    #[test]
    fn refuse_trop_d_entrees_archive_sans_document_ou_xml_invalide() {
        let names: Vec<String> = (0..=MAX_ENTRIES).map(|i| format!("f{i}")).collect();
        let many: Vec<(&str, &[u8])> = names.iter().map(|n| (n.as_str(), &b""[..])).collect();
        assert!(matches!(extract(&docx(&many)), Err(AppError::Validation { code: "archive_too_large", .. })));
        assert!(matches!(extract(&docx(&[("autre.xml", b"<a/>")])), Err(AppError::Validation { code: "malformed", .. })));
        // XML tronqué : le paragraphe jamais fermé est ignoré ; l'interface
        // signale alors « aucun texte trouvé ».
        assert_eq!(extract(&docx(&[("word/document.xml", b"<w:p><w:t>non ferm\xC3\xA9")])).unwrap(), vec![]);
        assert!(matches!(extract(b"PK\x03\x04 tronque"), Err(AppError::Validation { code: "malformed", .. })));
    }

    #[test]
    fn ignore_les_entites_declarees_dans_une_dtd() {
        let xml = r#"<!DOCTYPE w [<!ENTITY x SYSTEM "file:///C:/Windows/win.ini"><!ENTITY a "aaaaaaaaaa">]>
<w:document><w:body><w:p><w:r><w:t>&x;&a;ok</w:t></w:r></w:p></w:body></w:document>"#;
        let p = parse_document(xml).unwrap();
        assert_eq!(p[0].text, "ok");
    }

    #[test]
    fn relit_le_docx_produit_par_l_application() {
        let bytes = std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/../tests/fixtures/cv-sample.docx")).unwrap();
        let p = extract(&bytes).unwrap();
        assert_eq!(p[0].text, "Camille Exemple-Lefèvre");
        assert_eq!(p[0].heading, Some(1));
        assert_eq!(p.iter().filter(|p| p.heading == Some(2)).count(), 5);
        assert_eq!(p.iter().filter(|p| p.list_item).count(), 33);
        assert!(p.iter().any(|p| p.text.contains("Œnologie")));
    }
}
