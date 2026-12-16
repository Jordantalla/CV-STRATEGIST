//! Rendu des CV avec Typst (D-002) : un seul moteur pour l'aperçu (SVG)
//! et l'export (PDF), ce qui garantit leur correspondance.

pub mod analysis;
pub mod model;

use std::sync::OnceLock;
use std::time::Instant;

use serde::Serialize;
use typst::foundations::{Dict, IntoValue};
use typst_as_lib::TypstEngine;
use typst_layout::PagedDocument;

use crate::error::AppError;
use analysis::Issue;
use model::CvRenderData;

const ATS_MINIMAL: &str = include_str!("../../templates/ats-minimal.typ");

/// Moteur construit une seule fois : l'analyse des polices est coûteuse et le
/// cache incrémental de Typst rend les recompilations suivantes rapides.
fn engine() -> &'static TypstEngine<typst_as_lib::TypstTemplateMainFile> {
    static ENGINE: OnceLock<TypstEngine<typst_as_lib::TypstTemplateMainFile>> = OnceLock::new();
    ENGINE.get_or_init(|| {
        TypstEngine::builder()
            .main_file(ATS_MINIMAL)
            .fonts(typst_assets::fonts())
            .build()
    })
}

fn compile(data: &CvRenderData) -> Result<PagedDocument, AppError> {
    data.validate()?;
    let json = serde_json::to_string(data).map_err(|e| {
        log::error!("sérialisation du CV impossible : {e}");
        AppError::Storage
    })?;
    let mut inputs = Dict::new();
    inputs.insert("data".into(), json.as_str().into_value());
    let result = engine().compile_with_input::<_, PagedDocument>(inputs);
    result.output.map_err(|e| {
        // Le détail (diagnostic Typst) ne sort pas du processus natif.
        log::error!("compilation Typst en échec : {e:?}");
        AppError::Render
    })
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewStats {
    pub page_count: usize,
    pub compile_ms: f64,
    pub svg_ms: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    pub pages: Vec<String>,
    pub issues: Vec<Issue>,
    pub stats: PreviewStats,
}

fn ms(start: Instant) -> f64 {
    (start.elapsed().as_secs_f64() * 1000.0 * 10.0).round() / 10.0
}

pub fn preview(data: &CvRenderData) -> Result<Preview, AppError> {
    let t0 = Instant::now();
    let doc = compile(data)?;
    let compile_ms = ms(t0);

    let t1 = Instant::now();
    let options = typst_svg::SvgOptions::default();
    let pages: Vec<String> = doc.pages().iter().map(|p| typst_svg::svg(p, &options)).collect();
    let svg_ms = ms(t1);

    let issues = analysis::analyze(&doc, &data.layout);
    Ok(Preview {
        stats: PreviewStats { page_count: pages.len(), compile_ms, svg_ms },
        pages,
        issues,
    })
}

pub fn pdf(data: &CvRenderData) -> Result<Vec<u8>, AppError> {
    let doc = compile(data)?;
    typst_pdf::pdf(&doc, &typst_pdf::PdfOptions::default()).map_err(|e| {
        log::error!("export PDF en échec : {e:?}");
        AppError::Render
    })
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use model::*;

    pub fn sample(bullets_per_entry: usize, entries: usize) -> CvRenderData {
        CvRenderData {
            lang: "fr".into(),
            person: Person {
                name: "Camille Exemple".into(),
                headline: Some("Analyste cybersécurité junior".into()),
                contacts: vec!["Lyon, France".into(), "camille@example.org".into()],
            },
            layout: Layout { font_size: 10.5, margin_mm: 18.0, accent: "#1f4e79".into(), max_pages: 1 },
            sections: vec![
                Section::Text {
                    title: "Profil".into(),
                    text: "Diplômée en systèmes d'information, je recherche un stage en gestion des risques.".into(),
                },
                Section::Entries {
                    title: "Expérience professionnelle".into(),
                    entries: (0..entries)
                        .map(|i| Entry {
                            title: format!("Poste {}", i + 1),
                            org: Some("Entreprise fictive".into()),
                            place: Some("Paris".into()),
                            period: "2023 – 2024".into(),
                            bullets: (0..bullets_per_entry)
                                .map(|b| format!("Réalisation {} décrite sur une ligne de longueur moyenne.", b + 1))
                                .collect(),
                        })
                        .collect(),
                },
                Section::List { title: "Compétences".into(), items: vec!["ISO 27005".into(), "Python".into()] },
            ],
        }
    }

    #[test]
    fn produit_un_apercu_et_un_pdf_avec_texte() {
        let data = sample(2, 2);
        let preview = preview(&data).unwrap();
        assert_eq!(preview.stats.page_count, 1);
        assert!(preview.pages[0].starts_with("<svg"));
        let pdf = pdf(&data).unwrap();
        assert!(pdf.starts_with(b"%PDF-"));
    }

    #[test]
    fn le_balisage_typst_dans_les_donnees_n_est_pas_execute() {
        let mut data = sample(1, 1);
        data.person.name = "#panic(\"injection\") *gras* = Titre".into();
        // Si la chaîne était évaluée, la compilation échouerait (panic).
        assert!(preview(&data).is_ok());
    }

    #[test]
    fn refuse_des_donnees_invalides() {
        let mut data = sample(1, 1);
        data.layout.accent = "red; evil".into();
        assert_eq!(preview(&data).unwrap_err(), AppError::Validation { field: "layout.accent", code: "invalid" });
        let mut data = sample(1, 1);
        data.person.name = "  ".into();
        assert_eq!(pdf(&data).unwrap_err(), AppError::Validation { field: "person.name", code: "required" });
    }

    const FIXTURE_JSON: &str = include_str!("../../../tests/fixtures/cv-sample.json");
    const FIXTURE_PDF: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../tests/fixtures/cv-sample.pdf");

    fn fixture() -> CvRenderData {
        serde_json::from_str(FIXTURE_JSON).expect("fixture valide")
    }

    #[test]
    fn la_fixture_fait_deux_pages_sans_probleme() {
        let p = preview(&fixture()).unwrap();
        assert_eq!(p.stats.page_count, 2);
        assert_eq!(p.issues, vec![]);
    }

    /// Le PDF commité doit correspondre au modèle actuel : sinon les tests
    /// d'extraction côté interface vérifieraient un PDF périmé.
    #[test]
    fn fixture_reste_coherente() {
        let committed = std::fs::read(FIXTURE_PDF).expect("cv-sample.pdf absent : lancer regenere_fixture_pdf");
        assert!(committed == pdf(&fixture()).unwrap(), "cv-sample.pdf est périmé : lancer regenere_fixture_pdf");
    }

    #[test]
    #[ignore]
    fn regenere_fixture_pdf() {
        std::fs::write(FIXTURE_PDF, pdf(&fixture()).unwrap()).unwrap();
    }

    /// Écrit l'aperçu SVG et le PDF du même CV dans `CV_POC_OUT`, pour une
    /// comparaison visuelle manuelle (critère 4 de la preuve technique).
    #[test]
    #[ignore]
    fn ecrit_apercu_et_pdf_pour_comparaison() {
        let dir = std::path::PathBuf::from(std::env::var("CV_POC_OUT").expect("CV_POC_OUT"));
        let mut data = sample(3, 4);
        data.layout.max_pages = 2;
        let p = preview(&data).unwrap();
        for (i, svg) in p.pages.iter().enumerate() {
            std::fs::write(dir.join(format!("apercu-{}.svg", i + 1)), svg).unwrap();
        }
        std::fs::write(dir.join("export.pdf"), pdf(&data).unwrap()).unwrap();
        println!("{} page(s), problèmes : {:?}", p.stats.page_count, p.issues);
    }

    /// Mesure de latence (critère 3 de la preuve technique : < 300 ms pour
    /// un CV de 2 pages après modification d'un texte). Lancer en release :
    /// `cargo test --release latence -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn latence_apercu_deux_pages() {
        let mut data = sample(5, 7);
        data.layout.max_pages = 2;
        let first = Instant::now();
        let p = preview(&data).unwrap();
        println!("premier rendu (polices + compilation) : {:.1} ms, {} pages", ms(first), p.stats.page_count);
        assert_eq!(p.stats.page_count, 2, "le jeu de test doit faire 2 pages");
        let mut totals = Vec::new();
        for i in 0..20 {
            if let Section::Text { text, .. } = &mut data.sections[0] {
                text.push_str(&format!(" Ajout {i}."));
            }
            let t = Instant::now();
            let p = preview(&data).unwrap();
            totals.push(ms(t));
            if i == 19 {
                println!("dernier : compilation {} ms, svg {} ms", p.stats.compile_ms, p.stats.svg_ms);
            }
        }
        totals.sort_by(|a, b| a.partial_cmp(b).unwrap());
        println!("modification de texte, 20 essais : médiane {} ms, max {} ms", totals[10], totals[19]);
    }
}
