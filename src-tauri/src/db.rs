//! Схема базы и открытие хранилища.
//!
//! Версия схемы хранится в `meta.schema_version`. Чтобы потом добавить
//! хранение распакованного содержимого с дедупликацией по кускам (вариант 3),
//! достаточно новой миграции: таблица `blobs` уже отделена от версий.

use rusqlite::{params, Connection};
use std::path::Path;

/// 1 — первая версия; 2 — зашифрованное описание секретных проектов.
pub const SCHEMA_VERSION: i64 = 2;

const SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS meta (
    key   TEXT PRIMARY KEY,
    value BLOB
);
CREATE TABLE IF NOT EXISTS categories (
    id     INTEGER PRIMARY KEY,
    name   TEXT NOT NULL,
    icon   TEXT NOT NULL DEFAULT 'folder',
    secure INTEGER NOT NULL DEFAULT 0,
    sort   INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS projects (
    id          INTEGER PRIMARY KEY,
    category_id INTEGER NOT NULL REFERENCES categories(id),
    name        TEXT NOT NULL,
    sealed_name BLOB,
    icon        TEXT,
    description TEXT NOT NULL DEFAULT '',
    sealed_description BLOB,
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS versions (
    id            INTEGER PRIMARY KEY,
    project_id    INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    kind          TEXT NOT NULL,
    format        TEXT NOT NULL,
    original_name TEXT NOT NULL,
    label         TEXT NOT NULL DEFAULT '',
    version_date  TEXT NOT NULL,
    note          TEXT NOT NULL DEFAULT '',
    tags          TEXT NOT NULL DEFAULT '[]',
    starred       INTEGER NOT NULL DEFAULT 0,
    size          INTEGER NOT NULL,
    file_count    INTEGER NOT NULL,
    index_status  TEXT NOT NULL DEFAULT 'none',
    sealed        BLOB,
    password      BLOB,
    created_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_versions_project ON versions(project_id);
CREATE TABLE IF NOT EXISTS version_files (
    version_id INTEGER NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
    path       TEXT NOT NULL,
    is_dir     INTEGER NOT NULL DEFAULT 0,
    size       INTEGER NOT NULL DEFAULT 0,
    crc        INTEGER,
    blob       TEXT,
    mtime      INTEGER
);
CREATE INDEX IF NOT EXISTS idx_vf_version ON version_files(version_id);
CREATE INDEX IF NOT EXISTS idx_vf_blob ON version_files(blob);
CREATE TABLE IF NOT EXISTS archive_entries (
    version_id INTEGER NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
    path       TEXT NOT NULL,
    is_dir     INTEGER NOT NULL DEFAULT 0,
    size       INTEGER NOT NULL DEFAULT 0,
    crc        INTEGER
);
CREATE INDEX IF NOT EXISTS idx_ae_version ON archive_entries(version_id);
CREATE TABLE IF NOT EXISTS blobs (
    hash   TEXT PRIMARY KEY,
    size   INTEGER NOT NULL,
    sealed INTEGER NOT NULL DEFAULT 0
);
"#;

const DEFAULT_CATEGORIES: &[(&str, &str, bool)] = &[
    ("Сайты", "world", false),
    ("Расширения", "puzzle", false),
    ("Экспорты", "database-export", false),
    ("Сейвы игр", "device-gamepad-2", false),
    ("Разное", "box", false),
    ("Секретное", "lock", true),
];

pub fn open(path: &Path) -> rusqlite::Result<Connection> {
    let conn = Connection::open(path)?;
    conn.pragma_update(None, "journal_mode", "WAL")?;
    conn.pragma_update(None, "synchronous", "NORMAL")?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    // Чужую базу (с таблицами, но без нашей `meta`) не трогаем.
    let tables: i64 = conn.query_row("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table'", [], |r| r.get(0))?;
    let ours: i64 = conn.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'meta'",
        [],
        |r| r.get(0),
    )?;
    if tables > 0 && ours == 0 {
        return Err(rusqlite::Error::InvalidParameterName(
            "vault.db в этой папке — не база Versiary".into(),
        ));
    }
    conn.execute_batch(SCHEMA)?;

    let version: Option<i64> = conn
        .query_row("SELECT CAST(value AS INTEGER) FROM meta WHERE key = 'schema_version'", [], |r| r.get(0))
        .ok();
    if version.is_none() {
        let tx = conn.unchecked_transaction()?;
        for (i, (name, icon, secure)) in DEFAULT_CATEGORIES.iter().enumerate() {
            tx.execute(
                "INSERT INTO categories(name, icon, secure, sort) VALUES (?1, ?2, ?3, ?4)",
                params![name, icon, secure, i as i64],
            )?;
        }
        tx.execute(
            "INSERT INTO meta(key, value) VALUES ('schema_version', ?1)",
            params![SCHEMA_VERSION],
        )?;
        tx.commit()?;
    } else {
        migrate(&conn, version.unwrap_or(1))?;
    }
    Ok(conn)
}

/// Миграции схемы по шагам. Новая версия схемы — новый шаг здесь.
fn migrate(conn: &Connection, from: i64) -> rusqlite::Result<()> {
    if from > SCHEMA_VERSION {
        return Err(rusqlite::Error::InvalidParameterName(format!(
            "хранилище создано более новой версией Versiary (схема {from}), обнови программу"
        )));
    }
    let tx = conn.unchecked_transaction()?;
    if from < 2 {
        tx.execute_batch("ALTER TABLE projects ADD COLUMN sealed_description BLOB;")?;
        // Открытое описание секретных проектов переносим в шифрованную колонку
        // при следующем сохранении проекта; до этого прячем его из открытого вида
        // нельзя без ключа, поэтому просто оставляем как есть.
    }
    tx.execute(
        "UPDATE meta SET value = ?1 WHERE key = 'schema_version'",
        params![SCHEMA_VERSION],
    )?;
    tx.commit()
}

pub fn get_meta(conn: &Connection, key: &str) -> Option<Vec<u8>> {
    conn.query_row("SELECT value FROM meta WHERE key = ?1", [key], |r| r.get(0)).ok()
}

pub fn set_meta(conn: &Connection, key: &str, value: &[u8]) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO meta(key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp_db() -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("vault-test-{}", crate::crypto::random_hex()));
        std::fs::create_dir_all(&d).unwrap();
        d.join("vault.db")
    }

    #[test]
    fn fresh_db_has_defaults_and_current_schema() {
        let c = open(&tmp_db()).unwrap();
        let cats: i64 = c.query_row("SELECT COUNT(*) FROM categories", [], |r| r.get(0)).unwrap();
        let secure: i64 = c.query_row("SELECT COUNT(*) FROM categories WHERE secure = 1", [], |r| r.get(0)).unwrap();
        let v: i64 = c.query_row("SELECT CAST(value AS INTEGER) FROM meta WHERE key = 'schema_version'", [], |r| r.get(0)).unwrap();
        assert_eq!((cats, secure, v), (6, 1, SCHEMA_VERSION));
        assert!(c.prepare("SELECT sealed_description FROM projects").is_ok());
    }

    #[test]
    fn migrates_v1_vault() {
        let p = tmp_db();
        {
            let c = Connection::open(&p).unwrap();
            c.execute_batch(
                "CREATE TABLE meta (key TEXT PRIMARY KEY, value BLOB);
                 CREATE TABLE categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL, icon TEXT NOT NULL DEFAULT 'folder',
                                          secure INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0);
                 CREATE TABLE projects (id INTEGER PRIMARY KEY, category_id INTEGER NOT NULL, name TEXT NOT NULL,
                                        sealed_name BLOB, icon TEXT, description TEXT NOT NULL DEFAULT '',
                                        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
                 INSERT INTO categories(name, icon) VALUES ('Сайты', 'world');
                 INSERT INTO projects(category_id, name, created_at, updated_at) VALUES (1, 'mylinks', 0, 0);
                 INSERT INTO meta VALUES ('schema_version', 1);",
            )
            .unwrap();
        }
        let c = open(&p).unwrap();
        let v: i64 = c.query_row("SELECT CAST(value AS INTEGER) FROM meta WHERE key = 'schema_version'", [], |r| r.get(0)).unwrap();
        assert_eq!(v, SCHEMA_VERSION);
        let name: String = c.query_row("SELECT name FROM projects WHERE sealed_description IS NULL", [], |r| r.get(0)).unwrap();
        assert_eq!(name, "mylinks", "данные сохранились после миграции");
    }

    #[test]
    fn refuses_foreign_database() {
        let p = tmp_db();
        Connection::open(&p).unwrap().execute_batch("CREATE TABLE users (id INTEGER);").unwrap();
        assert!(open(&p).is_err());
        let tables: i64 = Connection::open(&p)
            .unwrap()
            .query_row("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(tables, 1, "чужая база не изменилась");
    }
}