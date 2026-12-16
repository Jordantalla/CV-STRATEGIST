//! Objectifs professionnels (cahier des charges §4.3) : modèle, validation, dépôt.

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::AppError;

pub const TITLE_MAX: usize = 120;
pub const SHORT_TEXT_MAX: usize = 120;
pub const DESCRIPTION_MAX: usize = 5000;

macro_rules! sql_enum {
    ($name:ident { $($variant:ident => $text:literal),+ $(,)? }) => {
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
        pub enum $name { $(#[serde(rename = $text)] $variant),+ }

        impl $name {
            pub fn as_str(self) -> &'static str {
                match self { $(Self::$variant => $text),+ }
            }
            fn parse(text: &str) -> Option<Self> {
                match text { $($text => Some(Self::$variant),)+ _ => None }
            }
        }
    };
}

sql_enum!(ExperienceLevel {
    Student => "student",
    Junior => "junior",
    Intermediate => "intermediate",
    Senior => "senior",
    Expert => "expert",
});

sql_enum!(ContractType {
    Internship => "internship",
    Apprenticeship => "apprenticeship",
    Permanent => "permanent",
    FixedTerm => "fixed_term",
    Temporary => "temporary",
    Freelance => "freelance",
    StudentJob => "student_job",
});

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JobTarget {
    pub id: String,
    pub title: String,
    pub sector: Option<String>,
    pub experience_level: Option<ExperienceLevel>,
    pub contract_type: Option<ContractType>,
    pub location: Option<String>,
    pub description: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

/// Données reçues du frontend : non fiables tant que `validate` n'a pas réussi.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct JobTargetInput {
    pub title: String,
    #[serde(default)]
    pub sector: Option<String>,
    #[serde(default)]
    pub experience_level: Option<ExperienceLevel>,
    #[serde(default)]
    pub contract_type: Option<ContractType>,
    #[serde(default)]
    pub location: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
}

/// Entrée validée et normalisée (espaces retirés, chaînes vides → absent).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidJobTarget {
    title: String,
    sector: Option<String>,
    experience_level: Option<ExperienceLevel>,
    contract_type: Option<ContractType>,
    location: Option<String>,
    description: Option<String>,
}

fn optional_text(
    value: Option<String>,
    field: &'static str,
    max: usize,
) -> Result<Option<String>, AppError> {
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

impl JobTargetInput {
    pub fn validate(self) -> Result<ValidJobTarget, AppError> {
        let title = self.title.trim();
        if title.is_empty() {
            return Err(AppError::Validation { field: "title", code: "required" });
        }
        if title.chars().count() > TITLE_MAX {
            return Err(AppError::Validation { field: "title", code: "too_long" });
        }
        Ok(ValidJobTarget {
            title: title.to_owned(),
            sector: optional_text(self.sector, "sector", SHORT_TEXT_MAX)?,
            experience_level: self.experience_level,
            contract_type: self.contract_type,
            location: optional_text(self.location, "location", SHORT_TEXT_MAX)?,
            description: optional_text(self.description, "description", DESCRIPTION_MAX)?,
        })
    }
}

pub fn parse_id(id: &str) -> Result<Uuid, AppError> {
    Uuid::parse_str(id).map_err(|_| AppError::Validation { field: "id", code: "invalid" })
}

const COLUMNS: &str = "id, title, sector, experience_level, contract_type, location, \
                       description, created_at, updated_at";

fn from_row(row: &Row<'_>) -> rusqlite::Result<JobTarget> {
    let enum_col = |idx: usize| -> rusqlite::Result<Option<String>> { row.get(idx) };
    let experience_level = enum_col(3)?
        .map(|t| ExperienceLevel::parse(&t).ok_or(rusqlite::Error::InvalidColumnType(
            3, "experience_level".into(), rusqlite::types::Type::Text)))
        .transpose()?;
    let contract_type = enum_col(4)?
        .map(|t| ContractType::parse(&t).ok_or(rusqlite::Error::InvalidColumnType(
            4, "contract_type".into(), rusqlite::types::Type::Text)))
        .transpose()?;
    Ok(JobTarget {
        id: row.get(0)?,
        title: row.get(1)?,
        sector: row.get(2)?,
        experience_level,
        contract_type,
        location: row.get(5)?,
        description: row.get(6)?,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
    })
}

pub fn list(conn: &Connection) -> Result<Vec<JobTarget>, AppError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLUMNS} FROM job_target ORDER BY updated_at DESC, id"
    ))?;
    let rows = stmt.query_map([], from_row)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

pub fn get(conn: &Connection, id: &Uuid) -> Result<JobTarget, AppError> {
    conn.query_row(
        &format!("SELECT {COLUMNS} FROM job_target WHERE id = ?1"),
        [id.to_string()],
        from_row,
    )
    .optional()?
    .ok_or(AppError::NotFound)
}

pub fn create(conn: &mut Connection, input: ValidJobTarget) -> Result<JobTarget, AppError> {
    let id = Uuid::now_v7();
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO job_target (id, title, sector, experience_level, contract_type, location, description)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            id.to_string(),
            input.title,
            input.sector,
            input.experience_level.map(ExperienceLevel::as_str),
            input.contract_type.map(ContractType::as_str),
            input.location,
            input.description,
        ],
    )?;
    let created = get(&tx, &id)?;
    tx.commit()?;
    Ok(created)
}

pub fn update(conn: &mut Connection, id: &Uuid, input: ValidJobTarget) -> Result<JobTarget, AppError> {
    let tx = conn.transaction()?;
    let changed = tx.execute(
        "UPDATE job_target
            SET title = ?2, sector = ?3, experience_level = ?4, contract_type = ?5,
                location = ?6, description = ?7,
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          WHERE id = ?1",
        params![
            id.to_string(),
            input.title,
            input.sector,
            input.experience_level.map(ExperienceLevel::as_str),
            input.contract_type.map(ContractType::as_str),
            input.location,
            input.description,
        ],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound); // la transaction est abandonnée
    }
    let updated = get(&tx, id)?;
    tx.commit()?;
    Ok(updated)
}

pub fn delete(conn: &Connection, id: &Uuid) -> Result<(), AppError> {
    let deleted = conn.execute("DELETE FROM job_target WHERE id = ?1", [id.to_string()])?;
    if deleted == 0 {
        return Err(AppError::NotFound);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    fn input(title: &str) -> JobTargetInput {
        JobTargetInput { title: title.into(), ..Default::default() }
    }

    fn valid(title: &str) -> ValidJobTarget {
        input(title).validate().unwrap()
    }

    #[test]
    fn cree_lit_modifie_et_supprime() {
        let mut conn = db::open_in_memory();
        let created = create(
            &mut conn,
            JobTargetInput {
                title: "  Analyste GRC junior ".into(),
                sector: Some("Cybersécurité".into()),
                experience_level: Some(ExperienceLevel::Junior),
                contract_type: Some(ContractType::Internship),
                location: Some("   ".into()),
                description: None,
            }
            .validate()
            .unwrap(),
        )
        .unwrap();
        assert_eq!(created.title, "Analyste GRC junior");
        assert_eq!(created.location, None, "une chaîne vide devient absente");
        assert_eq!(created.contract_type, Some(ContractType::Internship));
        assert!(Uuid::parse_str(&created.id).is_ok());

        let id = parse_id(&created.id).unwrap();
        assert_eq!(get(&conn, &id).unwrap(), created);

        let updated = update(&mut conn, &id, valid("Analyste risques IT")).unwrap();
        assert_eq!(updated.title, "Analyste risques IT");
        assert_eq!(updated.sector, None);
        assert_eq!(updated.created_at, created.created_at);
        assert!(updated.updated_at >= created.updated_at);

        assert_eq!(list(&conn).unwrap().len(), 1);
        delete(&conn, &id).unwrap();
        assert!(list(&conn).unwrap().is_empty());
        assert_eq!(get(&conn, &id), Err(AppError::NotFound));
    }

    #[test]
    fn liste_du_plus_recent_au_plus_ancien() {
        let mut conn = db::open_in_memory();
        let a = create(&mut conn, valid("A")).unwrap();
        let b = create(&mut conn, valid("B")).unwrap();
        // Forcer un horodatage distinct, indépendamment de la résolution de l'horloge.
        conn.execute("UPDATE job_target SET updated_at = '2000-01-01T00:00:00.000Z' WHERE id = ?1", [&a.id]).unwrap();
        let titles: Vec<_> = list(&conn).unwrap().into_iter().map(|t| t.title).collect();
        assert_eq!(titles, vec![b.title, a.title]);
    }

    #[test]
    fn valide_le_titre() {
        assert_eq!(input("   ").validate().unwrap_err(), AppError::Validation { field: "title", code: "required" });
        assert!(input(&"é".repeat(TITLE_MAX)).validate().is_ok(), "la limite compte les caractères, pas les octets");
        assert_eq!(
            input(&"x".repeat(TITLE_MAX + 1)).validate().unwrap_err(),
            AppError::Validation { field: "title", code: "too_long" }
        );
    }

    #[test]
    fn valide_les_champs_facultatifs() {
        let too_long = JobTargetInput { description: Some("x".repeat(DESCRIPTION_MAX + 1)), ..input("T") };
        assert_eq!(too_long.validate().unwrap_err(), AppError::Validation { field: "description", code: "too_long" });
    }

    #[test]
    fn refuse_les_champs_inconnus_et_les_valeurs_hors_liste() {
        let unknown = serde_json::from_str::<JobTargetInput>(r#"{"title":"T","salaire":"1"}"#);
        assert!(unknown.is_err());
        let bad_enum = serde_json::from_str::<JobTargetInput>(r#"{"title":"T","contractType":"cdi"}"#);
        assert!(bad_enum.is_err());
        let ok = serde_json::from_str::<JobTargetInput>(r#"{"title":"T","contractType":"fixed_term"}"#).unwrap();
        assert_eq!(ok.contract_type, Some(ContractType::FixedTerm));
    }

    #[test]
    fn id_invalide_ou_inexistant() {
        let mut conn = db::open_in_memory();
        assert_eq!(parse_id("../etc").unwrap_err(), AppError::Validation { field: "id", code: "invalid" });
        let absent = Uuid::now_v7();
        assert_eq!(update(&mut conn, &absent, valid("T")), Err(AppError::NotFound));
        assert_eq!(delete(&conn, &absent), Err(AppError::NotFound));
    }

    #[test]
    fn la_base_rejette_une_donnee_qui_contournerait_la_validation() {
        let conn = db::open_in_memory();
        let result = conn.execute(
            "INSERT INTO job_target (id, title, contract_type) VALUES (?1, 'T', 'cdi')",
            [Uuid::now_v7().to_string()],
        );
        assert!(result.is_err(), "la contrainte CHECK doit refuser une valeur hors liste");
    }

    #[test]
    fn les_donnees_survivent_a_la_reouverture_du_fichier() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("test.db");
        let id = {
            let mut conn = db::open(&path).unwrap();
            create(&mut conn, valid("Assistant RSSI")).unwrap().id
        };
        let conn = db::open(&path).unwrap();
        let found = get(&conn, &parse_id(&id).unwrap()).unwrap();
        assert_eq!(found.title, "Assistant RSSI");
    }
}
