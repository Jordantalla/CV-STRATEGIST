//! CV créés à partir du profil maître (lot L6, cahier des charges §4.1 A et §5).
//!
//! Un CV est une **sélection ordonnée** du profil, jamais une copie : chaque
//! entrée pointe vers sa source. Le CV comporte toujours les sept rubriques
//! (incluses ou non), dans l'ordre choisi, et la liste des coordonnées affichées.
//! Il peut avoir ses propres textes (D-035) : ils ne modifient jamais le profil.

use std::collections::{HashMap, HashSet};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::experience::{self, ExperienceKind};
use super::job_target::parse_id;
use super::text::{delete_row, optional_text, required_text};
use super::{certification, education, language, profile, project, skill};
use crate::error::AppError;
use crate::render::model::{BodyFont, Spacing, Template};

pub const TITLE_MAX: usize = 120;
pub const SECTION_TITLE_MAX: usize = 80;
/// Intitulé d'une entrée propre à un CV (L29) : même limite que la colonne `cv_entry.title_text`.
pub const ENTRY_TITLE_MAX: usize = 300;
/// Entrées d'une rubrique : bornes du rendu (`render::model`).
const ENTRIES_MAX: usize = 60;
const LIST_ITEMS_MAX: usize = 80;

sql_enum!(ContactKind {
    Email => "email",
    Phone => "phone",
    City => "city",
    Country => "country",
    Linkedin => "linkedin",
    Github => "github",
    Portfolio => "portfolio",
    Website => "website",
});

sql_enum!(SectionKind {
    Summary => "summary",
    Experience => "experience",
    Education => "education",
    Projects => "projects",
    Certifications => "certifications",
    Skills => "skills",
    Languages => "languages",
});

/// Type de la source d'une entrée : il désigne la colonne de `cv_entry` renseignée.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SourceType {
    Experience,
    Education,
    Project,
    Certification,
    Skill,
    Language,
}

/// Point de départ d'un nouveau CV : tout le profil, ou rien.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Start {
    Full,
    Empty,
}

/// Rubriques d'un nouveau CV, dans l'ordre conseillé par le modèle (ex. :
/// « Étudiant / Junior » met la formation et les projets en avant), avec le
/// titre dans la langue du CV.
fn initial_sections(template: Template, language: CvLanguage) -> [(SectionKind, &'static str); 7] {
    let mut sections = DEFAULT_SECTIONS.map(|(k, fr, en)| (k, if language == CvLanguage::En { en } else { fr }));
    if let Some(order) = recommended_order(template) {
        let rank = |k: SectionKind| order.iter().position(|j| *j == k).unwrap_or(usize::MAX);
        sections.sort_by_key(|(k, _)| rank(*k));
    }
    sections
}

/// Ordre conseillé par chaque modèle, s'il diffère de l'ordre habituel
/// (repris côté interface, `core/cv/templates.ts`).
fn recommended_order(template: Template) -> Option<[SectionKind; 7]> {
    use SectionKind::*;
    match template {
        Template::AtsMinimal | Template::Modern => None,
        Template::Junior => Some(JUNIOR_ORDER),
        Template::Technical => Some([Summary, Skills, Experience, Projects, Certifications, Education, Languages]),
        Template::Management => Some([Summary, Experience, Certifications, Skills, Education, Projects, Languages]),
        Template::Experienced => Some([Summary, Experience, Skills, Certifications, Education, Projects, Languages]),
        Template::International => Some([Summary, Experience, Education, Skills, Certifications, Languages, Projects]),
    }
}

/// Ordre conseillé pour le modèle « Étudiant / Junior » (repris côté interface).
pub const JUNIOR_ORDER: [SectionKind; 7] = [
    SectionKind::Summary,
    SectionKind::Education,
    SectionKind::Projects,
    SectionKind::Experience,
    SectionKind::Skills,
    SectionKind::Certifications,
    SectionKind::Languages,
];

/// Réglages de mise en page proposés (D-023) : mêmes listes que la migration
/// 0008 et que l'interface (`core/cv/layout.ts`).
pub const FONT_SIZES: [f64; 7] = [9.0, 9.5, 10.0, 10.5, 11.0, 11.5, 12.0];
pub const MARGINS_MM: [u8; 5] = [12, 15, 18, 20, 25];
/// Couleurs d'accent : toutes lisibles sur fond blanc (contraste ≥ 4,5:1).
pub const ACCENTS: [&str; 6] = ["#1f4e79", "#0e5a6b", "#1d5c45", "#7a2335", "#3b4652", "#1a1c1e"];

/// Mise en page d'un CV, réglée par l'utilisateur.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CvLayout {
    pub font_size: f64,
    pub margin_mm: u8,
    pub accent: String,
    pub body_font: BodyFont,
    pub spacing: Spacing,
    pub max_pages: u8,
}

impl CvLayout {
    /// Valeurs par défaut ; le modèle « Étudiant / Junior » vise une page.
    pub fn default_for(template: Template) -> Self {
        Self {
            font_size: 10.5,
            margin_mm: 18,
            accent: ACCENTS[0].to_string(),
            body_font: BodyFont::Sans,
            spacing: Spacing::Normal,
            max_pages: if template == Template::Junior { 1 } else { 2 },
        }
    }

    fn validate(&self) -> Result<(), AppError> {
        let ok = FONT_SIZES.contains(&self.font_size)
            && MARGINS_MM.contains(&self.margin_mm)
            && ACCENTS.contains(&self.accent.as_str())
            && (1..=2).contains(&self.max_pages);
        if ok { Ok(()) } else { Err(invalid("layout", "invalid")) }
    }
}

/// Ordre canonique des coordonnées (celui de la page Identité).
const CONTACT_ORDER: [ContactKind; 8] = [
    ContactKind::Email,
    ContactKind::Phone,
    ContactKind::City,
    ContactKind::Country,
    ContactKind::Linkedin,
    ContactKind::Github,
    ContactKind::Portfolio,
    ContactKind::Website,
];

/// Coordonnées affichées par défaut : l'en-tête attendu d'un CV, rien de plus
/// (§4.1 A : les informations non nécessaires ne sont pas imposées).
const DEFAULT_CONTACTS: [ContactKind; 4] = [ContactKind::Email, ContactKind::Phone, ContactKind::City, ContactKind::Linkedin];

/// Langue d'un CV (D-041) : celle des libellés fixes. Les textes de
/// l'utilisateur restent les siens.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CvLanguage {
    #[default]
    Fr,
    En,
}

impl CvLanguage {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Fr => "fr",
            Self::En => "en",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        [Self::Fr, Self::En].into_iter().find(|l| l.as_str() == value)
    }
}

/// Rubriques d'un nouveau CV, dans l'ordre par défaut, avec leur titre
/// français et anglais (mêmes titres que `core/cv/language.ts`).
const DEFAULT_SECTIONS: [(SectionKind, &str, &str); 7] = [
    (SectionKind::Summary, "Profil", "Summary"),
    (SectionKind::Experience, "Expérience professionnelle", "Professional Experience"),
    (SectionKind::Education, "Formation", "Education"),
    (SectionKind::Projects, "Projets", "Projects"),
    (SectionKind::Certifications, "Certifications", "Certifications"),
    (SectionKind::Skills, "Compétences", "Skills"),
    (SectionKind::Languages, "Langues", "Languages"),
];

impl SourceType {
    /// Colonne de `cv_entry` et table de la source (noms constants du code).
    fn column(self) -> &'static str {
        match self {
            Self::Experience => "experience_id",
            Self::Education => "education_id",
            Self::Project => "project_id",
            Self::Certification => "certification_id",
            Self::Skill => "skill_id",
            Self::Language => "language_id",
        }
    }

    fn table(self) -> &'static str {
        match self {
            Self::Experience => "experience",
            Self::Education => "education",
            Self::Project => "project",
            Self::Certification => "certification",
            Self::Skill => "skill",
            Self::Language => "language",
        }
    }
}

impl SectionKind {
    /// Sources admises dans la rubrique. Une expérience peut figurer dans
    /// « Expérience » ou dans « Projets » (D-021), une seule fois par CV.
    fn accepts(self, source: SourceType) -> bool {
        matches!(
            (self, source),
            (Self::Experience, SourceType::Experience)
                | (Self::Projects, SourceType::Experience | SourceType::Project)
                | (Self::Education, SourceType::Education)
                | (Self::Certifications, SourceType::Certification)
                | (Self::Skills, SourceType::Skill)
                | (Self::Languages, SourceType::Language)
        )
    }

    fn max_entries(self) -> usize {
        match self {
            Self::Summary => 0,
            Self::Skills | Self::Languages => LIST_ITEMS_MAX,
            _ => ENTRIES_MAX,
        }
    }
}

/// Les types « projet » d'expérience vont par défaut dans la rubrique Projets.
fn is_project_kind(kind: ExperienceKind) -> bool {
    matches!(kind, ExperienceKind::AcademicProject | ExperienceKind::PersonalProject)
}

/// Texte propre à un CV, avec le texte du profil au moment de l'écriture (vide
/// s'il n'y en avait pas) : sert à signaler que le profil a changé depuis.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OwnText {
    pub text: String,
    pub base: String,
}

impl OwnText {
    fn validate(self, field: &'static str, max: usize) -> Result<Self, AppError> {
        if self.base.chars().count() > max {
            return Err(invalid(field, "invalid"));
        }
        Ok(Self { text: required_text(self.text, field, max)?, base: self.base })
    }
}

/// Intitulé sous le nom et présentation ; absents : ceux du profil.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CvTexts {
    #[serde(default)]
    pub headline: Option<OwnText>,
    #[serde(default)]
    pub summary: Option<OwnText>,
}

/// Mission, réalisation ou résultat reformulé pour ce CV.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ItemText {
    pub item_id: String,
    pub text: String,
    pub base: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CvSummary {
    pub id: String,
    pub title: String,
    pub target_id: Option<String>,
    pub target_title: Option<String>,
    /// Offre pour laquelle le CV a été préparé (L20), le cas échéant.
    pub offer_id: Option<String>,
    pub offer_title: Option<String>,
    pub template: Template,
    pub language: CvLanguage,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct CvOffer {
    pub id: String,
    pub title: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Cv {
    pub id: String,
    pub title: String,
    /// Offre pour laquelle ce CV a été préparé (L20), si elle existe encore.
    pub offer: Option<CvOffer>,
    pub target_id: Option<String>,
    pub template: Template,
    pub language: CvLanguage,
    pub layout: CvLayout,
    pub texts: CvTexts,
    pub contacts: Vec<ContactKind>,
    pub sections: Vec<CvSection>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CvSection {
    pub kind: SectionKind,
    pub title: String,
    pub included: bool,
    pub page_break_before: bool,
    pub entries: Vec<CvEntry>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CvEntry {
    pub id: String,
    pub source_type: SourceType,
    pub source_id: String,
    /// Éléments détaillés de l'expérience masqués dans ce CV.
    pub hidden_items: Vec<String>,
    pub item_texts: Vec<ItemText>,
    /// Intitulé propre à ce CV (L29).
    pub title_text: Option<OwnText>,
}

/// Création : non fiable tant que `validate` n'a pas réussi.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CvCreateInput {
    pub title: String,
    #[serde(default)]
    pub target_id: Option<String>,
    /// Absent : modèle par défaut. Il fixe aussi l'ordre initial des rubriques.
    #[serde(default)]
    pub template: Template,
    /// Absente : français. Elle fixe aussi les titres initiaux des rubriques.
    #[serde(default)]
    pub language: CvLanguage,
    pub start: Start,
}

/// État complet du CV, enregistré en une fois.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CvInput {
    pub title: String,
    #[serde(default)]
    pub target_id: Option<String>,
    pub template: Template,
    /// Absente d'une version enregistrée avant L28 : français.
    #[serde(default)]
    pub language: CvLanguage,
    pub layout: CvLayout,
    /// Absents d'une version enregistrée avant L19.
    #[serde(default)]
    pub texts: CvTexts,
    pub contacts: Vec<ContactKind>,
    pub sections: Vec<SectionInput>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SectionInput {
    pub kind: SectionKind,
    pub title: String,
    pub included: bool,
    pub page_break_before: bool,
    #[serde(default)]
    pub entries: Vec<EntryInput>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EntryInput {
    pub source_type: SourceType,
    pub source_id: String,
    #[serde(default)]
    pub hidden_items: Vec<String>,
    #[serde(default)]
    pub item_texts: Vec<ItemText>,
    #[serde(default)]
    pub title_text: Option<OwnText>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidCvCreate {
    title: String,
    target_id: Option<Uuid>,
    template: Template,
    language: CvLanguage,
    start: Start,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ValidCv {
    title: String,
    target_id: Option<Uuid>,
    template: Template,
    language: CvLanguage,
    layout: CvLayout,
    texts: CvTexts,
    contacts: Vec<ContactKind>,
    sections: Vec<ValidSection>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct ValidSection {
    kind: SectionKind,
    title: String,
    included: bool,
    page_break_before: bool,
    entries: Vec<ValidEntry>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct ValidEntry {
    source_type: SourceType,
    source_id: Uuid,
    hidden_items: Vec<Uuid>,
    item_texts: Vec<(Uuid, OwnText)>,
    title_text: Option<OwnText>,
}

const fn invalid(field: &'static str, code: &'static str) -> AppError {
    AppError::Validation { field, code }
}

fn target(value: Option<String>) -> Result<Option<Uuid>, AppError> {
    optional_text(value, "targetId", 36)
        .map_err(|_| invalid("targetId", "invalid"))?
        .map(|id| parse_id(&id).map_err(|_| invalid("targetId", "invalid")))
        .transpose()
}

impl CvCreateInput {
    pub fn validate(self) -> Result<ValidCvCreate, AppError> {
        Ok(ValidCvCreate {
            title: required_text(self.title, "title", TITLE_MAX)?,
            target_id: target(self.target_id)?,
            template: self.template,
            language: self.language,
            start: self.start,
        })
    }
}

impl CvInput {
    pub fn validate(self) -> Result<ValidCv, AppError> {
        let title = required_text(self.title, "title", TITLE_MAX)?;
        let target_id = target(self.target_id)?;

        let mut seen_contacts = HashSet::new();
        if !self.contacts.iter().all(|c| seen_contacts.insert(*c)) {
            return Err(invalid("contacts", "duplicate"));
        }

        // Exactement les sept rubriques, chacune une fois.
        let kinds: HashSet<SectionKind> = self.sections.iter().map(|s| s.kind).collect();
        if self.sections.len() != DEFAULT_SECTIONS.len() || kinds.len() != DEFAULT_SECTIONS.len() {
            return Err(invalid("sections", "invalid"));
        }

        let mut seen_sources = HashSet::new();
        let mut sections = Vec::with_capacity(self.sections.len());
        for s in self.sections {
            let title = required_text(s.title, "sectionTitle", SECTION_TITLE_MAX)?;
            if s.entries.len() > s.kind.max_entries() {
                return Err(invalid("entries", if s.kind == SectionKind::Summary { "wrong_section" } else { "too_many" }));
            }
            let mut entries = Vec::with_capacity(s.entries.len());
            for e in s.entries {
                if !s.kind.accepts(e.source_type) {
                    return Err(invalid("entries", "wrong_section"));
                }
                let source_id = parse_id(&e.source_id).map_err(|_| invalid("entries", "invalid"))?;
                // Une source une seule fois dans tout le CV (pas de doublon entre rubriques).
                if !seen_sources.insert((e.source_type, source_id)) {
                    return Err(invalid("entries", "duplicate"));
                }
                if e.source_type != SourceType::Experience && !e.hidden_items.is_empty() {
                    return Err(invalid("hiddenItems", "invalid"));
                }
                if e.hidden_items.len() > experience::ITEMS_MAX {
                    return Err(invalid("hiddenItems", "too_many"));
                }
                let mut hidden = Vec::with_capacity(e.hidden_items.len());
                for item in &e.hidden_items {
                    let item = parse_id(item).map_err(|_| invalid("hiddenItems", "invalid"))?;
                    if !hidden.contains(&item) {
                        hidden.push(item);
                    }
                }
                if e.source_type != SourceType::Experience && !e.item_texts.is_empty() {
                    return Err(invalid("itemTexts", "invalid"));
                }
                if e.item_texts.len() > experience::ITEMS_MAX {
                    return Err(invalid("itemTexts", "too_many"));
                }
                let mut item_texts: Vec<(Uuid, OwnText)> = Vec::with_capacity(e.item_texts.len());
                for t in e.item_texts {
                    let item = parse_id(&t.item_id).map_err(|_| invalid("itemTexts", "invalid"))?;
                    if t.base.is_empty() || item_texts.iter().any(|(id, _)| *id == item) {
                        return Err(invalid("itemTexts", "invalid"));
                    }
                    item_texts.push((item, OwnText { text: t.text, base: t.base }.validate("itemTexts", experience::ITEM_TEXT_MAX)?));
                }
                let title_text = match e.title_text {
                    Some(t) if t.base.trim().is_empty() => return Err(invalid("titleText", "invalid")),
                    t => t.map(|t| t.validate("titleText", ENTRY_TITLE_MAX)).transpose()?,
                };
                entries.push(ValidEntry { source_type: e.source_type, source_id, hidden_items: hidden, item_texts, title_text });
            }
            sections.push(ValidSection { kind: s.kind, title, included: s.included, page_break_before: s.page_break_before, entries });
        }

        self.layout.validate()?;
        let texts = CvTexts {
            headline: self.texts.headline.map(|t| t.validate("headline", profile::SHORT_MAX)).transpose()?,
            summary: self.texts.summary.map(|t| t.validate("careerSummary", profile::SUMMARY_MAX)).transpose()?,
        };
        Ok(ValidCv { title, target_id, template: self.template, language: self.language, layout: self.layout, texts, contacts: self.contacts, sections })
    }
}

fn exists(conn: &Connection, table: &'static str, id: &Uuid) -> Result<bool, AppError> {
    Ok(conn.query_row(&format!("SELECT EXISTS (SELECT 1 FROM {table} WHERE id = ?1)"), [id.to_string()], |r| r.get(0))?)
}

fn check_target(conn: &Connection, target_id: Option<&Uuid>) -> Result<(), AppError> {
    match target_id {
        Some(id) if !exists(conn, "job_target", id)? => Err(invalid("targetId", "not_found")),
        _ => Ok(()),
    }
}

pub fn list(conn: &Connection) -> Result<Vec<CvSummary>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT c.id, c.title, c.target_id, t.title, c.template, c.created_at, c.updated_at, o.title, o.id, c.language
           FROM cv_document c LEFT JOIN job_target t ON t.id = c.target_id LEFT JOIN job_offer o ON o.id = c.offer_id
          ORDER BY c.updated_at DESC, c.id DESC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get::<_, String>(4)?, r.get(5)?, r.get(6)?, r.get(7)?, r.get(8)?, r.get::<_, String>(9)?))
    })?;
    rows.map(|row| {
        let (id, title, target_id, target_title, template, created_at, updated_at, offer_title, offer_id, language) = row?;
        let template = stored(Template::parse(&template))?;
        let language = stored(CvLanguage::parse(&language))?;
        Ok(CvSummary { id, title, target_id, target_title, offer_id, offer_title, template, language, created_at, updated_at })
    })
    .collect()
}

/// Lit une énumération stockée ; une valeur inconnue signale une base altérée.
fn stored<T>(value: Option<T>) -> Result<T, AppError> {
    value.ok_or_else(|| {
        log::error!("valeur d'énumération inconnue dans un CV");
        AppError::Storage
    })
}

/// Entrées d'une rubrique, dans l'ordre (identifiant, source).
fn section_entries(conn: &Connection, section_id: &str) -> Result<Vec<(String, SourceType, String)>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id, experience_id, education_id, project_id, certification_id, skill_id, language_id
           FROM cv_entry WHERE section_id = ?1 ORDER BY sort_order, id",
    )?;
    let mut rows = stmt.query([section_id])?;
    let types = [
        SourceType::Experience,
        SourceType::Education,
        SourceType::Project,
        SourceType::Certification,
        SourceType::Skill,
        SourceType::Language,
    ];
    let mut out = Vec::new();
    while let Some(row) = rows.next()? {
        let mut source = None;
        for (i, t) in types.iter().enumerate() {
            if let Some(id) = row.get::<_, Option<String>>(i + 1)? {
                source = Some((*t, id));
            }
        }
        let (source_type, source_id) = stored(source)?;
        out.push((row.get(0)?, source_type, source_id));
    }
    Ok(out)
}

pub fn get(conn: &Connection, id: &Uuid) -> Result<Cv, AppError> {
    let id = id.to_string();
    let (title, target_id, template, created_at, updated_at, layout): (String, Option<String>, String, String, String, StoredLayout) = conn
        .query_row(
            "SELECT title, target_id, template, created_at, updated_at,
                    font_size, margin_mm, accent, body_font, spacing, max_pages
               FROM cv_document WHERE id = ?1",
            [&id],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    (r.get(5)?, r.get(6)?, r.get(7)?, r.get(8)?, r.get(9)?, r.get(10)?),
                ))
            },
        )
        .optional()?
        .ok_or(AppError::NotFound)?;

    let offer = conn
        .query_row("SELECT o.id, o.title FROM cv_document c JOIN job_offer o ON o.id = c.offer_id WHERE c.id = ?1", [&id], |r| {
            Ok(CvOffer { id: r.get(0)?, title: r.get(1)? })
        })
        .optional()?;
    let (texts, language) = conn.query_row(
        "SELECT headline_text, headline_base, summary_text, summary_base, language FROM cv_document WHERE id = ?1",
        [&id],
        |r| {
            let own = |i: usize| -> rusqlite::Result<Option<OwnText>> {
                Ok(r.get::<_, Option<String>>(i)?.zip(r.get(i + 1)?).map(|(text, base)| OwnText { text, base }))
            };
            Ok((CvTexts { headline: own(0)?, summary: own(2)? }, r.get::<_, String>(4)?))
        },
    )?;
    let language = stored(CvLanguage::parse(&language))?;

    let mut stmt = conn.prepare("SELECT kind FROM cv_contact WHERE cv_id = ?1")?;
    let shown = stmt
        .query_map([&id], |r| r.get::<_, String>(0))?
        .map(|k| stored(ContactKind::parse(&k?)))
        .collect::<Result<HashSet<_>, _>>()?;
    let contacts = CONTACT_ORDER.into_iter().filter(|k| shown.contains(k)).collect();

    let mut stmt = conn.prepare("SELECT id, kind, title, included, page_break_before FROM cv_section WHERE cv_id = ?1 ORDER BY sort_order, kind")?;
    let rows = stmt
        .query_map([&id], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, bool>(3)?, r.get::<_, bool>(4)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut hidden_stmt = conn.prepare("SELECT item_id FROM cv_hidden_item WHERE entry_id = ?1 ORDER BY item_id")?;
    let mut text_stmt = conn.prepare("SELECT item_id, text, base_text FROM cv_item_text WHERE entry_id = ?1 ORDER BY item_id")?;
    let mut title_stmt = conn.prepare("SELECT title_text, title_base FROM cv_entry WHERE id = ?1")?;
    let mut sections = Vec::with_capacity(rows.len());
    for (section_id, kind, title, included, page_break_before) in rows {
        let mut entries = Vec::new();
        for (entry_id, source_type, source_id) in section_entries(conn, &section_id)? {
            let hidden_items = hidden_stmt
                .query_map([&entry_id], |r| r.get(0))?
                .collect::<rusqlite::Result<Vec<String>>>()?;
            let item_texts = text_stmt
                .query_map([&entry_id], |r| Ok(ItemText { item_id: r.get(0)?, text: r.get(1)?, base: r.get(2)? }))?
                .collect::<rusqlite::Result<Vec<_>>>()?;
            let title_text = title_stmt.query_row([&entry_id], |r| {
                Ok(r.get::<_, Option<String>>(0)?.zip(r.get(1)?).map(|(text, base)| OwnText { text, base }))
            })?;
            entries.push(CvEntry { id: entry_id, source_type, source_id, hidden_items, item_texts, title_text });
        }
        sections.push(CvSection { kind: stored(SectionKind::parse(&kind))?, title, included, page_break_before, entries });
    }

    let template = stored(Template::parse(&template))?;
    let (font_size, margin_mm, accent, body_font, spacing, max_pages) = layout;
    let layout = CvLayout {
        font_size,
        margin_mm,
        accent,
        body_font: stored(BodyFont::parse(&body_font))?,
        spacing: stored(Spacing::parse(&spacing))?,
        max_pages,
    };
    Ok(Cv { id, title, offer, target_id, template, language, layout, texts, contacts, sections, created_at, updated_at })
}

/// Réglages lus tels qu'enregistrés (taille, marge, couleur, police, espacement, pages).
type StoredLayout = (f64, u8, String, String, String, u8);

fn write_layout(tx: &Connection, cv_id: &str, l: &CvLayout) -> Result<(), AppError> {
    tx.execute(
        "UPDATE cv_document SET font_size = ?2, margin_mm = ?3, accent = ?4, body_font = ?5, spacing = ?6, max_pages = ?7 WHERE id = ?1",
        params![cv_id, l.font_size, l.margin_mm, l.accent, l.body_font.as_str(), l.spacing.as_str(), l.max_pages],
    )?;
    Ok(())
}

fn insert_entry(tx: &Connection, section_id: &str, source_type: SourceType, source_id: &str, order: usize) -> Result<String, AppError> {
    let id = Uuid::now_v7().to_string();
    tx.execute(
        &format!("INSERT INTO cv_entry (id, section_id, {}, sort_order) VALUES (?1, ?2, ?3, ?4)", source_type.column()),
        params![id, section_id, source_id, order as i64],
    )?;
    Ok(id)
}

fn set_contacts(tx: &Connection, cv_id: &str, contacts: &[ContactKind]) -> Result<(), AppError> {
    tx.execute("DELETE FROM cv_contact WHERE cv_id = ?1", [cv_id])?;
    for kind in contacts {
        tx.execute("INSERT INTO cv_contact (cv_id, kind) VALUES (?1, ?2)", params![cv_id, kind.as_str()])?;
    }
    Ok(())
}

/// Sources proposées dans chaque rubrique d'un CV « à partir de tout le profil »,
/// dans l'ordre d'affichage du profil.
fn whole_profile(conn: &Connection, kind: SectionKind) -> Result<Vec<(SourceType, String)>, AppError> {
    let experiences = |projects: bool| -> Result<Vec<(SourceType, String)>, AppError> {
        Ok(experience::list(conn)?
            .into_iter()
            .filter(|e| is_project_kind(e.kind) == projects)
            .map(|e| (SourceType::Experience, e.id))
            .collect())
    };
    let mut sources = match kind {
        SectionKind::Summary => Vec::new(),
        SectionKind::Experience => experiences(false)?,
        SectionKind::Projects => {
            let mut v: Vec<_> = project::list(conn)?.into_iter().map(|p| (SourceType::Project, p.id)).collect();
            v.extend(experiences(true)?);
            v
        }
        SectionKind::Education => education::list(conn)?.into_iter().map(|e| (SourceType::Education, e.id)).collect(),
        SectionKind::Certifications => {
            certification::list(conn)?.into_iter().map(|c| (SourceType::Certification, c.id)).collect()
        }
        SectionKind::Skills => skill::list(conn)?.into_iter().map(|s| (SourceType::Skill, s.id)).collect(),
        SectionKind::Languages => language::list(conn)?.into_iter().map(|l| (SourceType::Language, l.id)).collect(),
    };
    sources.truncate(kind.max_entries());
    Ok(sources)
}

pub fn create(conn: &mut Connection, input: ValidCvCreate) -> Result<Cv, AppError> {
    let tx = conn.transaction()?;
    check_target(&tx, input.target_id.as_ref())?;
    let id = Uuid::now_v7();
    let cv_id = id.to_string();
    tx.execute(
        "INSERT INTO cv_document (id, title, target_id, template, language) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![cv_id, input.title, input.target_id.map(|t| t.to_string()), input.template.as_str(), input.language.as_str()],
    )?;
    write_layout(&tx, &cv_id, &CvLayout::default_for(input.template))?;
    set_contacts(&tx, &cv_id, &DEFAULT_CONTACTS)?;
    for (order, (kind, title)) in initial_sections(input.template, input.language).into_iter().enumerate() {
        let section_id = Uuid::now_v7().to_string();
        tx.execute(
            "INSERT INTO cv_section (id, cv_id, kind, title, included, sort_order) VALUES (?1, ?2, ?3, ?4, 1, ?5)",
            params![section_id, cv_id, kind.as_str(), title, order as i64],
        )?;
        if input.start == Start::Full {
            for (i, (source_type, source_id)) in whole_profile(&tx, kind)?.into_iter().enumerate() {
                insert_entry(&tx, &section_id, source_type, &source_id, i)?;
            }
        }
    }
    let cv = get(&tx, &id)?;
    tx.commit()?;
    Ok(cv)
}

impl From<&Cv> for CvInput {
    /// État enregistrable d'un CV, tel qu'il est stocké (duplication, versions).
    fn from(cv: &Cv) -> Self {
        Self {
            title: cv.title.clone(),
            target_id: cv.target_id.clone(),
            template: cv.template,
            language: cv.language,
            layout: cv.layout.clone(),
            texts: cv.texts.clone(),
            contacts: cv.contacts.clone(),
            sections: cv
                .sections
                .iter()
                .map(|s| SectionInput {
                    kind: s.kind,
                    title: s.title.clone(),
                    included: s.included,
                    page_break_before: s.page_break_before,
                    entries: s
                        .entries
                        .iter()
                        .map(|e| EntryInput {
                            source_type: e.source_type,
                            source_id: e.source_id.clone(),
                            hidden_items: e.hidden_items.clone(),
                            item_texts: e.item_texts.clone(),
                            title_text: e.title_text.clone(),
                        })
                        .collect(),
                })
                .collect(),
        }
    }
}

/// Titre d'une copie : « Copie de … », dans la limite de longueur.
fn copy_title(title: &str) -> String {
    format!("Copie de {title}").chars().take(TITLE_MAX).collect::<String>().trim_end().to_string()
}

/// Duplique un CV (L9, §5.1 et §5.3) : nouveau document indépendant, même
/// sélection, même ordre, même mise en page. Les versions ne sont pas copiées :
/// elles appartiennent à l'original.
pub fn duplicate(conn: &mut Connection, id: &Uuid) -> Result<Cv, AppError> {
    let tx = conn.transaction()?;
    let original = get(&tx, id)?;
    let mut input = CvInput::from(&original);
    input.title = copy_title(&original.title);
    let valid = input.validate().map_err(|e| {
        log::error!("CV enregistré invalide à la duplication : {e:?}");
        AppError::Storage
    })?;
    let cv = insert(&tx, &valid, original.offer.map(|o| o.id))?;
    tx.commit()?;
    Ok(cv)
}

/// Crée un CV préparé pour une offre (L20), avec tout son contenu : une seule
/// transaction, donc jamais de CV à moitié rempli.
pub fn create_for_offer(conn: &mut Connection, offer_id: &Uuid, valid: ValidCv) -> Result<Cv, AppError> {
    let tx = conn.transaction()?;
    let offer_id = offer_id.to_string();
    if !tx.query_row("SELECT EXISTS (SELECT 1 FROM job_offer WHERE id = ?1)", [&offer_id], |r| r.get::<_, bool>(0))? {
        return Err(AppError::NotFound);
    }
    let cv = insert(&tx, &valid, Some(offer_id))?;
    tx.commit()?;
    Ok(cv)
}

/// Nouveau CV rempli avec un état complet.
fn insert(tx: &Connection, valid: &ValidCv, offer_id: Option<String>) -> Result<Cv, AppError> {
    let new_id = Uuid::now_v7();
    let cv_id = new_id.to_string();
    check_target(tx, valid.target_id.as_ref())?;
    tx.execute(
        "INSERT INTO cv_document (id, title, target_id, template, offer_id) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![cv_id, valid.title, valid.target_id.map(|t| t.to_string()), valid.template.as_str(), offer_id],
    )?;
    for (order, (kind, title)) in initial_sections(valid.template, valid.language).into_iter().enumerate() {
        tx.execute(
            "INSERT INTO cv_section (id, cv_id, kind, title, included, sort_order) VALUES (?1, ?2, ?3, ?4, 1, ?5)",
            params![Uuid::now_v7().to_string(), cv_id, kind.as_str(), title, order as i64],
        )?;
    }
    write(tx, &new_id, valid)?;
    get(tx, &new_id)
}

/// Enregistre l'état complet du CV en une transaction. Les entrées conservées
/// gardent leur identifiant (les reformulations s'y rattacheront).
pub fn save(conn: &mut Connection, id: &Uuid, input: ValidCv) -> Result<Cv, AppError> {
    let tx = conn.transaction()?;
    write(&tx, id, &input)?;
    let cv = get(&tx, id)?;
    tx.commit()?;
    Ok(cv)
}

fn write(tx: &Connection, id: &Uuid, input: &ValidCv) -> Result<(), AppError> {
    let cv_id = id.to_string();
    check_target(tx, input.target_id.as_ref())?;
    let changed = tx.execute(
        "UPDATE cv_document SET title = ?2, target_id = ?3, template = ?4, language = ?5, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?1",
        params![cv_id, input.title, input.target_id.map(|t| t.to_string()), input.template.as_str(), input.language.as_str()],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound);
    }
    write_layout(tx, &cv_id, &input.layout)?;
    let (headline, summary) = (input.texts.headline.as_ref(), input.texts.summary.as_ref());
    tx.execute(
        "UPDATE cv_document SET headline_text = ?2, headline_base = ?3, summary_text = ?4, summary_base = ?5 WHERE id = ?1",
        params![cv_id, headline.map(|t| &t.text), headline.map(|t| &t.base), summary.map(|t| &t.text), summary.map(|t| &t.base)],
    )?;

    // Les sources et les éléments masqués doivent exister (et l'élément
    // appartenir à l'expérience) : sinon rien n'est enregistré.
    for s in &input.sections {
        for e in &s.entries {
            if !exists(tx, e.source_type.table(), &e.source_id)? {
                return Err(invalid("entries", "unknown_source"));
            }
            let items = e.hidden_items.iter().map(|i| (i, "hiddenItems")).chain(e.item_texts.iter().map(|(i, _)| (i, "itemTexts")));
            for (item, field) in items {
                let belongs: bool = tx.query_row(
                    "SELECT EXISTS (SELECT 1 FROM experience_item WHERE id = ?1 AND experience_id = ?2)",
                    params![item.to_string(), e.source_id.to_string()],
                    |r| r.get(0),
                )?;
                if !belongs {
                    return Err(invalid(field, "unknown_item"));
                }
            }
        }
    }

    set_contacts(tx, &cv_id, &input.contacts)?;

    for (order, s) in input.sections.iter().enumerate() {
        let section_id: String = tx
            .query_row("SELECT id FROM cv_section WHERE cv_id = ?1 AND kind = ?2", params![cv_id, s.kind.as_str()], |r| r.get(0))
            .optional()?
            .ok_or_else(|| {
                log::error!("rubrique absente d'un CV");
                AppError::Storage
            })?;
        tx.execute(
            "UPDATE cv_section SET title = ?2, included = ?3, sort_order = ?4, page_break_before = ?5 WHERE id = ?1",
            params![section_id, s.title, s.included, order as i64, s.page_break_before],
        )?;

        let wanted: HashSet<(SourceType, String)> =
            s.entries.iter().map(|e| (e.source_type, e.source_id.to_string())).collect();
        let mut existing = HashMap::new();
        for (entry_id, source_type, source_id) in section_entries(tx, &section_id)? {
            if wanted.contains(&(source_type, source_id.clone())) {
                existing.insert((source_type, source_id), entry_id);
            } else {
                tx.execute("DELETE FROM cv_entry WHERE id = ?1", [entry_id])?;
            }
        }

        for (i, e) in s.entries.iter().enumerate() {
            let source_id = e.source_id.to_string();
            let entry_id = match existing.get(&(e.source_type, source_id.clone())) {
                Some(entry_id) => {
                    tx.execute("UPDATE cv_entry SET sort_order = ?2 WHERE id = ?1", params![entry_id, i as i64])?;
                    entry_id.clone()
                }
                None => insert_entry(tx, &section_id, e.source_type, &source_id, i)?,
            };
            tx.execute("DELETE FROM cv_hidden_item WHERE entry_id = ?1", [&entry_id])?;
            for item in &e.hidden_items {
                tx.execute("INSERT INTO cv_hidden_item (entry_id, item_id) VALUES (?1, ?2)", params![entry_id, item.to_string()])?;
            }
            let title = e.title_text.as_ref();
            tx.execute(
                "UPDATE cv_entry SET title_text = ?2, title_base = ?3 WHERE id = ?1",
                params![entry_id, title.map(|t| &t.text), title.map(|t| &t.base)],
            )?;
            tx.execute("DELETE FROM cv_item_text WHERE entry_id = ?1", [&entry_id])?;
            for (item, own) in &e.item_texts {
                tx.execute(
                    "INSERT INTO cv_item_text (entry_id, item_id, text, base_text) VALUES (?1, ?2, ?3, ?4)",
                    params![entry_id, item.to_string(), own.text, own.base],
                )?;
            }
        }
    }
    Ok(())
}

pub fn delete(conn: &Connection, id: &str) -> Result<(), AppError> {
    delete_row(conn, "cv_document", id)
}

#[cfg(test)]
mod tests {
    use serde::de::DeserializeOwned;
    use serde_json::json;

    use super::*;
    use crate::db::{experience::ExperienceInput, job_target::JobTargetInput, open_in_memory};

    fn input<T: DeserializeOwned>(value: serde_json::Value) -> T {
        serde_json::from_value(value).expect("entrée de test")
    }

    struct Profile {
        job: experience::Experience,
        side_project: String,
        project: String,
        education: String,
        certification: String,
        skill: String,
        language: String,
    }

    fn profile(conn: &mut Connection) -> Profile {
        let exp = |kind: &str, title: &str| -> ExperienceInput {
            input(json!({
                "kind": kind, "title": title, "organization": "Société fictive",
                "items": [{ "kind": "mission", "text": "Mission A" }, { "kind": "result", "text": "Résultat B" }]
            }))
        };
        let job = experience::create(conn, exp("job", "Technicien").validate().unwrap()).unwrap();
        let side_project = experience::create(conn, exp("personal_project", "Laboratoire").validate().unwrap()).unwrap().id;
        let project = project::create(conn, input::<project::ProjectInput>(json!({ "name": "Outil GRC", "kind": "personal" })).validate().unwrap())
            .unwrap()
            .id;
        let education = education::create(
            conn,
            input::<education::EducationInput>(json!({ "institution": "École fictive", "status": "in_progress" })).validate().unwrap(),
        )
        .unwrap()
        .id;
        let certification = certification::create(
            conn,
            input::<certification::CertificationInput>(json!({ "name": "Certification fictive", "status": "in_progress" })).validate().unwrap(),
        )
        .unwrap()
        .id;
        let skill = skill::create(
            conn,
            input::<skill::SkillInput>(json!({ "name": "Analyse de risques", "category": "business", "masteryStatus": "theoretical" }))
                .validate()
                .unwrap(),
        )
        .unwrap()
        .id;
        let language = language::create(conn, input::<language::LanguageInput>(json!({ "name": "Anglais" })).validate().unwrap()).unwrap().id;
        Profile { job, side_project, project, education, certification, skill, language }
    }

    fn create_cv(conn: &mut Connection, start: &str) -> Cv {
        create(conn, input::<CvCreateInput>(json!({ "title": "CV Analyste GRC — Stage", "start": start })).validate().unwrap()).unwrap()
    }

    /// Entrée d'enregistrement reprenant l'état lu (pour le modifier ensuite).
    fn as_input(cv: &Cv) -> serde_json::Value {
        json!({
            "title": cv.title,
            "targetId": cv.target_id,
            "template": cv.template,
            "language": cv.language,
            "layout": cv.layout,
            "texts": cv.texts,
            "contacts": cv.contacts,
            "sections": cv.sections.iter().map(|s| json!({
                "kind": s.kind, "title": s.title, "included": s.included, "pageBreakBefore": s.page_break_before,
                "entries": s.entries.iter().map(|e| json!({
                    "sourceType": e.source_type, "sourceId": e.source_id, "hiddenItems": e.hidden_items, "itemTexts": e.item_texts,
                    "titleText": e.title_text
                })).collect::<Vec<_>>()
            })).collect::<Vec<_>>()
        })
    }

    fn save_json(conn: &mut Connection, cv: &Cv, value: serde_json::Value) -> Result<Cv, AppError> {
        let id = parse_id(&cv.id).unwrap();
        input::<CvInput>(value).validate().and_then(|v| save(conn, &id, v))
    }

    fn section(cv: &Cv, kind: SectionKind) -> &CvSection {
        cv.sections.iter().find(|s| s.kind == kind).unwrap()
    }

    fn sources(cv: &Cv, kind: SectionKind) -> Vec<String> {
        section(cv, kind).entries.iter().map(|e| e.source_id.clone()).collect()
    }

    /// CV avec un intitulé, une présentation et une mission qui lui sont propres.
    fn with_own_texts(conn: &mut Connection, p: &Profile) -> Cv {
        let cv = create_cv(conn, "full");
        let mut v = as_input(&cv);
        v["texts"] = json!({ "headline": { "text": " Analyste GRC ", "base": "" }, "summary": { "text": "Pour ce poste", "base": "Avant" } });
        v["sections"][1]["entries"][0]["itemTexts"] = json!([{ "itemId": p.job.items[0].id, "text": "Mission reformulée", "base": "Mission A" }]);
        save_json(conn, &cv, v).unwrap()
    }

    #[test]
    fn textes_propres_enregistres_copies_et_retires_sans_toucher_au_profil() {
        let mut conn = open_in_memory();
        let p = profile(&mut conn);
        let cv = with_own_texts(&mut conn, &p);
        assert_eq!(cv.texts.headline, Some(OwnText { text: "Analyste GRC".into(), base: String::new() }));
        assert_eq!(cv.texts.summary.as_ref().unwrap().text, "Pour ce poste");
        let texts = &section(&cv, SectionKind::Experience).entries[0].item_texts;
        assert_eq!(texts, &[ItemText { item_id: p.job.items[0].id.clone(), text: "Mission reformulée".into(), base: "Mission A".into() }]);

        // Le profil est intact ; un autre CV aussi ; une copie les reprend.
        assert_eq!(experience::list(&conn).unwrap().iter().find(|e| e.id == p.job.id).unwrap().items, p.job.items);
        assert_eq!(profile::get(&conn).unwrap().headline, None);
        assert_eq!(create_cv(&mut conn, "full").texts, CvTexts::default());
        let copy = duplicate(&mut conn, &parse_id(&cv.id).unwrap()).unwrap();
        assert_eq!(copy.texts, cv.texts);
        assert_eq!(&section(&copy, SectionKind::Experience).entries[0].item_texts, texts);

        let mut v = as_input(&cv);
        v["texts"] = json!({});
        v["sections"][1]["entries"][0]["itemTexts"] = json!([]);
        let back = save_json(&mut conn, &cv, v).unwrap();
        assert_eq!(back.texts, CvTexts::default());
        assert!(section(&back, SectionKind::Experience).entries[0].item_texts.is_empty());
        assert_eq!(get(&conn, &parse_id(&copy.id).unwrap()).unwrap().texts, cv.texts, "la copie est indépendante");
    }

    #[test]
    fn cv_cree_pour_une_offre_puis_offre_supprimee() {
        let mut conn = open_in_memory();
        profile(&mut conn);
        let offer = Uuid::now_v7();
        conn.execute("INSERT INTO job_offer (id, title, source, text) VALUES (?1, 'Analyste fictif', 'text', 'Texte')", [offer.to_string()]).unwrap();
        let base = create_cv(&mut conn, "full");
        let mut v = as_input(&base);
        v["title"] = json!("CV ciblé");
        v["sections"][1]["entries"] = json!([]);
        let valid = |v: &serde_json::Value| input::<CvInput>(v.clone()).validate().unwrap();

        let cv = create_for_offer(&mut conn, &offer, valid(&v)).unwrap();
        assert_ne!(cv.id, base.id);
        assert_eq!(cv.offer, Some(CvOffer { id: offer.to_string(), title: "Analyste fictif".into() }));
        assert_eq!(as_input(&cv), v, "exactement le contenu retenu");
        assert_eq!(list(&conn).unwrap()[0].offer_title.as_deref(), Some("Analyste fictif"));
        assert!(list(&conn).unwrap()[0].offer_id.is_some());
        assert_eq!(duplicate(&mut conn, &parse_id(&cv.id).unwrap()).unwrap().offer, cv.offer);

        // Refus : offre inconnue ou source inconnue, sans laisser de CV à moitié créé.
        let before = list(&conn).unwrap().len();
        assert_eq!(create_for_offer(&mut conn, &Uuid::now_v7(), valid(&v)), Err(AppError::NotFound));
        v["sections"][1]["entries"] = json!([{ "sourceType": "experience", "sourceId": Uuid::now_v7().to_string() }]);
        assert_eq!(create_for_offer(&mut conn, &offer, valid(&v)), Err(invalid("entries", "unknown_source")));
        assert_eq!(list(&conn).unwrap().len(), before);

        conn.execute("DELETE FROM job_offer", []).unwrap();
        assert_eq!(get(&conn, &parse_id(&cv.id).unwrap()).unwrap().offer, None);
    }

    #[test]
    fn textes_propres_invalides_refuses_sans_rien_changer() {
        let mut conn = open_in_memory();
        let p = profile(&mut conn);
        let cv = with_own_texts(&mut conn, &p);
        let item = |id: &str, text: &str, base: &str| json!([{ "itemId": id, "text": text, "base": base }]);
        let ok = p.job.items[0].id.as_str();
        let twice = json!([{ "itemId": ok, "text": "a", "base": "b" }, { "itemId": ok, "text": "c", "base": "b" }]);
        let other = experience::list(&conn).unwrap().into_iter().find(|e| e.id == p.side_project).unwrap().items[0].id.clone();
        for (value, code) in [
            (item(ok, "  ", "Mission A"), "required"),
            (item(ok, &"x".repeat(501), "Mission A"), "too_long"),
            (item(ok, "Texte", ""), "invalid"),
            (item("pas-un-id", "Texte", "Mission A"), "invalid"),
            (twice, "invalid"),
            (item(&other, "Texte", "Mission A"), "unknown_item"),
        ] {
            let mut v = as_input(&cv);
            v["sections"][1]["entries"][0]["itemTexts"] = value;
            assert_eq!(save_json(&mut conn, &cv, v), Err(invalid("itemTexts", code)));
        }
        let mut v = as_input(&cv);
        v["texts"]["headline"]["text"] = json!("");
        assert_eq!(save_json(&mut conn, &cv, v), Err(invalid("headline", "required")));
        let mut v = as_input(&cv);
        v["texts"]["summary"]["text"] = json!("x".repeat(2001));
        assert_eq!(save_json(&mut conn, &cv, v), Err(invalid("careerSummary", "too_long")));
        assert_eq!(get(&conn, &parse_id(&cv.id).unwrap()).unwrap(), cv);
    }

    #[test]
    fn supprimer_un_element_du_profil_retire_son_texte_propre() {
        let mut conn = open_in_memory();
        let p = profile(&mut conn);
        let cv = with_own_texts(&mut conn, &p);
        conn.execute("DELETE FROM experience_item WHERE id = ?1", [&p.job.items[0].id]).unwrap();
        let after = get(&conn, &parse_id(&cv.id).unwrap()).unwrap();
        assert!(section(&after, SectionKind::Experience).entries[0].item_texts.is_empty());
    }

    #[test]
    fn etat_enregistre_avant_l19_toujours_lisible() {
        let mut conn = open_in_memory();
        profile(&mut conn);
        let cv = create_cv(&mut conn, "full");
        let mut old = as_input(&cv);
        old.as_object_mut().unwrap().remove("texts");
        for s in old["sections"].as_array_mut().unwrap() {
            for e in s["entries"].as_array_mut().unwrap() {
                e.as_object_mut().unwrap().remove("itemTexts");
            }
        }
        assert_eq!(input::<CvInput>(old), CvInput::from(&cv));
    }

    #[test]
    fn cree_un_cv_a_partir_de_tout_le_profil() {
        let mut conn = open_in_memory();
        let p = profile(&mut conn);
        let cv = create_cv(&mut conn, "full");

        let kinds: Vec<_> = cv.sections.iter().map(|s| s.kind).collect();
        assert_eq!(kinds, DEFAULT_SECTIONS.map(|(k, _, _)| k).to_vec());
        assert!(cv.sections.iter().all(|s| s.included));
        assert_eq!(cv.contacts, DEFAULT_CONTACTS.to_vec());
        assert_eq!(sources(&cv, SectionKind::Experience), vec![p.job.id.clone()]);
        // Le projet personnel saisi comme expérience va dans « Projets » (D-021).
        assert_eq!(sources(&cv, SectionKind::Projects), vec![p.project, p.side_project]);
        assert_eq!(sources(&cv, SectionKind::Education), vec![p.education]);
        assert_eq!(sources(&cv, SectionKind::Certifications), vec![p.certification]);
        assert_eq!(sources(&cv, SectionKind::Skills), vec![p.skill]);
        assert_eq!(sources(&cv, SectionKind::Languages), vec![p.language]);
        assert!(section(&cv, SectionKind::Summary).entries.is_empty());
        assert_eq!(list(&conn).unwrap().len(), 1);
    }

    #[test]
    fn le_modele_est_choisi_a_la_creation_et_modifiable() {
        let mut conn = open_in_memory();
        let p = profile(&mut conn);
        let ats = create_cv(&mut conn, "full");
        assert_eq!(ats.template, Template::AtsMinimal, "modèle par défaut");

        // « Étudiant / Junior » : formation et projets d'abord, contenu identique.
        let junior = create(
            &mut conn,
            input::<CvCreateInput>(json!({ "title": "CV junior", "template": "junior", "start": "full" })).validate().unwrap(),
        )
        .unwrap();
        assert_eq!(junior.template, Template::Junior);
        assert_eq!(junior.sections.iter().map(|s| s.kind).collect::<Vec<_>>(), JUNIOR_ORDER.to_vec());
        assert_eq!(sources(&junior, SectionKind::Experience), vec![p.job.id.clone()]);

        // Changer de modèle ne touche ni l'ordre ni le contenu.
        let mut value = as_input(&ats);
        value["template"] = json!("modern");
        let saved = save_json(&mut conn, &ats, value).unwrap();
        assert_eq!(saved.template, Template::Modern);
        assert_eq!(saved.sections, ats.sections);
        let listed = list(&conn).unwrap();
        assert!(listed.iter().any(|c| c.id == ats.id && c.template == Template::Modern));

        // Valeur inconnue ou absente : refusée, rien n'est écrit.
        for template in [json!("fancy"), serde_json::Value::Null] {
            let mut value = as_input(&ats);
            value["template"] = template;
            assert!(serde_json::from_value::<CvInput>(value).is_err());
        }
        let mut value = as_input(&ats);
        value.as_object_mut().unwrap().remove("template");
        assert!(serde_json::from_value::<CvInput>(value).is_err(), "le modèle est exigé à l'enregistrement");
        assert!(serde_json::from_value::<CvCreateInput>(json!({ "title": "A", "template": "fancy", "start": "full" })).is_err());
        assert_eq!(get(&conn, &parse_id(&ats.id).unwrap()).unwrap().template, Template::Modern);
    }

    #[test]
    fn la_mise_en_page_et_les_sauts_de_page_sont_enregistres() {
        let mut conn = open_in_memory();
        profile(&mut conn);
        let cv = create_cv(&mut conn, "full");
        assert_eq!(cv.layout, CvLayout::default_for(Template::AtsMinimal));
        assert_eq!(cv.layout.max_pages, 2);
        assert!(cv.sections.iter().all(|s| !s.page_break_before));
        let junior = create(
            &mut conn,
            input::<CvCreateInput>(json!({ "title": "Junior", "template": "junior", "start": "empty" })).validate().unwrap(),
        )
        .unwrap();
        assert_eq!(junior.layout.max_pages, 1, "le modèle Junior vise une page");

        let mut value = as_input(&cv);
        value["layout"] = json!({ "fontSize": 11.5, "marginMm": 15, "accent": "#7a2335", "bodyFont": "serif", "spacing": "compact", "maxPages": 1 });
        value["sections"][3]["pageBreakBefore"] = json!(true);
        let saved = save_json(&mut conn, &cv, value).unwrap();
        assert_eq!(
            saved.layout,
            CvLayout { font_size: 11.5, margin_mm: 15, accent: "#7a2335".into(), body_font: BodyFont::Serif, spacing: Spacing::Compact, max_pages: 1 }
        );
        assert!(saved.sections[3].page_break_before);
        assert_eq!(saved.sections.iter().filter(|s| s.page_break_before).count(), 1);

        // Valeurs hors des listes proposées : refusées, rien n'est écrit.
        for (field, bad) in [
            ("fontSize", json!(10.25)),
            ("fontSize", json!(20)),
            ("marginMm", json!(5)),
            ("accent", json!("#ff00ff")),
            ("accent", json!("red; evil")),
            ("maxPages", json!(3)),
        ] {
            let mut value = as_input(&saved);
            value["layout"][field] = bad;
            assert_eq!(save_json(&mut conn, &saved, value), Err(invalid("layout", "invalid")), "{field}");
        }
        for (field, bad) in [("bodyFont", json!("comic")), ("spacing", json!("huge")), ("lineHeight", json!(2))] {
            let mut value = as_input(&saved);
            value["layout"][field] = bad;
            assert!(serde_json::from_value::<CvInput>(value).is_err(), "{field}");
        }
        assert_eq!(get(&conn, &parse_id(&cv.id).unwrap()).unwrap().layout.font_size, 11.5);
    }

    #[test]
    fn dupliquer_cree_une_copie_independante() {
        let mut conn = open_in_memory();
        let ids = profile(&mut conn);
        let cv = create_cv(&mut conn, "full");
        // L'état lu se convertit fidèlement en entrée d'enregistrement.
        assert_eq!(serde_json::to_value(CvInput::from(&cv)).unwrap(), as_input(&cv));

        let mut value = as_input(&cv);
        value["layout"]["accent"] = json!("#1d5c45");
        value["sections"][2]["pageBreakBefore"] = json!(true);
        value["sections"][0]["included"] = json!(false);
        value["contacts"] = json!(["email", "github"]);
        let cv = save_json(&mut conn, &cv, value).unwrap();

        let copy = duplicate(&mut conn, &parse_id(&cv.id).unwrap()).unwrap();
        assert_ne!(copy.id, cv.id);
        assert_eq!(copy.title, "Copie de CV Analyste GRC — Stage");
        let mut same = as_input(&copy);
        same["title"] = json!(cv.title);
        assert_eq!(same, as_input(&cv), "même sélection, même ordre, même mise en page");
        let entry_ids = |c: &Cv| c.sections.iter().flat_map(|s| s.entries.iter().map(|e| e.id.clone())).collect::<HashSet<_>>();
        assert!(entry_ids(&copy).is_disjoint(&entry_ids(&cv)), "nouvelles entrées, pas de partage");

        // Modifier la copie ne touche pas l'original, et inversement.
        let mut value = as_input(&copy);
        value["sections"][1]["entries"] = json!([]);
        value["layout"]["fontSize"] = json!(9.5);
        save_json(&mut conn, &copy, value).unwrap();
        let original = get(&conn, &parse_id(&cv.id).unwrap()).unwrap();
        assert_eq!(original, cv);
        delete(&conn, &cv.id).unwrap();
        let copy = get(&conn, &parse_id(&copy.id).unwrap()).unwrap();
        assert_eq!(copy.layout.font_size, 9.5);
        // La copie suit toujours le profil (sélection, pas copie du contenu).
        assert!(sources(&copy, SectionKind::Skills).contains(&ids.skill));

        // Titre long : « Copie de » reste dans la limite.
        let long = create(&mut conn, input::<CvCreateInput>(json!({ "title": "x".repeat(TITLE_MAX), "start": "empty" })).validate().unwrap()).unwrap();
        let long_copy = duplicate(&mut conn, &parse_id(&long.id).unwrap()).unwrap();
        assert_eq!(long_copy.title.chars().count(), TITLE_MAX);
        assert!(long_copy.title.starts_with("Copie de x"));
        assert_eq!(duplicate(&mut conn, &Uuid::now_v7()), Err(AppError::NotFound));
    }

    #[test]
    fn cree_un_cv_vide() {
        let mut conn = open_in_memory();
        profile(&mut conn);
        let cv = create_cv(&mut conn, "empty");
        assert_eq!(cv.sections.len(), 7);
        assert!(cv.sections.iter().all(|s| s.entries.is_empty()));
    }

    #[test]
    fn enregistre_ordre_selection_coordonnees_et_elements_masques() {
        let mut conn = open_in_memory();
        let p = profile(&mut conn);
        let cv = create_cv(&mut conn, "full");
        let kept_skill_entry = section(&cv, SectionKind::Skills).entries[0].id.clone();
        let item = p.job.items[1].id.clone();

        let mut value = as_input(&cv);
        value["title"] = json!("  CV Assistant RSSI  ");
        value["contacts"] = json!(["github", "email"]);
        let sections = value["sections"].as_array_mut().unwrap();
        sections.swap(1, 2); // Formation avant Expérience
        sections[3]["included"] = json!(false); // Projets retirés
        sections[3]["title"] = json!("Réalisations");
        sections[2]["entries"][0]["hiddenItems"] = json!([item]);
        let projects = sections[3]["entries"].as_array_mut().unwrap();
        projects.reverse();
        let saved = save_json(&mut conn, &cv, value).unwrap();

        assert_eq!(saved.title, "CV Assistant RSSI");
        assert_eq!(saved.contacts, vec![ContactKind::Email, ContactKind::Github]);
        assert_eq!(saved.sections[1].kind, SectionKind::Education);
        let projects = section(&saved, SectionKind::Projects);
        assert!(!projects.included);
        assert_eq!(projects.title, "Réalisations");
        assert_eq!(sources(&saved, SectionKind::Projects), vec![p.side_project, p.project]);
        assert_eq!(section(&saved, SectionKind::Experience).entries[0].hidden_items, vec![item]);
        // Une entrée conservée garde son identifiant.
        assert_eq!(section(&saved, SectionKind::Skills).entries[0].id, kept_skill_entry);
        assert_eq!(get(&conn, &parse_id(&cv.id).unwrap()).unwrap(), saved);
    }

    #[test]
    fn retire_et_ajoute_des_entrees() {
        let mut conn = open_in_memory();
        let p = profile(&mut conn);
        let cv = create_cv(&mut conn, "empty");
        let mut value = as_input(&cv);
        value["sections"][1]["entries"] = json!([{ "sourceType": "experience", "sourceId": p.job.id }]);
        let saved = save_json(&mut conn, &cv, value).unwrap();
        assert_eq!(sources(&saved, SectionKind::Experience), vec![p.job.id.clone()]);

        let mut value = as_input(&saved);
        value["sections"][1]["entries"] = json!([]);
        value["sections"][3]["entries"] = json!([{ "sourceType": "experience", "sourceId": p.job.id }]);
        let moved = save_json(&mut conn, &saved, value).unwrap();
        assert!(sources(&moved, SectionKind::Experience).is_empty());
        assert_eq!(sources(&moved, SectionKind::Projects), vec![p.job.id]);
    }

    #[test]
    fn refuse_un_etat_incoherent_sans_rien_enregistrer() {
        let mut conn = open_in_memory();
        let p = profile(&mut conn);
        let other = experience::create(
            &mut conn,
            input::<ExperienceInput>(json!({ "kind": "job", "title": "Autre", "items": [{ "kind": "mission", "text": "X" }] })).validate().unwrap(),
        )
        .unwrap();
        let cv = create_cv(&mut conn, "full");
        let before = get(&conn, &parse_id(&cv.id).unwrap()).unwrap();

        let attempt = |conn: &mut Connection, change: &dyn Fn(&mut serde_json::Value)| {
            let mut value = as_input(&cv);
            value["title"] = json!("Modifié");
            change(&mut value);
            save_json(conn, &cv, value)
        };
        type Change<'a> = Box<dyn Fn(&mut serde_json::Value) + 'a>;
        let cases: Vec<(&str, Change<'_>, AppError)> = vec![
            ("titre vide", Box::new(|v| v["title"] = json!("  ")), invalid("title", "required")),
            ("rubrique manquante", Box::new(|v| { v["sections"].as_array_mut().unwrap().pop(); }), invalid("sections", "invalid")),
            ("rubrique en double", Box::new(|v| v["sections"][6]["kind"] = json!("summary")), invalid("sections", "invalid")),
            ("titre de rubrique vide", Box::new(|v| v["sections"][0]["title"] = json!("")), invalid("sectionTitle", "required")),
            ("coordonnée en double", Box::new(|v| v["contacts"] = json!(["email", "email"])), invalid("contacts", "duplicate")),
            (
                "mauvaise rubrique",
                Box::new(|v| v["sections"][5]["entries"] = json!([{ "sourceType": "language", "sourceId": p.language }])),
                invalid("entries", "wrong_section"),
            ),
            (
                "compétence dans les langues",
                Box::new(|v| v["sections"][6]["entries"] = json!([{ "sourceType": "skill", "sourceId": p.skill }])),
                invalid("entries", "wrong_section"),
            ),
            (
                "entrée dans le profil (résumé)",
                Box::new(|v| v["sections"][0]["entries"] = json!([{ "sourceType": "skill", "sourceId": p.skill }])),
                invalid("entries", "wrong_section"),
            ),
            (
                "même expérience dans deux rubriques",
                Box::new(|v| v["sections"][3]["entries"] = json!([{ "sourceType": "experience", "sourceId": p.job.id }])),
                invalid("entries", "duplicate"),
            ),
            (
                "source inconnue",
                Box::new(|v| v["sections"][5]["entries"] = json!([{ "sourceType": "skill", "sourceId": Uuid::now_v7().to_string() }])),
                invalid("entries", "unknown_source"),
            ),
            (
                "élément d'une autre expérience",
                Box::new(|v| {
                    v["sections"][1]["entries"] =
                        json!([{ "sourceType": "experience", "sourceId": p.job.id, "hiddenItems": [other.items[0].id] }]);
                }),
                invalid("hiddenItems", "unknown_item"),
            ),
            (
                "élément masqué hors expérience",
                Box::new(|v| v["sections"][5]["entries"][0]["hiddenItems"] = json!([other.items[0].id])),
                invalid("hiddenItems", "invalid"),
            ),
            ("objectif inconnu", Box::new(|v| v["targetId"] = json!(Uuid::now_v7().to_string())), invalid("targetId", "not_found")),
            ("objectif mal formé", Box::new(|v| v["targetId"] = json!("abc")), invalid("targetId", "invalid")),
        ];
        for (name, change, expected) in cases {
            assert_eq!(attempt(&mut conn, &*change), Err(expected), "{name}");
            assert_eq!(get(&conn, &parse_id(&cv.id).unwrap()).unwrap(), before, "{name} : rien ne doit changer");
        }
    }

    #[test]
    fn refuse_les_champs_inconnus_et_les_cv_inexistants() {
        assert!(serde_json::from_value::<CvCreateInput>(json!({ "title": "A", "start": "full", "photo": true })).is_err());
        assert!(serde_json::from_value::<CvCreateInput>(json!({ "title": "A", "start": "tout" })).is_err());
        let mut conn = open_in_memory();
        let cv = create_cv(&mut conn, "empty");
        let value = as_input(&cv);
        let missing = Uuid::now_v7();
        assert_eq!(save(&mut conn, &missing, input::<CvInput>(value).validate().unwrap()), Err(AppError::NotFound));
        assert_eq!(get(&conn, &missing), Err(AppError::NotFound));
        assert_eq!(delete(&conn, &missing.to_string()), Err(AppError::NotFound));
    }

    #[test]
    fn suit_le_profil_quand_une_source_est_supprimee() {
        let mut conn = open_in_memory();
        let p = profile(&mut conn);
        let target = crate::db::job_target::create(&mut conn, JobTargetInput { title: "Analyste GRC".into(), ..Default::default() }.validate().unwrap())
            .unwrap();
        let cv = create(
            &mut conn,
            input::<CvCreateInput>(json!({ "title": "CV", "targetId": target.id, "start": "full" })).validate().unwrap(),
        )
        .unwrap();
        assert_eq!(list(&conn).unwrap()[0].target_title.as_deref(), Some("Analyste GRC"));

        let mut value = as_input(&cv);
        value["sections"][1]["entries"][0]["hiddenItems"] = json!([p.job.items[0].id]);
        save_json(&mut conn, &cv, value).unwrap();

        let id = parse_id(&cv.id).unwrap();
        // Élément supprimé du profil : il disparaît des éléments masqués.
        let mut job: ExperienceInput = input(json!({ "kind": "job", "title": "Technicien",
            "items": [{ "id": p.job.items[1].id, "kind": "result", "text": "Résultat B" }] }));
        job.organization = Some("Société fictive".into());
        experience::update(&mut conn, &p.job.id, job.validate().unwrap()).unwrap();
        assert!(section(&get(&conn, &id).unwrap(), SectionKind::Experience).entries[0].hidden_items.is_empty());

        // Entrée supprimée du profil : elle disparaît du CV ; objectif supprimé : lien retiré.
        skill::delete(&conn, &p.skill).unwrap();
        crate::db::job_target::delete(&conn, &parse_id(&target.id).unwrap()).unwrap();
        let after = get(&conn, &id).unwrap();
        assert!(section(&after, SectionKind::Skills).entries.is_empty());
        assert_eq!(after.target_id, None);
        // L'état relu s'enregistre tel quel.
        assert!(save_json(&mut conn, &after, as_input(&after)).is_ok());
    }

    #[test]
    fn supprimer_un_cv_supprime_sa_structure() {
        let mut conn = open_in_memory();
        profile(&mut conn);
        let cv = create_cv(&mut conn, "full");
        delete(&conn, &cv.id).unwrap();
        for table in ["cv_document", "cv_contact", "cv_section", "cv_entry", "cv_hidden_item"] {
            let count: i64 = conn.query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0)).unwrap();
            assert_eq!(count, 0, "{table}");
        }
        assert_eq!(skill::list(&conn).unwrap().len(), 1, "le profil n'est pas touché");
    }
}
