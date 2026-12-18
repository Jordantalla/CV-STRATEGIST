//! Profil maître : identité, coordonnées, présentation (cahier des charges §4.1 A et B).
//!
//! Un seul profil par installation (A7). Tous les champs sont facultatifs :
//! le profil se remplit progressivement, et rien n'est imposé (§4.1 A).

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use super::text::optional_text;
use crate::error::AppError;

pub const NAME_MAX: usize = 80;
pub const SHORT_MAX: usize = 120;
pub const POSITION_TYPES_MAX: usize = 200;
pub const OBJECTIVE_MAX: usize = 1000;
pub const SUMMARY_MAX: usize = 2000;
pub const EMAIL_MAX: usize = 254;
pub const PHONE_MAX: usize = 30;
pub const PLACE_MAX: usize = 80;
pub const URL_MAX: usize = 300;

/// Coordonnées, une par type. Ordre des champs = ordre d'affichage par défaut.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Contacts {
    #[serde(default)]
    pub email: Option<String>,
    #[serde(default)]
    pub phone: Option<String>,
    #[serde(default)]
    pub city: Option<String>,
    #[serde(default)]
    pub country: Option<String>,
    #[serde(default)]
    pub linkedin: Option<String>,
    #[serde(default)]
    pub github: Option<String>,
    #[serde(default)]
    pub portfolio: Option<String>,
    #[serde(default)]
    pub website: Option<String>,
}

impl Contacts {
    /// (type en base, valeur) dans l'ordre d'affichage.
    fn entries(&self) -> [(&'static str, &Option<String>); 8] {
        [
            ("email", &self.email),
            ("phone", &self.phone),
            ("city", &self.city),
            ("country", &self.country),
            ("linkedin", &self.linkedin),
            ("github", &self.github),
            ("portfolio", &self.portfolio),
            ("website", &self.website),
        ]
    }

    fn set(&mut self, kind: &str, value: String) -> rusqlite::Result<()> {
        let slot = match kind {
            "email" => &mut self.email,
            "phone" => &mut self.phone,
            "city" => &mut self.city,
            "country" => &mut self.country,
            "linkedin" => &mut self.linkedin,
            "github" => &mut self.github,
            "portfolio" => &mut self.portfolio,
            "website" => &mut self.website,
            _ => return Err(rusqlite::Error::InvalidColumnType(1, "kind".into(), rusqlite::types::Type::Text)),
        };
        *slot = Some(value);
        Ok(())
    }
}

/// Profil tel qu'il est enregistré. `updated_at` est absent tant que rien n'a été enregistré.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub first_name: Option<String>,
    pub last_name: Option<String>,
    pub headline: Option<String>,
    pub current_status: Option<String>,
    pub field: Option<String>,
    pub career_objective: Option<String>,
    pub career_summary: Option<String>,
    pub sought_position_types: Option<String>,
    pub mobility: Option<String>,
    pub availability: Option<String>,
    pub contacts: Contacts,
    pub updated_at: Option<String>,
}

/// Données reçues du frontend : non fiables tant que `validate` n'a pas réussi.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ProfileInput {
    #[serde(default)]
    pub first_name: Option<String>,
    #[serde(default)]
    pub last_name: Option<String>,
    #[serde(default)]
    pub headline: Option<String>,
    #[serde(default)]
    pub current_status: Option<String>,
    #[serde(default)]
    pub field: Option<String>,
    #[serde(default)]
    pub career_objective: Option<String>,
    #[serde(default)]
    pub career_summary: Option<String>,
    #[serde(default)]
    pub sought_position_types: Option<String>,
    #[serde(default)]
    pub mobility: Option<String>,
    #[serde(default)]
    pub availability: Option<String>,
    #[serde(default)]
    pub contacts: Contacts,
}

/// Profil validé et normalisé : seule forme acceptée par `save`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidProfile(Profile);

fn invalid(field: &'static str, code: &'static str) -> AppError {
    AppError::Validation { field, code }
}

/// Adresse e-mail : contrôle de forme volontairement simple (une seule « @ »,
/// un domaine avec un point, aucun espace). La vraie vérification est l'envoi.
pub fn email(value: Option<String>) -> Result<Option<String>, AppError> {
    let Some(text) = optional_text(value, "email", EMAIL_MAX)? else { return Ok(None) };
    let mut parts = text.split('@');
    let (Some(local), Some(domain), None) = (parts.next(), parts.next(), parts.next()) else {
        return Err(invalid("email", "format"));
    };
    let domain_ok = domain.contains('.')
        && domain.split('.').all(|label| !label.is_empty())
        && domain.chars().all(|c| c.is_alphanumeric() || c == '-' || c == '.');
    if local.is_empty() || local.chars().count() > 64 || text.chars().any(char::is_whitespace) || !domain_ok {
        return Err(invalid("email", "format"));
    }
    Ok(Some(text))
}

/// Téléphone : chiffres, espaces, points, tirets, parenthèses ; « + » seulement
/// au début ; 6 à 15 chiffres (norme E.164).
pub fn phone(value: Option<String>) -> Result<Option<String>, AppError> {
    let Some(text) = optional_text(value, "phone", PHONE_MAX)? else { return Ok(None) };
    let allowed = text.char_indices().all(|(i, c)| {
        c.is_ascii_digit() || matches!(c, ' ' | '.' | '-' | '(' | ')') || (c == '+' && i == 0)
    });
    let digits = text.chars().filter(char::is_ascii_digit).count();
    if !allowed || !(6..=15).contains(&digits) {
        return Err(invalid("phone", "format"));
    }
    Ok(Some(text))
}

/// Domaine attendu pour certains liens.
#[derive(Clone, Copy)]
enum Site {
    Any,
    LinkedIn,
    GitHub,
}

/// Lien web : `http` ou `https` uniquement (jamais `javascript:` ni `file:`),
/// un nom de domaine avec un point, aucun espace. Sans protocole, `https://`
/// est ajouté.
fn url(value: Option<String>, field: &'static str, site: Site) -> Result<Option<String>, AppError> {
    let Some(text) = optional_text(value, field, URL_MAX)? else { return Ok(None) };
    if text.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err(invalid(field, "format"));
    }
    let lower = text.to_ascii_lowercase();
    let (normalized, rest) = if let Some(rest) = lower.strip_prefix("https://") {
        (text.clone(), rest.to_owned())
    } else if let Some(rest) = lower.strip_prefix("http://") {
        (text.clone(), rest.to_owned())
    } else if lower.contains("://") || lower.starts_with("javascript:") || lower.starts_with("data:") {
        return Err(invalid(field, "scheme"));
    } else {
        (format!("https://{text}"), lower.clone())
    };
    let authority = rest.split(['/', '?', '#']).next().unwrap_or_default();
    let host = authority.split(':').next().unwrap_or_default();
    let port_ok = authority.split_once(':').is_none_or(|(_, port)| !port.is_empty() && port.chars().all(|c| c.is_ascii_digit()));
    let host_ok = host.contains('.')
        && host.split('.').all(|label| !label.is_empty() && !label.starts_with('-') && !label.ends_with('-'))
        && host.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.');
    if !host_ok || !port_ok || normalized.chars().count() > URL_MAX {
        return Err(invalid(field, "format"));
    }
    let site_ok = match site {
        Site::Any => true,
        Site::LinkedIn => host == "linkedin.com" || host.ends_with(".linkedin.com"),
        Site::GitHub => host == "github.com" || host == "www.github.com",
    };
    if !site_ok {
        return Err(invalid(field, "domain"));
    }
    Ok(Some(normalized))
}

/// Lien web quelconque (`http`/`https`), même règle que les liens du profil.
pub(crate) fn web_url(value: Option<String>, field: &'static str) -> Result<Option<String>, AppError> {
    url(value, field, Site::Any)
}

impl ProfileInput {
    pub fn validate(self) -> Result<ValidProfile, AppError> {
        let c = self.contacts;
        Ok(ValidProfile(Profile {
            first_name: optional_text(self.first_name, "firstName", NAME_MAX)?,
            last_name: optional_text(self.last_name, "lastName", NAME_MAX)?,
            headline: optional_text(self.headline, "headline", SHORT_MAX)?,
            current_status: optional_text(self.current_status, "currentStatus", SHORT_MAX)?,
            field: optional_text(self.field, "field", SHORT_MAX)?,
            career_objective: optional_text(self.career_objective, "careerObjective", OBJECTIVE_MAX)?,
            career_summary: optional_text(self.career_summary, "careerSummary", SUMMARY_MAX)?,
            sought_position_types: optional_text(self.sought_position_types, "soughtPositionTypes", POSITION_TYPES_MAX)?,
            mobility: optional_text(self.mobility, "mobility", SHORT_MAX)?,
            availability: optional_text(self.availability, "availability", SHORT_MAX)?,
            contacts: Contacts {
                email: email(c.email)?,
                phone: phone(c.phone)?,
                city: optional_text(c.city, "city", PLACE_MAX)?,
                country: optional_text(c.country, "country", PLACE_MAX)?,
                linkedin: url(c.linkedin, "linkedin", Site::LinkedIn)?,
                github: url(c.github, "github", Site::GitHub)?,
                portfolio: url(c.portfolio, "portfolio", Site::Any)?,
                website: url(c.website, "website", Site::Any)?,
            },
            updated_at: None,
        }))
    }
}

/// Profil enregistré, ou profil vide si rien ne l'a encore été.
pub fn get(conn: &Connection) -> Result<Profile, AppError> {
    let base = conn
        .query_row(
            "SELECT first_name, last_name, headline, current_status, field, career_objective,
                    career_summary, sought_position_types, mobility, availability, updated_at
               FROM user_profile WHERE id = 1",
            [],
            |row| {
                Ok(Profile {
                    first_name: row.get(0)?,
                    last_name: row.get(1)?,
                    headline: row.get(2)?,
                    current_status: row.get(3)?,
                    field: row.get(4)?,
                    career_objective: row.get(5)?,
                    career_summary: row.get(6)?,
                    sought_position_types: row.get(7)?,
                    mobility: row.get(8)?,
                    availability: row.get(9)?,
                    contacts: Contacts::default(),
                    updated_at: row.get(10)?,
                })
            },
        )
        .optional()?;
    let Some(mut profile) = base else { return Ok(Profile::default()) };
    let mut stmt = conn.prepare("SELECT kind, value FROM contact_item WHERE profile_id = 1 ORDER BY sort_order")?;
    let rows = stmt.query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))?;
    for row in rows {
        let (kind, value) = row?;
        profile.contacts.set(&kind, value)?;
    }
    Ok(profile)
}

/// Enregistre tout le profil en une transaction : une coupure laisse
/// l'état précédent intact.
pub fn save(conn: &mut Connection, input: ValidProfile) -> Result<Profile, AppError> {
    let tx = conn.transaction()?;
    let saved = save_in(&tx, input)?;
    tx.commit()?;
    Ok(saved)
}

/// Enregistre dans une transaction ouverte par l'appelant.
pub(crate) fn save_in(tx: &Connection, input: ValidProfile) -> Result<Profile, AppError> {
    let p = input.0;
    tx.execute(
        "INSERT INTO user_profile (id, first_name, last_name, headline, current_status, field,
                                   career_objective, career_summary, sought_position_types, mobility, availability)
         VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
         ON CONFLICT (id) DO UPDATE SET
             first_name = excluded.first_name, last_name = excluded.last_name,
             headline = excluded.headline, current_status = excluded.current_status,
             field = excluded.field, career_objective = excluded.career_objective,
             career_summary = excluded.career_summary,
             sought_position_types = excluded.sought_position_types,
             mobility = excluded.mobility, availability = excluded.availability,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')",
        params![
            p.first_name,
            p.last_name,
            p.headline,
            p.current_status,
            p.field,
            p.career_objective,
            p.career_summary,
            p.sought_position_types,
            p.mobility,
            p.availability,
        ],
    )?;
    tx.execute("DELETE FROM contact_item WHERE profile_id = 1", [])?;
    for (order, (kind, value)) in p.contacts.entries().into_iter().enumerate() {
        if let Some(value) = value {
            tx.execute(
                "INSERT INTO contact_item (profile_id, kind, value, sort_order) VALUES (1, ?1, ?2, ?3)",
                params![kind, value, order as i64],
            )?;
        }
    }
    get(tx)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    fn with_contacts(contacts: Contacts) -> ProfileInput {
        ProfileInput { contacts, ..Default::default() }
    }

    fn err(field: &'static str, code: &'static str) -> AppError {
        AppError::Validation { field, code }
    }

    #[test]
    fn profil_vide_tant_que_rien_n_est_enregistre() {
        let conn = db::open_in_memory();
        assert_eq!(get(&conn).unwrap(), Profile::default());
    }

    #[test]
    fn enregistre_relit_puis_remplace() {
        let mut conn = db::open_in_memory();
        let input = ProfileInput {
            first_name: Some("  Camille ".into()),
            last_name: Some("Exemple".into()),
            headline: Some("Analyste GRC junior".into()),
            career_summary: Some("Résumé.\nSur deux lignes.".into()),
            mobility: Some("   ".into()),
            contacts: Contacts {
                email: Some("camille@example.org".into()),
                linkedin: Some("linkedin.com/in/exemple".into()),
                city: Some("Lyon".into()),
                ..Default::default()
            },
            ..Default::default()
        };
        let saved = save(&mut conn, input.validate().unwrap()).unwrap();
        assert_eq!(saved.first_name.as_deref(), Some("Camille"));
        assert_eq!(saved.mobility, None, "une chaîne vide devient absente");
        assert_eq!(saved.contacts.linkedin.as_deref(), Some("https://linkedin.com/in/exemple"));
        assert!(saved.updated_at.is_some());
        assert_eq!(get(&conn).unwrap(), saved);

        // Un second enregistrement remplace tout, y compris les coordonnées retirées.
        let second = ProfileInput {
            first_name: Some("Camille".into()),
            contacts: Contacts { phone: Some("+33 6 12 34 56 78".into()), ..Default::default() },
            ..Default::default()
        };
        let saved = save(&mut conn, second.validate().unwrap()).unwrap();
        assert_eq!(saved.last_name, None);
        assert_eq!(saved.contacts, Contacts { phone: Some("+33 6 12 34 56 78".into()), ..Default::default() });
        let rows: i64 = conn.query_row("SELECT count(*) FROM user_profile", [], |r| r.get(0)).unwrap();
        assert_eq!(rows, 1, "un seul profil");
    }

    #[test]
    fn limites_en_caracteres() {
        let ok = ProfileInput { first_name: Some("é".repeat(NAME_MAX)), ..Default::default() };
        assert!(ok.validate().is_ok());
        let long = ProfileInput { career_summary: Some("x".repeat(SUMMARY_MAX + 1)), ..Default::default() };
        assert_eq!(long.validate().unwrap_err(), err("careerSummary", "too_long"));
    }

    #[test]
    fn adresses_e_mail() {
        for good in ["a@b.fr", "prenom.nom+cv@exemple-site.org", "zoé@exemple.fr"] {
            assert!(email(Some(good.into())).is_ok(), "{good}");
        }
        for bad in ["sans-arobase", "a@b", "a@@b.fr", "a@b.fr@c.fr", "a b@c.fr", "@b.fr", "a@.fr", "a@b..fr", "a@b_c.fr"] {
            assert_eq!(email(Some(bad.into())).unwrap_err(), err("email", "format"), "{bad}");
        }
    }

    #[test]
    fn telephones() {
        for good in ["+33 6 12 34 56 78", "06.12.34.56.78", "(514) 555-0199", "+237 6 99 99 99 99"] {
            assert!(phone(Some(good.into())).is_ok(), "{good}");
        }
        for bad in ["12345", "06 12 34 56 78 ext", "33+612345678", "+33 6 12 34 56 78 90 12 34 56", "téléphone"] {
            assert_eq!(phone(Some(bad.into())).unwrap_err(), err("phone", "format"), "{bad}");
        }
    }

    #[test]
    fn liens_web() {
        let w = |v: &str| url(Some(v.into()), "website", Site::Any);
        assert_eq!(w("exemple.fr").unwrap().as_deref(), Some("https://exemple.fr"));
        assert_eq!(w("http://exemple.fr/cv?x=1#a").unwrap().as_deref(), Some("http://exemple.fr/cv?x=1#a"));
        assert_eq!(w("HTTPS://Exemple.fr").unwrap().as_deref(), Some("HTTPS://Exemple.fr"));
        assert!(w("https://exemple.fr:8443/").is_ok());
        for bad in ["javascript:alert(1)", "file:///C:/x", "ftp://exemple.fr", "data:text/html,x"] {
            assert_eq!(w(bad).unwrap_err(), err("website", "scheme"), "{bad}");
        }
        for bad in ["https://", "https://localhost", "exemple .fr", "https://exemple.fr:abc", "https://user@exemple.fr", "https://-x.fr"] {
            assert_eq!(w(bad).unwrap_err(), err("website", "format"), "{bad}");
        }
    }

    #[test]
    fn linkedin_et_github_sur_leur_domaine() {
        let li = |v: &str| url(Some(v.into()), "linkedin", Site::LinkedIn);
        assert!(li("https://www.linkedin.com/in/exemple").is_ok());
        assert!(li("fr.linkedin.com/in/exemple").is_ok());
        assert_eq!(li("https://linkedin.com.exemple.fr/in/x").unwrap_err(), err("linkedin", "domain"));
        let gh = |v: &str| url(Some(v.into()), "github", Site::GitHub);
        assert!(gh("github.com/exemple").is_ok());
        assert_eq!(gh("https://gitlab.com/exemple").unwrap_err(), err("github", "domain"));
    }

    #[test]
    fn refuse_les_champs_inconnus() {
        assert!(serde_json::from_str::<ProfileInput>(r#"{"firstName":"A","age":30}"#).is_err());
        assert!(serde_json::from_str::<ProfileInput>(r#"{"contacts":{"adresse":"1 rue X"}}"#).is_err());
        let ok = serde_json::from_str::<ProfileInput>(r#"{"contacts":{"email":"a@b.fr"}}"#).unwrap();
        assert_eq!(ok.contacts.email.as_deref(), Some("a@b.fr"));
    }

    #[test]
    fn la_base_rejette_ce_qui_contournerait_la_validation() {
        let conn = db::open_in_memory();
        assert!(conn.execute("INSERT INTO user_profile (id) VALUES (2)", []).is_err(), "un seul profil");
        conn.execute("INSERT INTO user_profile (id) VALUES (1)", []).unwrap();
        assert!(conn.execute("INSERT INTO contact_item (kind, value) VALUES ('adresse', 'x')", []).is_err());
        assert!(conn.execute("INSERT INTO contact_item (kind, value) VALUES ('email', '')", []).is_err());
        conn.execute("INSERT INTO contact_item (kind, value) VALUES ('email', 'a@b.fr')", []).unwrap();
        assert!(conn.execute("INSERT INTO contact_item (kind, value) VALUES ('email', 'c@d.fr')", []).is_err(), "une coordonnée par type");
    }

    #[test]
    fn une_erreur_en_cours_d_enregistrement_ne_laisse_rien_a_moitie() {
        let mut conn = db::open_in_memory();
        let first = ProfileInput { first_name: Some("Avant".into()), ..with_contacts(Contacts { city: Some("Lyon".into()), ..Default::default() }) };
        let before = save(&mut conn, first.validate().unwrap()).unwrap();
        // Une contrainte qui échoue en cours de transaction (déclencheur de test).
        conn.execute_batch(
            "CREATE TEMP TRIGGER panne BEFORE INSERT ON contact_item BEGIN SELECT RAISE(ABORT, 'panne'); END;",
        )
        .unwrap();
        let second = ProfileInput { first_name: Some("Après".into()), ..with_contacts(Contacts { city: Some("Paris".into()), ..Default::default() }) };
        assert_eq!(save(&mut conn, second.validate().unwrap()), Err(AppError::Storage));
        conn.execute_batch("DROP TRIGGER panne;").unwrap();
        assert_eq!(get(&conn).unwrap(), before);
    }

    #[test]
    fn survit_a_la_reouverture_du_fichier() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("test.db");
        {
            let mut conn = db::open(&path).unwrap();
            save(&mut conn, ProfileInput { last_name: Some("Exemple".into()), ..Default::default() }.validate().unwrap()).unwrap();
        }
        let conn = db::open(&path).unwrap();
        assert_eq!(get(&conn).unwrap().last_name.as_deref(), Some("Exemple"));
    }
}
