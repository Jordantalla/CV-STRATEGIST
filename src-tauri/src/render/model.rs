//! Données d'entrée d'un rendu de CV : le contenu déjà résolu (textes finaux)
//! et les réglages de mise en page. Non fiables tant que `validate` n'a pas réussi.

use serde::{Deserialize, Serialize};

use crate::error::AppError;

const NAME_MAX: usize = 120;
const LINE_MAX: usize = 300;
const TEXT_MAX: usize = 3000;
const SECTIONS_MAX: usize = 30;
const ENTRIES_MAX: usize = 60;
/// Égal au nombre maximal d'éléments détaillés d'une expérience (`db::experience::ITEMS_MAX`).
const BULLETS_MAX: usize = 30;
const ITEMS_MAX: usize = 80;
const CONTACTS_MAX: usize = 10;

/// Modèle de mise en page (D-022). Chaque valeur correspond à un fichier
/// `templates/<valeur>.typ` ; le même contenu se rend avec n'importe lequel.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Template {
    #[default]
    AtsMinimal,
    Modern,
    Junior,
    /// Modèles 4 à 7 du cahier des charges (§6, L30).
    Technical,
    Management,
    Experienced,
    International,
}

impl Template {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::AtsMinimal => "ats_minimal",
            Self::Modern => "modern",
            Self::Junior => "junior",
            Self::Technical => "technical",
            Self::Management => "management",
            Self::Experienced => "experienced",
            Self::International => "international",
        }
    }

    pub const ALL: [Self; 7] =
        [Self::AtsMinimal, Self::Modern, Self::Junior, Self::Technical, Self::Management, Self::Experienced, Self::International];

    pub fn parse(value: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|t| t.as_str() == value)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CvRenderData {
    /// Absent : modèle par défaut (« ATS minimaliste »).
    #[serde(default)]
    pub template: Template,
    pub lang: String,
    pub person: Person,
    pub layout: Layout,
    pub sections: Vec<Section>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Person {
    pub name: String,
    pub headline: Option<String>,
    pub contacts: Vec<String>,
}

/// Réglages de mise en page. Sérialisés en snake_case pour le modèle Typst.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Layout {
    #[serde(alias = "fontSize")]
    pub font_size: f64,
    #[serde(alias = "marginMm")]
    pub margin_mm: f64,
    pub accent: String,
    /// Nombre de pages visé : au-delà, un débordement est signalé.
    #[serde(alias = "maxPages")]
    pub max_pages: usize,
    /// Police du texte (D-023) ; absente : sans empattements.
    #[serde(default, alias = "bodyFont")]
    pub body_font: BodyFont,
    /// Espacement vertical ; absent : normal.
    #[serde(default)]
    pub spacing: Spacing,
}

/// Police du texte : les deux familles embarquées (D-022).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BodyFont {
    #[default]
    Sans,
    Serif,
}

impl BodyFont {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Sans => "sans",
            Self::Serif => "serif",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        [Self::Sans, Self::Serif].into_iter().find(|v| v.as_str() == value)
    }
}

impl Spacing {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Compact => "compact",
            Self::Normal => "normal",
            Self::Airy => "airy",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        [Self::Compact, Self::Normal, Self::Airy].into_iter().find(|v| v.as_str() == value)
    }
}

/// Espacement vertical du CV : un facteur appliqué par le modèle.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Spacing {
    Compact,
    #[default]
    Normal,
    Airy,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Section {
    Text {
        title: String,
        text: String,
        /// La rubrique commence sur une nouvelle page.
        #[serde(default, alias = "breakBefore")]
        break_before: bool,
    },
    Entries {
        title: String,
        entries: Vec<Entry>,
        #[serde(default, alias = "breakBefore")]
        break_before: bool,
    },
    List {
        title: String,
        items: Vec<String>,
        #[serde(default, alias = "breakBefore")]
        break_before: bool,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Entry {
    pub title: String,
    pub org: Option<String>,
    pub place: Option<String>,
    pub period: String,
    pub bullets: Vec<String>,
}

fn check(cond: bool, field: &'static str, code: &'static str) -> Result<(), AppError> {
    if cond { Ok(()) } else { Err(AppError::Validation { field, code }) }
}

fn len(s: &str) -> usize {
    s.chars().count()
}

fn text(s: &str, field: &'static str, max: usize, required: bool) -> Result<(), AppError> {
    if required {
        check(!s.trim().is_empty(), field, "required")?;
    }
    check(len(s) <= max, field, "too_long")
}

fn opt(s: &Option<String>, field: &'static str, max: usize) -> Result<(), AppError> {
    s.as_deref().map_or(Ok(()), |v| text(v, field, max, false))
}

impl CvRenderData {
    pub fn validate(&self) -> Result<(), AppError> {
        check(matches!(self.lang.as_str(), "fr" | "en"), "lang", "invalid")?;

        text(&self.person.name, "person.name", NAME_MAX, true)?;
        opt(&self.person.headline, "person.headline", LINE_MAX)?;
        check(self.person.contacts.len() <= CONTACTS_MAX, "person.contacts", "too_many")?;
        for c in &self.person.contacts {
            text(c, "person.contacts", LINE_MAX, true)?;
        }

        let l = &self.layout;
        // Bornes volontairement larges : un réglage hors norme (police < 9 pt)
        // doit rester possible pour être SIGNALÉ par l'analyse, pas refusé.
        check(l.font_size.is_finite() && (6.0..=16.0).contains(&l.font_size), "layout.fontSize", "out_of_range")?;
        check(l.margin_mm.is_finite() && (5.0..=40.0).contains(&l.margin_mm), "layout.marginMm", "out_of_range")?;
        check((1..=5).contains(&l.max_pages), "layout.maxPages", "out_of_range")?;
        let hex = l.accent.strip_prefix('#').unwrap_or("");
        check(hex.len() == 6 && hex.chars().all(|c| c.is_ascii_hexdigit()), "layout.accent", "invalid")?;

        check(self.sections.len() <= SECTIONS_MAX, "sections", "too_many")?;
        for s in &self.sections {
            match s {
                Section::Text { title, text: body, .. } => {
                    text(title, "section.title", NAME_MAX, true)?;
                    text(body, "section.text", TEXT_MAX, false)?;
                }
                Section::Entries { title, entries, .. } => {
                    text(title, "section.title", NAME_MAX, true)?;
                    check(entries.len() <= ENTRIES_MAX, "section.entries", "too_many")?;
                    for e in entries {
                        text(&e.title, "entry.title", LINE_MAX, true)?;
                        opt(&e.org, "entry.org", LINE_MAX)?;
                        opt(&e.place, "entry.place", LINE_MAX)?;
                        text(&e.period, "entry.period", NAME_MAX, false)?;
                        check(e.bullets.len() <= BULLETS_MAX, "entry.bullets", "too_many")?;
                        for b in &e.bullets {
                            text(b, "entry.bullets", TEXT_MAX, true)?;
                        }
                    }
                }
                Section::List { title, items, .. } => {
                    text(title, "section.title", NAME_MAX, true)?;
                    check(items.len() <= ITEMS_MAX, "section.items", "too_many")?;
                    for i in items {
                        text(i, "section.items", LINE_MAX, true)?;
                    }
                }
            }
        }
        Ok(())
    }
}
