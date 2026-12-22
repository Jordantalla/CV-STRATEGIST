//! Candidatures (cahier des charges §8, L24, D-040) : modèle, validation, dépôt.
//!
//! Une candidature garde ses propres informations : supprimer l'offre ou la
//! version de CV liée la détache sans la supprimer.

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::job_target::{parse_id, ContractType};
use super::text::{optional_text, required_text};
use crate::error::AppError;

pub const COMPANY_MAX: usize = 120;
pub const POSITION_MAX: usize = 160;
pub const LOCATION_MAX: usize = 120;
pub const URL_MAX: usize = 2000;
pub const LETTER_MAX: usize = 20_000;
pub const NOTES_MAX: usize = 10_000;
pub const ACTION_MAX: usize = 300;

sql_enum!(ApplicationStatus {
    ToPrepare => "to_prepare",
    ToSend => "to_send",
    Sent => "sent",
    Waiting => "waiting",
    Interview => "interview",
    TechnicalTest => "technical_test",
    Rejected => "rejected",
    OfferReceived => "offer_received",
    Abandoned => "abandoned",
});

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatusEvent {
    pub status: ApplicationStatus,
    pub at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Application {
    pub id: String,
    pub company: String,
    pub position: String,
    pub location: Option<String>,
    pub contract_type: Option<ContractType>,
    pub offer_url: Option<String>,
    pub applied_on: Option<String>,
    pub offer_id: Option<String>,
    pub cv_version_id: Option<String>,
    /// CV et version envoyés, gardés même si la version est supprimée.
    pub cv_label: Option<String>,
    /// CV de la version liée, pour l'ouvrir (absent si la version n'existe plus).
    pub cv_id: Option<String>,
    pub cover_letter: Option<String>,
    pub status: ApplicationStatus,
    pub notes: Option<String>,
    pub follow_up_on: Option<String>,
    pub next_action: Option<String>,
    /// Changements de statut, du plus ancien au plus récent.
    pub history: Vec<StatusEvent>,
    pub created_at: String,
    pub updated_at: String,
}

/// Données reçues du frontend : non fiables tant que `validate` n'a pas réussi.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ApplicationInput {
    pub company: String,
    pub position: String,
    #[serde(default)]
    pub location: Option<String>,
    #[serde(default)]
    pub contract_type: Option<ContractType>,
    #[serde(default)]
    pub offer_url: Option<String>,
    #[serde(default)]
    pub applied_on: Option<String>,
    #[serde(default)]
    pub offer_id: Option<String>,
    #[serde(default)]
    pub cv_version_id: Option<String>,
    #[serde(default)]
    pub cover_letter: Option<String>,
    pub status: ApplicationStatus,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub follow_up_on: Option<String>,
    #[serde(default)]
    pub next_action: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidApplication {
    company: String,
    position: String,
    location: Option<String>,
    contract_type: Option<ContractType>,
    offer_url: Option<String>,
    applied_on: Option<String>,
    offer_id: Option<String>,
    cv_version_id: Option<String>,
    cover_letter: Option<String>,
    status: ApplicationStatus,
    notes: Option<String>,
    follow_up_on: Option<String>,
    next_action: Option<String>,
}

/// Fins de ligne unifiées ; caractères de contrôle retirés (sauf retour à la ligne et tabulation).
fn clean(text: Option<String>) -> Option<String> {
    text.map(|t| t.replace("\r\n", "\n").replace('\r', "\n").chars().filter(|c| !c.is_control() || matches!(c, '\n' | '\t')).collect())
}

/// Date complète « AAAA-MM-JJ », jour réel du calendrier (années 1900 à 2100).
pub fn full_date(value: Option<String>, field: &'static str) -> Result<Option<String>, AppError> {
    let invalid = || AppError::Validation { field, code: "format" };
    let Some(text) = optional_text(value, field, 10).map_err(|_| invalid())? else { return Ok(None) };
    let parts: Vec<&str> = text.split('-').collect();
    let num = |s: &str, len: usize| (s.len() == len && s.bytes().all(|b| b.is_ascii_digit())).then(|| s.parse::<u32>().ok()).flatten();
    let [y, m, d] = parts[..] else { return Err(invalid()) };
    let (Some(y), Some(m), Some(d)) = (num(y, 4), num(m, 2), num(d, 2)) else { return Err(invalid()) };
    let leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
    let days = match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        _ => return Err(invalid()),
    };
    if (1900..=2100).contains(&y) && (1..=days).contains(&d) { Ok(Some(text)) } else { Err(invalid()) }
}

/// Adresse d'une offre : http(s) seulement, avec un nom d'hôte, sans identifiants.
/// Renvoie la forme normalisée (celle qui sera ouverte).
pub fn offer_url(value: Option<String>) -> Result<Option<String>, AppError> {
    let invalid = || AppError::Validation { field: "offerUrl", code: "format" };
    let Some(text) = optional_text(value, "offerUrl", URL_MAX)? else { return Ok(None) };
    let url = url::Url::parse(&text).map_err(|_| invalid())?;
    let ok = matches!(url.scheme(), "http" | "https") && url.host_str().is_some_and(|h| !h.is_empty()) && url.username().is_empty() && url.password().is_none();
    let normalized = url.to_string();
    if !ok || normalized.chars().count() > URL_MAX {
        return Err(invalid());
    }
    Ok(Some(normalized))
}

fn id_field(value: Option<String>, field: &'static str) -> Result<Option<String>, AppError> {
    value
        .map(|id| parse_id(&id).map(|id| id.to_string()))
        .transpose()
        .map_err(|_| AppError::Validation { field, code: "invalid" })
}

impl ApplicationInput {
    pub fn validate(self) -> Result<ValidApplication, AppError> {
        Ok(ValidApplication {
            company: required_text(clean(Some(self.company)).unwrap_or_default(), "company", COMPANY_MAX)?,
            position: required_text(clean(Some(self.position)).unwrap_or_default(), "position", POSITION_MAX)?,
            location: optional_text(clean(self.location), "location", LOCATION_MAX)?,
            contract_type: self.contract_type,
            offer_url: offer_url(self.offer_url)?,
            applied_on: full_date(self.applied_on, "appliedOn")?,
            offer_id: id_field(self.offer_id, "offerId")?,
            cv_version_id: id_field(self.cv_version_id, "cvVersionId")?,
            cover_letter: optional_text(clean(self.cover_letter), "coverLetter", LETTER_MAX)?,
            status: self.status,
            notes: optional_text(clean(self.notes), "notes", NOTES_MAX)?,
            follow_up_on: full_date(self.follow_up_on, "followUpOn")?,
            next_action: optional_text(clean(self.next_action), "nextAction", ACTION_MAX)?,
        })
    }
}

const COLUMNS: &str = "a.id, a.company, a.position, a.location, a.contract_type, a.offer_url, a.applied_on, \
                       a.offer_id, a.cv_version_id, a.cv_label, v.cv_id, a.cover_letter, a.status, a.notes, \
                       a.follow_up_on, a.next_action, a.created_at, a.updated_at";
const FROM: &str = "FROM application a LEFT JOIN cv_version v ON v.id = a.cv_version_id";

fn parse_col<T>(row: &Row<'_>, idx: usize, parse: fn(&str) -> Option<T>) -> rusqlite::Result<Option<T>> {
    row.get::<_, Option<String>>(idx)?
        .map(|t| parse(&t).ok_or(rusqlite::Error::InvalidColumnType(idx, "enum".into(), rusqlite::types::Type::Text)))
        .transpose()
}

fn from_row(row: &Row<'_>) -> rusqlite::Result<Application> {
    Ok(Application {
        id: row.get(0)?,
        company: row.get(1)?,
        position: row.get(2)?,
        location: row.get(3)?,
        contract_type: parse_col(row, 4, ContractType::parse)?,
        offer_url: row.get(5)?,
        applied_on: row.get(6)?,
        offer_id: row.get(7)?,
        cv_version_id: row.get(8)?,
        cv_label: row.get(9)?,
        cv_id: row.get(10)?,
        cover_letter: row.get(11)?,
        status: parse_col(row, 12, ApplicationStatus::parse)?.ok_or(rusqlite::Error::InvalidQuery)?,
        notes: row.get(13)?,
        follow_up_on: row.get(14)?,
        next_action: row.get(15)?,
        history: Vec::new(),
        created_at: row.get(16)?,
        updated_at: row.get(17)?,
    })
}

fn history(conn: &Connection, id: &str) -> Result<Vec<StatusEvent>, AppError> {
    let mut stmt = conn.prepare("SELECT status, at FROM application_event WHERE application_id = ?1 ORDER BY at, rowid")?;
    let rows = stmt.query_map([id], |r| {
        Ok(StatusEvent { status: parse_col(r, 0, ApplicationStatus::parse)?.ok_or(rusqlite::Error::InvalidQuery)?, at: r.get(1)? })
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

fn with_history(conn: &Connection, mut app: Application) -> Result<Application, AppError> {
    app.history = history(conn, &app.id)?;
    Ok(app)
}

pub fn list(conn: &Connection) -> Result<Vec<Application>, AppError> {
    let mut stmt = conn.prepare(&format!("SELECT {COLUMNS} {FROM} ORDER BY a.updated_at DESC, a.id"))?;
    let rows = stmt.query_map([], from_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    rows.into_iter().map(|a| with_history(conn, a)).collect()
}

pub(crate) fn get(conn: &Connection, id: &str) -> Result<Application, AppError> {
    let app = conn.query_row(&format!("SELECT {COLUMNS} {FROM} WHERE a.id = ?1"), [id], from_row).optional()?.ok_or(AppError::NotFound)?;
    with_history(conn, app)
}

/// Vérifie les rattachements et renvoie le nom du document envoyé
/// (« Titre du CV — version »), gardé avec la candidature.
fn check_links(conn: &Connection, input: &ValidApplication, current: Option<(&Option<String>, &Option<String>)>) -> Result<Option<String>, AppError> {
    if let Some(offer) = &input.offer_id {
        // Une offre supprimée depuis n'empêche pas de modifier la candidature.
        let unchanged = current.is_some_and(|(o, _)| o.as_ref() == Some(offer));
        let found: bool = conn.query_row("SELECT EXISTS (SELECT 1 FROM job_offer WHERE id = ?1)", [offer], |r| r.get(0))?;
        if !found && !unchanged {
            return Err(AppError::Validation { field: "offerId", code: "not_found" });
        }
    }
    let Some(version) = &input.cv_version_id else { return Ok(None) };
    let label: Option<String> = conn
        .query_row(
            "SELECT c.title || ' — ' || v.label FROM cv_version v JOIN cv_document c ON c.id = v.cv_id WHERE v.id = ?1",
            [version],
            |r| r.get(0),
        )
        .optional()?;
    match label {
        Some(label) => Ok(Some(label.chars().take(300).collect())),
        None => Err(AppError::Validation { field: "cvVersionId", code: "not_found" }),
    }
}

fn add_event(conn: &Connection, id: &str, status: ApplicationStatus) -> Result<(), AppError> {
    conn.execute(
        "INSERT INTO application_event (id, application_id, status) VALUES (?1, ?2, ?3)",
        params![Uuid::now_v7().to_string(), id, status.as_str()],
    )?;
    Ok(())
}

pub fn create(conn: &mut Connection, input: ValidApplication) -> Result<Application, AppError> {
    let tx = conn.transaction()?;
    let cv_label = check_links(&tx, &input, None)?;
    let id = Uuid::now_v7().to_string();
    tx.execute(
        "INSERT INTO application (id, company, position, location, contract_type, offer_url, applied_on, offer_id,
                                  cv_version_id, cv_label, cover_letter, status, notes, follow_up_on, next_action)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
        params![
            id,
            input.company,
            input.position,
            input.location,
            input.contract_type.map(ContractType::as_str),
            input.offer_url,
            input.applied_on,
            input.offer_id,
            input.cv_version_id,
            cv_label,
            input.cover_letter,
            input.status.as_str(),
            input.notes,
            input.follow_up_on,
            input.next_action,
        ],
    )?;
    add_event(&tx, &id, input.status)?;
    let created = get(&tx, &id)?;
    tx.commit()?;
    Ok(created)
}

/// Un changement de statut s'inscrit dans l'historique. Si la version liée a
/// été supprimée, le nom du document envoyé est gardé tant qu'on ne la remplace pas.
pub fn update(conn: &mut Connection, id: &str, input: ValidApplication) -> Result<Application, AppError> {
    let id = parse_id(id)?.to_string();
    let tx = conn.transaction()?;
    let current = get(&tx, &id)?;
    let mut cv_label = check_links(&tx, &input, Some((&current.offer_id, &current.cv_version_id)))?;
    if input.cv_version_id.is_none() && current.cv_version_id.is_none() {
        cv_label = current.cv_label.clone();
    }
    tx.execute(
        "UPDATE application
            SET company = ?2, position = ?3, location = ?4, contract_type = ?5, offer_url = ?6, applied_on = ?7,
                offer_id = ?8, cv_version_id = ?9, cv_label = ?10, cover_letter = ?11, status = ?12, notes = ?13,
                follow_up_on = ?14, next_action = ?15, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          WHERE id = ?1",
        params![
            id,
            input.company,
            input.position,
            input.location,
            input.contract_type.map(ContractType::as_str),
            input.offer_url,
            input.applied_on,
            input.offer_id,
            input.cv_version_id,
            cv_label,
            input.cover_letter,
            input.status.as_str(),
            input.notes,
            input.follow_up_on,
            input.next_action,
        ],
    )?;
    if current.status != input.status {
        add_event(&tx, &id, input.status)?;
    }
    let updated = get(&tx, &id)?;
    tx.commit()?;
    Ok(updated)
}

/// Lien de l'offre enregistré ; absent → refus explicite.
pub fn offer_url_of(conn: &Connection, id: &str) -> Result<String, AppError> {
    let id = parse_id(id)?.to_string();
    get(conn, &id)?.offer_url.ok_or(AppError::Validation { field: "offerUrl", code: "required" })
}

pub fn delete(conn: &Connection, id: &str) -> Result<(), AppError> {
    super::text::delete_row(conn, "application", id)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::db::{self, cv, cv_version, job_offer};

    fn input(company: &str, position: &str) -> ApplicationInput {
        serde_json::from_value(json!({ "company": company, "position": position, "status": "to_prepare" })).unwrap()
    }

    fn offer(conn: &mut Connection) -> String {
        let i: job_offer::JobOfferInput = serde_json::from_value(json!({ "title": "Analyste SOC", "source": "text", "text": "Texte fictif" })).unwrap();
        job_offer::create(conn, i.validate().unwrap()).unwrap().id
    }

    /// CV fictif avec une version figée ; renvoie (cv, version).
    fn version(conn: &mut Connection) -> (String, String) {
        let i: cv::CvCreateInput = serde_json::from_value(json!({ "title": "CV SOC", "start": "empty" })).unwrap();
        let cv_id = cv::create(conn, i.validate().unwrap()).unwrap().id;
        let id = parse_id(&cv_id).unwrap();
        let render = json!({
            "lang": "fr",
            "template": "modern",
            "person": { "name": "Personne Fictive", "headline": null, "contacts": [] },
            "layout": { "fontSize": 10.5, "marginMm": 18, "accent": "#1f4e79", "maxPages": 2, "bodyFont": "serif", "spacing": "airy" },
            "sections": []
        });
        let v = cv_version::CvVersionInput { label: "Envoyée".into(), render, report: None };
        let summary = cv_version::create(conn, &id, v.validate().unwrap()).unwrap();
        (cv_id, summary.id)
    }

    #[test]
    fn cree_modifie_historise_et_supprime() {
        let mut conn = db::open_in_memory();
        let offer_id = offer(&mut conn);
        let created = create(
            &mut conn,
            ApplicationInput {
                location: Some(" Lyon ".into()),
                contract_type: Some(ContractType::Internship),
                offer_url: Some(" https://exemple.fr/offres/42?ref=a ".into()),
                applied_on: Some("2026-12-20".into()),
                offer_id: Some(offer_id.clone()),
                cover_letter: Some("Madame, Monsieur,\r\nTexte fictif.".into()),
                notes: Some("  ".into()),
                ..input(" Société fictive ", " Analyste SOC ")
            }
            .validate()
            .unwrap(),
        )
        .unwrap();
        assert_eq!((created.company.as_str(), created.position.as_str()), ("Société fictive", "Analyste SOC"));
        assert_eq!(created.offer_url.as_deref(), Some("https://exemple.fr/offres/42?ref=a"));
        assert_eq!(created.cover_letter.as_deref(), Some("Madame, Monsieur,\nTexte fictif."));
        assert_eq!(created.notes, None);
        assert_eq!(created.history.iter().map(|e| e.status).collect::<Vec<_>>(), [ApplicationStatus::ToPrepare]);

        let mut next = input("Société fictive", "Analyste SOC");
        next.offer_id = Some(offer_id);
        next.status = ApplicationStatus::Sent;
        let updated = update(&mut conn, &created.id, next.clone().validate().unwrap()).unwrap();
        let again = update(&mut conn, &created.id, next.validate().unwrap()).unwrap();
        assert_eq!(
            again.history.iter().map(|e| e.status).collect::<Vec<_>>(),
            [ApplicationStatus::ToPrepare, ApplicationStatus::Sent],
            "seul un changement de statut est historisé"
        );
        assert_eq!(updated.location, None);
        assert_eq!(list(&conn).unwrap(), [again]);

        delete(&conn, &created.id).unwrap();
        assert!(list(&conn).unwrap().is_empty());
        let events: i64 = conn.query_row("SELECT COUNT(*) FROM application_event", [], |r| r.get(0)).unwrap();
        assert_eq!(events, 0, "l'historique part avec la candidature");
        assert_eq!(delete(&conn, &created.id), Err(AppError::NotFound));
    }

    #[test]
    fn version_envoyee_gardee_par_son_nom_si_elle_est_supprimee() {
        let mut conn = db::open_in_memory();
        let (cv_id, version_id) = version(&mut conn);
        let with = ApplicationInput { cv_version_id: Some(version_id.clone()), ..input("Société fictive", "Analyste") };
        let app = create(&mut conn, with.validate().unwrap()).unwrap();
        assert_eq!(app.cv_label.as_deref(), Some("CV SOC — Envoyée"));
        assert_eq!(app.cv_id.as_deref(), Some(cv_id.as_str()));

        cv_version::delete(&conn, &version_id).unwrap();
        let app = get(&conn, &app.id).unwrap();
        assert_eq!((app.cv_version_id.as_deref(), app.cv_id.as_deref()), (None, None));
        assert_eq!(app.cv_label.as_deref(), Some("CV SOC — Envoyée"), "le nom du document envoyé reste");
        let kept = update(&mut conn, &app.id, input("Société fictive", "Analyste").validate().unwrap()).unwrap();
        assert_eq!(kept.cv_label.as_deref(), Some("CV SOC — Envoyée"), "une modification ne l'efface pas");
    }

    #[test]
    fn offre_supprimee_detache_et_liens_inconnus_refuses() {
        let mut conn = db::open_in_memory();
        let unknown = Uuid::now_v7().to_string();
        let bad_offer = ApplicationInput { offer_id: Some(unknown.clone()), ..input("S", "P") };
        assert_eq!(create(&mut conn, bad_offer.validate().unwrap()), Err(AppError::Validation { field: "offerId", code: "not_found" }));
        let bad_version = ApplicationInput { cv_version_id: Some(unknown), ..input("S", "P") };
        assert_eq!(create(&mut conn, bad_version.validate().unwrap()), Err(AppError::Validation { field: "cvVersionId", code: "not_found" }));
        assert_eq!(ApplicationInput { offer_id: Some("../x".into()), ..input("S", "P") }.validate(), Err(AppError::Validation { field: "offerId", code: "invalid" }));

        let offer_id = offer(&mut conn);
        let app = create(&mut conn, ApplicationInput { offer_id: Some(offer_id.clone()), ..input("S", "P") }.validate().unwrap()).unwrap();
        job_offer::delete(&conn, &offer_id).unwrap();
        assert_eq!(get(&conn, &app.id).unwrap().offer_id, None, "la candidature reste, sans offre");
    }

    #[test]
    fn dates_et_adresses_controlees() {
        let date = |d: &str| full_date(Some(d.into()), "appliedOn");
        assert_eq!(date("2024-02-29"), Ok(Some("2024-02-29".into())));
        for bad in ["2023-02-29", "2026-13-01", "2026-04-31", "2026-1-01", "20261201", "1899-12-31", "2026-12-01T10:00", "aaaa-bb-cc"] {
            assert_eq!(date(bad), Err(AppError::Validation { field: "appliedOn", code: "format" }), "{bad}");
        }
        assert_eq!(date(" "), Ok(None));

        let url = |u: &str| offer_url(Some(u.into()));
        assert_eq!(url("HTTPS://Exemple.FR/a b"), Ok(Some("https://exemple.fr/a%20b".into())));
        for bad in ["javascript:alert(1)", "file:///C:/Windows/system32", "ftp://exemple.fr", "https://", "exemple.fr/offre", "https://moi:secret@exemple.fr", "\\\\serveur\\partage"] {
            assert_eq!(url(bad), Err(AppError::Validation { field: "offerUrl", code: "format" }), "{bad}");
        }
        assert_eq!(url(&format!("https://exemple.fr/{}", "a".repeat(URL_MAX))), Err(AppError::Validation { field: "offerUrl", code: "too_long" }));
    }

    #[test]
    fn champs_obligatoires_limites_et_champs_inconnus() {
        let err = |i: ApplicationInput| i.validate().unwrap_err();
        assert_eq!(err(input(" ", "P")), AppError::Validation { field: "company", code: "required" });
        assert_eq!(err(input("S", "\0")), AppError::Validation { field: "position", code: "required" });
        let long = ApplicationInput { cover_letter: Some("é".repeat(LETTER_MAX + 1)), ..input("S", "P") };
        assert_eq!(err(long), AppError::Validation { field: "coverLetter", code: "too_long" });
        assert!(serde_json::from_value::<ApplicationInput>(json!({ "company": "S", "position": "P", "status": "sent", "score": 1 })).is_err());
        assert!(serde_json::from_value::<ApplicationInput>(json!({ "company": "S", "position": "P", "status": "hired" })).is_err());
    }
}
