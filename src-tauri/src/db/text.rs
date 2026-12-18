//! Normalisation commune des textes saisis.

use crate::error::AppError;

/// Retire les espaces autour ; une chaîne vide devient absente. La longueur
/// est comptée en caractères (et non en octets), comme dans SQLite.
pub fn optional_text(value: Option<String>, field: &'static str, max: usize) -> Result<Option<String>, AppError> {
    let Some(text) = value else { return Ok(None) };
    let text = text.trim();
    if text.is_empty() {
        return Ok(None);
    }
    if text.chars().count() > max {
        return Err(AppError::Validation { field, code: "too_long" });
    }
    Ok(Some(text.to_owned()))
}

/// Texte obligatoire : présent après retrait des espaces, et pas trop long.
pub fn required_text(value: String, field: &'static str, max: usize) -> Result<String, AppError> {
    optional_text(Some(value), field, max)?.ok_or(AppError::Validation { field, code: "required" })
}

/// Date partielle ISO 8601 : « 2023 » ou « 2023-03 » (années 1900 à 2100).
pub fn partial_date(value: Option<String>, field: &'static str) -> Result<Option<String>, AppError> {
    let invalid = || AppError::Validation { field, code: "format" };
    // Toute valeur mal formée est un problème de format, quelle que soit sa longueur.
    let Some(text) = optional_text(value, field, 7).map_err(|_| invalid())? else { return Ok(None) };
    let (year, month) = match text.split_once('-') {
        Some((y, m)) => (y, Some(m)),
        None => (text.as_str(), None),
    };
    let year_ok = year.len() == 4 && year.bytes().all(|b| b.is_ascii_digit()) && (1900..=2100).contains(&year.parse::<u16>().unwrap_or(0));
    let month_ok = month.is_none_or(|m| m.len() == 2 && m.bytes().all(|b| b.is_ascii_digit()) && (1..=12).contains(&m.parse::<u8>().unwrap_or(0)));
    if year_ok && month_ok { Ok(Some(text)) } else { Err(invalid()) }
}

/// Vérifie que la fin ne précède pas le début. Si l'une des deux dates n'a
/// que l'année, seules les années sont comparées (« 2023-05 » à « 2023 » est valide).
pub fn check_range(start: Option<&str>, end: Option<&str>) -> Result<(), AppError> {
    let (Some(start), Some(end)) = (start, end) else { return Ok(()) };
    let ok = if start.len() == 4 || end.len() == 4 { start[..4] <= end[..4] } else { start <= end };
    if ok { Ok(()) } else { Err(AppError::Validation { field: "endDate", code: "before_start" }) }
}

/// Supprime la ligne `id` de `table` (nom constant du code, jamais une saisie).
pub fn delete_row(conn: &rusqlite::Connection, table: &'static str, id: &str) -> Result<(), AppError> {
    let id = super::job_target::parse_id(id)?.to_string();
    match conn.execute(&format!("DELETE FROM {table} WHERE id = ?1"), [id])? {
        0 => Err(AppError::NotFound),
        _ => Ok(()),
    }
}

/// Refuse un nom déjà présent dans `table` (hors la ligne `except`), sans tenir
/// compte de la casse, **accents compris** : `COLLATE NOCASE` de SQLite ne replie
/// que l'ASCII (« É » ≠ « é »). L'index NOCASE reste le garde-fou de la base.
/// `table` est un nom constant du code, jamais une saisie ; les tables visées
/// sont petites (quelques dizaines de lignes).
pub fn check_unique_name(conn: &rusqlite::Connection, table: &'static str, name: &str, except: Option<&str>) -> Result<(), AppError> {
    let key = name.to_lowercase();
    let mut stmt = conn.prepare(&format!("SELECT name FROM {table} WHERE id IS NOT ?1"))?;
    let mut rows = stmt.query([except])?;
    while let Some(row) = rows.next()? {
        if row.get::<_, String>(0)?.to_lowercase() == key {
            return Err(AppError::Validation { field: "name", code: "duplicate" });
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates_partielles() {
        assert_eq!(partial_date(Some(" 2023 ".into()), "d"), Ok(Some("2023".into())));
        assert_eq!(partial_date(Some("2023-03".into()), "d"), Ok(Some("2023-03".into())));
        assert_eq!(partial_date(Some("".into()), "d"), Ok(None));
        for bad in ["23", "2023-3", "2023-13", "2023-00", "1899", "2101", "mars 2023", "2023-03-01", "２０２３"] {
            assert!(partial_date(Some(bad.into()), "d").is_err(), "{bad}");
        }
    }

    #[test]
    fn nom_unique_insensible_a_la_casse_accents_compris() {
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        conn.execute_batch("CREATE TABLE t (id TEXT PRIMARY KEY, name TEXT NOT NULL); INSERT INTO t VALUES ('a', 'Compétence');").unwrap();
        let dup = Err(AppError::Validation { field: "name", code: "duplicate" });
        assert_eq!(check_unique_name(&conn, "t", "COMPÉTENCE", None), dup);
        assert_eq!(check_unique_name(&conn, "t", "compétence", None), dup);
        assert!(check_unique_name(&conn, "t", "Competence", None).is_ok());
        assert!(check_unique_name(&conn, "t", "COMPÉTENCE", Some("a")).is_ok());
    }

    #[test]
    fn periodes() {
        assert!(check_range(Some("2021"), Some("2023")).is_ok());
        assert!(check_range(Some("2023-05"), Some("2023")).is_ok());
        assert!(check_range(Some("2023-05"), Some("2023-05")).is_ok());
        assert!(check_range(None, Some("2020")).is_ok());
        assert_eq!(check_range(Some("2023-06"), Some("2023-05")), Err(AppError::Validation { field: "endDate", code: "before_start" }));
        assert!(check_range(Some("2024"), Some("2023-12")).is_err());
    }

    #[test]
    fn normalise_et_limite() {
        assert_eq!(optional_text(None, "f", 3), Ok(None));
        assert_eq!(optional_text(Some("   ".into()), "f", 3), Ok(None));
        assert_eq!(optional_text(Some(" abc ".into()), "f", 3), Ok(Some("abc".into())));
        assert_eq!(optional_text(Some("ééé".into()), "f", 3), Ok(Some("ééé".into())));
        assert_eq!(
            optional_text(Some("abcd".into()), "f", 3),
            Err(AppError::Validation { field: "f", code: "too_long" })
        );
    }
}
