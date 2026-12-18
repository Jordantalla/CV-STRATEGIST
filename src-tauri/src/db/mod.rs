//! Accès à la base SQLite locale.

pub mod job_target;
mod migrations;
pub mod profile;
mod text;

use std::path::Path;

use rusqlite::Connection;

pub use migrations::{migrate, MigrationError};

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
