//! Compétences et leurs justificatifs (cahier des charges §4.1 E).
//!
//! Le niveau déclaré et le statut de maîtrise sont distincts : « avancé »
//! appris en théorie n'est pas « avancé » utilisé professionnellement. Le
//! justificatif relie la compétence à une expérience, un projet, une
//! formation ou une certification du profil, pour éviter les déclarations
//! trompeuses.

use std::collections::HashSet;

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::job_target::parse_id;
use super::text::{delete_row, optional_text, required_text};
use crate::error::AppError;

pub const NAME_MAX: usize = 100;
pub const CONTEXT_MAX: usize = 500;
pub const EVIDENCE_MAX: usize = 20;

sql_enum!(SkillCategory {
    Technical => "technical",
    It => "it",
    Business => "business",
    Organizational => "organizational",
    Behavioral => "behavioral",
});

sql_enum!(DeclaredLevel {
    Beginner => "beginner",
    Intermediate => "intermediate",
    Operational => "operational",
    Advanced => "advanced",
    Expert => "expert",
});

sql_enum!(MasteryStatus {
    Theoretical => "theoretical",
    Lab => "lab",
    Project => "project",
    Professional => "professional",
    Learning => "learning",
});

/// Type de source d'un justificatif ; stocké par colonne, pas en texte.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SourceType {
    Experience,
    Project,
    Education,
    Certification,
}

impl SourceType {
    /// Colonne de `skill_evidence` et table de la source (noms constants du code).
    fn column_and_table(self) -> (&'static str, &'static str) {
        match self {
            Self::Experience => ("experience_id", "experience"),
            Self::Project => ("project_id", "project"),
            Self::Education => ("education_id", "education"),
            Self::Certification => ("certification_id", "certification"),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Evidence {
    pub source_type: SourceType,
    pub source_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Skill {
    pub id: String,
    pub name: String,
    pub category: SkillCategory,
    pub declared_level: Option<DeclaredLevel>,
    pub mastery_status: MasteryStatus,
    pub usage_context: Option<String>,
    pub evidence: Vec<Evidence>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SkillInput {
    pub name: String,
    pub category: Option<SkillCategory>,
    #[serde(default)]
    pub declared_level: Option<DeclaredLevel>,
    pub mastery_status: Option<MasteryStatus>,
    #[serde(default)]
    pub usage_context: Option<String>,
    #[serde(default)]
    pub evidence: Vec<Evidence>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidSkill {
    name: String,
    category: SkillCategory,
    declared_level: Option<DeclaredLevel>,
    mastery_status: MasteryStatus,
    usage_context: Option<String>,
    evidence: Vec<Evidence>,
}

fn invalid(field: &'static str, code: &'static str) -> AppError {
    AppError::Validation { field, code }
}

impl SkillInput {
    pub fn validate(self) -> Result<ValidSkill, AppError> {
        if self.evidence.len() > EVIDENCE_MAX {
            return Err(invalid("evidence", "too_many"));
        }
        let mut seen = HashSet::new();
        let evidence = self
            .evidence
            .into_iter()
            .map(|e| {
                let source_id = parse_id(&e.source_id).map_err(|_| invalid("evidence", "invalid"))?.to_string();
                let e = Evidence { source_type: e.source_type, source_id };
                if seen.insert(e.clone()) { Ok(e) } else { Err(invalid("evidence", "invalid")) }
            })
            .collect::<Result<Vec<_>, _>>()?;
        Ok(ValidSkill {
            name: required_text(self.name, "name", NAME_MAX)?,
            category: self.category.ok_or(invalid("category", "required"))?,
            declared_level: self.declared_level,
            mastery_status: self.mastery_status.ok_or(invalid("masteryStatus", "required"))?,
            usage_context: optional_text(self.usage_context, "usageContext", CONTEXT_MAX)?,
            evidence,
        })
    }
}

const COLUMNS: &str = "id, name, category, declared_level, mastery_status, usage_context, created_at, updated_at";

fn bad(idx: usize, name: &str) -> rusqlite::Error {
    rusqlite::Error::InvalidColumnType(idx, name.into(), rusqlite::types::Type::Text)
}

fn from_row(row: &Row<'_>) -> rusqlite::Result<Skill> {
    let category: String = row.get(2)?;
    let level: Option<String> = row.get(3)?;
    let mastery: String = row.get(4)?;
    Ok(Skill {
        id: row.get(0)?,
        name: row.get(1)?,
        category: SkillCategory::parse(&category).ok_or_else(|| bad(2, "category"))?,
        declared_level: level.map(|l| DeclaredLevel::parse(&l).ok_or_else(|| bad(3, "declared_level"))).transpose()?,
        mastery_status: MasteryStatus::parse(&mastery).ok_or_else(|| bad(4, "mastery_status"))?,
        usage_context: row.get(5)?,
        evidence: Vec::new(),
        created_at: row.get(6)?,
        updated_at: row.get(7)?,
    })
}

fn evidence_of(conn: &Connection, skill_id: &str) -> Result<Vec<Evidence>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT experience_id, project_id, education_id, certification_id
           FROM skill_evidence WHERE skill_id = ?1 ORDER BY sort_order",
    )?;
    let rows = stmt.query_map([skill_id], |row| {
        let ids: [Option<String>; 4] = [row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?];
        let types = [SourceType::Experience, SourceType::Project, SourceType::Education, SourceType::Certification];
        types
            .into_iter()
            .zip(ids)
            .find_map(|(source_type, id)| id.map(|source_id| Evidence { source_type, source_id }))
            .ok_or_else(|| bad(0, "skill_evidence"))
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Par catégorie (ordre du cahier des charges), puis par nom.
pub fn list(conn: &Connection) -> Result<Vec<Skill>, AppError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLUMNS} FROM skill
          ORDER BY CASE category WHEN 'technical' THEN 0 WHEN 'it' THEN 1 WHEN 'business' THEN 2
                                 WHEN 'organizational' THEN 3 ELSE 4 END,
                   name"
    ))?;
    let mut skills = stmt.query_map([], from_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    for skill in &mut skills {
        skill.evidence = evidence_of(conn, &skill.id)?;
    }
    Ok(skills)
}

fn get(conn: &Connection, id: &str) -> Result<Skill, AppError> {
    let mut skill = conn
        .query_row(&format!("SELECT {COLUMNS} FROM skill WHERE id = ?1"), [id], from_row)
        .optional()?
        .ok_or(AppError::NotFound)?;
    skill.evidence = evidence_of(conn, id)?;
    Ok(skill)
}

fn check_unique(conn: &Connection, name: &str, except: Option<&str>) -> Result<(), AppError> {
    super::text::check_unique_name(conn, "skill", name, except)
}

/// Remplace les justificatifs. Chaque source doit exister (sinon : supprimée
/// entre-temps) ; la clé étrangère le garantit aussi, ceci donne un message clair.
fn save_evidence(tx: &Connection, skill_id: &str, evidence: &[Evidence]) -> Result<(), AppError> {
    tx.execute("DELETE FROM skill_evidence WHERE skill_id = ?1", [skill_id])?;
    for (order, e) in evidence.iter().enumerate() {
        let (column, table) = e.source_type.column_and_table();
        let exists: bool = tx.query_row(&format!("SELECT EXISTS (SELECT 1 FROM {table} WHERE id = ?1)"), [&e.source_id], |r| r.get(0))?;
        if !exists {
            return Err(invalid("evidence", "invalid"));
        }
        tx.execute(
            &format!("INSERT INTO skill_evidence (skill_id, {column}, sort_order) VALUES (?1, ?2, ?3)"),
            params![skill_id, e.source_id, order as i64],
        )?;
    }
    Ok(())
}

pub fn create(conn: &mut Connection, input: ValidSkill) -> Result<Skill, AppError> {
    let tx = conn.transaction()?;
    let created = insert(&tx, input)?;
    tx.commit()?;
    Ok(created)
}

/// Insère dans une transaction ouverte par l'appelant (chargement d'un profil complet).
pub(crate) fn insert(tx: &Connection, input: ValidSkill) -> Result<Skill, AppError> {
    let id = Uuid::now_v7().to_string();
    check_unique(tx, &input.name, None)?;
    tx.execute(
        "INSERT INTO skill (id, name, category, declared_level, mastery_status, usage_context) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            id,
            input.name,
            input.category.as_str(),
            input.declared_level.map(DeclaredLevel::as_str),
            input.mastery_status.as_str(),
            input.usage_context,
        ],
    )?;
    save_evidence(tx, &id, &input.evidence)?;
    get(tx, &id)
}

pub fn update(conn: &mut Connection, id: &str, input: ValidSkill) -> Result<Skill, AppError> {
    let id = parse_id(id)?.to_string();
    let tx = conn.transaction()?;
    check_unique(&tx, &input.name, Some(&id))?;
    let changed = tx.execute(
        "UPDATE skill SET name = ?2, category = ?3, declared_level = ?4, mastery_status = ?5, usage_context = ?6,
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          WHERE id = ?1",
        params![
            id,
            input.name,
            input.category.as_str(),
            input.declared_level.map(DeclaredLevel::as_str),
            input.mastery_status.as_str(),
            input.usage_context,
        ],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound);
    }
    save_evidence(&tx, &id, &input.evidence)?;
    let updated = get(&tx, &id)?;
    tx.commit()?;
    Ok(updated)
}

/// Supprime la compétence et ses justificatifs (les sources restent intactes).
pub fn delete(conn: &Connection, id: &str) -> Result<(), AppError> {
    delete_row(conn, "skill", id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{self, experience, project};

    fn input(name: &str) -> SkillInput {
        SkillInput {
            name: name.into(),
            category: Some(SkillCategory::Technical),
            declared_level: None,
            mastery_status: Some(MasteryStatus::Project),
            usage_context: None,
            evidence: Vec::new(),
        }
    }

    fn ev(source_type: SourceType, id: &str) -> Evidence {
        Evidence { source_type, source_id: id.into() }
    }

    fn err(field: &'static str, code: &'static str) -> AppError {
        AppError::Validation { field, code }
    }

    fn an_experience(conn: &mut Connection) -> String {
        let input: experience::ExperienceInput =
            serde_json::from_str(r#"{"kind":"internship","title":"Stage fictif"}"#).unwrap();
        experience::create(conn, input.validate().unwrap()).unwrap().id
    }

    fn a_project(conn: &mut Connection) -> String {
        let input: project::ProjectInput = serde_json::from_str(r#"{"name":"Projet fictif","kind":"personal"}"#).unwrap();
        project::create(conn, input.validate().unwrap()).unwrap().id
    }

    #[test]
    fn justificatifs_enregistres_dans_l_ordre_puis_remplaces() {
        let mut conn = db::open_in_memory();
        let exp = an_experience(&mut conn);
        let proj = a_project(&mut conn);
        let s = create(
            &mut conn,
            SkillInput {
                declared_level: Some(DeclaredLevel::Operational),
                usage_context: Some("Analyse de journaux".into()),
                evidence: vec![ev(SourceType::Project, &proj), ev(SourceType::Experience, &exp)],
                ..input(" Python ")
            }
            .validate()
            .unwrap(),
        )
        .unwrap();
        assert_eq!(s.name, "Python");
        assert_eq!(s.evidence, vec![ev(SourceType::Project, &proj), ev(SourceType::Experience, &exp)]);

        let u = update(&mut conn, &s.id, SkillInput { evidence: vec![ev(SourceType::Experience, &exp)], ..input("Python") }.validate().unwrap())
            .unwrap();
        assert_eq!(u.evidence, vec![ev(SourceType::Experience, &exp)]);
        assert_eq!(list(&conn).unwrap(), vec![u]);
    }

    #[test]
    fn supprimer_la_source_retire_le_justificatif_supprimer_la_competence_garde_la_source() {
        let mut conn = db::open_in_memory();
        let exp = an_experience(&mut conn);
        let proj = a_project(&mut conn);
        let s = create(
            &mut conn,
            SkillInput { evidence: vec![ev(SourceType::Experience, &exp), ev(SourceType::Project, &proj)], ..input("SQL") }.validate().unwrap(),
        )
        .unwrap();
        experience::delete(&conn, &exp).unwrap();
        assert_eq!(get(&conn, &s.id).unwrap().evidence, vec![ev(SourceType::Project, &proj)]);
        delete(&conn, &s.id).unwrap();
        assert_eq!(project::list(&conn).unwrap().len(), 1);
        let left: i64 = conn.query_row("SELECT count(*) FROM skill_evidence", [], |r| r.get(0)).unwrap();
        assert_eq!(left, 0);
    }

    #[test]
    fn source_inconnue_ou_en_double_refusee_sans_rien_changer() {
        let mut conn = db::open_in_memory();
        let exp = an_experience(&mut conn);
        let s = create(&mut conn, SkillInput { evidence: vec![ev(SourceType::Experience, &exp)], ..input("Réseaux") }.validate().unwrap()).unwrap();
        // Identifiant d'une expérience donné comme projet : la source n'existe pas.
        let wrong = SkillInput { evidence: vec![ev(SourceType::Project, &exp)], ..input("Réseaux") };
        assert_eq!(update(&mut conn, &s.id, wrong.validate().unwrap()), Err(err("evidence", "invalid")));
        assert_eq!(get(&conn, &s.id).unwrap().evidence, vec![ev(SourceType::Experience, &exp)], "transaction annulée");

        let dup = SkillInput { evidence: vec![ev(SourceType::Experience, &exp), ev(SourceType::Experience, &exp)], ..input("X") };
        assert_eq!(dup.validate().unwrap_err(), err("evidence", "invalid"));
        let bad_id = SkillInput { evidence: vec![ev(SourceType::Experience, "1 OR 1=1")], ..input("X") };
        assert_eq!(bad_id.validate().unwrap_err(), err("evidence", "invalid"));
    }

    #[test]
    fn validation_et_unicite() {
        let mut conn = db::open_in_memory();
        assert_eq!(input(" ").validate().unwrap_err(), err("name", "required"));
        assert_eq!(SkillInput { category: None, ..input("X") }.validate().unwrap_err(), err("category", "required"));
        assert_eq!(SkillInput { mastery_status: None, ..input("X") }.validate().unwrap_err(), err("masteryStatus", "required"));
        assert_eq!(
            SkillInput { evidence: (0..=EVIDENCE_MAX).map(|_| ev(SourceType::Project, &Uuid::now_v7().to_string())).collect(), ..input("X") }
                .validate()
                .unwrap_err(),
            err("evidence", "too_many")
        );
        create(&mut conn, input("ISO 27001").validate().unwrap()).unwrap();
        assert_eq!(create(&mut conn, input("iso 27001").validate().unwrap()), Err(err("name", "duplicate")));
        assert!(serde_json::from_str::<SkillInput>(r#"{"name":"X","category":"language","masteryStatus":"lab"}"#).is_err());
    }

    #[test]
    fn la_base_exige_exactement_une_source_par_justificatif() {
        let mut conn = db::open_in_memory();
        let s = create(&mut conn, input("X").validate().unwrap()).unwrap();
        let exp = an_experience(&mut conn);
        let proj = a_project(&mut conn);
        assert!(conn.execute("INSERT INTO skill_evidence (skill_id, sort_order) VALUES (?1, 0)", [&s.id]).is_err());
        assert!(conn
            .execute("INSERT INTO skill_evidence (skill_id, experience_id, project_id, sort_order) VALUES (?1, ?2, ?3, 0)", params![s.id, exp, proj])
            .is_err());
        conn.execute("INSERT INTO skill_evidence (skill_id, experience_id, sort_order) VALUES (?1, ?2, 0)", params![s.id, exp]).unwrap();
        assert!(conn
            .execute("INSERT INTO skill_evidence (skill_id, experience_id, sort_order) VALUES (?1, ?2, 1)", params![s.id, exp])
            .is_err(), "doublon refusé par l'index unique partiel");
        assert!(conn
            .execute("INSERT INTO skill_evidence (skill_id, project_id, sort_order) VALUES (?1, ?2, 0)", params![s.id, Uuid::now_v7().to_string()])
            .is_err(), "source inexistante refusée par la clé étrangère");
    }
}
