//! Enregistrement d'un CV importé dans le profil (L11, D-026), après
//! validation explicite dans l'écran de revue (cahier des charges §4.2 :
//! « jamais d'enregistrement automatique sans validation »).
//!
//! Règles de fusion avec un profil existant, sans rien écraser :
//! - identité et coordonnées : seuls les champs **vides** sont remplis ;
//! - formations, expériences, certifications, projets : ajoutés ;
//! - compétences et langues : ajoutées, sauf si le nom existe déjà (sans
//!   tenir compte de la casse) : elles sont alors ignorées et signalées.
//!
//! Tout est validé par les mêmes règles que la saisie, puis enregistré en
//! une seule transaction : un élément invalide n'enregistre rien.

use rusqlite::Connection;
use serde::{Deserialize, Serialize};

use super::certification::{self, CertificationInput};
use super::education::{self, EducationInput};
use super::experience::{self, ExperienceInput};
use super::language::{self, LanguageInput};
use super::profile::{self, Contacts, ProfileInput};
use super::project::{self, ProjectInput};
use super::skill::{self, SkillInput};
use crate::error::AppError;

/// Au-delà, ce n'est plus un CV.
const ENTRIES_MAX: usize = 300;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ImportInput {
    #[serde(default)]
    pub profile: Option<ProfileInput>,
    #[serde(default)]
    pub education: Vec<EducationInput>,
    #[serde(default)]
    pub experiences: Vec<ExperienceInput>,
    #[serde(default)]
    pub certifications: Vec<CertificationInput>,
    #[serde(default)]
    pub projects: Vec<ProjectInput>,
    #[serde(default)]
    pub skills: Vec<SkillInput>,
    #[serde(default)]
    pub languages: Vec<LanguageInput>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    /// Champs d'identité et coordonnées remplis (ceux déjà renseignés sont gardés).
    pub identity_fields: u32,
    /// Champs d'identité proposés mais déjà renseignés : non modifiés.
    pub identity_kept: u32,
    pub education: u32,
    pub experiences: u32,
    pub certifications: u32,
    pub projects: u32,
    pub skills: u32,
    pub languages: u32,
    /// Compétences et langues déjà présentes dans le profil : non ajoutées.
    pub skipped: Vec<String>,
}

/// Refus rattaché à sa rubrique : le code nomme la rubrique, le journal la position et le champ.
fn in_section<T>(section: &'static str, index: usize, result: Result<T, AppError>) -> Result<T, AppError> {
    result.map_err(|error| match error {
        AppError::Validation { field, code } => {
            log::info!("import refusé : {section}[{index}] {field} ({code})");
            AppError::Validation { field: "importEntry", code: section }
        }
        other => other,
    })
}

/// Remplit `current` avec `proposed` seulement là où il est vide ; compte les champs remplis et gardés.
fn fill(current: &mut Option<String>, proposed: Option<String>, filled: &mut u32, kept: &mut u32) {
    let Some(value) = proposed.filter(|v| !v.trim().is_empty()) else { return };
    if current.as_deref().is_some_and(|c| !c.trim().is_empty()) {
        if current.as_deref() != Some(value.trim()) {
            *kept += 1;
        }
    } else {
        *current = Some(value);
        *filled += 1;
    }
}

fn merged_profile(conn: &Connection, proposed: ProfileInput, result: &mut ImportResult) -> Result<Option<ProfileInput>, AppError> {
    let p = profile::get(conn)?;
    let c = p.contacts;
    let mut merged = ProfileInput {
        first_name: p.first_name,
        last_name: p.last_name,
        headline: p.headline,
        current_status: p.current_status,
        field: p.field,
        career_objective: p.career_objective,
        career_summary: p.career_summary,
        sought_position_types: p.sought_position_types,
        mobility: p.mobility,
        availability: p.availability,
        contacts: Contacts {
            email: c.email,
            phone: c.phone,
            city: c.city,
            country: c.country,
            linkedin: c.linkedin,
            github: c.github,
            portfolio: c.portfolio,
            website: c.website,
        },
    };
    let (f, k) = (&mut result.identity_fields, &mut result.identity_kept);
    fill(&mut merged.first_name, proposed.first_name, f, k);
    fill(&mut merged.last_name, proposed.last_name, f, k);
    fill(&mut merged.headline, proposed.headline, f, k);
    fill(&mut merged.current_status, proposed.current_status, f, k);
    fill(&mut merged.field, proposed.field, f, k);
    fill(&mut merged.career_objective, proposed.career_objective, f, k);
    fill(&mut merged.career_summary, proposed.career_summary, f, k);
    fill(&mut merged.sought_position_types, proposed.sought_position_types, f, k);
    fill(&mut merged.mobility, proposed.mobility, f, k);
    fill(&mut merged.availability, proposed.availability, f, k);
    let (mc, pc) = (&mut merged.contacts, proposed.contacts);
    fill(&mut mc.email, pc.email, f, k);
    fill(&mut mc.phone, pc.phone, f, k);
    fill(&mut mc.city, pc.city, f, k);
    fill(&mut mc.country, pc.country, f, k);
    fill(&mut mc.linkedin, pc.linkedin, f, k);
    fill(&mut mc.github, pc.github, f, k);
    fill(&mut mc.portfolio, pc.portfolio, f, k);
    fill(&mut mc.website, pc.website, f, k);
    Ok((result.identity_fields > 0).then_some(merged))
}

fn exists(tx: &Connection, table: &str, name: &str) -> Result<bool, AppError> {
    // Colonnes `name` en COLLATE NOCASE : la comparaison ignore la casse.
    Ok(tx.query_row(&format!("SELECT EXISTS (SELECT 1 FROM {table} WHERE name = ?1)"), [name.trim()], |r| r.get(0))?)
}

pub fn save(conn: &mut Connection, input: ImportInput) -> Result<ImportResult, AppError> {
    let total = input.education.len()
        + input.experiences.len()
        + input.certifications.len()
        + input.projects.len()
        + input.skills.len()
        + input.languages.len();
    if total > ENTRIES_MAX {
        return Err(AppError::Validation { field: "importEntry", code: "too_many" });
    }
    let tx = conn.transaction()?;
    let mut result = ImportResult::default();

    if let Some(proposed) = input.profile
        && let Some(merged) = merged_profile(&tx, proposed, &mut result)?
    {
        in_section("profile", 0, merged.validate().and_then(|v| profile::save_in(&tx, v)))?;
    }
    for (i, e) in input.education.into_iter().enumerate() {
        in_section("education", i, e.validate().and_then(|v| education::insert(&tx, v)))?;
        result.education += 1;
    }
    for (i, e) in input.experiences.into_iter().enumerate() {
        in_section("experiences", i, e.validate().and_then(|v| experience::insert(&tx, v)))?;
        result.experiences += 1;
    }
    for (i, e) in input.certifications.into_iter().enumerate() {
        in_section("certifications", i, e.validate().and_then(|v| certification::insert(&tx, v)))?;
        result.certifications += 1;
    }
    for (i, e) in input.projects.into_iter().enumerate() {
        in_section("projects", i, e.validate().and_then(|v| project::insert(&tx, v)))?;
        result.projects += 1;
    }
    for (i, s) in input.skills.into_iter().enumerate() {
        if !s.evidence.is_empty() {
            return Err(AppError::Validation { field: "importEntry", code: "skills" });
        }
        if exists(&tx, "skill", &s.name)? {
            result.skipped.push(s.name.trim().to_owned());
            continue;
        }
        in_section("skills", i, s.validate().and_then(|v| skill::insert(&tx, v)))?;
        result.skills += 1;
    }
    for (i, l) in input.languages.into_iter().enumerate() {
        if exists(&tx, "language", &l.name)? {
            result.skipped.push(l.name.trim().to_owned());
            continue;
        }
        in_section("languages", i, l.validate().and_then(|v| language::insert(&tx, v)))?;
        result.languages += 1;
    }
    tx.commit()?;
    log::info!(
        "CV importé : {} champs d'identité, {} entrées, {} ignorées",
        result.identity_fields,
        result.education + result.experiences + result.certifications + result.projects + result.skills + result.languages,
        result.skipped.len()
    );
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    fn parse(json: serde_json::Value) -> ImportInput {
        serde_json::from_value(json).expect("entrée d'import valide")
    }

    fn count(conn: &Connection, table: &str) -> i64 {
        conn.query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0)).unwrap()
    }

    fn sample() -> ImportInput {
        parse(serde_json::json!({
            "profile": {
                "firstName": "Camille", "lastName": "Exemple", "headline": "Analyste GRC junior",
                "contacts": { "email": "camille@example.org", "city": "Lyon" }
            },
            "education": [{ "institution": "École fictive", "degree": "Master", "startDate": "2023", "endDate": "2025", "status": "obtained" }],
            "experiences": [{
                "kind": "internship", "title": "Stagiaire analyste risques", "organization": "Société fictive",
                "startDate": "2025-02", "endDate": "2025-07", "isCurrent": false,
                "items": [{ "kind": "mission", "text": "Analyse de risques fictive." }]
            }],
            "certifications": [{ "name": "Certification fictive", "status": "obtained" }],
            "projects": [{ "name": "Projet fictif", "kind": "personal" }],
            "skills": [
                { "name": "Analyse de risques", "category": "business", "masteryStatus": "professional" },
                { "name": "SQL", "category": "it", "masteryStatus": "project" }
            ],
            "languages": [{ "name": "Anglais", "overallLevel": "B2" }]
        }))
    }

    #[test]
    fn enregistre_tout_dans_un_profil_vide() {
        let mut conn = open_in_memory();
        let r = save(&mut conn, sample()).unwrap();
        assert_eq!((r.identity_fields, r.identity_kept), (5, 0));
        assert_eq!((r.education, r.experiences, r.certifications, r.projects, r.skills, r.languages), (1, 1, 1, 1, 2, 1));
        assert!(r.skipped.is_empty());
        let p = profile::get(&conn).unwrap();
        assert_eq!(p.first_name.as_deref(), Some("Camille"));
        assert_eq!(p.contacts.city.as_deref(), Some("Lyon"));
        assert_eq!(count(&conn, "experience_item"), 1);
    }

    #[test]
    fn complete_sans_rien_ecraser_et_ignore_les_doublons() {
        let mut conn = open_in_memory();
        save(&mut conn, sample()).unwrap();
        // Le profil a été modifié à la main depuis.
        let mut p = profile::get(&conn).unwrap();
        p.headline = Some("Consultante GRC".into());
        p.contacts.city = None;
        let edited = ProfileInput {
            first_name: p.first_name,
            last_name: p.last_name,
            headline: p.headline,
            contacts: p.contacts,
            ..ProfileInput::default()
        };
        profile::save(&mut conn, edited.validate().unwrap()).unwrap();

        let mut second = sample();
        second.skills[1].name = "sql".into(); // même nom, autre casse
        let r = save(&mut conn, second).unwrap();
        // Ville vide → remplie ; titre déjà renseigné et différent → gardé.
        assert_eq!((r.identity_fields, r.identity_kept), (1, 1));
        let p = profile::get(&conn).unwrap();
        assert_eq!(p.headline.as_deref(), Some("Consultante GRC"));
        assert_eq!(p.contacts.city.as_deref(), Some("Lyon"));
        assert_eq!(r.skipped, vec!["Analyse de risques", "sql", "Anglais"]);
        assert_eq!((r.skills, r.languages, r.experiences), (0, 0, 1));
        assert_eq!(count(&conn, "experience"), 2);
    }

    #[test]
    fn un_element_invalide_n_enregistre_rien() {
        let mut conn = open_in_memory();
        let mut input = sample();
        input.experiences[0].title = "  ".into();
        assert_eq!(save(&mut conn, input), Err(AppError::Validation { field: "importEntry", code: "experiences" }));
        assert_eq!(count(&conn, "education"), 0);
        assert_eq!(profile::get(&conn).unwrap().first_name, None);

        let mut input = sample();
        input.education[0].status = None;
        assert_eq!(save(&mut conn, input), Err(AppError::Validation { field: "importEntry", code: "education" }));
        // Un champ inconnu est refusé dès la lecture.
        assert!(serde_json::from_value::<ImportInput>(serde_json::json!({ "notes": [] })).is_err());
        let many = parse(serde_json::json!({ "languages": (0..301).map(|i| serde_json::json!({ "name": format!("L{i}") })).collect::<Vec<_>>() }));
        assert_eq!(save(&mut conn, many), Err(AppError::Validation { field: "importEntry", code: "too_many" }));
        assert_eq!(count(&conn, "skill"), 0);
    }
}
