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

#[cfg(test)]
mod tests {
    use super::*;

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
