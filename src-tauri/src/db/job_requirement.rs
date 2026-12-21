//! Exigences d'une offre (cahier des charges §4.4) : ce que l'utilisateur a
//! vérifié. L'analyse du texte se fait dans l'interface (`src/core/offers`) ;
//! rien n'est enregistré sans son accord.

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::job_offer::{self, JobOffer, SHORT_TEXT_MAX};
use super::job_target::{parse_id, ContractType, ExperienceLevel};
use super::text::{optional_text, required_text};
use crate::error::AppError;

pub const LABEL_MAX: usize = 300;
pub const QUOTE_MAX: usize = 600;
pub const REQUIREMENTS_MAX: usize = 200;
/// Un terme plus long est une phrase : inutile pour reconnaître d'autres offres.
const TERM_MAX: usize = 60;

sql_enum!(Category {
    Skill => "skill",
    Tool => "tool",
    Technology => "technology",
    Certification => "certification",
    Degree => "degree",
    Experience => "experience",
    Language => "language",
    Quality => "quality",
    Mission => "mission",
});

sql_enum!(Importance {
    Mandatory => "mandatory",
    Desired => "desired",
    Complementary => "complementary",
    ToConfirm => "to_confirm",
});

sql_enum!(Origin {
    Rule => "rule",
    User => "user",
});

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Requirement {
    pub category: Category,
    pub label: String,
    /// Absente pour une mission seulement.
    pub importance: Option<Importance>,
    pub origin: Origin,
    pub quote: Option<String>,
}

/// Résultat complet d'une vérification : remplace la précédente.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReviewInput {
    pub company: Option<String>,
    pub location: Option<String>,
    pub contract_type: Option<ContractType>,
    pub experience_level: Option<ExperienceLevel>,
    pub requirements: Vec<Requirement>,
    /// Texte analysé : refusé s'il a changé entre-temps.
    pub text: String,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct OfferReview {
    pub offer: JobOffer,
    pub requirements: Vec<Requirement>,
}

/// Terme ajouté par l'utilisateur dans une offre, à reconnaître dans les suivantes.
#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct UserTerm {
    pub category: Category,
    pub label: String,
}

fn invalid(code: &'static str) -> AppError {
    AppError::Validation { field: "requirements", code }
}

impl Requirement {
    fn validate(self) -> Result<Self, AppError> {
        if (self.category == Category::Mission) != self.importance.is_none() {
            return Err(invalid("importance"));
        }
        Ok(Self {
            label: required_text(self.label, "requirements", LABEL_MAX)?,
            quote: optional_text(self.quote, "requirements", QUOTE_MAX)?,
            ..self
        })
    }
}

fn bad_column(name: &str) -> rusqlite::Error {
    rusqlite::Error::InvalidColumnType(0, name.into(), rusqlite::types::Type::Text)
}

pub fn list(conn: &Connection, offer_id: &str) -> Result<Vec<Requirement>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT category, label, importance, origin, quote FROM job_requirement WHERE offer_id = ?1 ORDER BY sort_order",
    )?;
    let rows = stmt.query_map([offer_id], |r| {
        Ok(Requirement {
            category: Category::parse(&r.get::<_, String>(0)?).ok_or_else(|| bad_column("category"))?,
            label: r.get(1)?,
            importance: r
                .get::<_, Option<String>>(2)?
                .map(|t| Importance::parse(&t).ok_or_else(|| bad_column("importance")))
                .transpose()?,
            origin: Origin::parse(&r.get::<_, String>(3)?).ok_or_else(|| bad_column("origin"))?,
            quote: r.get(4)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

pub fn get_review(conn: &Connection, offer_id: &str) -> Result<OfferReview, AppError> {
    let id = parse_id(offer_id)?.to_string();
    Ok(OfferReview { offer: job_offer::get(conn, &id)?, requirements: list(conn, &id)? })
}

/// Enregistre la vérification en une transaction : tout ou rien.
pub fn save_review(conn: &mut Connection, offer_id: &str, input: ReviewInput) -> Result<OfferReview, AppError> {
    let id = parse_id(offer_id)?.to_string();
    if input.requirements.len() > REQUIREMENTS_MAX {
        return Err(invalid("too_many"));
    }
    let company = optional_text(input.company, "company", SHORT_TEXT_MAX)?;
    let location = optional_text(input.location, "location", SHORT_TEXT_MAX)?;
    let requirements = input.requirements.into_iter().map(Requirement::validate).collect::<Result<Vec<_>, _>>()?;

    let tx = conn.transaction()?;
    if job_offer::get(&tx, &id)?.text != input.text {
        return Err(invalid("text_changed"));
    }
    tx.execute(
        "UPDATE job_offer
            SET company = ?2, location = ?3, contract_type = ?4, experience_level = ?5, review_stale = 0,
                reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          WHERE id = ?1",
        params![id, company, location, input.contract_type.map(ContractType::as_str), input.experience_level.map(ExperienceLevel::as_str)],
    )?;
    tx.execute("DELETE FROM job_requirement WHERE offer_id = ?1", [&id])?;
    for (order, r) in requirements.iter().enumerate() {
        tx.execute(
            "INSERT INTO job_requirement (id, offer_id, category, label, importance, origin, quote, sort_order)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                Uuid::now_v7().to_string(),
                id,
                r.category.as_str(),
                r.label,
                r.importance.map(Importance::as_str),
                r.origin.as_str(),
                r.quote,
                order as i64,
            ],
        )?;
    }
    let saved = get_review(&tx, &id)?;
    tx.commit()?;
    Ok(saved)
}

/// Termes courts ajoutés à la main dans les offres précédentes.
pub fn user_terms(conn: &Connection) -> Result<Vec<UserTerm>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT DISTINCT category, label FROM job_requirement
          WHERE origin = 'user' AND category IN ('skill', 'tool', 'technology', 'certification') AND length(label) BETWEEN 2 AND ?1
          ORDER BY label LIMIT 500",
    )?;
    let rows = stmt.query_map([TERM_MAX as i64], |r| {
        Ok(UserTerm { category: Category::parse(&r.get::<_, String>(0)?).ok_or_else(|| bad_column("category"))?, label: r.get(1)? })
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    fn offer(conn: &mut Connection, text: &str) -> String {
        let input: job_offer::JobOfferInput =
            serde_json::from_value(serde_json::json!({ "title": "Offre fictive", "source": "text", "text": text })).unwrap();
        job_offer::create(conn, input.validate().unwrap()).unwrap().id
    }

    fn set_text(conn: &mut Connection, id: &str, title: &str, text: &str) -> JobOffer {
        let input: job_offer::JobOfferInput =
            serde_json::from_value(serde_json::json!({ "title": title, "source": "text", "text": text })).unwrap();
        job_offer::update(conn, id, input.validate().unwrap()).unwrap()
    }

    fn req(category: Category, label: &str, origin: Origin) -> Requirement {
        let importance = (category != Category::Mission).then_some(Importance::Mandatory);
        Requirement { category, label: label.into(), importance, origin, quote: None }
    }

    fn review(requirements: Vec<Requirement>) -> ReviewInput {
        ReviewInput {
            company: Some(" Société fictive ".into()),
            location: None,
            contract_type: Some(ContractType::Permanent),
            experience_level: None,
            requirements,
            text: "Texte fictif".into(),
        }
    }

    #[test]
    fn enregistre_puis_remplace_dans_l_ordre() {
        let mut conn = db::open_in_memory();
        let id = offer(&mut conn, "Texte fictif");
        assert_eq!(get_review(&conn, &id).unwrap().offer.reviewed_at, None);

        let first = vec![req(Category::Tool, "Excel", Origin::Rule), req(Category::Mission, "Suivre les risques", Origin::Rule)];
        let saved = save_review(&mut conn, &id, review(first.clone())).unwrap();
        assert_eq!(saved.requirements, first);
        assert_eq!(saved.offer.company.as_deref(), Some("Société fictive"));
        assert!(saved.offer.reviewed_at.is_some());
        assert_eq!((saved.offer.requirement_count, saved.offer.mandatory_count), (1, 1), "une mission n'est pas une exigence");

        let saved = save_review(&mut conn, &id, review(vec![req(Category::Skill, " ISO 27001 ", Origin::User)])).unwrap();
        assert_eq!(saved.requirements, [req(Category::Skill, "ISO 27001", Origin::User)]);
        assert_eq!(get_review(&conn, &id).unwrap(), saved);
    }

    #[test]
    fn un_refus_ne_change_rien() {
        let mut conn = db::open_in_memory();
        let id = offer(&mut conn, "Texte fictif");
        let before = save_review(&mut conn, &id, review(vec![req(Category::Tool, "Excel", Origin::Rule)])).unwrap();
        let mut try_save = |r: ReviewInput| save_review(&mut conn, &id, r).unwrap_err();

        let empty = req(Category::Tool, "  ", Origin::User);
        assert_eq!(try_save(review(vec![req(Category::Tool, "Word", Origin::Rule), empty])), AppError::Validation { field: "requirements", code: "required" });
        let no_importance = Requirement { importance: None, ..req(Category::Tool, "Excel", Origin::User) };
        assert_eq!(try_save(review(vec![no_importance])), invalid("importance"));
        assert_eq!(try_save(review(vec![req(Category::Tool, "x", Origin::User); REQUIREMENTS_MAX + 1])), invalid("too_many"));
        assert_eq!(try_save(ReviewInput { text: "Autre texte".into(), ..review(vec![]) }), invalid("text_changed"));
        assert_eq!(get_review(&conn, &id).unwrap(), before);
        assert_eq!(save_review(&mut conn, &Uuid::now_v7().to_string(), review(vec![])), Err(AppError::NotFound));
    }

    #[test]
    fn un_texte_modifie_rend_la_verification_depassee() {
        let mut conn = db::open_in_memory();
        let id = offer(&mut conn, "Texte fictif");
        assert!(!set_text(&mut conn, &id, "Offre", "Avant vérification").review_stale, "jamais vérifiée : rien de dépassé");
        set_text(&mut conn, &id, "Offre", "Texte fictif");
        save_review(&mut conn, &id, review(vec![])).unwrap();
        assert!(!set_text(&mut conn, &id, "Autre intitulé", "Texte fictif").review_stale);
        assert!(set_text(&mut conn, &id, "Offre", "Texte changé").review_stale);
        assert!(set_text(&mut conn, &id, "Offre renommée", "Texte changé").review_stale, "reste dépassée jusqu'à la vérification");
        let again = ReviewInput { text: "Texte changé".into(), ..review(vec![]) };
        assert!(!save_review(&mut conn, &id, again).unwrap().offer.review_stale);
    }

    #[test]
    fn termes_de_l_utilisateur_et_suppression_en_cascade() {
        let mut conn = db::open_in_memory();
        let id = offer(&mut conn, "Texte fictif");
        let rows = vec![
            req(Category::Tool, "Outil Fictif", Origin::User),
            req(Category::Tool, "Excel", Origin::Rule),
            req(Category::Quality, "Rigueur", Origin::User),
            req(Category::Skill, &"x".repeat(TERM_MAX + 1), Origin::User),
        ];
        save_review(&mut conn, &id, review(rows)).unwrap();
        assert_eq!(user_terms(&conn).unwrap(), [UserTerm { category: Category::Tool, label: "Outil Fictif".into() }]);
        job_offer::delete(&conn, &id).unwrap();
        let left: i64 = conn.query_row("SELECT COUNT(*) FROM job_requirement", [], |r| r.get(0)).unwrap();
        assert_eq!(left, 0);
    }
}
