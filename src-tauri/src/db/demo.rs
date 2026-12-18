//! Profil de démonstration (cahier des charges §15) et notes « à compléter ».
//!
//! Le profil est lu dans un fichier JSON choisi par l'utilisateur ; les données
//! réelles ne sont jamais embarquées dans l'application ni versionnées (D-005).
//! Tout est validé par les mêmes règles que la saisie, puis enregistré en une
//! seule transaction : un fichier invalide ne laisse aucune trace.
//!
//! Chaque entrée créée est recensée dans `demo_item`, pour que « Retirer le
//! profil de démonstration » supprime exactement ce qui a été chargé.

use std::collections::HashMap;

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::certification::{self, CertificationInput};
use super::education::{self, EducationInput};
use super::experience::{self, ExperienceInput};
use super::job_target::{self, JobTargetInput};
use super::language::{self, LanguageInput};
use super::profile::{self, ProfileInput};
use super::project::{self, ProjectInput};
use super::skill::{self, Evidence, SkillInput, SourceType};
use crate::error::AppError;

/// Version du format de fichier reconnue.
const FORMAT_VERSION: u32 = 1;
/// Un profil n'a pas besoin de plus : au-delà, le fichier est sans doute autre chose.
const ENTRIES_MAX: usize = 200;
const NOTE_MAX: usize = 500;

sql_enum!(Rubric {
    Identity => "identity",
    Education => "education",
    Experience => "experience",
    Skill => "skill",
    Certification => "certification",
    Project => "project",
    Language => "language",
});

impl Rubric {
    fn table(self) -> Option<&'static str> {
        match self {
            Rubric::Identity => None,
            Rubric::Education => Some("education"),
            Rubric::Experience => Some("experience"),
            Rubric::Skill => Some("skill"),
            Rubric::Certification => Some("certification"),
            Rubric::Project => Some("project"),
            Rubric::Language => Some("language"),
        }
    }
}

/// Entrée du fichier : `ref` est une clé locale au fichier, pour les justificatifs et les notes.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Entry<T> {
    #[serde(rename = "ref", default)]
    reference: Option<String>,
    data: T,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct SkillEntry {
    data: SkillInput,
    /// Clés (`ref`) d'expériences, projets, formations ou certifications du même fichier.
    #[serde(default)]
    evidence: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct NoteEntry {
    rubric: Rubric,
    #[serde(rename = "ref", default)]
    reference: Option<String>,
    note: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DemoFile {
    version: u32,
    #[serde(default)]
    profile: Option<ProfileInput>,
    #[serde(default)]
    education: Vec<Entry<EducationInput>>,
    #[serde(default)]
    experiences: Vec<Entry<ExperienceInput>>,
    #[serde(default)]
    certifications: Vec<Entry<CertificationInput>>,
    #[serde(default)]
    projects: Vec<Entry<ProjectInput>>,
    #[serde(default)]
    skills: Vec<SkillEntry>,
    #[serde(default)]
    languages: Vec<Entry<LanguageInput>>,
    #[serde(default)]
    notes: Vec<NoteEntry>,
    /// Postes visés donnés en exemple (§15.7), enregistrés comme objectifs.
    #[serde(default)]
    job_targets: Vec<JobTargetInput>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DemoStatus {
    /// Nombre d'entrées chargées encore présentes (identité comprise).
    pub items: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MissingNote {
    pub id: String,
    pub rubric: Rubric,
    pub entity_id: Option<String>,
    pub note: String,
}

fn invalid(code: &'static str) -> AppError {
    AppError::Validation { field: "demoFile", code }
}

/// Lit le fichier. Le détail d'un refus va au journal technique (section et
/// position, jamais le contenu) ; l'utilisateur reçoit un code.
pub fn parse(bytes: &[u8]) -> Result<DemoFile, AppError> {
    let file: DemoFile = serde_json::from_slice(bytes).map_err(|e| {
        log::info!("profil de démonstration illisible : ligne {}, colonne {}", e.line(), e.column());
        invalid("format")
    })?;
    if file.version != FORMAT_VERSION {
        return Err(invalid("version"));
    }
    let total = file.education.len()
        + file.experiences.len()
        + file.certifications.len()
        + file.projects.len()
        + file.skills.len()
        + file.languages.len()
        + file.notes.len()
        + file.job_targets.len();
    if total > ENTRIES_MAX {
        return Err(invalid("too_many"));
    }
    Ok(file)
}

/// Le chargement est réservé à un profil vide : pas de fusion silencieuse avec des données saisies.
fn is_profile_empty(conn: &Connection) -> Result<bool, AppError> {
    let filled: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM user_profile WHERE coalesce(first_name, last_name, headline, current_status, field,
                career_objective, career_summary, sought_position_types, mobility, availability) IS NOT NULL)
             OR EXISTS (SELECT 1 FROM contact_item) OR EXISTS (SELECT 1 FROM education)
             OR EXISTS (SELECT 1 FROM experience) OR EXISTS (SELECT 1 FROM skill)
             OR EXISTS (SELECT 1 FROM certification) OR EXISTS (SELECT 1 FROM project)
             OR EXISTS (SELECT 1 FROM language)",
        [],
        |r| r.get(0),
    )?;
    Ok(!filled)
}

/// Rattache un refus de validation à sa section : le code nomme la section
/// (l'utilisateur sait où chercher), le journal ajoute la position et le champ.
fn in_section<T>(section: &'static str, index: usize, result: Result<T, AppError>) -> Result<T, AppError> {
    result.map_err(|error| {
        if let AppError::Validation { field, code } = &error {
            log::info!("profil de démonstration refusé : {section}[{index}] {field} ({code})");
            return invalid(section);
        }
        error
    })
}

const JOB_TARGET: &str = "job_target";

fn record(tx: &Connection, rubric: Rubric, id: &str) -> Result<(), AppError> {
    record_kind(tx, rubric.as_str(), id)
}

fn record_kind(tx: &Connection, kind: &str, id: &str) -> Result<(), AppError> {
    tx.execute("INSERT INTO demo_item (entity_type, entity_id) VALUES (?1, ?2)", params![kind, id])?;
    Ok(())
}

/// Table d'une entrée recensée ; `None` pour l'identité (ligne unique, jamais supprimée).
fn table_of(kind: &str) -> Result<Option<&'static str>, AppError> {
    if kind == JOB_TARGET {
        return Ok(Some("job_target"));
    }
    Ok(Rubric::parse(kind).ok_or(AppError::Storage)?.table())
}

pub fn load(conn: &mut Connection, file: DemoFile) -> Result<DemoStatus, AppError> {
    let tx = conn.transaction()?;
    if !is_profile_empty(&tx)? {
        return Err(AppError::Validation { field: "demoFile", code: "not_empty" });
    }
    // Profil vide : ce qui reste d'un chargement précédent (entrées supprimées à la main) n'a plus d'objet.
    tx.execute("DELETE FROM demo_item", [])?;
    tx.execute("DELETE FROM missing_info", [])?;
    let mut refs: HashMap<String, (Rubric, String)> = HashMap::new();
    let mut keep = |reference: Option<String>, rubric: Rubric, id: &str| -> Result<(), AppError> {
        if let Some(key) = reference
            && refs.insert(key, (rubric, id.to_owned())).is_some()
        {
            return Err(invalid("duplicate_ref"));
        }
        Ok(())
    };
    let mut count = 0u32;

    if let Some(p) = file.profile {
        in_section("profile", 0, p.validate().and_then(|v| profile::save_in(&tx, v)))?;
        record(&tx, Rubric::Identity, "1")?;
        count += 1;
    }
    for (i, e) in file.education.into_iter().enumerate() {
        let id = in_section("education", i, e.data.validate().and_then(|v| education::insert(&tx, v)))?.id;
        record(&tx, Rubric::Education, &id)?;
        keep(e.reference, Rubric::Education, &id)?;
        count += 1;
    }
    for (i, e) in file.experiences.into_iter().enumerate() {
        let id = in_section("experiences", i, e.data.validate().and_then(|v| experience::insert(&tx, v)))?.id;
        record(&tx, Rubric::Experience, &id)?;
        keep(e.reference, Rubric::Experience, &id)?;
        count += 1;
    }
    for (i, e) in file.certifications.into_iter().enumerate() {
        let id = in_section("certifications", i, e.data.validate().and_then(|v| certification::insert(&tx, v)))?.id;
        record(&tx, Rubric::Certification, &id)?;
        keep(e.reference, Rubric::Certification, &id)?;
        count += 1;
    }
    for (i, e) in file.projects.into_iter().enumerate() {
        let id = in_section("projects", i, e.data.validate().and_then(|v| project::insert(&tx, v)))?.id;
        record(&tx, Rubric::Project, &id)?;
        keep(e.reference, Rubric::Project, &id)?;
        count += 1;
    }
    for (i, e) in file.languages.into_iter().enumerate() {
        let id = in_section("languages", i, e.data.validate().and_then(|v| language::insert(&tx, v)))?.id;
        record(&tx, Rubric::Language, &id)?;
        keep(e.reference, Rubric::Language, &id)?;
        count += 1;
    }
    drop(keep);

    for (i, s) in file.skills.into_iter().enumerate() {
        if !s.data.evidence.is_empty() {
            return Err(invalid("skills")); // les justificatifs passent par des `ref`
        }
        let mut evidence = Vec::with_capacity(s.evidence.len());
        for key in &s.evidence {
            let (rubric, id) = refs.get(key).ok_or_else(|| invalid("unknown_ref"))?;
            let source_type = match rubric {
                Rubric::Experience => SourceType::Experience,
                Rubric::Project => SourceType::Project,
                Rubric::Education => SourceType::Education,
                Rubric::Certification => SourceType::Certification,
                _ => return Err(invalid("unknown_ref")),
            };
            evidence.push(Evidence { source_type, source_id: id.clone() });
        }
        let input = SkillInput { evidence, ..s.data };
        let id = in_section("skills", i, input.validate().and_then(|v| skill::insert(&tx, v)))?.id;
        record(&tx, Rubric::Skill, &id)?;
        count += 1;
    }

    for (i, t) in file.job_targets.into_iter().enumerate() {
        let id = in_section("jobTargets", i, t.validate().and_then(|v| job_target::insert(&tx, v)))?.id;
        record_kind(&tx, JOB_TARGET, &id)?;
        count += 1;
    }

    for (order, n) in file.notes.into_iter().enumerate() {
        let note = n.note.trim();
        if note.is_empty() || note.chars().count() > NOTE_MAX {
            return Err(invalid("notes"));
        }
        let entity_id = match n.reference {
            None => None,
            Some(key) => {
                let (rubric, id) = refs.get(&key).ok_or_else(|| invalid("unknown_ref"))?;
                if *rubric != n.rubric {
                    return Err(invalid("unknown_ref"));
                }
                Some(id.clone())
            }
        };
        tx.execute(
            "INSERT INTO missing_info (id, rubric, entity_id, note, sort_order) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![Uuid::now_v7().to_string(), n.rubric.as_str(), entity_id, note, order as i64],
        )?;
    }

    tx.commit()?;
    log::info!("profil de démonstration chargé : {count} entrées");
    Ok(DemoStatus { items: count })
}

/// Entrées chargées encore présentes (une entrée supprimée à la main ne compte plus).
pub fn status(conn: &Connection) -> Result<DemoStatus, AppError> {
    let mut items = 0u32;
    let mut stmt = conn.prepare("SELECT entity_type, entity_id FROM demo_item")?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
    for row in rows {
        let (kind, id) = row?;
        if exists_in(conn, table_of(&kind)?, &id)? {
            items += 1;
        }
    }
    Ok(DemoStatus { items })
}

fn exists(conn: &Connection, rubric: Rubric, id: &str) -> Result<bool, AppError> {
    exists_in(conn, rubric.table(), id)
}

fn exists_in(conn: &Connection, table: Option<&'static str>, id: &str) -> Result<bool, AppError> {
    Ok(match table {
        None => true, // l'identité existe toujours (ligne unique)
        Some(table) => conn.query_row(&format!("SELECT EXISTS (SELECT 1 FROM {table} WHERE id = ?1)"), [id], |r| r.get(0))?,
    })
}

/// Retire ce qui a été chargé (y compris si l'utilisateur l'a modifié depuis)
/// et les notes « à compléter » ; ce qui a été ajouté à la main reste.
pub fn remove(conn: &mut Connection) -> Result<DemoStatus, AppError> {
    let tx = conn.transaction()?;
    let before = status(&tx)?;
    let items: Vec<(String, String)> = {
        let mut stmt = tx.prepare("SELECT entity_type, entity_id FROM demo_item")?;
        stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<Result<_, _>>()?
    };
    for (kind, id) in items {
        match table_of(&kind)? {
            // Le chargement exigeait un profil vide : on y revient.
            None => {
                profile::save_in(&tx, ProfileInput::default().validate()?)?;
            }
            Some(table) => {
                tx.execute(&format!("DELETE FROM {table} WHERE id = ?1"), [id])?;
            }
        }
    }
    tx.execute("DELETE FROM demo_item", [])?;
    tx.execute("DELETE FROM missing_info", [])?;
    tx.commit()?;
    log::info!("profil de démonstration retiré : {} entrées", before.items);
    Ok(before)
}

/// Notes « à compléter » dont l'entrée existe encore, dans l'ordre du fichier.
pub fn notes(conn: &Connection) -> Result<Vec<MissingNote>, AppError> {
    let mut stmt = conn.prepare("SELECT id, rubric, entity_id, note FROM missing_info ORDER BY sort_order, created_at")?;
    let rows = stmt.query_map([], |r| {
        Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, Option<String>>(2)?, r.get::<_, String>(3)?))
    })?;
    let mut out = Vec::new();
    for row in rows {
        let (id, rubric, entity_id, note) = row?;
        let rubric = Rubric::parse(&rubric).ok_or(AppError::Storage)?;
        if let Some(entity) = &entity_id
            && !exists(conn, rubric, entity)?
        {
            continue; // l'entrée a été supprimée : la note n'a plus d'objet
        }
        out.push(MissingNote { id, rubric, entity_id, note });
    }
    Ok(out)
}

/// « C'est fait » : la note disparaît.
pub fn delete_note(conn: &Connection, id: &str) -> Result<(), AppError> {
    super::text::delete_row(conn, "missing_info", id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    const EXAMPLE: &str = include_str!("../../../seed/demo-profile.example.json");

    fn load_str(conn: &mut Connection, json: &str) -> Result<DemoStatus, AppError> {
        load(conn, parse(json.as_bytes())?)
    }

    fn count(conn: &Connection, table: &str) -> i64 {
        conn.query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0)).unwrap()
    }

    #[test]
    fn l_exemple_versionne_se_charge_et_se_retire() {
        let mut conn = db::open_in_memory();
        let loaded = load_str(&mut conn, EXAMPLE).unwrap();
        assert!(loaded.items > 5);
        assert_eq!(status(&conn).unwrap(), loaded);
        let skills = skill::list(&conn).unwrap();
        assert!(skills.iter().any(|s| !s.evidence.is_empty()), "les justificatifs sont résolus");
        assert!(!notes(&conn).unwrap().is_empty());

        assert_eq!(remove(&mut conn).unwrap(), loaded);
        for table in ["education", "experience", "skill", "certification", "project", "language", "job_target", "missing_info", "demo_item", "contact_item"] {
            assert_eq!(count(&conn, table), 0, "{table}");
        }
        assert_eq!(profile::get(&conn).unwrap().first_name, None);
        assert_eq!(status(&conn).unwrap().items, 0);
    }

    #[test]
    fn recharger_apres_avoir_tout_vide_a_la_main() {
        let mut conn = db::open_in_memory();
        load_str(&mut conn, EXAMPLE).unwrap();
        // L'utilisateur vide tout lui-même, sans « Retirer ».
        profile::save(&mut conn, ProfileInput::default().validate().unwrap()).unwrap();
        for table in ["education", "experience", "skill", "certification", "project", "language", "job_target"] {
            conn.execute(&format!("DELETE FROM {table}"), []).unwrap();
        }
        let again = load_str(&mut conn, EXAMPLE).unwrap();
        assert_eq!(status(&conn).unwrap(), again);
    }

    #[test]
    fn retirer_garde_ce_que_l_utilisateur_a_ajoute() {
        let mut conn = db::open_in_memory();
        load_str(&mut conn, EXAMPLE).unwrap();
        let mine = language::insert(
            &conn,
            LanguageInput { name: "Langue ajoutée à la main".into(), ..Default::default() }.validate().unwrap(),
        )
        .unwrap();
        remove(&mut conn).unwrap();
        assert_eq!(language::list(&conn).unwrap().iter().map(|l| &l.id).collect::<Vec<_>>(), vec![&mine.id]);
    }

    #[test]
    fn refuse_un_profil_deja_rempli_sans_rien_modifier() {
        let mut conn = db::open_in_memory();
        language::create(&mut conn, LanguageInput { name: "Anglais".into(), ..Default::default() }.validate().unwrap()).unwrap();
        assert_eq!(load_str(&mut conn, EXAMPLE), Err(AppError::Validation { field: "demoFile", code: "not_empty" }));
        assert_eq!(count(&conn, "demo_item"), 0);
    }

    #[test]
    fn un_fichier_invalide_ne_laisse_aucune_trace() {
        let mut conn = db::open_in_memory();
        let err = |code| Err(AppError::Validation { field: "demoFile", code });
        assert_eq!(load_str(&mut conn, "pas du json"), err("format"));
        assert_eq!(load_str(&mut conn, r#"{"version": 2}"#), err("version"));
        assert_eq!(load_str(&mut conn, r#"{"version": 1, "inconnu": []}"#), err("format"));
        // Une formation valide, puis une invalide : rien n'est enregistré.
        let bad = r#"{"version": 1,
            "education": [
                {"data": {"institution": "École fictive", "status": "obtained"}},
                {"data": {"institution": "", "status": "obtained"}}
            ]}"#;
        assert_eq!(load_str(&mut conn, bad), err("education"));
        assert_eq!(count(&conn, "education"), 0);
        // Justificatif vers une clé inconnue.
        let unknown = r#"{"version": 1,
            "skills": [{"data": {"name": "Python", "category": "technical", "masteryStatus": "project"}, "evidence": ["absent"]}]}"#;
        assert_eq!(load_str(&mut conn, unknown), err("unknown_ref"));
        assert_eq!(count(&conn, "skill"), 0);
        // Deux entrées avec la même clé.
        let dup = r#"{"version": 1, "projects": [
            {"ref": "p", "data": {"name": "A", "kind": "personal"}},
            {"ref": "p", "data": {"name": "B", "kind": "personal"}}]}"#;
        assert_eq!(load_str(&mut conn, dup), err("duplicate_ref"));
        assert_eq!(count(&conn, "project"), 0);
    }

    #[test]
    fn notes_rattachees_et_entrees_supprimees() {
        let mut conn = db::open_in_memory();
        let json = r#"{"version": 1,
            "projects": [{"ref": "p", "data": {"name": "Projet fictif", "kind": "personal"}}],
            "notes": [
                {"rubric": "identity", "note": "Téléphone à indiquer"},
                {"rubric": "project", "ref": "p", "note": "Résultats à confirmer"}
            ]}"#;
        load_str(&mut conn, json).unwrap();
        let all = notes(&conn).unwrap();
        assert_eq!(all.iter().map(|n| n.note.as_str()).collect::<Vec<_>>(), ["Téléphone à indiquer", "Résultats à confirmer"]);
        // La note d'un projet supprimé n'est plus listée.
        let id = project::list(&conn).unwrap()[0].id.clone();
        project::delete(&conn, &id).unwrap();
        assert_eq!(notes(&conn).unwrap().len(), 1);
        // « C'est fait ».
        delete_note(&conn, &all[0].id).unwrap();
        assert!(notes(&conn).unwrap().is_empty());
        assert_eq!(delete_note(&conn, &all[0].id), Err(AppError::NotFound));
        // Une note rattachée à une clé d'une autre rubrique est refusée.
        let mut conn = db::open_in_memory();
        let wrong = r#"{"version": 1,
            "projects": [{"ref": "p", "data": {"name": "Projet fictif", "kind": "personal"}}],
            "notes": [{"rubric": "skill", "ref": "p", "note": "x"}]}"#;
        assert_eq!(load_str(&mut conn, wrong), Err(AppError::Validation { field: "demoFile", code: "unknown_ref" }));
    }

    #[test]
    fn le_fichier_local_reel_s_il_existe_est_valide() {
        // Données personnelles hors dépôt (D-005) : vérifiées seulement sur le poste qui les a.
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../seed/demo-profile.local.json");
        let Ok(bytes) = std::fs::read(path) else { return };
        let mut conn = db::open_in_memory();
        load(&mut conn, parse(&bytes).unwrap()).unwrap();
    }
}
