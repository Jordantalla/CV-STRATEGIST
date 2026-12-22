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
    include_str!("../../migrations/0017_cv_language_templates.sql"),
];

#[derive(Debug, thiserror::Error)]
pub enum MigrationError {
    #[error("la base (version {found}) est plus récente que l'application (version {supported})")]
    DatabaseTooNew { found: i64, supported: i64 },
    #[error("la migration {version} laisserait des références brisées")]
    BrokenReferences { version: i64 },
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
        // Reconstruction d'une table (procédure de SQLite) : clés étrangères suspendues
        // le temps de la transaction, puis toutes les références vérifiées avant validation.
        let rebuild = sql.starts_with("-- foreign_keys: off");
        let enforced: bool = conn.pragma_query_value(None, "foreign_keys", |row| row.get(0))?;
        if rebuild {
            conn.pragma_update(None, "foreign_keys", false)?;
        }
        let applied = apply(conn, sql, version, rebuild);
        if rebuild {
            conn.pragma_update(None, "foreign_keys", enforced)?;
        }
        applied?;
        log::info!("migration {version} appliquée");
    }
    Ok(())
}

fn apply(conn: &mut Connection, sql: &str, version: i64, rebuild: bool) -> Result<(), MigrationError> {
    let tx = conn.transaction()?;
    tx.execute_batch(sql)?;
    if rebuild {
        let broken: i64 = tx.query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |row| row.get(0))?;
        if broken > 0 {
            return Err(MigrationError::BrokenReferences { version });
        }
    }
    tx.pragma_update(None, "user_version", version)?;
    tx.commit()?;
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

    /// 0017 reconstruit `cv_document` : les CV, leurs rubriques et leurs versions restent liés.
    #[test]
    fn la_reconstruction_de_cv_document_garde_lignes_et_liens() {
        let mut conn = Connection::open_in_memory().unwrap();
        conn.pragma_update(None, "foreign_keys", true).unwrap();
        for (i, sql) in MIGRATIONS[..16].iter().enumerate() {
            conn.execute_batch(sql).unwrap();
            conn.pragma_update(None, "user_version", i as i64 + 1).unwrap();
        }
        let cv = "0193f000-0000-7000-9000-000000000001";
        conn.execute_batch(&format!(
            "INSERT INTO cv_document (id, title, template, max_pages) VALUES ('{cv}', 'CV fictif', 'modern', 1);
             INSERT INTO cv_section (id, cv_id, kind, title, included, sort_order)
                 VALUES ('0193f000-0000-7000-9000-000000000002', '{cv}', 'skills', 'Compétences', 1, 0);
             INSERT INTO cv_version (id, cv_id, label, state, render)
                 VALUES ('0193f000-0000-7000-9000-000000000003', '{cv}', 'v1', '{{}}', '{{}}');"
        ))
        .unwrap();

        migrate(&mut conn).unwrap();
        assert!(conn.pragma_query_value(None, "foreign_keys", |r| r.get::<_, bool>(0)).unwrap());
        let (template, pages, language): (String, i64, String) =
            conn.query_row("SELECT template, max_pages, language FROM cv_document", [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap();
        assert_eq!((template.as_str(), pages, language.as_str()), ("modern", 1, "fr"));
        conn.execute(&format!("UPDATE cv_document SET template = 'international', language = 'en' WHERE id = '{cv}'"), []).unwrap();
        conn.execute(&format!("UPDATE cv_document SET language = 'de' WHERE id = '{cv}'"), []).unwrap_err();
        // La suppression en cascade passe toujours par la nouvelle table.
        conn.execute(&format!("DELETE FROM cv_document WHERE id = '{cv}'"), []).unwrap();
        let left: i64 = conn.query_row("SELECT (SELECT count(*) FROM cv_section) + (SELECT count(*) FROM cv_version)", [], |r| r.get(0)).unwrap();
        assert_eq!(left, 0);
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
