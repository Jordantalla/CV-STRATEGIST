//! Sauvegarde, restauration, export JSON et suppression des données (L13, D-028).
//!
//! Sauvegarde : un fichier `.cvsbackup`, archive ZIP contenant une copie
//! cohérente de la base (`VACUUM INTO`) et un manifeste (format, versions,
//! date, taille et empreinte SHA-256). Facultativement chiffrée par phrase de
//! passe (age, scrypt).
//!
//! Restauration : tout est vérifié **avant** de toucher à la base en service
//! (taille, contenu exact de l'archive, manifeste, empreinte, intégrité SQLite,
//! version du schéma, migrations), puis la base est remplacée en gardant
//! l'ancienne de côté jusqu'au succès.
//!
//! Aucune entrée de l'archive n'est extraite sous son propre nom : seuls deux
//! noms attendus sont lus, en mémoire, avec des tailles bornées.

use std::io::{Cursor, Read, Write};
use std::path::{Path, PathBuf};

use age::secrecy::SecretString;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::db;
use crate::error::AppError;

/// Taille maximale d'un fichier de sauvegarde lu.
pub const BACKUP_MAX: u64 = 200 * 1024 * 1024;
/// Taille maximale de la base décompressée (protection contre les archives piégées).
const DB_MAX: u64 = 512 * 1024 * 1024;
const MANIFEST_MAX: u64 = 64 * 1024;
const DB_ENTRY: &str = "cv-strategist.db";
const MANIFEST_ENTRY: &str = "manifest.json";
const FORMAT: &str = "cv-strategist-backup";
const FORMAT_VERSION: u32 = 1;
const AGE_MAGIC: &[u8] = b"age-encryption.org/v1";
/// Coût scrypt (2^18, soit 256 Mio) : fixe, pour qu'une sauvegarde s'ouvre aussi
/// sur un ordinateur plus lent que celui qui l'a créée.
const SCRYPT_LOG_N: u8 = 18;
/// Coût maximal accepté à la lecture (1 Gio) : un fichier piégé ne bloque pas l'application.
const SCRYPT_MAX_LOG_N: u8 = 20;
pub const PASSPHRASE_MIN: usize = 12;
const PASSPHRASE_MAX: usize = 1024;
/// Mot à saisir pour confirmer la suppression de toutes les données.
pub const DELETE_WORD: &str = "SUPPRIMER";

const STAGING_BACKUP: &str = "backup-staging.db";
const STAGING_RESTORE: &str = "restore-staging.db";
/// Copies faites avant une mise à niveau de la base (dossier de données).
const AUTO_DIR: &str = "backups";
const ASIDE: &str = "cv-strategist.db.avant-remplacement";

fn invalid(code: &'static str) -> AppError {
    AppError::Validation { field: "backup", code }
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Manifest {
    format: String,
    format_version: u32,
    app_version: String,
    schema_version: i64,
    created_at: String,
    files: Vec<FileEntry>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct FileEntry {
    name: String,
    size: u64,
    sha256: String,
}

/// Contenu d'une sauvegarde vérifiée, montré avant de confirmer la restauration.
#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub created_at: String,
    pub app_version: String,
    pub counts: Counts,
}

#[derive(Debug, Serialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Counts {
    pub experiences: i64,
    pub education: i64,
    pub certifications: i64,
    pub projects: i64,
    pub skills: i64,
    pub languages: i64,
    pub targets: i64,
    pub offers: i64,
    pub cvs: i64,
    pub versions: i64,
    pub applications: i64,
}

pub fn counts(conn: &Connection) -> Result<Counts, AppError> {
    let n = |table: &str| -> Result<i64, AppError> { Ok(conn.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |r| r.get(0))?) };
    Ok(Counts {
        experiences: n("experience")?,
        education: n("education")?,
        certifications: n("certification")?,
        projects: n("project")?,
        skills: n("skill")?,
        languages: n("language")?,
        targets: n("job_target")?,
        offers: n("job_offer")?,
        cvs: n("cv_document")?,
        versions: n("cv_version")?,
        applications: n("application")?,
    })
}

/// Phrase de passe : facultative, mais assez longue si elle est donnée.
pub fn passphrase(value: Option<&str>) -> Result<Option<SecretString>, AppError> {
    match value {
        None => Ok(None),
        Some(p) => {
            let len = p.chars().count();
            if len < PASSPHRASE_MIN {
                Err(invalid("passphrase_short"))
            } else if len > PASSPHRASE_MAX {
                Err(invalid("passphrase_long"))
            } else {
                Ok(Some(SecretString::from(p.to_owned())))
            }
        }
    }
}

fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

fn now(conn: &Connection) -> Result<String, AppError> {
    Ok(conn.query_row("SELECT strftime('%Y-%m-%dT%H:%M:%SZ', 'now')", [], |r| r.get(0))?)
}

fn remove_if_exists(path: &Path) {
    if let Err(e) = std::fs::remove_file(path)
        && e.kind() != std::io::ErrorKind::NotFound
    {
        log::warn!("fichier temporaire non supprimé : {}", e.kind());
    }
}

/// Copie cohérente de la base, lue en mémoire ; le fichier temporaire est toujours supprimé.
fn snapshot(conn: &Connection, dir: &Path) -> Result<Vec<u8>, AppError> {
    let staging = dir.join(STAGING_BACKUP);
    remove_if_exists(&staging);
    let path = staging.to_str().ok_or(AppError::Storage)?;
    let result = conn.execute("VACUUM INTO ?1", [path]).map_err(AppError::from).and_then(|_| {
        std::fs::read(&staging).map_err(|e| {
            log::error!("lecture de la copie de la base impossible : {}", e.kind());
            AppError::Storage
        })
    });
    remove_if_exists(&staging);
    result
}

/// Crée le contenu d'un fichier de sauvegarde (archive, chiffrée si une phrase est donnée).
pub fn create(conn: &Connection, dir: &Path, passphrase: Option<SecretString>) -> Result<Vec<u8>, AppError> {
    let database = snapshot(conn, dir)?;
    let manifest = Manifest {
        format: FORMAT.into(),
        format_version: FORMAT_VERSION,
        app_version: env!("CARGO_PKG_VERSION").into(),
        schema_version: db::current_version(conn)?,
        created_at: now(conn)?,
        files: vec![FileEntry { name: DB_ENTRY.into(), size: database.len() as u64, sha256: sha256_hex(&database) }],
    };
    let archive = zip_archive(&manifest, &database)?;
    match passphrase {
        None => Ok(archive),
        Some(p) => encrypt(&archive, p),
    }
}

fn zip_archive(manifest: &Manifest, database: &[u8]) -> Result<Vec<u8>, AppError> {
    use zip::write::SimpleFileOptions;
    let fail = |e: zip::result::ZipError| {
        log::error!("création de l'archive impossible : {e}");
        AppError::Storage
    };
    let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
    let options = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    zip.start_file(MANIFEST_ENTRY, options).map_err(fail)?;
    let json = serde_json::to_vec_pretty(manifest).map_err(|_| AppError::Storage)?;
    zip.write_all(&json).map_err(|_| AppError::Storage)?;
    zip.start_file(DB_ENTRY, options).map_err(fail)?;
    zip.write_all(database).map_err(|_| AppError::Storage)?;
    Ok(zip.finish().map_err(fail)?.into_inner())
}

fn encrypt(bytes: &[u8], passphrase: SecretString) -> Result<Vec<u8>, AppError> {
    let mut out = Vec::with_capacity(bytes.len() + 1024);
    let mut recipient = age::scrypt::Recipient::new(passphrase);
    recipient.set_work_factor(SCRYPT_LOG_N);
    let encryptor = age::Encryptor::with_recipients(std::iter::once(&recipient as &dyn age::Recipient)).map_err(|_| AppError::Storage)?;
    let mut writer = encryptor.wrap_output(&mut out).map_err(|_| AppError::Storage)?;
    writer.write_all(bytes).map_err(|_| AppError::Storage)?;
    writer.finish().map_err(|_| AppError::Storage)?;
    Ok(out)
}

pub fn is_encrypted(bytes: &[u8]) -> bool {
    bytes.starts_with(AGE_MAGIC)
}

/// Déchiffre une sauvegarde ; une mauvaise phrase de passe a son propre code.
pub fn decrypt(bytes: &[u8], passphrase: SecretString) -> Result<Vec<u8>, AppError> {
    let decryptor = age::Decryptor::new_buffered(bytes).map_err(|_| invalid("damaged"))?;
    if !decryptor.is_scrypt() {
        return Err(invalid("not_backup"));
    }
    let mut identity = age::scrypt::Identity::new(passphrase);
    identity.set_max_work_factor(SCRYPT_MAX_LOG_N);
    let mut reader = decryptor.decrypt(std::iter::once(&identity as &dyn age::Identity)).map_err(|e| match e {
        age::DecryptError::DecryptionFailed | age::DecryptError::KeyDecryptionFailed | age::DecryptError::NoMatchingKeys => invalid("passphrase"),
        _ => invalid("damaged"),
    })?;
    let mut out = Vec::new();
    (&mut reader).take(BACKUP_MAX + 1).read_to_end(&mut out).map_err(|_| invalid("damaged"))?;
    if out.len() as u64 > BACKUP_MAX {
        return Err(invalid("too_large"));
    }
    Ok(out)
}

fn read_entry(archive: &mut zip::ZipArchive<Cursor<&[u8]>>, name: &str, max: u64) -> Result<Vec<u8>, AppError> {
    let entry = archive.by_name(name).map_err(|_| invalid("not_backup"))?;
    let mut bytes = Vec::new();
    entry.take(max + 1).read_to_end(&mut bytes).map_err(|_| invalid("damaged"))?;
    if bytes.len() as u64 > max {
        return Err(invalid("too_large"));
    }
    Ok(bytes)
}

/// Vérifie une archive (déjà déchiffrée) et prépare la base à restaurer dans
/// `dir`. Rien n'est remplacé ici. Renvoie le contenu de la sauvegarde.
pub fn stage(archive: &[u8], dir: &Path) -> Result<(PathBuf, BackupInfo), AppError> {
    let mut zip = zip::ZipArchive::new(Cursor::new(archive)).map_err(|_| invalid("not_backup"))?;
    let mut names = zip.file_names().map(|n| n.map(|n| n.into_owned())).collect::<Result<Vec<String>, _>>().map_err(|_| invalid("not_backup"))?;
    names.sort_unstable();
    if names != [DB_ENTRY, MANIFEST_ENTRY] {
        return Err(invalid("not_backup"));
    }
    let manifest: Manifest = serde_json::from_slice(&read_entry(&mut zip, MANIFEST_ENTRY, MANIFEST_MAX)?).map_err(|_| invalid("not_backup"))?;
    if manifest.format != FORMAT || manifest.format_version != FORMAT_VERSION {
        return Err(invalid("not_backup"));
    }
    if manifest.schema_version > db::latest_version() {
        return Err(invalid("too_new"));
    }
    let [file] = manifest.files.as_slice() else { return Err(invalid("not_backup")) };
    if file.name != DB_ENTRY {
        return Err(invalid("not_backup"));
    }
    let database = read_entry(&mut zip, DB_ENTRY, DB_MAX)?;
    if database.len() as u64 != file.size || sha256_hex(&database) != file.sha256 {
        return Err(invalid("damaged"));
    }

    let staged = dir.join(STAGING_RESTORE);
    remove_if_exists(&staged);
    let result = check_staged(&staged, &database, &manifest);
    if result.is_err() {
        remove_staged(&staged);
    }
    result.map(|info| (staged, info))
}

fn check_staged(staged: &Path, database: &[u8], manifest: &Manifest) -> Result<BackupInfo, AppError> {
    std::fs::write(staged, database).map_err(|e| {
        log::error!("écriture de la base à restaurer impossible : {}", e.kind());
        AppError::Storage
    })?;
    {
        let conn = Connection::open(staged).map_err(|_| invalid("damaged"))?;
        let integrity: String = conn.query_row("PRAGMA integrity_check", [], |r| r.get(0)).map_err(|_| invalid("damaged"))?;
        let version = db::current_version(&conn).map_err(|_| invalid("damaged"))?;
        if integrity != "ok" || version != manifest.schema_version {
            return Err(invalid("damaged"));
        }
    }
    // Une sauvegarde plus ancienne est mise à niveau ici, avant tout remplacement.
    let conn = db::open(staged).map_err(|e| {
        log::warn!("migration de la sauvegarde impossible : {e}");
        invalid("damaged")
    })?;
    let fk_errors: i64 = conn.query_row("SELECT COUNT(*) FROM pragma_foreign_key_check", [], |r| r.get(0)).map_err(|_| invalid("damaged"))?;
    if fk_errors > 0 {
        return Err(invalid("damaged"));
    }
    // Le fichier vient de l'extérieur : son schéma doit être exactement celui de
    // l'application (ni déclencheur, ni vue, ni table ajoutés).
    let reference = Connection::open_in_memory().map_err(AppError::from).and_then(|mut c| {
        db::migrate(&mut c).map_err(|_| AppError::Storage)?;
        schema(&c)
    })?;
    if schema(&conn).map_err(|_| invalid("damaged"))? != reference {
        return Err(invalid("damaged"));
    }
    let counts = counts(&conn).map_err(|_| invalid("damaged"))?;
    conn.close().map_err(|_| AppError::Storage)?;
    Ok(BackupInfo { created_at: manifest.created_at.clone(), app_version: manifest.app_version.clone(), counts })
}

fn schema(conn: &Connection) -> Result<Vec<(String, String, Option<String>)>, AppError> {
    let mut stmt = conn.prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_stat%' ORDER BY type, name")?;
    let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Supprime une base préparée et ses fichiers annexes.
pub fn remove_staged(staged: &Path) {
    for suffix in ["", "-wal", "-shm"] {
        remove_if_exists(&PathBuf::from(format!("{}{suffix}", staged.display())));
    }
}

fn sidecars(db_path: &Path) -> [PathBuf; 2] {
    [PathBuf::from(format!("{}-wal", db_path.display())), PathBuf::from(format!("{}-shm", db_path.display()))]
}

/// Remplace la base en service par `replacement` (ou par une base vide si `None`).
/// L'ancienne base est mise de côté et rétablie si la nouvelle ne s'ouvre pas.
fn swap(conn: &mut Connection, db_path: &Path, replacement: Option<&Path>) -> Result<(), AppError> {
    conn.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(()))?;
    let old = std::mem::replace(conn, Connection::open_in_memory()?);
    if let Err((old, e)) = old.close() {
        log::error!("fermeture de la base impossible : {e}");
        *conn = old;
        return Err(AppError::Storage);
    }
    let aside = db_path.with_file_name(ASIDE);
    remove_if_exists(&aside);
    let reopen = |conn: &mut Connection| -> Result<(), AppError> {
        *conn = db::open(db_path).map_err(|e| {
            log::error!("réouverture de la base impossible : {e}");
            AppError::Storage
        })?;
        Ok(())
    };
    if let Err(e) = std::fs::rename(db_path, &aside) {
        log::error!("mise de côté de la base impossible : {}", e.kind());
        reopen(conn)?;
        return Err(AppError::Storage);
    }
    for side in sidecars(db_path) {
        remove_if_exists(&side);
    }
    let placed = match replacement {
        Some(p) => std::fs::rename(p, db_path).map_err(|e| {
            log::error!("mise en place de la base impossible : {}", e.kind());
            AppError::Storage
        }),
        None => Ok(()),
    };
    match placed.and_then(|()| db::open(db_path).map_err(|e| {
        log::error!("ouverture de la nouvelle base impossible : {e}");
        AppError::Storage
    })) {
        Ok(new) => {
            *conn = new;
            remove_if_exists(&aside);
            Ok(())
        }
        Err(e) => {
            remove_staged(db_path);
            std::fs::rename(&aside, db_path).map_err(|_| AppError::Storage)?;
            reopen(conn)?;
            Err(e)
        }
    }
}

/// Restaure la base préparée par [`stage`].
pub fn restore(conn: &mut Connection, db_path: &Path, staged: &Path) -> Result<(), AppError> {
    let result = swap(conn, db_path, Some(staged));
    remove_staged(staged);
    result
}

/// Efface toutes les données : copies automatiques, puis base remplacée par une base vide.
pub fn wipe(conn: &mut Connection, db_path: &Path) -> Result<(), AppError> {
    let auto = db_path.with_file_name(AUTO_DIR);
    if auto.exists() {
        std::fs::remove_dir_all(&auto).map_err(|e| {
            log::error!("suppression des copies automatiques impossible : {}", e.kind());
            AppError::Storage
        })?;
    }
    swap(conn, db_path, None)
}

/// Avant une mise à niveau du schéma, garde une copie restaurable de la base
/// (la dernière seulement). Un échec est journalisé sans bloquer : chaque
/// migration reste transactionnelle.
pub fn before_migration(dir: &Path, db_file: &str) {
    let path = dir.join(db_file);
    if !path.exists() {
        return;
    }
    let copy = || -> Result<(), AppError> {
        let conn = Connection::open(&path)?;
        let version = db::current_version(&conn)?;
        if version == 0 || version >= db::latest_version() {
            return Ok(());
        }
        let bytes = create(&conn, dir, None)?;
        let auto = dir.join(AUTO_DIR);
        std::fs::create_dir_all(&auto).map_err(|_| AppError::Storage)?;
        let target = auto.join(format!("avant-mise-a-niveau-v{version}.cvsbackup"));
        std::fs::write(&target, bytes).map_err(|_| AppError::Storage)?;
        for entry in std::fs::read_dir(&auto).map_err(|_| AppError::Storage)?.flatten() {
            if entry.path() != target {
                remove_if_exists(&entry.path());
            }
        }
        log::info!("copie de la base faite avant mise à niveau (version {version})");
        Ok(())
    };
    if copy().is_err() {
        log::error!("copie avant mise à niveau impossible");
    }
}

/// Au démarrage : termine proprement un remplacement interrompu.
/// Base absente mais mise de côté : on la rétablit. Fichiers temporaires : supprimés.
pub fn recover(dir: &Path, db_file: &str) {
    let db_path = dir.join(db_file);
    let aside = dir.join(ASIDE);
    if aside.exists() {
        if db_path.exists() {
            remove_if_exists(&aside);
        } else if std::fs::rename(&aside, &db_path).is_ok() {
            log::warn!("remplacement interrompu : base précédente rétablie");
        }
    }
    remove_if_exists(&dir.join(STAGING_BACKUP));
    remove_staged(&dir.join(STAGING_RESTORE));
}

/// Nom proposé pour un fichier de sauvegarde ou d'export (date du jour).
pub fn file_stem(conn: &Connection, prefix: &str) -> Result<String, AppError> {
    let day: String = conn.query_row("SELECT strftime('%Y-%m-%d', 'now', 'localtime')", [], |r| r.get(0))?;
    Ok(format!("{prefix} {day}"))
}

/// Toutes les données, en JSON lisible (portabilité).
pub fn export_json(conn: &Connection) -> Result<Vec<u8>, AppError> {
    use crate::db::{application, certification, cv, cv_version, demo, education, experience, job_offer, job_requirement, job_target, language, profile, project, score_weights, skill};
    let mut cvs = Vec::new();
    for summary in cv::list(conn)? {
        let id = job_target::parse_id(&summary.id)?;
        let versions = cv_version::list(conn, &id)?
            .iter()
            .map(|v| cv_version::get(conn, &job_target::parse_id(&v.id)?))
            .collect::<Result<Vec<_>, _>>()?;
        cvs.push(serde_json::json!({ "cv": cv::get(conn, &id)?, "versions": versions }));
    }
    let mut offers = Vec::new();
    for offer in job_offer::list(conn)? {
        offers.push(serde_json::json!({ "requirements": job_requirement::list(conn, &offer.id)?, "offer": offer }));
    }
    let value = serde_json::json!({
        "format": "cv-strategist-export",
        "formatVersion": 1,
        "appVersion": env!("CARGO_PKG_VERSION"),
        "exportedAt": now(conn)?,
        "profile": profile::get(conn)?,
        "experiences": experience::list(conn)?,
        "education": education::list(conn)?,
        "certifications": certification::list(conn)?,
        "projects": project::list(conn)?,
        "skills": skill::list(conn)?,
        "languages": language::list(conn)?,
        "missingInfo": demo::notes(conn)?,
        "jobTargets": job_target::list(conn)?,
        "jobOffers": offers,
        "scoreWeights": score_weights::get(conn)?,
        "cvs": cvs,
        "applications": application::list(conn)?,
    });
    serde_json::to_vec_pretty(&value).map_err(|_| AppError::Storage)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp() -> tempfile::TempDir {
        tempfile::tempdir().expect("dossier temporaire")
    }

    /// Base sur disque avec une cible fictive.
    fn disk_db(dir: &Path, title: &str) -> (Connection, PathBuf) {
        let path = dir.join("cv-strategist.db");
        let conn = db::open(&path).expect("base");
        conn.execute(
            "INSERT INTO job_target (id, title, created_at, updated_at) VALUES (?1, ?2, '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z')",
            [uuid::Uuid::now_v7().to_string(), title.to_string()],
        )
        .expect("cible");
        (conn, path)
    }

    fn titles(conn: &Connection) -> Vec<String> {
        let mut stmt = conn.prepare("SELECT title FROM job_target ORDER BY title").unwrap();
        stmt.query_map([], |r| r.get(0)).unwrap().map(Result::unwrap).collect()
    }

    #[test]
    fn sauvegarde_puis_restauration_remplace_la_base() {
        let dir = temp();
        let (mut conn, path) = disk_db(dir.path(), "Cible sauvegardée");
        let backup = create(&conn, dir.path(), None).unwrap();
        assert!(!is_encrypted(&backup));
        conn.execute("UPDATE job_target SET title = 'Cible modifiée après'", []).unwrap();

        let (staged, info) = stage(&backup, dir.path()).unwrap();
        assert_eq!(info.counts.targets, 1);
        assert_eq!(info.app_version, env!("CARGO_PKG_VERSION"));
        assert_eq!(titles(&conn), ["Cible modifiée après"], "rien n'est remplacé avant la confirmation");

        restore(&mut conn, &path, &staged).unwrap();
        assert_eq!(titles(&conn), ["Cible sauvegardée"]);
        assert!(!staged.exists());
        assert!(!dir.path().join(ASIDE).exists());
        // La base restaurée reste utilisable et persistante.
        conn.execute("UPDATE job_target SET title = 'Après restauration'", []).unwrap();
        drop(conn);
        assert_eq!(titles(&db::open(&path).unwrap()), ["Après restauration"]);
    }

    #[test]
    fn sauvegarde_chiffree_phrase_exacte_exigee() {
        let dir = temp();
        let (conn, _) = disk_db(dir.path(), "Cible chiffrée");
        let pass = || passphrase(Some("phrase de passe fictive")).unwrap().unwrap();
        let backup = create(&conn, dir.path(), Some(pass())).unwrap();
        assert!(is_encrypted(&backup));
        assert!(!backup.windows(9).any(|w| w == b"job_targe"), "rien de lisible en clair");
        let wrong = passphrase(Some("autre phrase fictive")).unwrap().unwrap();
        assert_eq!(decrypt(&backup, wrong), Err(invalid("passphrase")));
        let archive = decrypt(&backup, pass()).unwrap();
        let (staged, info) = stage(&archive, dir.path()).unwrap();
        assert_eq!(info.counts.targets, 1);
        remove_staged(&staged);
    }

    #[test]
    fn phrase_de_passe_trop_courte_refusee() {
        assert_eq!(passphrase(Some("courte")).err(), Some(invalid("passphrase_short")));
        assert!(passphrase(None).unwrap().is_none());
    }

    #[test]
    fn archives_invalides_refusees_sans_toucher_a_la_base() {
        let dir = temp();
        let (conn, _) = disk_db(dir.path(), "Cible");
        let good = create(&conn, dir.path(), None).unwrap();

        assert_eq!(stage(b"pas une archive", dir.path()).err(), Some(invalid("not_backup")));

        // Base altérée : l'empreinte ne correspond plus.
        let mut zip = zip::ZipArchive::new(Cursor::new(&good[..])).unwrap();
        let manifest: Manifest = serde_json::from_slice(&read_entry(&mut zip, MANIFEST_ENTRY, MANIFEST_MAX).unwrap()).unwrap();
        let mut database = read_entry(&mut zip, DB_ENTRY, DB_MAX).unwrap();
        let last = database.len() - 1;
        database[last] ^= 0xff;
        assert_eq!(stage(&zip_archive(&manifest, &database).unwrap(), dir.path()).err(), Some(invalid("damaged")));

        // Schéma plus récent que l'application.
        let newer = Manifest { schema_version: db::latest_version() + 1, ..serde_json::from_slice(&serde_json::to_vec(&manifest).unwrap()).unwrap() };
        let database = read_entry(&mut zip, DB_ENTRY, DB_MAX).unwrap();
        assert_eq!(stage(&zip_archive(&newer, &database).unwrap(), dir.path()).err(), Some(invalid("too_new")));

        // Entrée supplémentaire (nom piégé) : refusée.
        let mut extra = zip::ZipWriter::new(Cursor::new(Vec::new()));
        let options = zip::write::SimpleFileOptions::default();
        for name in [MANIFEST_ENTRY, DB_ENTRY, "../../evil.txt"] {
            extra.start_file(name, options).unwrap();
            extra.write_all(b"x").unwrap();
        }
        let extra = extra.finish().unwrap().into_inner();
        assert_eq!(stage(&extra, dir.path()).err(), Some(invalid("not_backup")));

        // Fichier SQLite invalide derrière une empreinte correcte.
        let junk = b"ceci n'est pas une base".to_vec();
        let forged = Manifest { files: vec![FileEntry { name: DB_ENTRY.into(), size: junk.len() as u64, sha256: sha256_hex(&junk) }], ..newer };
        let forged = Manifest { schema_version: db::latest_version(), ..forged };
        assert_eq!(stage(&zip_archive(&forged, &junk).unwrap(), dir.path()).err(), Some(invalid("damaged")));

        assert!(!dir.path().join(STAGING_RESTORE).exists(), "aucun fichier préparé ne reste");
        assert_eq!(titles(&conn), ["Cible"]);
    }

    #[test]
    fn schema_modifie_refuse() {
        let dir = temp();
        let (conn, _) = disk_db(dir.path(), "Cible");
        conn.execute_batch("CREATE TRIGGER piege AFTER INSERT ON job_target BEGIN DELETE FROM job_target; END").unwrap();
        let backup = create(&conn, dir.path(), None).unwrap();
        assert_eq!(stage(&backup, dir.path()).err(), Some(invalid("damaged")));
    }

    #[test]
    fn suppression_totale_donne_une_base_vide_utilisable() {
        let dir = temp();
        let (mut conn, path) = disk_db(dir.path(), "Cible à effacer");
        wipe(&mut conn, &path).unwrap();
        assert_eq!(counts(&conn).unwrap(), Counts::default());
        assert_eq!(db::current_version(&conn).unwrap(), db::latest_version());
        assert!(!dir.path().join(ASIDE).exists());
    }

    /// Base réellement laissée à la version 1 par une ancienne application.
    fn old_db(path: &Path) {
        let conn = Connection::open(path).unwrap();
        conn.execute_batch(include_str!("../migrations/0001_job_target.sql")).unwrap();
        conn.execute("INSERT INTO job_target (id, title) VALUES (?1, 'Ancienne cible')", [uuid::Uuid::now_v7().to_string()]).unwrap();
        conn.pragma_update(None, "user_version", 1).unwrap();
    }

    #[test]
    fn copie_avant_mise_a_niveau_restaurable_puis_effacee() {
        let dir = temp();
        let path = dir.path().join("cv-strategist.db");
        before_migration(dir.path(), "cv-strategist.db");
        assert!(!dir.path().join(AUTO_DIR).exists(), "première installation : rien à copier");
        old_db(&path);
        before_migration(dir.path(), "cv-strategist.db");
        let copy = std::fs::read(dir.path().join(AUTO_DIR).join("avant-mise-a-niveau-v1.cvsbackup")).unwrap();

        // Ancienne sauvegarde : mise à niveau à la restauration.
        let mut conn = db::open(&path).unwrap();
        conn.execute("DELETE FROM job_target", []).unwrap();
        let (staged, info) = stage(&copy, dir.path()).unwrap();
        assert_eq!(info.counts.targets, 1);
        restore(&mut conn, &path, &staged).unwrap();
        assert_eq!(titles(&conn), ["Ancienne cible"]);
        assert_eq!(db::current_version(&conn).unwrap(), db::latest_version());

        wipe(&mut conn, &path).unwrap();
        assert!(!dir.path().join(AUTO_DIR).exists());
        // Base à jour : aucune copie.
        before_migration(dir.path(), "cv-strategist.db");
        assert!(!dir.path().join(AUTO_DIR).exists());
    }

    #[test]
    fn demarrage_apres_remplacement_interrompu_retablit_la_base() {
        let dir = temp();
        let (conn, path) = disk_db(dir.path(), "Cible conservée");
        drop(conn);
        std::fs::rename(&path, dir.path().join(ASIDE)).unwrap();
        std::fs::write(dir.path().join(STAGING_RESTORE), b"x").unwrap();
        recover(dir.path(), "cv-strategist.db");
        assert!(path.exists());
        assert!(!dir.path().join(STAGING_RESTORE).exists());
        assert_eq!(titles(&db::open(&path).unwrap()), ["Cible conservée"]);
    }

    #[test]
    fn export_json_contient_toutes_les_rubriques() {
        let conn = db::open_in_memory();
        let json: serde_json::Value = serde_json::from_slice(&export_json(&conn).unwrap()).unwrap();
        for key in ["profile", "experiences", "education", "certifications", "projects", "skills", "languages", "missingInfo", "jobTargets", "jobOffers", "scoreWeights", "cvs", "applications"] {
            assert!(json.get(key).is_some(), "{key}");
        }
        assert_eq!(json["format"], "cv-strategist-export");
    }
}
