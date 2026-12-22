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

const MAIN: &str = include_str!("../../templates/main.typ");
/// Modèles livrés avec l'application (D-022) : aucun fichier n'est lu sur le disque.
const TEMPLATES: [(&str, &str); 5] = [
    ("common.typ", include_str!("../../templates/common.typ")),
    ("ats_minimal.typ", include_str!("../../templates/ats_minimal.typ")),
    ("modern.typ", include_str!("../../templates/modern.typ")),
    ("junior.typ", include_str!("../../templates/junior.typ")),
    ("single.typ", include_str!("../../templates/single.typ")),
];
/// Seules polices embarquées (D-022), toutes sous licence OFL (`fonts/*/LICENSE.md`) :
/// Source Sans 3 pour le texte, Libertinus Serif pour les titres du modèle moderne.
const FONTS: [&[u8]; 8] = [
    include_bytes!("../../fonts/source-sans-3/SourceSans3-Regular.otf"),
    include_bytes!("../../fonts/source-sans-3/SourceSans3-It.otf"),
    include_bytes!("../../fonts/source-sans-3/SourceSans3-Semibold.otf"),
    include_bytes!("../../fonts/source-sans-3/SourceSans3-Bold.otf"),
    include_bytes!("../../fonts/libertinus-serif/LibertinusSerif-Regular.otf"),
    include_bytes!("../../fonts/libertinus-serif/LibertinusSerif-Italic.otf"),
    include_bytes!("../../fonts/libertinus-serif/LibertinusSerif-Semibold.otf"),
    include_bytes!("../../fonts/libertinus-serif/LibertinusSerif-Bold.otf"),
];

/// Moteur construit une seule fois : l'analyse des polices est coûteuse et le
/// cache incrémental de Typst rend les recompilations suivantes rapides.
fn engine() -> &'static TypstEngine<typst_as_lib::TypstTemplateMainFile> {
    static ENGINE: OnceLock<TypstEngine<typst_as_lib::TypstTemplateMainFile>> = OnceLock::new();
    ENGINE.get_or_init(|| {
        TypstEngine::builder()
            .main_file(MAIN)
            .with_static_source_file_resolver(TEMPLATES)
            .fonts(FONTS)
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

/// Nombre de pages et problèmes de mise en page, sans produire d'images :
/// pour le tableau de bord, qui contrôle tous les CV à chaque ouverture.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutCheck {
    pub page_count: usize,
    pub issues: Vec<Issue>,
}

pub fn check(data: &CvRenderData) -> Result<LayoutCheck, AppError> {
    let doc = compile(data)?;
    Ok(LayoutCheck {
        page_count: doc.pages().len(),
        issues: analysis::analyze(&doc, &data.layout),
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
            template: Template::AtsMinimal,
            lang: "fr".into(),
            person: Person {
                name: "Camille Exemple".into(),
                headline: Some("Analyste cybersécurité junior".into()),
                contacts: vec!["Lyon, France".into(), "camille@example.org".into()],
            },
            layout: Layout {
                font_size: 10.5,
                margin_mm: 18.0,
                accent: "#1f4e79".into(),
                max_pages: 1,
                body_font: BodyFont::Sans,
                spacing: Spacing::Normal,
            },
            sections: vec![
                Section::Text {
                    title: "Profil".into(),
                    text: "Diplômée en systèmes d'information, je recherche un stage en gestion des risques.".into(),
                    break_before: false,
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
                    break_before: false,
                },
                Section::List { title: "Compétences".into(), items: vec!["ISO 27005".into(), "Python".into()], break_before: false },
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
    fn le_controle_sans_apercu_compte_les_memes_pages_et_problemes() {
        // Un CV long, limité à une page : il déborde.
        let data = sample(6, 8);
        let p = preview(&data).unwrap();
        let c = check(&data).unwrap();
        assert!(c.page_count > 1);
        assert_eq!(c.page_count, p.stats.page_count);
        assert_eq!(c.issues, p.issues);
        assert!(c.issues.iter().any(|i| matches!(i, Issue::Overflow { .. })));
    }

    const ALL: [Template; 7] = Template::ALL;

    #[test]
    fn chaque_modele_produit_un_apercu_et_un_pdf() {
        for template in ALL {
            let data = CvRenderData { template, ..sample(2, 2) };
            let preview = preview(&data).unwrap();
            assert_eq!(preview.stats.page_count, 1, "{template:?}");
            assert_eq!(preview.issues, vec![], "{template:?}");
            assert!(pdf(&data).unwrap().starts_with(b"%PDF-"));
        }
    }

    /// Caractères courants dans un CV (français, langues européennes, typographie) :
    /// les polices embarquées doivent tous les contenir, sinon un carré vide
    /// s'afficherait à leur place (aucune police de secours n'est embarquée).
    #[test]
    fn les_polices_embarquees_couvrent_les_caracteres_usuels() {
        const USUELS: &str = "àâäéèêëîïôöùûüÿçœæÀÂÉÈÊÎÔÙÛÇŒÆ«»‹›“”‘’„…–—·•°€£$%&@#№×−→ñáíóúãõßøåčćšžłńśźżőűğışăîșțαβγΩΣДЖЯжя";
        let fonts: Vec<_> = FONTS.iter().flat_map(|bytes| typst::text::Font::iter(typst::foundations::Bytes::new(*bytes))).collect();
        assert_eq!(fonts.len(), 8);
        for family in ["Source Sans 3", "Libertinus Serif"] {
            let regular = fonts.iter().find(|f| f.info().family == family && f.info().variant.weight.to_number() == 400 && f.info().variant.style == typst::text::FontStyle::Normal).expect(family);
            let missing: String = USUELS.chars().filter(|c| !regular.info().coverage.contains(*c as u32)).collect();
            assert_eq!(missing, "", "{family} : caractères absents");
        }
    }


    #[test]
    fn les_reglages_de_mise_en_page_changent_le_rendu_sans_defaut() {
        for template in ALL {
            let base = CvRenderData { template, ..sample(3, 4) };
            let normal = preview(&base).unwrap();
            for (font, spacing) in [(BodyFont::Serif, Spacing::Normal), (BodyFont::Sans, Spacing::Compact), (BodyFont::Sans, Spacing::Airy)] {
                let mut data = base.clone();
                data.layout.body_font = font;
                data.layout.spacing = spacing;
                let p = preview(&data).unwrap();
                assert_ne!(p.pages, normal.pages, "{template:?} {font:?} {spacing:?} : rendu inchangé");
                assert!(!p.issues.iter().any(|i| matches!(i, Issue::OutsideMargins { .. } | Issue::FontTooSmall { .. })), "{template:?} : {:?}", p.issues);
            }
        }
    }

    #[test]
    fn un_saut_de_page_force_ouvre_une_page_et_signale_la_page_peu_remplie() {
        for template in ALL {
            let mut data = CvRenderData { template, ..sample(1, 1) };
            data.layout.max_pages = 2;
            if let Section::List { break_before, .. } = &mut data.sections[2] {
                *break_before = true;
            }
            let p = preview(&data).unwrap();
            assert_eq!(p.stats.page_count, 2, "{template:?}");
            assert!(p.issues.iter().any(|i| matches!(i, Issue::SparsePage { page: 1, .. })), "{template:?} : {:?}", p.issues);
        }
    }

    #[test]
    fn le_modele_absent_est_le_modele_ats() {
        let json = serde_json::to_value(sample(1, 1)).unwrap();
        let mut without = json.clone();
        without.as_object_mut().unwrap().remove("template");
        let data: CvRenderData = serde_json::from_value(without).unwrap();
        assert_eq!(data.template, Template::AtsMinimal);
        let mut unknown = json;
        unknown["template"] = "fancy".into();
        assert!(serde_json::from_value::<CvRenderData>(unknown).is_err());
    }

    #[test]
    fn le_balisage_typst_dans_les_donnees_n_est_pas_execute() {
        for template in ALL {
            let mut data = CvRenderData { template, ..sample(1, 1) };
            data.person.name = "#panic(\"injection\") *gras* = Titre".into();
            data.sections.push(Section::List { title: "#panic()".into(), items: vec!["$x$ #eval(\"1\")".into()], break_before: false });
            // Si une chaîne était évaluée, la compilation échouerait (panic).
            assert!(preview(&data).is_ok(), "{template:?}");
        }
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

    /// PDF de la fixture pour un modèle : `cv-sample.pdf` (ATS minimaliste,
    /// aussi utilisé par l'import) et `cv-sample-<modèle>.pdf` pour les autres.
    fn fixture_pdf(template: Template) -> std::path::PathBuf {
        let name = match template {
            Template::AtsMinimal => "cv-sample.pdf".to_string(),
            t => format!("cv-sample-{}.pdf", t.as_str()),
        };
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/fixtures").join(name)
    }

    fn fixture(template: Template) -> CvRenderData {
        let data: CvRenderData = serde_json::from_str(FIXTURE_JSON).expect("fixture valide");
        CvRenderData { template, ..data }
    }

    #[test]
    fn la_fixture_tient_en_deux_pages_sans_defaut_avec_chaque_modele() {
        for template in ALL {
            let p = preview(&fixture(template)).unwrap();
            assert_eq!(p.stats.page_count, 2, "{template:?}");
            // Une dernière page peu remplie dépend de la longueur du contenu
            // (le modèle compact libère de la place) : seul ce constat est admis.
            let defects: Vec<_> = p.issues.iter().filter(|i| !matches!(i, Issue::NearlyEmptyLastPage { .. })).collect();
            assert!(defects.is_empty(), "{template:?} : {defects:?}");
        }
    }

    /// Les PDF commités doivent correspondre aux modèles actuels : sinon les
    /// tests d'extraction côté interface vérifieraient des PDF périmés.
    #[test]
    fn fixture_reste_coherente() {
        for template in ALL {
            let committed = std::fs::read(fixture_pdf(template)).expect("PDF de fixture absent : lancer regenere_fixture_pdf");
            assert!(committed == pdf(&fixture(template)).unwrap(), "{template:?} : PDF périmé, lancer regenere_fixture_pdf");
        }
    }

    #[test]
    #[ignore]
    fn regenere_fixture_pdf() {
        for template in ALL {
            std::fs::write(fixture_pdf(template), pdf(&fixture(template)).unwrap()).unwrap();
        }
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

    /// Écrit l'aperçu SVG de la fixture avec chaque modèle dans `CV_POC_OUT`,
    /// pour la relecture visuelle des modèles.
    #[test]
    #[ignore]
    fn ecrit_les_modeles_pour_relecture() {
        let dir = std::path::PathBuf::from(std::env::var("CV_POC_OUT").expect("CV_POC_OUT"));
        for template in ALL {
            for (i, svg) in preview(&fixture(template)).unwrap().pages.iter().enumerate() {
                std::fs::write(dir.join(format!("{}-{}.svg", template.as_str(), i + 1)), svg).unwrap();
            }
        }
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
