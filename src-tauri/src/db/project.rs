//! Projets personnels et académiques (cahier des charges §4.1 G).
//!
//! Un projet personnel est valorisé comme tel : il n'est jamais présenté
//! comme une expérience salariée (§4.1 G, §15.6).

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::job_target::parse_id;
use super::profile::web_url;
use super::text::{delete_row, optional_text, required_text};
use crate::error::AppError;

pub const NAME_MAX: usize = 150;
pub const SHORT_MAX: usize = 1000;
pub const DESCRIPTION_MAX: usize = 3000;
pub const TECHNOLOGIES_MAX: usize = 500;
pub const LONG_MAX: usize = 2000;

sql_enum!(ProjectKind {
    Personal => "personal",
    Academic => "academic",
});

sql_enum!(ProjectStatus {
    InDevelopment => "in_development",
    Completed => "completed",
    Abandoned => "abandoned",
});

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: String,
    pub name: String,
    pub kind: ProjectKind,
    pub status: Option<ProjectStatus>,
    pub goal: Option<String>,
    pub context: Option<String>,
    pub description: Option<String>,
    pub technologies: Option<String>,
    pub contributions: Option<String>,
    pub results: Option<String>,
    pub repo_url: Option<String>,
    pub demo_url: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ProjectInput {
    pub name: String,
    pub kind: Option<ProjectKind>,
    #[serde(default)]
    pub status: Option<ProjectStatus>,
    #[serde(default)]
    pub goal: Option<String>,
    #[serde(default)]
    pub context: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub technologies: Option<String>,
    #[serde(default)]
    pub contributions: Option<String>,
    #[serde(default)]
    pub results: Option<String>,
    #[serde(default)]
    pub repo_url: Option<String>,
    #[serde(default)]
    pub demo_url: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidProject {
    input: ProjectInput,
    kind: ProjectKind,
}

impl ProjectInput {
    pub fn validate(self) -> Result<ValidProject, AppError> {
        let kind = self.kind.ok_or(AppError::Validation { field: "kind", code: "required" })?;
        Ok(ValidProject {
            kind,
            input: ProjectInput {
                name: required_text(self.name, "name", NAME_MAX)?,
                kind: Some(kind),
                status: self.status,
                goal: optional_text(self.goal, "goal", SHORT_MAX)?,
                context: optional_text(self.context, "context", SHORT_MAX)?,
                description: optional_text(self.description, "description", DESCRIPTION_MAX)?,
                technologies: optional_text(self.technologies, "technologies", TECHNOLOGIES_MAX)?,
                contributions: optional_text(self.contributions, "contributions", LONG_MAX)?,
                results: optional_text(self.results, "results", LONG_MAX)?,
                repo_url: web_url(self.repo_url, "repoUrl")?,
                demo_url: web_url(self.demo_url, "demoUrl")?,
            },
        })
    }
}

const COLUMNS: &str = "id, name, kind, status, goal, context, description, technologies, contributions, results, \
                       repo_url, demo_url, created_at, updated_at";

fn bad(idx: usize, name: &str) -> rusqlite::Error {
    rusqlite::Error::InvalidColumnType(idx, name.into(), rusqlite::types::Type::Text)
}

fn from_row(row: &Row<'_>) -> rusqlite::Result<Project> {
    let kind: String = row.get(2)?;
    let status: Option<String> = row.get(3)?;
    Ok(Project {
        id: row.get(0)?,
        name: row.get(1)?,
        kind: ProjectKind::parse(&kind).ok_or_else(|| bad(2, "kind"))?,
        status: status.map(|s| ProjectStatus::parse(&s).ok_or_else(|| bad(3, "status"))).transpose()?,
        goal: row.get(4)?,
        context: row.get(5)?,
        description: row.get(6)?,
        technologies: row.get(7)?,
        contributions: row.get(8)?,
        results: row.get(9)?,
        repo_url: row.get(10)?,
        demo_url: row.get(11)?,
        created_at: row.get(12)?,
        updated_at: row.get(13)?,
    })
}

/// En développement d'abord, puis les plus récemment ajoutés.
pub fn list(conn: &Connection) -> Result<Vec<Project>, AppError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLUMNS} FROM project ORDER BY status = 'in_development' DESC, created_at DESC"
    ))?;
    Ok(stmt.query_map([], from_row)?.collect::<rusqlite::Result<_>>()?)
}

fn get(conn: &Connection, id: &str) -> Result<Project, AppError> {
    conn.query_row(&format!("SELECT {COLUMNS} FROM project WHERE id = ?1"), [id], from_row)
        .optional()?
        .ok_or(AppError::NotFound)
}

const SET: &str = "name = ?2, kind = ?3, status = ?4, goal = ?5, context = ?6, description = ?7, technologies = ?8, \
                   contributions = ?9, results = ?10, repo_url = ?11, demo_url = ?12";

fn write(conn: &Connection, sql: &str, id: &str, v: &ValidProject) -> rusqlite::Result<usize> {
    let p = &v.input;
    conn.execute(
        sql,
        params![
            id,
            p.name,
            v.kind.as_str(),
            p.status.map(ProjectStatus::as_str),
            p.goal,
            p.context,
            p.description,
            p.technologies,
            p.contributions,
            p.results,
            p.repo_url,
            p.demo_url,
        ],
    )
}

pub fn create(conn: &mut Connection, input: ValidProject) -> Result<Project, AppError> {
    let tx = conn.transaction()?;
    let created = insert(&tx, input)?;
    tx.commit()?;
    Ok(created)
}

/// Insère dans une transaction ouverte par l'appelant (chargement d'un profil complet).
pub(crate) fn insert(tx: &Connection, input: ValidProject) -> Result<Project, AppError> {
    let id = Uuid::now_v7().to_string();
    write(
        tx,
        "INSERT INTO project (id, name, kind, status, goal, context, description, technologies, contributions, results, repo_url, demo_url)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        &id,
        &input,
    )?;
    get(tx, &id)
}

pub fn update(conn: &mut Connection, id: &str, input: ValidProject) -> Result<Project, AppError> {
    let id = parse_id(id)?.to_string();
    let tx = conn.transaction()?;
    let sql = format!("UPDATE project SET {SET}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?1");
    if write(&tx, &sql, &id, &input)? == 0 {
        return Err(AppError::NotFound);
    }
    let updated = get(&tx, &id)?;
    tx.commit()?;
    Ok(updated)
}

pub fn delete(conn: &Connection, id: &str) -> Result<(), AppError> {
    delete_row(conn, "project", id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    fn input(name: &str) -> ProjectInput {
        ProjectInput {
            name: name.into(),
            kind: Some(ProjectKind::Personal),
            status: None,
            goal: None,
            context: None,
            description: None,
            technologies: None,
            contributions: None,
            results: None,
            repo_url: None,
            demo_url: None,
        }
    }

    fn err(field: &'static str, code: &'static str) -> AppError {
        AppError::Validation { field, code }
    }

    #[test]
    fn cree_modifie_liste_supprime() {
        let mut conn = db::open_in_memory();
        let p = create(
            &mut conn,
            ProjectInput {
                status: Some(ProjectStatus::InDevelopment),
                technologies: Some("Rust, SQLite".into()),
                repo_url: Some("github.com/exemple/projet".into()),
                ..input(" Projet fictif ")
            }
            .validate()
            .unwrap(),
        )
        .unwrap();
        assert_eq!(p.name, "Projet fictif");
        assert_eq!(p.repo_url.as_deref(), Some("https://github.com/exemple/projet"));
        let u = update(&mut conn, &p.id, ProjectInput { kind: Some(ProjectKind::Academic), ..input("Projet fictif") }.validate().unwrap())
            .unwrap();
        assert_eq!((u.kind, u.status, u.technologies.clone()), (ProjectKind::Academic, None, None));
        assert_eq!(list(&conn).unwrap(), vec![u.clone()]);
        delete(&conn, &u.id).unwrap();
        assert!(list(&conn).unwrap().is_empty());
    }

    #[test]
    fn validation() {
        assert_eq!(input("").validate().unwrap_err(), err("name", "required"));
        assert_eq!(ProjectInput { kind: None, ..input("X") }.validate().unwrap_err(), err("kind", "required"));
        assert_eq!(ProjectInput { demo_url: Some("file:///C:/x".into()), ..input("X") }.validate().unwrap_err(), err("demoUrl", "scheme"));
        assert_eq!(
            ProjectInput { description: Some("x".repeat(DESCRIPTION_MAX + 1)), ..input("X") }.validate().unwrap_err(),
            err("description", "too_long")
        );
        assert!(serde_json::from_str::<ProjectInput>(r#"{"name":"X","kind":"saas"}"#).is_err());
    }

    #[test]
    fn en_developpement_d_abord() {
        let mut conn = db::open_in_memory();
        create(&mut conn, ProjectInput { status: Some(ProjectStatus::InDevelopment), ..input("En cours") }.validate().unwrap()).unwrap();
        create(&mut conn, ProjectInput { status: Some(ProjectStatus::Completed), ..input("Terminé") }.validate().unwrap()).unwrap();
        let names: Vec<_> = list(&conn).unwrap().into_iter().map(|p| p.name).collect();
        assert_eq!(names, ["En cours", "Terminé"]);
    }
}
