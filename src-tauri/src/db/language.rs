//! Langues, avec le référentiel CECRL (cahier des charges §4.1 H).

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::job_target::parse_id;
use super::text::{delete_row, optional_text, required_text};
use crate::error::AppError;

pub const NAME_MAX: usize = 60;
pub const CERTIFICATION_MAX: usize = 150;

sql_enum!(Cefr {
    C2 => "C2",
    C1 => "C1",
    B2 => "B2",
    B1 => "B1",
    A2 => "A2",
    A1 => "A1",
});

sql_enum!(OverallLevel {
    Native => "native",
    C2 => "C2",
    C1 => "C1",
    B2 => "B2",
    B1 => "B1",
    A2 => "A2",
    A1 => "A1",
});

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Language {
    pub id: String,
    pub name: String,
    pub overall_level: Option<OverallLevel>,
    pub listening: Option<Cefr>,
    pub speaking: Option<Cefr>,
    pub reading: Option<Cefr>,
    pub writing: Option<Cefr>,
    pub certification: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Default)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LanguageInput {
    pub name: String,
    #[serde(default)]
    pub overall_level: Option<OverallLevel>,
    #[serde(default)]
    pub listening: Option<Cefr>,
    #[serde(default)]
    pub speaking: Option<Cefr>,
    #[serde(default)]
    pub reading: Option<Cefr>,
    #[serde(default)]
    pub writing: Option<Cefr>,
    #[serde(default)]
    pub certification: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidLanguage(LanguageInput);

impl LanguageInput {
    pub fn validate(self) -> Result<ValidLanguage, AppError> {
        Ok(ValidLanguage(LanguageInput {
            name: required_text(self.name, "name", NAME_MAX)?,
            certification: optional_text(self.certification, "certification", CERTIFICATION_MAX)?,
            ..self
        }))
    }
}

const COLUMNS: &str = "id, name, overall_level, listening, speaking, reading, writing, certification, created_at, updated_at";

fn cefr(row: &Row<'_>, idx: usize) -> rusqlite::Result<Option<Cefr>> {
    let text: Option<String> = row.get(idx)?;
    text.map(|t| Cefr::parse(&t).ok_or_else(|| rusqlite::Error::InvalidColumnType(idx, "cefr".into(), rusqlite::types::Type::Text)))
        .transpose()
}

fn from_row(row: &Row<'_>) -> rusqlite::Result<Language> {
    let overall: Option<String> = row.get(2)?;
    Ok(Language {
        id: row.get(0)?,
        name: row.get(1)?,
        overall_level: overall
            .map(|t| OverallLevel::parse(&t).ok_or_else(|| rusqlite::Error::InvalidColumnType(2, "overall_level".into(), rusqlite::types::Type::Text)))
            .transpose()?,
        listening: cefr(row, 3)?,
        speaking: cefr(row, 4)?,
        reading: cefr(row, 5)?,
        writing: cefr(row, 6)?,
        certification: row.get(7)?,
        created_at: row.get(8)?,
        updated_at: row.get(9)?,
    })
}

/// Langue maternelle d'abord, puis du niveau le plus élevé au plus faible.
pub fn list(conn: &Connection) -> Result<Vec<Language>, AppError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLUMNS} FROM language
          ORDER BY CASE overall_level WHEN 'native' THEN 0 WHEN 'C2' THEN 1 WHEN 'C1' THEN 2 WHEN 'B2' THEN 3
                                      WHEN 'B1' THEN 4 WHEN 'A2' THEN 5 WHEN 'A1' THEN 6 ELSE 7 END,
                   name"
    ))?;
    Ok(stmt.query_map([], from_row)?.collect::<rusqlite::Result<_>>()?)
}

fn get(conn: &Connection, id: &str) -> Result<Language, AppError> {
    conn.query_row(&format!("SELECT {COLUMNS} FROM language WHERE id = ?1"), [id], from_row)
        .optional()?
        .ok_or(AppError::NotFound)
}

/// Une langue n'est saisie qu'une fois (sans tenir compte de la casse).
fn check_unique(conn: &Connection, name: &str, except: Option<&str>) -> Result<(), AppError> {
    super::text::check_unique_name(conn, "language", name, except)
}

fn write(conn: &Connection, sql: &str, id: &str, l: &LanguageInput) -> rusqlite::Result<usize> {
    conn.execute(
        sql,
        params![
            id,
            l.name,
            l.overall_level.map(OverallLevel::as_str),
            l.listening.map(Cefr::as_str),
            l.speaking.map(Cefr::as_str),
            l.reading.map(Cefr::as_str),
            l.writing.map(Cefr::as_str),
            l.certification,
        ],
    )
}

pub fn create(conn: &mut Connection, input: ValidLanguage) -> Result<Language, AppError> {
    let tx = conn.transaction()?;
    let created = insert(&tx, input)?;
    tx.commit()?;
    Ok(created)
}

/// Insère dans une transaction ouverte par l'appelant (chargement d'un profil complet).
pub(crate) fn insert(tx: &Connection, input: ValidLanguage) -> Result<Language, AppError> {
    let id = Uuid::now_v7().to_string();
    check_unique(tx, &input.0.name, None)?;
    write(
        tx,
        "INSERT INTO language (id, name, overall_level, listening, speaking, reading, writing, certification)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        &id,
        &input.0,
    )?;
    get(tx, &id)
}

pub fn update(conn: &mut Connection, id: &str, input: ValidLanguage) -> Result<Language, AppError> {
    let id = parse_id(id)?.to_string();
    let tx = conn.transaction()?;
    check_unique(&tx, &input.0.name, Some(&id))?;
    let changed = write(
        &tx,
        "UPDATE language SET name = ?2, overall_level = ?3, listening = ?4, speaking = ?5, reading = ?6, writing = ?7,
                certification = ?8, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          WHERE id = ?1",
        &id,
        &input.0,
    )?;
    if changed == 0 {
        return Err(AppError::NotFound);
    }
    let updated = get(&tx, &id)?;
    tx.commit()?;
    Ok(updated)
}

pub fn delete(conn: &Connection, id: &str) -> Result<(), AppError> {
    delete_row(conn, "language", id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    fn input(name: &str) -> LanguageInput {
        LanguageInput { name: name.into(), overall_level: None, listening: None, speaking: None, reading: None, writing: None, certification: None }
    }

    #[test]
    fn cree_modifie_supprime_et_trie() {
        let mut conn = db::open_in_memory();
        let en = create(
            &mut conn,
            LanguageInput { overall_level: Some(OverallLevel::B2), speaking: Some(Cefr::B1), ..input(" Anglais ") }.validate().unwrap(),
        )
        .unwrap();
        let fr = create(&mut conn, LanguageInput { overall_level: Some(OverallLevel::Native), ..input("Français") }.validate().unwrap()).unwrap();
        create(&mut conn, input("Espagnol").validate().unwrap()).unwrap();
        let names: Vec<_> = list(&conn).unwrap().into_iter().map(|l| l.name).collect();
        assert_eq!(names, ["Français", "Anglais", "Espagnol"]);
        assert_eq!(en.speaking, Some(Cefr::B1));

        let u = update(&mut conn, &en.id, LanguageInput { certification: Some("TOEIC fictif".into()), ..input("anglais") }.validate().unwrap())
            .unwrap();
        assert_eq!((u.name.as_str(), u.overall_level), ("anglais", None), "renommer en changeant la casse est permis");
        delete(&conn, &fr.id).unwrap();
        assert_eq!(list(&conn).unwrap().len(), 2);
    }

    #[test]
    fn une_langue_n_est_saisie_qu_une_fois() {
        let mut conn = db::open_in_memory();
        create(&mut conn, input("Anglais").validate().unwrap()).unwrap();
        let other = create(&mut conn, input("Allemand").validate().unwrap()).unwrap();
        let dup = || AppError::Validation { field: "name", code: "duplicate" };
        assert_eq!(create(&mut conn, input("ANGLAIS").validate().unwrap()), Err(dup()));
        assert_eq!(update(&mut conn, &other.id, input("anglais").validate().unwrap()), Err(dup()));
        // Accents compris : NOCASE seul laisserait passer « CRÉOLE ».
        create(&mut conn, input("Créole").validate().unwrap()).unwrap();
        assert_eq!(create(&mut conn, input("CRÉOLE").validate().unwrap()), Err(dup()));
    }

    #[test]
    fn validation() {
        assert_eq!(input(" ").validate().unwrap_err(), AppError::Validation { field: "name", code: "required" });
        assert!(serde_json::from_str::<LanguageInput>(r#"{"name":"X","listening":"C3"}"#).is_err());
        assert!(serde_json::from_str::<LanguageInput>(r#"{"name":"X","listening":"native"}"#).is_err(), "« maternelle » n'est pas un niveau CECRL");
        assert!(serde_json::from_str::<LanguageInput>(r#"{"name":"X","overallLevel":"native","reading":"C2"}"#).is_ok());
    }

}
