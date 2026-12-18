//! Expériences et leurs éléments détaillés (cahier des charges §4.1 D).
//!
//! Chaque mission, responsabilité, réalisation ou résultat est une ligne à
//! part, avec un identifiant stable : un CV pourra en choisir certains et
//! les reformuler sans perdre le lien avec leur source (traçabilité).

use std::collections::HashSet;

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::job_target::{parse_id, ContractType};
use super::text::{check_range, optional_text, partial_date, required_text};
use crate::error::AppError;

pub const TITLE_MAX: usize = 150;
pub const ORGANIZATION_MAX: usize = 150;
pub const LOCATION_MAX: usize = 120;
pub const TOOLS_MAX: usize = 500;
pub const ITEM_TEXT_MAX: usize = 500;
pub const ITEMS_MAX: usize = 30;

sql_enum!(ExperienceKind {
    Job => "job",
    Internship => "internship",
    Apprenticeship => "apprenticeship",
    AcademicProject => "academic_project",
    PersonalProject => "personal_project",
    Volunteer => "volunteer",
    Freelance => "freelance",
});

sql_enum!(ItemKind {
    Mission => "mission",
    Responsibility => "responsibility",
    Achievement => "achievement",
    Result => "result",
});

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExperienceItem {
    pub id: String,
    pub kind: ItemKind,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Experience {
    pub id: String,
    pub kind: ExperienceKind,
    pub title: String,
    pub organization: Option<String>,
    pub contract_type: Option<ContractType>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub is_current: bool,
    pub location: Option<String>,
    pub tools: Option<String>,
    pub items: Vec<ExperienceItem>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ExperienceItemInput {
    /// Absent pour un nouvel élément ; sinon l'identifiant est conservé.
    #[serde(default)]
    pub id: Option<String>,
    pub kind: ItemKind,
    pub text: String,
}

/// Données reçues du frontend : non fiables tant que `validate` n'a pas réussi.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ExperienceInput {
    pub kind: Option<ExperienceKind>,
    pub title: String,
    #[serde(default)]
    pub organization: Option<String>,
    #[serde(default)]
    pub contract_type: Option<ContractType>,
    #[serde(default)]
    pub start_date: Option<String>,
    #[serde(default)]
    pub end_date: Option<String>,
    #[serde(default)]
    pub is_current: bool,
    #[serde(default)]
    pub location: Option<String>,
    #[serde(default)]
    pub tools: Option<String>,
    #[serde(default)]
    pub items: Vec<ExperienceItemInput>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct ValidItem {
    id: Option<String>,
    kind: ItemKind,
    text: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidExperience {
    kind: ExperienceKind,
    title: String,
    organization: Option<String>,
    contract_type: Option<ContractType>,
    start_date: Option<String>,
    end_date: Option<String>,
    is_current: bool,
    location: Option<String>,
    tools: Option<String>,
    items: Vec<ValidItem>,
}

fn invalid(field: &'static str, code: &'static str) -> AppError {
    AppError::Validation { field, code }
}

impl ExperienceInput {
    pub fn validate(self) -> Result<ValidExperience, AppError> {
        if self.items.len() > ITEMS_MAX {
            return Err(invalid("items", "too_many"));
        }
        let mut seen = HashSet::new();
        let items = self
            .items
            .into_iter()
            .map(|item| {
                let id = item.id.map(|id| parse_id(&id).map(|u| u.to_string()).map_err(|_| invalid("items", "invalid"))).transpose()?;
                if let Some(id) = &id
                    && !seen.insert(id.clone())
                {
                    return Err(invalid("items", "invalid"));
                }
                Ok(ValidItem { id, kind: item.kind, text: required_text(item.text, "items", ITEM_TEXT_MAX)? })
            })
            .collect::<Result<Vec<_>, AppError>>()?;

        let v = ValidExperience {
            kind: self.kind.ok_or(invalid("kind", "required"))?,
            title: required_text(self.title, "title", TITLE_MAX)?,
            organization: optional_text(self.organization, "organization", ORGANIZATION_MAX)?,
            contract_type: self.contract_type,
            start_date: partial_date(self.start_date, "startDate")?,
            end_date: partial_date(self.end_date, "endDate")?,
            is_current: self.is_current,
            location: optional_text(self.location, "location", LOCATION_MAX)?,
            tools: optional_text(self.tools, "tools", TOOLS_MAX)?,
            items,
        };
        if v.is_current && v.end_date.is_some() {
            return Err(invalid("endDate", "current"));
        }
        check_range(v.start_date.as_deref(), v.end_date.as_deref())?;
        Ok(v)
    }
}

const COLUMNS: &str = "id, kind, title, organization, contract_type, start_date, end_date, is_current, \
                       location, tools, created_at, updated_at";

fn bad_column(idx: usize, name: &str) -> rusqlite::Error {
    rusqlite::Error::InvalidColumnType(idx, name.into(), rusqlite::types::Type::Text)
}

fn from_row(row: &Row<'_>) -> rusqlite::Result<Experience> {
    let kind: String = row.get(1)?;
    let contract: Option<String> = row.get(4)?;
    Ok(Experience {
        id: row.get(0)?,
        kind: ExperienceKind::parse(&kind).ok_or_else(|| bad_column(1, "kind"))?,
        title: row.get(2)?,
        organization: row.get(3)?,
        contract_type: contract.map(|c| ContractType::parse(&c).ok_or_else(|| bad_column(4, "contract_type"))).transpose()?,
        start_date: row.get(5)?,
        end_date: row.get(6)?,
        is_current: row.get::<_, i64>(7)? == 1,
        location: row.get(8)?,
        tools: row.get(9)?,
        items: Vec::new(),
        created_at: row.get(10)?,
        updated_at: row.get(11)?,
    })
}

fn items_of(conn: &Connection, experience_id: &str) -> Result<Vec<ExperienceItem>, AppError> {
    let mut stmt = conn.prepare("SELECT id, kind, text FROM experience_item WHERE experience_id = ?1 ORDER BY sort_order")?;
    let rows = stmt.query_map([experience_id], |row| {
        let kind: String = row.get(1)?;
        Ok(ExperienceItem { id: row.get(0)?, kind: ItemKind::parse(&kind).ok_or_else(|| bad_column(1, "kind"))?, text: row.get(2)? })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Les plus récentes d'abord : en cours, puis par date de fin, puis de début ;
/// les expériences sans date viennent en dernier.
pub fn list(conn: &Connection) -> Result<Vec<Experience>, AppError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLUMNS} FROM experience
          ORDER BY is_current DESC,
                   coalesce(end_date, start_date) IS NULL,
                   coalesce(end_date, start_date) DESC, start_date DESC, created_at DESC"
    ))?;
    let mut experiences = stmt.query_map([], from_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    for experience in &mut experiences {
        experience.items = items_of(conn, &experience.id)?;
    }
    Ok(experiences)
}

fn get(conn: &Connection, id: &str) -> Result<Experience, AppError> {
    let mut experience = conn
        .query_row(&format!("SELECT {COLUMNS} FROM experience WHERE id = ?1"), [id], from_row)
        .optional()?
        .ok_or(AppError::NotFound)?;
    experience.items = items_of(conn, id)?;
    Ok(experience)
}

/// Remplace les éléments : ceux qui gardent leur identifiant sont mis à jour,
/// les nouveaux reçoivent un identifiant, les absents sont supprimés.
fn save_items(tx: &Connection, experience_id: &str, items: Vec<ValidItem>) -> Result<(), AppError> {
    let mut stmt = tx.prepare("SELECT id FROM experience_item WHERE experience_id = ?1")?;
    let existing: HashSet<String> = stmt.query_map([experience_id], |row| row.get(0))?.collect::<rusqlite::Result<_>>()?;
    drop(stmt);
    let kept: HashSet<&str> = items.iter().filter_map(|i| i.id.as_deref()).collect();
    if !kept.iter().all(|id| existing.contains(*id)) {
        // Identifiant d'un élément d'une autre expérience, ou supprimé entre-temps.
        return Err(invalid("items", "invalid"));
    }
    for id in existing.iter().filter(|id| !kept.contains(id.as_str())) {
        tx.execute("DELETE FROM experience_item WHERE id = ?1", [id])?;
    }
    for (order, item) in items.into_iter().enumerate() {
        match item.id {
            Some(id) => tx.execute(
                "UPDATE experience_item SET kind = ?2, text = ?3, sort_order = ?4 WHERE id = ?1",
                params![id, item.kind.as_str(), item.text, order as i64],
            )?,
            None => tx.execute(
                "INSERT INTO experience_item (id, experience_id, kind, text, sort_order) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![Uuid::now_v7().to_string(), experience_id, item.kind.as_str(), item.text, order as i64],
            )?,
        };
    }
    Ok(())
}

pub fn create(conn: &mut Connection, input: ValidExperience) -> Result<Experience, AppError> {
    let tx = conn.transaction()?;
    let created = insert(&tx, input)?;
    tx.commit()?;
    Ok(created)
}

/// Insère dans une transaction ouverte par l'appelant (chargement d'un profil complet).
pub(crate) fn insert(tx: &Connection, input: ValidExperience) -> Result<Experience, AppError> {
    let id = Uuid::now_v7().to_string();
    tx.execute(
        "INSERT INTO experience (id, kind, title, organization, contract_type, start_date, end_date, is_current, location, tools)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            id,
            input.kind.as_str(),
            input.title,
            input.organization,
            input.contract_type.map(ContractType::as_str),
            input.start_date,
            input.end_date,
            input.is_current,
            input.location,
            input.tools,
        ],
    )?;
    save_items(tx, &id, input.items)?;
    get(tx, &id)
}

pub fn update(conn: &mut Connection, id: &str, input: ValidExperience) -> Result<Experience, AppError> {
    let id = parse_id(id)?.to_string();
    let tx = conn.transaction()?;
    let changed = tx.execute(
        "UPDATE experience SET kind = ?2, title = ?3, organization = ?4, contract_type = ?5, start_date = ?6,
                end_date = ?7, is_current = ?8, location = ?9, tools = ?10,
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          WHERE id = ?1",
        params![
            id,
            input.kind.as_str(),
            input.title,
            input.organization,
            input.contract_type.map(ContractType::as_str),
            input.start_date,
            input.end_date,
            input.is_current,
            input.location,
            input.tools,
        ],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound);
    }
    save_items(&tx, &id, input.items)?;
    let updated = get(&tx, &id)?;
    tx.commit()?;
    Ok(updated)
}

/// Supprime l'expérience et ses éléments (cascade).
pub fn delete(conn: &Connection, id: &str) -> Result<(), AppError> {
    let id = parse_id(id)?.to_string();
    match conn.execute("DELETE FROM experience WHERE id = ?1", [id])? {
        0 => Err(AppError::NotFound),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    fn input(title: &str) -> ExperienceInput {
        ExperienceInput {
            kind: Some(ExperienceKind::Job),
            title: title.into(),
            organization: None,
            contract_type: None,
            start_date: None,
            end_date: None,
            is_current: false,
            location: None,
            tools: None,
            items: Vec::new(),
        }
    }

    fn item(id: Option<&str>, kind: ItemKind, text: &str) -> ExperienceItemInput {
        ExperienceItemInput { id: id.map(Into::into), kind, text: text.into() }
    }

    fn err(field: &'static str, code: &'static str) -> AppError {
        AppError::Validation { field, code }
    }

    #[test]
    fn elements_crees_reordonnes_modifies_supprimes_avec_identifiants_stables() {
        let mut conn = db::open_in_memory();
        let created = create(
            &mut conn,
            ExperienceInput {
                organization: Some("Entreprise fictive".into()),
                contract_type: Some(ContractType::FixedTerm),
                start_date: Some("2024-01".into()),
                is_current: true,
                items: vec![
                    item(None, ItemKind::Mission, " Mission A "),
                    item(None, ItemKind::Achievement, "Réalisation B"),
                    item(None, ItemKind::Result, "Résultat C"),
                ],
                ..input("Technicien")
            }
            .validate()
            .unwrap(),
        )
        .unwrap();
        assert_eq!(created.items.iter().map(|i| i.text.as_str()).collect::<Vec<_>>(), ["Mission A", "Réalisation B", "Résultat C"]);
        let [a, b, c] = [&created.items[0], &created.items[1], &created.items[2]];

        // C remonte en tête, A est modifiée, B est supprimée, D est ajoutée.
        let updated = update(
            &mut conn,
            &created.id,
            ExperienceInput {
                start_date: Some("2024-01".into()),
                end_date: Some("2025-06".into()),
                items: vec![
                    item(Some(&c.id), ItemKind::Result, "Résultat C"),
                    item(Some(&a.id), ItemKind::Responsibility, "Responsabilité A"),
                    item(None, ItemKind::Mission, "Mission D"),
                ],
                ..input("Technicien")
            }
            .validate()
            .unwrap(),
        )
        .unwrap();
        assert_eq!(updated.items[0], ExperienceItem { id: c.id.clone(), kind: ItemKind::Result, text: "Résultat C".into() });
        assert_eq!(updated.items[1], ExperienceItem { id: a.id.clone(), kind: ItemKind::Responsibility, text: "Responsabilité A".into() });
        assert_eq!(updated.items[2].text, "Mission D");
        assert!(updated.items.iter().all(|i| i.id != b.id));
        assert!(!updated.is_current);
        assert_eq!(list(&conn).unwrap(), vec![updated.clone()]);

        delete(&conn, &updated.id).unwrap();
        let orphans: i64 = conn.query_row("SELECT count(*) FROM experience_item", [], |r| r.get(0)).unwrap();
        assert_eq!(orphans, 0, "les éléments sont supprimés avec l'expérience");
    }

    #[test]
    fn un_element_d_une_autre_experience_est_refuse() {
        let mut conn = db::open_in_memory();
        let first = create(&mut conn, ExperienceInput { items: vec![item(None, ItemKind::Mission, "M")], ..input("A") }.validate().unwrap()).unwrap();
        let second = create(&mut conn, input("B").validate().unwrap()).unwrap();
        let stolen = ExperienceInput { items: vec![item(Some(&first.items[0].id), ItemKind::Mission, "Volé")], ..input("B") };
        assert_eq!(update(&mut conn, &second.id, stolen.validate().unwrap()), Err(err("items", "invalid")));
        // Rien n'a changé (transaction annulée).
        assert_eq!(get(&conn, &first.id).unwrap().items[0].text, "M");
        assert!(get(&conn, &second.id).unwrap().items.is_empty());
    }

    #[test]
    fn validation() {
        assert_eq!(ExperienceInput { kind: None, ..input("X") }.validate().unwrap_err(), err("kind", "required"));
        assert_eq!(input(" ").validate().unwrap_err(), err("title", "required"));
        assert_eq!(
            ExperienceInput { is_current: true, end_date: Some("2024".into()), ..input("X") }.validate().unwrap_err(),
            err("endDate", "current")
        );
        assert_eq!(
            ExperienceInput { start_date: Some("2024-05".into()), end_date: Some("2024-04".into()), ..input("X") }
                .validate()
                .unwrap_err(),
            err("endDate", "before_start")
        );
        assert_eq!(
            ExperienceInput { items: vec![item(None, ItemKind::Mission, "  ")], ..input("X") }.validate().unwrap_err(),
            err("items", "required")
        );
        assert_eq!(
            ExperienceInput { items: vec![item(None, ItemKind::Mission, &"x".repeat(ITEM_TEXT_MAX + 1))], ..input("X") }
                .validate()
                .unwrap_err(),
            err("items", "too_long")
        );
        assert_eq!(
            ExperienceInput { items: (0..=ITEMS_MAX).map(|_| item(None, ItemKind::Mission, "x")).collect(), ..input("X") }
                .validate()
                .unwrap_err(),
            err("items", "too_many")
        );
        let id = Uuid::now_v7().to_string();
        assert_eq!(
            ExperienceInput { items: vec![item(Some(&id), ItemKind::Mission, "a"), item(Some(&id), ItemKind::Mission, "b")], ..input("X") }
                .validate()
                .unwrap_err(),
            err("items", "invalid")
        );
        assert_eq!(
            ExperienceInput { items: vec![item(Some("pas-un-uuid"), ItemKind::Mission, "a")], ..input("X") }.validate().unwrap_err(),
            err("items", "invalid")
        );
        assert!(serde_json::from_str::<ExperienceInput>(r#"{"kind":"job","title":"X","salaire":1}"#).is_err());
        assert!(serde_json::from_str::<ExperienceInput>(r#"{"kind":"emploi","title":"X"}"#).is_err());
    }

    #[test]
    fn ordre_en_cours_puis_recentes() {
        let mut conn = db::open_in_memory();
        for (title, start, end, current) in
            [("Sans date", None, None, false), ("Ancienne", Some("2018"), Some("2019"), false), ("Actuelle", Some("2024-02"), None, true), ("Récente", Some("2022"), Some("2023-12"), false)]
        {
            create(
                &mut conn,
                ExperienceInput { start_date: start.map(Into::into), end_date: end.map(Into::into), is_current: current, ..input(title) }
                    .validate()
                    .unwrap(),
            )
            .unwrap();
        }
        let titles: Vec<_> = list(&conn).unwrap().into_iter().map(|e| e.title).collect();
        assert_eq!(titles, ["Actuelle", "Récente", "Ancienne", "Sans date"]);
    }

    #[test]
    fn la_base_rejette_les_valeurs_hors_contrat() {
        let conn = db::open_in_memory();
        let ins = |kind: &str, current: i64, end: Option<&str>| {
            conn.execute(
                "INSERT INTO experience (id, kind, title, is_current, end_date) VALUES (?1, ?2, 'X', ?3, ?4)",
                params![Uuid::now_v7().to_string(), kind, current, end],
            )
        };
        assert!(ins("emploi", 0, None).is_err());
        assert!(ins("job", 1, Some("2024")).is_err(), "en cours et date de fin");
        assert!(ins("job", 2, None).is_err());
        assert!(conn
            .execute("INSERT INTO experience_item (id, experience_id, kind, text, sort_order) VALUES (?1, ?2, 'mission', 'x', 0)", params![Uuid::now_v7().to_string(), Uuid::now_v7().to_string()])
            .is_err(), "élément sans expérience");
    }
}
