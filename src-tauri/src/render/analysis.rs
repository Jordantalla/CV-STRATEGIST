//! Détection des problèmes de mise en page (cahier des charges §5.2) par
//! introspection de la mise en page Typst : positions réelles du texte,
//! nombre de pages, tailles de police.

use serde::Serialize;
use typst::layout::{Abs, Frame, FrameItem, Point};
use typst_layout::PagedDocument;

use super::model::Layout;

/// En dessous, une police est jugée difficile à lire (et à analyser par un ATS).
pub const MIN_FONT_PT: f64 = 9.0;
/// Une dernière page remplie à moins de cette proportion est « presque vide ».
pub const NEARLY_EMPTY_RATIO: f64 = 0.15;
/// En dessous, une page suivie d'une autre est jugée mal remplie.
pub const SPARSE_PAGE_RATIO: f64 = 0.6;
/// Tolérance de dépassement des marges, pour absorber les arrondis.
const TOLERANCE_PT: f64 = 1.0;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "code", rename_all = "snake_case")]
pub enum Issue {
    /// Le CV dépasse le nombre de pages visé.
    Overflow { page_count: usize, max_pages: usize },
    /// La dernière page n'est remplie qu'en partie (proportion de la zone utile).
    NearlyEmptyLastPage { fill_ratio: f64 },
    /// Du texte est composé en dessous de la taille minimale.
    FontTooSmall { smallest_pt: f64 },
    /// Du texte sort des marges (par exemple une adresse web trop longue).
    OutsideMargins { page: usize, excerpt: String },
    /// Une page qui n'est pas la dernière est peu remplie : saut de page
    /// forcé trop tôt ou bloc trop grand renvoyé à la page suivante.
    SparsePage { page: usize, fill_ratio: f64 },
}

/// Boîte englobante approximative d'un fragment de texte, en points.
struct TextBox {
    left: f64,
    right: f64,
    /// Ligne de base : Typst pose la dernière ligne d'une page sur la marge
    /// basse (`bottom-edge: "baseline"`), les jambages descendants y entrent
    /// normalement. Le débordement bas se mesure donc sur la ligne de base.
    baseline: f64,
    bottom: f64,
    size: f64,
    text: String,
}

fn collect(frame: &Frame, offset: Point, out: &mut Vec<TextBox>) {
    for (pos, item) in frame.items() {
        let at = offset + *pos;
        match item {
            FrameItem::Group(group) => {
                // Les modèles n'utilisent que des translations : on ignore
                // rotations et mises à l'échelle (non utilisées).
                let shifted = at + Point::new(group.transform.tx, group.transform.ty);
                collect(&group.frame, shifted, out);
            }
            FrameItem::Text(text) => {
                let size = text.size.to_pt();
                let baseline = at.y.to_pt();
                out.push(TextBox {
                    left: at.x.to_pt(),
                    right: (at.x + text.width()).to_pt(),
                    baseline,
                    // Approximation usuelle de la descendante : 0,2 em sous la ligne de base.
                    bottom: baseline + 0.2 * size,
                    size,
                    text: text.text.to_string(),
                });
            }
            _ => {}
        }
    }
}

fn round2(x: f64) -> f64 {
    (x * 100.0).round() / 100.0
}

pub fn analyze(doc: &PagedDocument, layout: &Layout) -> Vec<Issue> {
    let mut issues = Vec::new();
    let pages = doc.pages();
    let margin = Abs::mm(layout.margin_mm).to_pt();

    if pages.len() > layout.max_pages {
        issues.push(Issue::Overflow { page_count: pages.len(), max_pages: layout.max_pages });
    }

    let mut smallest = f64::INFINITY;
    for (index, page) in pages.iter().enumerate() {
        let mut boxes = Vec::new();
        collect(&page.frame, Point::zero(), &mut boxes);
        let (width, height) = (page.frame.width().to_pt(), page.frame.height().to_pt());

        for b in &boxes {
            if !b.text.trim().is_empty() {
                smallest = smallest.min(b.size);
            }
        }

        if let Some(b) = boxes.iter().find(|b| {
            b.left < margin - TOLERANCE_PT
                || b.right > width - margin + TOLERANCE_PT
                || b.baseline > height - margin + TOLERANCE_PT
        }) {
            issues.push(Issue::OutsideMargins {
                page: index + 1,
                excerpt: b.text.chars().take(40).collect(),
            });
        }

        let is_last = index + 1 == pages.len();
        let content_height = height - 2.0 * margin;
        let lowest = boxes.iter().map(|b| b.bottom).fold(margin, f64::max);
        let fill = ((lowest - margin) / content_height).clamp(0.0, 1.0);
        if is_last && pages.len() > 1 && fill < NEARLY_EMPTY_RATIO {
            issues.push(Issue::NearlyEmptyLastPage { fill_ratio: round2(fill) });
        }
        if !is_last && fill < SPARSE_PAGE_RATIO {
            issues.push(Issue::SparsePage { page: index + 1, fill_ratio: round2(fill) });
        }
    }

    if smallest < MIN_FONT_PT - 0.01 {
        issues.push(Issue::FontTooSmall { smallest_pt: round2(smallest) });
    }
    issues
}

#[cfg(test)]
mod tests {
    use super::super::{compile, tests::sample};
    use super::*;

    fn issues_for(data: &super::super::model::CvRenderData) -> Vec<Issue> {
        analyze(&compile(data).unwrap(), &data.layout)
    }

    #[test]
    fn un_cv_court_ne_signale_rien() {
        assert_eq!(issues_for(&sample(2, 2)), vec![]);
    }

    #[test]
    fn signale_le_debordement_au_dela_du_nombre_de_pages_vise() {
        let data = sample(5, 8);
        let issues = issues_for(&data);
        assert!(
            matches!(issues.first(), Some(Issue::Overflow { max_pages: 1, page_count }) if *page_count >= 2),
            "{issues:?}"
        );
    }

    #[test]
    fn signale_une_derniere_page_presque_vide() {
        // On cherche un volume qui déborde de très peu sur la 2e page.
        let found = (1..=12).flat_map(|e| (1..=6).map(move |b| (e, b))).find_map(|(e, b)| {
            let mut data = sample(b, e);
            data.layout.max_pages = 2;
            let doc = compile(&data).unwrap();
            (doc.pages().len() == 2).then(|| analyze(&doc, &data.layout))
                .filter(|i| i.iter().any(|x| matches!(x, Issue::NearlyEmptyLastPage { .. })))
        });
        assert!(found.is_some(), "aucune configuration ne produit une 2e page presque vide");
    }

    #[test]
    fn signale_une_police_trop_petite() {
        let mut data = sample(1, 1);
        data.layout.font_size = 8.0;
        assert!(issues_for(&data).iter().any(|i| matches!(i, Issue::FontTooSmall { smallest_pt } if *smallest_pt < 9.0)));
    }

    #[test]
    fn signale_un_texte_qui_sort_des_marges() {
        let mut data = sample(1, 1);
        data.person.contacts.push(format!("https://exemple.org/{}", "a".repeat(200)));
        assert!(
            issues_for(&data).iter().any(|i| matches!(i, Issue::OutsideMargins { page: 1, .. })),
            "une URL insécable trop longue doit être détectée"
        );
    }
}
