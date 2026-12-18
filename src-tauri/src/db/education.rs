//! Formations (cahier des charges §4.1 C).

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::job_target::parse_id;
use super::text::{check_range, optional_text, partial_date, required_text};
use crate::error::AppError;

pub const INSTITUTION_MAX: usize = 150;
pub const DEGREE_MAX: usize = 200;
pub const SPECIALTY_MAX: usize = 150;
pub const LOCATION_MAX: usize = 120;
pub const DESCRIPTION_MAX: usize = 2000;

sql_enum!(EducationStatus {
    Obtained => "obtained",
    InProgress => "in_progress",
    Interrupted => "interrupted",
});

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Education {
    pub id: String,
    pub institution: String,
    pub degree: Option<String>,
    pub specialty: Option<String>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub location: Option<String>,
    pub description: Option<String>,
    pub status: EducationStatus,
    pub created_at: String,
    pub updated_at: String,
}

/// Données reçues du frontend : non fiables tant que `validate` n'a pas réussi.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EducationInput {
    pub institution: String,
    #[serde(default)]
    pub degree: Option<String>,
    #[serde(default)]
    pub specialty: Option<String>,
    #[serde(default)]
    pub start_date: Option<String>,
    #[serde(default)]
    pub end_date: Option<String>,
    #[serde(default)]
    pub location: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    /// Obligatoire : un diplôme ne doit jamais paraître obtenu par défaut.
    pub status: Option<EducationStatus>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidEducation {
    institution: String,
    degree: Option<String>,
    specialty: Option<String>,
    start_date: Option<String>,
    end_date: Option<String>,
    location: Option<String>,
    description: Option<String>,
    status: EducationStatus,
}

impl EducationInput {
    pub fn validate(self) -> Result<ValidEducation, AppError> {
        let v = ValidEducation {
            institution: required_text(self.institution, "institution", INSTITUTION_MAX)?,
            degree: optional_text(self.degree, "degree", DEGREE_MAX)?,
            specialty: optional_text(self.specialty, "specialty", SPECIALTY_MAX)?,
            start_date: partial_date(self.start_date, "startDate")?,
            end_date: partial_date(self.end_date, "endDate")?,
            location: optional_text(self.location, "location", LOCATION_MAX)?,
            description: optional_text(self.description, "description", DESCRIPTION_MAX)?,
            status: self.status.ok_or(AppError::Validation { field: "status", code: "required" })?,
        };
        check_range(v.start_date.as_deref(), v.end_date.as_deref())?;
        Ok(v)
    }
}

const COLUMNS: &str = "id, institution, degree, specialty, start_date, end_date, location, description, \
                       status, created_at, updated_at";

fn from_row(row: &Row<'_>) -> rusqlite::Result<Education> {
    let status: String = row.get(8)?;
    Ok(Education {
        id: row.get(0)?,
        institution: row.get(1)?,
        degree: row.get(2)?,
        specialty: row.get(3)?,
        start_date: row.get(4)?,
        end_date: row.get(5)?,
        location: row.get(6)?,
        description: row.get(7)?,
        status: EducationStatus::parse(&status)
            .ok_or(rusqlite::Error::InvalidColumnType(8, "status".into(), rusqlite::types::Type::Text))?,
        created_at: row.get(9)?,
        updated_at: row.get(10)?,
    })
}

/// Les plus récentes d'abord : en cours, puis par date de fin, puis de début.
/// Les formations sans date viennent en dernier.
pub fn list(conn: &Connection) -> Result<Vec<Education>, AppError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLUMNS} FROM education
          ORDER BY status = 'in_progress' DESC,
                   coalesce(end_date, start_date) IS NULL,
                   coalesce(end_date, start_date) DESC, start_date DESC, created_at DESC"
    ))?;
    let rows = stmt.query_map([], from_row)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

fn get(conn: &Connection, id: &str) -> Result<Education, AppError> {
    conn.query_row(&format!("SELECT {COLUMNS} FROM education WHERE id = ?1"), [id], from_row)
        .optional()?
        .ok_or(AppError::NotFound)
}

pub fn create(conn: &mut Connection, input: ValidEducation) -> Result<Education, AppError> {
    let tx = conn.transaction()?;
    let created = insert(&tx, input)?;
    tx.commit()?;
    Ok(created)
}

/// Insère dans une transaction ouverte par l'appelant (chargement d'un profil complet).
pub(crate) fn insert(tx: &Connection, input: ValidEducation) -> Result<Education, AppError> {
    let id = Uuid::now_v7().to_string();
    tx.execute(
        "INSERT INTO education (id, institution, degree, specialty, start_date, end_date, location, description, status)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            id,
            input.institution,
            input.degree,
            input.specialty,
            input.start_date,
            input.end_date,
            input.location,
            input.description,
            input.status.as_str(),
        ],
    )?;
    get(tx, &id)
}

pub fn update(conn: &mut Connection, id: &str, input: ValidEducation) -> Result<Education, AppError> {
    let id = parse_id(id)?.to_string();
    let tx = conn.transaction()?;
    let changed = tx.execute(
        "UPDATE education SET institution = ?2, degree = ?3, specialty = ?4, start_date = ?5, end_date = ?6,
                location = ?7, description = ?8, status = ?9,
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          WHERE id = ?1",
        params![
            id,
            input.institution,
            input.degree,
            input.specialty,
            input.start_date,
            input.end_date,
            input.location,
            input.description,
            input.status.as_str(),
        ],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound);
    }
    let updated = get(&tx, &id)?;
    tx.commit()?;
    Ok(updated)
}

pub fn delete(conn: &Connection, id: &str) -> Result<(), AppError> {
    let id = parse_id(id)?.to_string();
    match conn.execute("DELETE FROM education WHERE id = ?1", [id])? {
        0 => Err(AppError::NotFound),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    fn input(institution: &str) -> EducationInput {
        EducationInput {
            institution: institution.into(),
            degree: None,
            specialty: None,
            start_date: None,
            end_date: None,
            location: None,
            description: None,
            status: Some(EducationStatus::Obtained),
        }
    }

    fn err(field: &'static str, code: &'static str) -> AppError {
        AppError::Validation { field, code }
    }

    #[test]
    fn cree_modifie_liste_supprime() {
        let mut conn = db::open_in_memory();
        let created = create(
            &mut conn,
            EducationInput {
                degree: Some(" Master MSI ".into()),
                start_date: Some("2023-09".into()),
                end_date: Some("2025-10".into()),
                ..input("  École fictive ")
            }
            .validate()
            .unwrap(),
        )
        .unwrap();
        assert_eq!(created.institution, "École fictive");
        assert_eq!(created.degree.as_deref(), Some("Master MSI"));

        let updated = update(
            &mut conn,
            &created.id,
            EducationInput { status: Some(EducationStatus::InProgress), ..input("École fictive") }.validate().unwrap(),
        )
        .unwrap();
        assert_eq!(updated.status, EducationStatus::InProgress);
        assert_eq!(updated.degree, None);
        assert_eq!(updated.created_at, created.created_at);
        assert_eq!(list(&conn).unwrap(), vec![updated.clone()]);

        delete(&conn, &updated.id).unwrap();
        assert!(list(&conn).unwrap().is_empty());
        assert_eq!(delete(&conn, &updated.id), Err(AppError::NotFound));
    }

    #[test]
    fn validation() {
        assert_eq!(input("  ").validate().unwrap_err(), err("institution", "required"));
        assert_eq!(EducationInput { status: None, ..input("X") }.validate().unwrap_err(), err("status", "required"));
        assert_eq!(
            EducationInput { start_date: Some("mars 2023".into()), ..input("X") }.validate().unwrap_err(),
            err("startDate", "format")
        );
        assert_eq!(
            EducationInput { start_date: Some("2024".into()), end_date: Some("2023".into()), ..input("X") }
                .validate()
                .unwrap_err(),
            err("endDate", "before_start")
        );
        assert_eq!(
            EducationInput { description: Some("x".repeat(DESCRIPTION_MAX + 1)), ..input("X") }.validate().unwrap_err(),
            err("description", "too_long")
        );
        assert!(serde_json::from_str::<EducationInput>(r#"{"institution":"X","status":"obtained","moyenne":15}"#).is_err());
        assert!(serde_json::from_str::<EducationInput>(r#"{"institution":"X","status":"diplome"}"#).is_err());
    }

    #[test]
    fn ordre_en_cours_puis_recentes_puis_sans_date() {
        let mut conn = db::open_in_memory();
        let mk = |conn: &mut Connection, name: &str, end: Option<&str>, status| {
            create(conn, EducationInput { end_date: end.map(Into::into), status: Some(status), ..input(name) }.validate().unwrap())
                .unwrap();
        };
        mk(&mut conn, "Sans date", None, EducationStatus::Obtained);
        mk(&mut conn, "Ancienne", Some("2019"), EducationStatus::Obtained);
        mk(&mut conn, "Récente", Some("2025-10"), EducationStatus::Obtained);
        mk(&mut conn, "En cours", Some("2027"), EducationStatus::InProgress);
        let names: Vec<_> = list(&conn).unwrap().into_iter().map(|e| e.institution).collect();
        assert_eq!(names, ["En cours", "Récente", "Ancienne", "Sans date"]);
    }

    #[test]
    fn identifiants_invalides_ou_inconnus() {
        let mut conn = db::open_in_memory();
        assert_eq!(delete(&conn, "1 OR 1=1"), Err(err("id", "invalid")));
        let unknown = Uuid::now_v7().to_string();
        assert_eq!(update(&mut conn, &unknown, input("X").validate().unwrap()), Err(AppError::NotFound));
    }

    #[test]
    fn la_base_rejette_les_valeurs_hors_contrat() {
        let conn = db::open_in_memory();
        let id = Uuid::now_v7().to_string();
        let insert = |status: &str, start: &str, end: &str| {
            conn.execute(
                "INSERT INTO education (id, institution, status, start_date, end_date) VALUES (?1, 'X', ?2, ?3, ?4)",
                params![id, status, start, end],
            )
        };
        assert!(insert("diplome", "2020", "2021").is_err());
        assert!(insert("obtained", "mars", "2021").is_err());
        assert!(insert("obtained", "2022", "2021").is_err());
        assert!(insert("obtained", "2020-01", "2021").is_ok());
    }
}
