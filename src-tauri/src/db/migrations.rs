//! Migrations versionnées, suivies par `PRAGMA user_version`.
//!
//! Chaque migration s'applique dans sa propre transaction avec la mise à jour
//! de `user_version` : une coupure laisse la base dans l'état précédent.

use rusqlite::Connection;

/// Liste ordonnée. Ne jamais modifier une migration publiée : en ajouter une.
const MIGRATIONS: &[&str] = &[
    include_str!("../../migrations/0001_job_target.sql"),
    include_str!("../../migrations/0002_user_profile.sql"),
    include_str!("../../migrations/0003_education_experience.sql"),
    include_str!("../../migrations/0004_skills_certifications_projects_languages.sql"),
    include_str!("../../migrations/0005_demo_and_missing_info.sql"),
    include_str!("../../migrations/0006_cv.sql"),
    include_str!("../../migrations/0007_cv_template.sql"),
    include_str!("../../migrations/0008_cv_layout.sql"),
    include_str!("../../migrations/0009_cv_version.sql"),
    include_str!("../../migrations/0010_job_offer.sql"),
    include_str!("../../migrations/0011_job_requirement.sql"),
    include_str!("../../migrations/0012_score_weights.sql"),
    include_str!("../../migrations/0013_cv_own_texts.sql"),
    include_str!("../../migrations/0014_cv_offer.sql"),
    include_str!("../../migrations/0015_cv_version_report.sql"),
    include_str!("../../migrations/0016_application.sql"),
];

#[derive(Debug, thiserror::Error)]
pub enum MigrationError {
    #[error("la base (version {found}) est plus récente que l'application (version {supported})")]
    DatabaseTooNew { found: i64, supported: i64 },
    #[error(transparent)]
    Sqlite(#[from] rusqlite::Error),
}

pub fn latest_version() -> i64 {
    MIGRATIONS.len() as i64
}

pub fn current_version(conn: &Connection) -> rusqlite::Result<i64> {
    conn.pragma_query_value(None, "user_version", |row| row.get(0))
}

pub fn migrate(conn: &mut Connection) -> Result<(), MigrationError> {
    let current = current_version(conn)?;
    let latest = latest_version();
    if current > latest {
        return Err(MigrationError::DatabaseTooNew { found: current, supported: latest });
    }
    for (index, sql) in MIGRATIONS.iter().enumerate().skip(current as usize) {
        let version = index as i64 + 1;
        let tx = conn.transaction()?;
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "user_version", version)?;
        tx.commit()?;
        log::info!("migration {version} appliquée");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn applique_toutes_les_migrations_sur_une_base_vide() {
        let mut conn = Connection::open_in_memory().unwrap();
        migrate(&mut conn).unwrap();
        assert_eq!(current_version(&conn).unwrap(), latest_version());
    }

    #[test]
    fn est_idempotent() {
        let mut conn = Connection::open_in_memory().unwrap();
        migrate(&mut conn).unwrap();
        migrate(&mut conn).unwrap();
        assert_eq!(current_version(&conn).unwrap(), latest_version());
    }

    #[test]
    fn refuse_une_base_plus_recente_que_l_application() {
        let mut conn = Connection::open_in_memory().unwrap();
        conn.pragma_update(None, "user_version", latest_version() + 1).unwrap();
        assert!(matches!(migrate(&mut conn), Err(MigrationError::DatabaseTooNew { .. })));
    }

    #[test]
    fn une_migration_en_echec_ne_laisse_aucune_trace() {
        let mut conn = Connection::open_in_memory().unwrap();
        let tx = conn.transaction().unwrap();
        tx.execute_batch("CREATE TABLE t (x INTEGER); INSERT INTO inexistante VALUES (1);")
            .unwrap_err();
        drop(tx); // abandon = rollback
        let exists: i64 = conn
            .query_row("SELECT count(*) FROM sqlite_master WHERE name = 't'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(exists, 0);
        assert_eq!(current_version(&conn).unwrap(), 0);
    }
}
