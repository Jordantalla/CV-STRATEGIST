//! Certifications et formations complémentaires (cahier des charges §4.1 F).

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::job_target::parse_id;
use super::profile::web_url;
use super::text::{delete_row, optional_text, partial_date, required_text};
use crate::error::AppError;

pub const NAME_MAX: usize = 150;
pub const ISSUER_MAX: usize = 150;
pub const DURATION_MAX: usize = 60;
pub const CREDENTIAL_MAX: usize = 100;

sql_enum!(CertificationStatus {
    Obtained => "obtained",
    InProgress => "in_progress",
    Planned => "planned",
});

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Certification {
    pub id: String,
    pub name: String,
    pub issuer: Option<String>,
    pub date: Option<String>,
    pub duration: Option<String>,
    pub credential_id: Option<String>,
    pub verification_url: Option<String>,
    pub status: CertificationStatus,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CertificationInput {
    pub name: String,
    #[serde(default)]
    pub issuer: Option<String>,
    #[serde(default)]
    pub date: Option<String>,
    #[serde(default)]
    pub duration: Option<String>,
    #[serde(default)]
    pub credential_id: Option<String>,
    #[serde(default)]
    pub verification_url: Option<String>,
    /// Obligatoire : une certification ne doit jamais paraître obtenue par défaut.
    pub status: Option<CertificationStatus>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidCertification(CertificationInput);

impl CertificationInput {
    pub fn validate(self) -> Result<ValidCertification, AppError> {
        Ok(ValidCertification(CertificationInput {
            name: required_text(self.name, "name", NAME_MAX)?,
            issuer: optional_text(self.issuer, "issuer", ISSUER_MAX)?,
            date: partial_date(self.date, "date")?,
            duration: optional_text(self.duration, "duration", DURATION_MAX)?,
            credential_id: optional_text(self.credential_id, "credentialId", CREDENTIAL_MAX)?,
            verification_url: web_url(self.verification_url, "verificationUrl")?,
            status: Some(self.status.ok_or(AppError::Validation { field: "status", code: "required" })?),
        }))
    }
}

const COLUMNS: &str = "id, name, issuer, date, duration, credential_id, verification_url, status, created_at, updated_at";

fn from_row(row: &Row<'_>) -> rusqlite::Result<Certification> {
    let status: String = row.get(7)?;
    Ok(Certification {
        id: row.get(0)?,
        name: row.get(1)?,
        issuer: row.get(2)?,
        date: row.get(3)?,
        duration: row.get(4)?,
        credential_id: row.get(5)?,
        verification_url: row.get(6)?,
        status: CertificationStatus::parse(&status)
            .ok_or_else(|| rusqlite::Error::InvalidColumnType(7, "status".into(), rusqlite::types::Type::Text))?,
        created_at: row.get(8)?,
        updated_at: row.get(9)?,
    })
}

/// Obtenues d'abord (les plus récentes en tête), puis en cours, puis prévues.
pub fn list(conn: &Connection) -> Result<Vec<Certification>, AppError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLUMNS} FROM certification
          ORDER BY CASE status WHEN 'obtained' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END,
                   date IS NULL, date DESC, created_at DESC"
    ))?;
    Ok(stmt.query_map([], from_row)?.collect::<rusqlite::Result<_>>()?)
}

fn get(conn: &Connection, id: &str) -> Result<Certification, AppError> {
    conn.query_row(&format!("SELECT {COLUMNS} FROM certification WHERE id = ?1"), [id], from_row)
        .optional()?
        .ok_or(AppError::NotFound)
}

fn write(conn: &Connection, sql: &str, id: &str, v: &CertificationInput) -> rusqlite::Result<usize> {
    conn.execute(
        sql,
        params![id, v.name, v.issuer, v.date, v.duration, v.credential_id, v.verification_url, v.status.map(CertificationStatus::as_str)],
    )
}

pub fn create(conn: &mut Connection, input: ValidCertification) -> Result<Certification, AppError> {
    let tx = conn.transaction()?;
    let created = insert(&tx, input)?;
    tx.commit()?;
    Ok(created)
}

/// Insère dans une transaction ouverte par l'appelant (chargement d'un profil complet).
pub(crate) fn insert(tx: &Connection, input: ValidCertification) -> Result<Certification, AppError> {
    let id = Uuid::now_v7().to_string();
    write(
        tx,
        "INSERT INTO certification (id, name, issuer, date, duration, credential_id, verification_url, status)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        &id,
        &input.0,
    )?;
    get(tx, &id)
}

pub fn update(conn: &mut Connection, id: &str, input: ValidCertification) -> Result<Certification, AppError> {
    let id = parse_id(id)?.to_string();
    let tx = conn.transaction()?;
    let changed = write(
        &tx,
        "UPDATE certification SET name = ?2, issuer = ?3, date = ?4, duration = ?5, credential_id = ?6,
                verification_url = ?7, status = ?8, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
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
    delete_row(conn, "certification", id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    fn input(name: &str) -> CertificationInput {
        CertificationInput {
            name: name.into(),
            issuer: None,
            date: None,
            duration: None,
            credential_id: None,
            verification_url: None,
            status: Some(CertificationStatus::Obtained),
        }
    }

    fn err(field: &'static str, code: &'static str) -> AppError {
        AppError::Validation { field, code }
    }

    #[test]
    fn cree_modifie_liste_supprime() {
        let mut conn = db::open_in_memory();
        let c = create(
            &mut conn,
            CertificationInput {
                issuer: Some("Organisme fictif".into()),
                date: Some("2025-06".into()),
                duration: Some("40 heures".into()),
                verification_url: Some("exemple.fr/verifier/123".into()),
                ..input(" Certification fictive ")
            }
            .validate()
            .unwrap(),
        )
        .unwrap();
        assert_eq!(c.name, "Certification fictive");
        assert_eq!(c.verification_url.as_deref(), Some("https://exemple.fr/verifier/123"));
        let u = update(&mut conn, &c.id, CertificationInput { status: Some(CertificationStatus::Planned), ..input("Autre") }.validate().unwrap())
            .unwrap();
        assert_eq!((u.name.as_str(), u.status, u.issuer.clone()), ("Autre", CertificationStatus::Planned, None));
        assert_eq!(list(&conn).unwrap(), vec![u.clone()]);
        delete(&conn, &u.id).unwrap();
        assert_eq!(delete(&conn, &u.id), Err(AppError::NotFound));
    }

    #[test]
    fn validation() {
        assert_eq!(input(" ").validate().unwrap_err(), err("name", "required"));
        assert_eq!(CertificationInput { status: None, ..input("X") }.validate().unwrap_err(), err("status", "required"));
        assert_eq!(
            CertificationInput { verification_url: Some("javascript:alert(1)".into()), ..input("X") }.validate().unwrap_err(),
            err("verificationUrl", "scheme")
        );
        assert_eq!(CertificationInput { date: Some("juin".into()), ..input("X") }.validate().unwrap_err(), err("date", "format"));
        assert!(serde_json::from_str::<CertificationInput>(r#"{"name":"X","status":"obtenue"}"#).is_err());
    }

    #[test]
    fn ordre_obtenues_puis_en_cours_puis_prevues() {
        let mut conn = db::open_in_memory();
        for (name, status, date) in [
            ("Prévue", CertificationStatus::Planned, None),
            ("En cours", CertificationStatus::InProgress, None),
            ("Ancienne", CertificationStatus::Obtained, Some("2020")),
            ("Récente", CertificationStatus::Obtained, Some("2025-02")),
        ] {
            create(&mut conn, CertificationInput { status: Some(status), date: date.map(Into::into), ..input(name) }.validate().unwrap()).unwrap();
        }
        let names: Vec<_> = list(&conn).unwrap().into_iter().map(|c| c.name).collect();
        assert_eq!(names, ["Récente", "Ancienne", "En cours", "Prévue"]);
    }

    #[test]
    fn la_base_refuse_un_lien_dangereux() {
        let conn = db::open_in_memory();
        let r = conn.execute(
            "INSERT INTO certification (id, name, status, verification_url) VALUES (?1, 'X', 'obtained', 'javascript:alert(1)')",
            [Uuid::now_v7().to_string()],
        );
        assert!(r.is_err());
    }
}
