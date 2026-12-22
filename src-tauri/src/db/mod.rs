//! Accès à la base SQLite locale.

/// Énumération stockée en texte, avec `CHECK` correspondant en base.
macro_rules! sql_enum {
    ($name:ident { $($variant:ident => $text:literal),+ $(,)? }) => {
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
        pub enum $name { $(#[serde(rename = $text)] $variant),+ }

        impl $name {
            pub fn as_str(self) -> &'static str {
                match self { $(Self::$variant => $text),+ }
            }
            pub(crate) fn parse(text: &str) -> Option<Self> {
                match text { $($text => Some(Self::$variant),)+ _ => None }
            }
        }
    };
}

pub mod certification;
pub mod cv;
pub mod cv_version;
pub mod demo;
pub mod education;
pub mod experience;
pub mod application;
pub mod job_offer;
pub mod job_requirement;
pub mod job_target;
pub mod language;
mod migrations;
pub mod profile;
pub mod profile_import;
pub mod project;
pub mod score_weights;
pub mod skill;
mod text;

use std::path::Path;

use rusqlite::Connection;

pub use migrations::{current_version, latest_version, migrate, MigrationError};

/// Ouvre (ou crée) la base à `path`, la configure et applique les migrations.
pub fn open(path: &Path) -> Result<Connection, MigrationError> {
    let mut conn = Connection::open(path)?;
    configure(&conn)?;
    migrate(&mut conn)?;
    Ok(conn)
}

/// Base en mémoire, pour les tests.
#[cfg(test)]
pub fn open_in_memory() -> Connection {
    let mut conn = Connection::open_in_memory().expect("base en mémoire");
    configure(&conn).expect("configuration");
    migrate(&mut conn).expect("migrations");
    conn
}

fn configure(conn: &Connection) -> rusqlite::Result<()> {
    conn.pragma_update(None, "foreign_keys", "ON")?;
    // WAL : lectures non bloquées par les écritures, meilleure résistance aux coupures.
    conn.pragma_update(None, "journal_mode", "WAL")?;
    conn.pragma_update(None, "synchronous", "NORMAL")?;
    conn.busy_timeout(std::time::Duration::from_secs(5))?;
    Ok(())
}
