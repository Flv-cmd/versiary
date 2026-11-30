//! Команды, которые вызывает интерфейс.

use crate::archive::{self, Entry, Listing};
use crate::crypto::{self, Key};
use crate::diff::{self, DiffResult};
use crate::{db, store, AppState, Vault};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize, Serializer};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};
use walkdir::WalkDir;

// ---------------------------------------------------------------- ошибки

/// Ошибка, которую интерфейс получает обычной строкой.
#[derive(Debug)]
pub struct AppError(pub String);

impl<E: std::error::Error> From<E> for AppError {
    fn from(e: E) -> Self {
        AppError(e.to_string())
    }
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.0)
    }
}

pub type Res<T> = Result<T, AppError>;

fn msg(text: &str) -> AppError {
    AppError(text.to_string())
}

fn fail<T>(text: &str) -> Res<T> {
    Err(msg(text))
}

fn locked() -> &'static str {
    tr!("The secure section is locked", "Секретный раздел заблокирован")
}

// ---------------------------------------------------------------- утилиты

fn now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

fn mtime_ms(m: &fs::Metadata) -> Option<i64> {
    m.modified().ok()?.duration_since(UNIX_EPOCH).ok().map(|d| d.as_millis() as i64)
}

/// Дата `ГГГГ-ММ-ДД` из unix-времени (алгоритм Говарда Хиннанта).
fn date_from_unix(secs: i64) -> String {
    let z = secs.div_euclid(86_400) + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}")
}

pub fn with_vault<T>(app: &AppHandle, f: impl FnOnce(&mut Vault) -> Res<T>) -> Res<T> {
    let state = app.state::<AppState>();
    state.touch();
    let mut guard = state.lock();
    let v = guard.as_mut().ok_or_else(|| msg(tr!("No vault is open", "Хранилище не открыто")))?;
    f(v)
}

/// Дата версии строго в виде ГГГГ-ММ-ДД: по ней сортируются версии.
fn valid_date(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return false;
    }
    let num = |r: std::ops::Range<usize>| s[r].parse::<u32>().ok();
    matches!((num(0..4), num(5..7), num(8..10)), (Some(y), Some(m), Some(d)) if (1900..=2200).contains(&y) && (1..=12).contains(&m) && (1..=31).contains(&d))
}

/// Секретные данные можно удалять и переносить только при открытом разделе.
fn require_unlocked_if_secure(v: &Vault, secure: bool) -> Res<()> {
    if secure && v.dek.is_none() {
        return fail(locked());
    }
    Ok(())
}

/// Размер, число файлов и самая поздняя дата изменения внутри пути.
fn scan(p: &Path) -> (u64, usize, Option<i64>) {
    let Ok(meta) = fs::symlink_metadata(p) else {
        return (0, 0, None);
    };
    if !meta.is_dir() {
        return (meta.len(), 1, mtime_ms(&meta));
    }
    let (mut size, mut count, mut latest) = (0u64, 0usize, None::<i64>);
    for e in WalkDir::new(p).follow_links(false).into_iter().flatten() {
        if e.file_type().is_file() {
            if let Ok(m) = e.metadata() {
                size += m.len();
                count += 1;
                latest = latest.max(mtime_ms(&m));
            }
        }
    }
    (size, count, latest.or(mtime_ms(&meta)))
}

fn file_name(p: &Path) -> String {
    p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| p.display().to_string())
}

/// Имя файла, допустимое в Windows: без запрещённых символов и без
/// зарезервированных имён устройств (CON, NUL, COM1…), иначе запись не удастся.
fn sanitize_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| if "<>:\"/\\|?*".contains(c) || c.is_control() { '_' } else { c })
        .collect();
    let cleaned = cleaned.trim().trim_end_matches(['.', ' ']).to_string();
    if cleaned.is_empty() || cleaned == "." || cleaned == ".." {
        return "export".into();
    }
    let stem = cleaned.split('.').next().unwrap_or("").trim().to_ascii_uppercase();
    let reserved = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (stem.len() == 4
            && (stem.starts_with("COM") || stem.starts_with("LPT"))
            && stem.as_bytes()[3].is_ascii_digit());
    if reserved { format!("_{cleaned}") } else { cleaned }
}

/// Не перезаписывать существующее: `name (1).ext`, `name (2).ext`…
fn unique_path(p: &Path, is_dir: bool) -> PathBuf {
    if !p.exists() {
        return p.to_path_buf();
    }
    let parent = p.parent().map(Path::to_path_buf).unwrap_or_default();
    let name = file_name(p);
    let (stem, ext) = match (is_dir, name.rfind('.')) {
        (false, Some(i)) if i > 0 => (name[..i].to_string(), name[i..].to_string()),
        _ => (name.clone(), String::new()),
    };
    (1..)
        .map(|i| parent.join(format!("{stem} ({i}){ext}")))
        .find(|c| !c.exists())
        .expect("infinite iterator")
}

/// Относительный путь из базы без выхода за пределы папки назначения.
/// Делим и по `/`, и по `\`: в Windows оба — разделители, и `..\..\x`
/// одной «частью» иначе прошёл бы проверку.
fn safe_rel(p: &str) -> Res<PathBuf> {
    let mut out = PathBuf::new();
    for part in p.split(['/', '\\']) {
        if part.is_empty() || part == "." {
            continue;
        }
        if part == ".." || part.contains(':') || part.chars().any(|c| c.is_control()) {
            return fail(tr!("Invalid path in the version data", "Недопустимый путь в версии"));
        }
        out.push(sanitize_name(part));
    }
    if out.as_os_str().is_empty() {
        return fail(tr!("Empty path in the version data", "Пустой путь в версии"));
    }
    Ok(out)
}

// ---------------------------------------------------------------- прогресс

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ProgressEvent {
    op: String,
    label: String,
    done: u64,
    total: u64,
    index: usize,
    count: usize,
}

struct Tracker {
    app: AppHandle,
    op: &'static str,
    label: String,
    done: u64,
    total: u64,
    index: usize,
    count: usize,
    last: Option<Instant>,
    finished: bool,
}

impl Tracker {
    fn new(app: &AppHandle, op: &'static str, total: u64, count: usize) -> Self {
        Tracker { app: app.clone(), op, label: String::new(), done: 0, total, index: 0, count, last: None, finished: false }
    }
    fn step(&mut self, index: usize, label: impl Into<String>) {
        self.index = index;
        self.label = label.into();
        self.maybe_emit();
    }
    fn label(&mut self, label: impl Into<String>) {
        self.label = label.into();
        self.maybe_emit();
    }
    fn advance(&mut self, n: u64) {
        self.done += n;
        self.maybe_emit();
    }
    fn maybe_emit(&mut self) {
        if self.last.map_or(true, |t| t.elapsed().as_millis() >= 100) {
            self.emit();
            // Идёт долгая операция — это активность: автоблокировка не сорвёт импорт.
            self.app.state::<AppState>().touch();
        }
    }
    fn emit(&mut self) {
        let _ = self.app.emit(
            "vault-progress",
            ProgressEvent {
                op: self.op.into(),
                label: self.label.clone(),
                done: self.done.min(self.total),
                total: self.total,
                index: self.index,
                count: self.count,
            },
        );
        self.last = Some(Instant::now());
    }
    fn finish(&mut self) {
        self.done = self.total;
        self.index = self.count;
        self.finished = true;
        self.emit();
    }
}

/// Если операция оборвалась ошибкой, всё равно сообщаем интерфейсу о конце —
/// иначе плашка прогресса висела бы на экране.
impl Drop for Tracker {
    fn drop(&mut self) {
        if !self.finished {
            self.finish();
        }
    }
}

// ---------------------------------------------------------------- конфиг

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(rename_all = "camelCase", default)]
pub struct ConfigFile {
    /// В портативном режиме путь внутри папки программы хранится относительным,
    /// чтобы всё работало и на флешке с другой буквой диска.
    pub vault_path: Option<String>,
    /// "en" (по умолчанию) или "ru".
    pub language: Option<String>,
}

/// Настройки лежат в профиле Windows, а у портативной версии — в `data` рядом с exe.
fn config_path(app: &AppHandle) -> Res<PathBuf> {
    if let Some(data) = crate::portable_data_dir() {
        return Ok(data.join("config.json"));
    }
    Ok(app.path().app_config_dir().map_err(|e| AppError(e.to_string()))?.join("config.json"))
}

/// Путь к хранилищу для записи в настройки.
fn store_vault_path(root: &Path) -> String {
    if crate::portable_data_dir().is_some() {
        if let Some(rel) = crate::exe_dir().and_then(|d| root.strip_prefix(&d).ok().map(Path::to_path_buf)) {
            return rel.to_string_lossy().replace('\\', "/");
        }
    }
    root.display().to_string()
}

/// Путь к хранилищу из настроек: относительный считается от папки программы.
pub fn resolve_vault_path(stored: &str) -> PathBuf {
    // В настройках разделитель всегда «/», на диске — родной для системы.
    let p = PathBuf::from(stored.replace('/', std::path::MAIN_SEPARATOR_STR));
    if p.is_relative() {
        if let Some(dir) = crate::exe_dir() {
            return dir.join(p);
        }
    }
    p
}

fn update_config(app: &AppHandle, f: impl FnOnce(&mut ConfigFile)) -> Res<()> {
    let mut cfg = load_config(app);
    f(&mut cfg);
    save_config(app, &cfg)
}

/// Язык интерфейса: сохраняется в настройках и сразу применяется к сообщениям бэкенда.
#[tauri::command]
pub async fn set_language_pref(app: AppHandle, language: String) -> Res<()> {
    let lang = if language == "ru" { "ru" } else { "en" };
    crate::set_language(lang);
    update_config(&app, |c| c.language = Some(lang.to_string()))
}

pub fn load_config(app: &AppHandle) -> ConfigFile {
    config_path(app)
        .ok()
        .and_then(|p| fs::read(p).ok())
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

fn save_config(app: &AppHandle, cfg: &ConfigFile) -> Res<()> {
    let path = config_path(app)?;
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    fs::write(path, serde_json::to_vec_pretty(cfg)?)?;
    Ok(())
}

fn open_dir() -> PathBuf {
    std::env::temp_dir().join("versiary-open")
}

/// Удаляет все временные копии, открытые через «Открыть» (при запуске и выходе).
pub fn cleanup_open_dir() {
    let _ = fs::remove_dir_all(open_dir());
}

/// Удаляет только расшифрованные копии секретных файлов (при блокировке).
/// Файл, который сейчас открыт в другой программе, Windows удалить не даст —
/// он уйдёт при выходе или следующем запуске.
pub fn cleanup_secure_open_dir() {
    let _ = fs::remove_dir_all(open_dir().join("secure"));
}

/// Отметка активности из интерфейса (движение мыши, клавиши) для автоблокировки.
#[tauri::command]
pub async fn touch(app: AppHandle) -> Res<()> {
    app.state::<AppState>().touch();
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppStatus {
    vault_path: Option<String>,
    opened: bool,
    language: String,
    portable: bool,
    /// Где портативной версии удобнее всего держать хранилище: `data/vault` рядом с exe.
    portable_vault_path: Option<String>,
    config_path: Option<String>,
}

#[tauri::command]
pub async fn get_status(app: AppHandle) -> Res<AppStatus> {
    let cfg = load_config(&app);
    let opened = app.state::<AppState>().lock().is_some();
    let portable = crate::portable_data_dir();
    Ok(AppStatus {
        vault_path: cfg.vault_path.as_deref().map(|p| resolve_vault_path(p).display().to_string()),
        opened,
        language: cfg.language.unwrap_or_else(|| "en".into()),
        portable: portable.is_some(),
        portable_vault_path: portable.map(|d| d.join("vault").display().to_string()),
        config_path: config_path(&app).ok().map(|p| p.display().to_string()),
    })
}

/// Открывает хранилище. Если выбрана непустая чужая папка, хранилище
/// создаётся в подпапке `Versiary`, чтобы не смешиваться с её содержимым.
#[tauri::command]
pub async fn open_vault(app: AppHandle, path: String) -> Res<String> {
    let chosen = PathBuf::from(path.trim());
    if chosen.as_os_str().is_empty() {
        return fail(tr!("No folder selected", "Не выбрана папка"));
    }
    let is_empty = fs::read_dir(&chosen).map(|mut d| d.next().is_none()).unwrap_or(true);
    let root = if chosen.join("vault.db").exists() || is_empty { chosen } else { chosen.join("Versiary") };
    let root_used = fs::read_dir(&root).map(|mut d| d.next().is_some()).unwrap_or(false);
    if root_used && !root.join("vault.db").exists() {
        return Err(AppError(tr!(
            format!("The folder “{}” already exists and isn't a Versiary vault. Choose an empty folder.", root.display()),
            format!("Папка «{}» уже существует и не похожа на хранилище Versiary. Выбери пустую папку.", root.display())
        )));
    }
    let state = app.state::<AppState>();
    {
        let mut guard = state.lock();
        let same = guard.as_ref().is_some_and(|v| same_path(&v.root, &root));
        // То же самое хранилище повторно не открываем: оно держит свой lock-файл.
        // Новое открываем до закрытия старого, чтобы при ошибке остаться в старом.
        if !same {
            let fresh = Vault::open(&root).map_err(AppError)?;
            *guard = Some(fresh);
            cleanup_secure_open_dir();
        }
    }
    let stored = store_vault_path(&root);
    update_config(&app, |c| c.vault_path = Some(stored))?;
    Ok(root.display().to_string())
}

fn same_path(a: &Path, b: &Path) -> bool {
    match (fs::canonicalize(a), fs::canonicalize(b)) {
        (Ok(x), Ok(y)) => x == y,
        _ => a == b,
    }
}

#[tauri::command]
pub async fn close_vault(app: AppHandle) -> Res<()> {
    *app.state::<AppState>().lock() = None;
    cleanup_secure_open_dir();
    update_config(&app, |c| c.vault_path = None)
}

#[tauri::command]
pub async fn reveal_vault(app: AppHandle) -> Res<()> {
    let root = with_vault(&app, |v| Ok(v.root.clone()))?;
    tauri_plugin_opener::open_path(root, None::<&str>)?;
    Ok(())
}

#[tauri::command]
pub async fn reveal_path(path: String) -> Res<()> {
    tauri_plugin_opener::reveal_item_in_dir(path)?;
    Ok(())
}

// ---------------------------------------------------------------- обзор и категории

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryInfo {
    id: i64,
    /// Пусто у стандартной категории, которую не переименовывали: интерфейс
    /// показывает перевод по `builtin`.
    name: String,
    icon: String,
    secure: bool,
    project_count: i64,
    builtin: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    vault_path: String,
    categories: Vec<CategoryInfo>,
    project_count: i64,
    version_count: i64,
    original_size: i64,
    stored_size: i64,
    secure_configured: bool,
    secure_unlocked: bool,
}

fn category_secure(conn: &Connection, id: i64) -> Res<bool> {
    conn.query_row("SELECT secure FROM categories WHERE id = ?1", [id], |r| r.get(0))
        .optional()?
        .ok_or_else(|| msg(tr!("Category not found", "Категория не найдена")))
}

fn project_secure(conn: &Connection, id: i64) -> Res<bool> {
    conn.query_row(
        "SELECT c.secure FROM projects p JOIN categories c ON c.id = p.category_id WHERE p.id = ?1",
        [id],
        |r| r.get(0),
    )
    .optional()?
    .ok_or_else(|| msg(tr!("Project not found", "Проект не найден")))
}

#[tauri::command]
pub async fn get_overview(app: AppHandle) -> Res<Overview> {
    with_vault(&app, |v| {
        let mut stmt = v.conn.prepare(
            "SELECT c.id, c.name, c.icon, c.secure,
                    (SELECT COUNT(*) FROM projects p WHERE p.category_id = c.id), c.builtin
             FROM categories c ORDER BY c.sort, c.id",
        )?;
        let categories = stmt
            .query_map([], |r| {
                Ok(CategoryInfo {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    icon: r.get(2)?,
                    secure: r.get(3)?,
                    project_count: r.get(4)?,
                    builtin: r.get(5)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        let one = |sql: &str| -> Res<i64> { Ok(v.conn.query_row(sql, [], |r| r.get(0))?) };
        Ok(Overview {
            vault_path: v.root.display().to_string(),
            categories,
            project_count: one("SELECT COUNT(*) FROM projects")?,
            version_count: one("SELECT COUNT(*) FROM versions")?,
            original_size: one("SELECT COALESCE(SUM(size), 0) FROM versions")?,
            stored_size: one("SELECT COALESCE(SUM(size), 0) FROM blobs")?,
            secure_configured: db::get_meta(&v.conn, "dek_wrapped").is_some(),
            secure_unlocked: v.dek.is_some(),
        })
    })
}

#[tauri::command]
pub async fn create_category(app: AppHandle, name: String, icon: String) -> Res<i64> {
    let name = name.trim().to_string();
    if name.is_empty() {
        return fail(tr!("Enter a category name", "Укажи название категории"));
    }
    with_vault(&app, |v| {
        let sort: i64 = v.conn.query_row("SELECT COALESCE(MAX(sort), 0) + 1 FROM categories", [], |r| r.get(0))?;
        v.conn.execute(
            "INSERT INTO categories(name, icon, secure, sort) VALUES (?1, ?2, 0, ?3)",
            params![name, icon, sort],
        )?;
        Ok(v.conn.last_insert_rowid())
    })
}

#[tauri::command]
pub async fn update_category(app: AppHandle, id: i64, name: String, icon: String) -> Res<()> {
    let name = name.trim().to_string();
    with_vault(&app, |v| {
        // Пустое имя допустимо только у стандартной категории: тогда её
        // название снова берётся из перевода.
        let builtin: Option<String> = v
            .conn
            .query_row("SELECT builtin FROM categories WHERE id = ?1", [id], |r| r.get(0))
            .optional()?
            .flatten();
        if name.is_empty() && builtin.is_none() {
            return fail(tr!("Enter a category name", "Укажи название категории"));
        }
        v.conn.execute("UPDATE categories SET name = ?1, icon = ?2 WHERE id = ?3", params![name, icon, id])?;
        Ok(())
    })
}

#[tauri::command]
pub async fn delete_category(app: AppHandle, id: i64) -> Res<()> {
    with_vault(&app, |v| {
        if category_secure(&v.conn, id)? {
            return fail(tr!("The secure section can't be deleted", "Секретный раздел удалить нельзя"));
        }
        let count: i64 = v.conn.query_row("SELECT COUNT(*) FROM projects WHERE category_id = ?1", [id], |r| r.get(0))?;
        if count > 0 {
            return fail(tr!("Move or delete the projects in this category first", "Сначала перенеси или удали проекты из этой категории"));
        }
        v.conn.execute("DELETE FROM categories WHERE id = ?1", [id])?;
        Ok(())
    })
}

// ---------------------------------------------------------------- проекты

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectInfo {
    id: i64,
    category_id: i64,
    name: String,
    icon: Option<String>,
    description: String,
    version_count: i64,
    total_size: i64,
    last_date: Option<String>,
    updated_at: i64,
    secure: bool,
}

fn decode_name(name: String, sealed: Option<Vec<u8>>, dek: Option<&Key>) -> String {
    match sealed {
        Some(s) => dek.and_then(|k| crypto::open_string(k, &s).ok()).unwrap_or_else(|| tr!("Hidden", "Скрыто").into()),
        None => name,
    }
}

fn seal_name(name: &str, secure: bool, dek: Option<&Key>) -> Res<(String, Option<Vec<u8>>)> {
    if secure {
        let key = dek.ok_or_else(|| msg(locked()))?;
        Ok((String::new(), Some(crypto::seal(key, name.as_bytes()))))
    } else {
        Ok((name.to_string(), None))
    }
}

fn create_project_inner(conn: &Connection, category_id: i64, name: &str, icon: Option<&str>, dek: Option<&Key>) -> Res<i64> {
    let name = name.trim();
    if name.is_empty() {
        return fail(tr!("Enter a project name", "Укажи название проекта"));
    }
    let secure = category_secure(conn, category_id)?;
    let (plain, sealed) = seal_name(name, secure, dek)?;
    let t = now();
    conn.execute(
        "INSERT INTO projects(category_id, name, sealed_name, icon, description, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, '', ?5, ?5)",
        params![category_id, plain, sealed, icon, t],
    )?;
    Ok(conn.last_insert_rowid())
}

/// Ищет проект с таким же названием в категории (без учёта регистра).
fn find_or_create_project(conn: &Connection, category_id: i64, name: &str, dek: Option<&Key>) -> Res<i64> {
    let target = name.trim().to_lowercase();
    let rows: Vec<(i64, String, Option<Vec<u8>>)> = conn
        .prepare("SELECT id, name, sealed_name FROM projects WHERE category_id = ?1")?
        .query_map([category_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<Result<_, _>>()?;
    for (id, n, s) in rows {
        if decode_name(n, s, dek).trim().to_lowercase() == target {
            return Ok(id);
        }
    }
    create_project_inner(conn, category_id, name, None, dek)
}

#[tauri::command]
pub async fn list_projects(app: AppHandle, category_id: Option<i64>) -> Res<Vec<ProjectInfo>> {
    with_vault(&app, |v| {
        if let Some(cid) = category_id {
            if category_secure(&v.conn, cid)? && v.dek.is_none() {
                return fail(locked());
            }
        }
        let dek = v.dek;
        let mut stmt = v.conn.prepare(
            "SELECT p.id, p.category_id, p.name, p.sealed_name, p.icon, p.description, p.updated_at, c.secure,
                    (SELECT COUNT(*) FROM versions x WHERE x.project_id = p.id),
                    (SELECT COALESCE(SUM(size), 0) FROM versions x WHERE x.project_id = p.id),
                    (SELECT MAX(version_date) FROM versions x WHERE x.project_id = p.id),
                    p.sealed_description
             FROM projects p JOIN categories c ON c.id = p.category_id
             WHERE (?1 IS NULL OR p.category_id = ?1)
             ORDER BY p.updated_at DESC, p.id DESC",
        )?;
        let rows = stmt.query_map(params![category_id], |r| {
            Ok((
                ProjectInfo {
                    id: r.get(0)?,
                    category_id: r.get(1)?,
                    name: r.get(2)?,
                    icon: r.get(4)?,
                    description: r.get(5)?,
                    updated_at: r.get(6)?,
                    secure: r.get(7)?,
                    version_count: r.get(8)?,
                    total_size: r.get(9)?,
                    last_date: r.get(10)?,
                },
                r.get::<_, Option<Vec<u8>>>(3)?,
                r.get::<_, Option<Vec<u8>>>(11)?,
            ))
        })?;
        let mut out = Vec::new();
        for row in rows {
            let (mut p, sealed, sealed_desc) = row?;
            if p.secure && dek.is_none() {
                continue;
            }
            p.name = decode_name(std::mem::take(&mut p.name), sealed, dek.as_ref());
            if let Some(d) = sealed_desc {
                p.description = decode_name(String::new(), Some(d), dek.as_ref());
            }
            out.push(p);
        }
        Ok(out)
    })
}

#[tauri::command]
pub async fn create_project(app: AppHandle, category_id: i64, name: String, icon: Option<String>) -> Res<i64> {
    with_vault(&app, |v| create_project_inner(&v.conn, category_id, &name, icon.as_deref(), v.dek.as_ref()))
}

#[tauri::command]
pub async fn update_project(
    app: AppHandle,
    id: i64,
    name: String,
    icon: Option<String>,
    description: String,
    category_id: i64,
) -> Res<()> {
    let name = name.trim().to_string();
    if name.is_empty() {
        return fail(tr!("Enter a project name", "Укажи название проекта"));
    }
    with_vault(&app, |v| {
        let old_secure = project_secure(&v.conn, id)?;
        let new_secure = category_secure(&v.conn, category_id)?;
        if old_secure != new_secure {
            return fail(tr!("A project can't be moved between the regular and secure sections", "Проект нельзя перенести между обычным и секретным разделом"));
        }
        let (plain, sealed) = seal_name(&name, new_secure, v.dek.as_ref())?;
        // Описание секретного проекта тоже шифруется: в нём может быть что угодно.
        let (desc_plain, desc_sealed) = seal_name(description.trim(), new_secure, v.dek.as_ref())?;
        v.conn.execute(
            "UPDATE projects SET name = ?1, sealed_name = ?2, icon = ?3, description = ?4, sealed_description = ?5,
                                 category_id = ?6, updated_at = ?7
             WHERE id = ?8",
            params![plain, sealed, icon, desc_plain, desc_sealed, category_id, now(), id],
        )?;
        Ok(())
    })
}

/// Удаляет версию из базы и возвращает объекты, на которые больше никто не
/// ссылается. Файлы удаляются только после успешного commit.
fn delete_version_rows(conn: &Connection, id: i64) -> Res<Vec<String>> {
    let blobs: Vec<String> = conn
        .prepare("SELECT DISTINCT blob FROM version_files WHERE version_id = ?1 AND blob IS NOT NULL")?
        .query_map([id], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    conn.execute("DELETE FROM versions WHERE id = ?1", [id])?;
    let mut orphaned = Vec::new();
    for b in blobs {
        let refs: i64 = conn.query_row("SELECT COUNT(*) FROM version_files WHERE blob = ?1", [&b], |r| r.get(0))?;
        if refs == 0 {
            conn.execute("DELETE FROM blobs WHERE hash = ?1", [&b])?;
            orphaned.push(b);
        }
    }
    Ok(orphaned)
}

#[tauri::command]
pub async fn delete_project(app: AppHandle, id: i64) -> Res<()> {
    with_vault(&app, |v| {
        let secure = project_secure(&v.conn, id)?;
        require_unlocked_if_secure(v, secure)?;
        let tx = v.conn.transaction()?;
        let ids: Vec<i64> = tx
            .prepare("SELECT id FROM versions WHERE project_id = ?1")?
            .query_map([id], |r| r.get(0))?
            .collect::<Result<_, _>>()?;
        let mut orphaned = Vec::new();
        for vid in ids {
            orphaned.extend(delete_version_rows(&tx, vid)?);
        }
        tx.execute("DELETE FROM projects WHERE id = ?1", [id])?;
        tx.commit()?;
        for b in orphaned {
            store::remove_blob(&v.root, &b);
        }
        Ok(())
    })
}

// ---------------------------------------------------------------- версии

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Changes {
    added: usize,
    removed: usize,
    changed: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionInfo {
    id: i64,
    project_id: i64,
    kind: String,
    format: String,
    original_name: String,
    label: String,
    version_date: String,
    note: String,
    tags: Vec<String>,
    starred: bool,
    size: i64,
    file_count: i64,
    index_status: String,
    has_password: bool,
    changes: Option<Changes>,
    created_at: i64,
    secure: bool,
}

struct VersionRow {
    id: i64,
    project_id: i64,
    kind: String,
    format: String,
    original_name: String,
    label: String,
    version_date: String,
    note: String,
    tags: String,
    starred: bool,
    size: i64,
    file_count: i64,
    index_status: String,
    sealed: Option<Vec<u8>>,
    has_password: bool,
    created_at: i64,
}

const VCOLS: &str = "id, project_id, kind, format, original_name, label, version_date, note, tags, starred, \
                     size, file_count, index_status, sealed, password IS NOT NULL, created_at";

fn map_vrow(r: &Row) -> rusqlite::Result<VersionRow> {
    Ok(VersionRow {
        id: r.get(0)?,
        project_id: r.get(1)?,
        kind: r.get(2)?,
        format: r.get(3)?,
        original_name: r.get(4)?,
        label: r.get(5)?,
        version_date: r.get(6)?,
        note: r.get(7)?,
        tags: r.get(8)?,
        starred: r.get(9)?,
        size: r.get(10)?,
        file_count: r.get(11)?,
        index_status: r.get(12)?,
        sealed: r.get(13)?,
        has_password: r.get(14)?,
        created_at: r.get(15)?,
    })
}

fn get_vrow(conn: &Connection, id: i64) -> Res<VersionRow> {
    conn.query_row(&format!("SELECT {VCOLS} FROM versions WHERE id = ?1"), [id], map_vrow)
        .optional()?
        .ok_or_else(|| msg(tr!("Version not found", "Версия не найдена")))
}

#[derive(Serialize, Deserialize, Clone, Default)]
struct FileRec {
    path: String,
    is_dir: bool,
    size: u64,
    crc: Option<u32>,
    blob: Option<String>,
    mtime: Option<i64>,
}

/// Метаданные версии. У секретных версий хранятся зашифрованным JSON целиком,
/// чтобы имена файлов и заметки не лежали в базе открытым текстом.
#[derive(Serialize, Deserialize, Default)]
struct VersionData {
    original_name: String,
    note: String,
    files: Vec<FileRec>,
    entries: Vec<Entry>,
    /// У секретных версий метка и теги тоже внутри шифрованного JSON.
    /// `None` — запись старого формата, где они ещё лежали в открытых колонках.
    #[serde(default)]
    label: Option<String>,
    #[serde(default)]
    tags: Option<Vec<String>>,
    /// Настоящий формат секретной версии (в открытой колонке — просто «file»).
    #[serde(default)]
    format: Option<String>,
}

/// Формат версии с учётом того, что у секретных он хранится зашифрованным.
fn effective_format(row: &VersionRow, data: &VersionData) -> String {
    data.format.clone().unwrap_or_else(|| row.format.clone())
}

fn load_data(conn: &Connection, row: &VersionRow, dek: Option<&Key>) -> Res<VersionData> {
    if let Some(sealed) = &row.sealed {
        let key = dek.ok_or_else(|| msg(locked()))?;
        let bytes = crypto::open(key, sealed).map_err(AppError)?;
        return Ok(serde_json::from_slice(&bytes)?);
    }
    let files = conn
        .prepare("SELECT path, is_dir, size, crc, blob, mtime FROM version_files WHERE version_id = ?1 ORDER BY path")?
        .query_map([row.id], |r| {
            Ok(FileRec {
                path: r.get(0)?,
                is_dir: r.get(1)?,
                size: r.get::<_, i64>(2)? as u64,
                crc: r.get::<_, Option<i64>>(3)?.map(|c| c as u32),
                blob: r.get(4)?,
                mtime: r.get(5)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    let entries = conn
        .prepare("SELECT path, is_dir, size, crc FROM archive_entries WHERE version_id = ?1 ORDER BY path")?
        .query_map([row.id], |r| {
            Ok(Entry {
                path: r.get(0)?,
                is_dir: r.get(1)?,
                size: r.get::<_, i64>(2)? as u64,
                crc: r.get::<_, Option<i64>>(3)?.map(|c| c as u32),
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(VersionData {
        original_name: row.original_name.clone(),
        note: row.note.clone(),
        files,
        entries,
        label: None,
        tags: None,
        format: None,
    })
}

fn files_as_entries(files: &[FileRec]) -> Vec<Entry> {
    files
        .iter()
        .map(|f| Entry { path: f.path.clone(), is_dir: f.is_dir, size: f.size, crc: f.crc })
        .collect()
}

/// Список файлов для сравнения. Одиночный файл (или архив без оглавления)
/// сравнивается целиком под общим именем, чтобы переименование не считалось
/// удалением и добавлением.
fn compare_entries(row: &VersionRow, data: &VersionData) -> Vec<Entry> {
    if row.kind == "folder" {
        return files_as_entries(&data.files);
    }
    if !data.entries.is_empty() {
        return data.entries.clone();
    }
    data.files
        .iter()
        .map(|f| Entry { path: tr!("(file contents)", "(содержимое файла)").into(), is_dir: false, size: f.size, crc: f.crc })
        .collect()
}

#[tauri::command]
pub async fn list_versions(app: AppHandle, project_id: i64) -> Res<Vec<VersionInfo>> {
    with_vault(&app, |v| {
        let secure = project_secure(&v.conn, project_id)?;
        if secure && v.dek.is_none() {
            return fail(locked());
        }
        let dek = v.dek;
        let rows: Vec<VersionRow> = v
            .conn
            .prepare(&format!(
                "SELECT {VCOLS} FROM versions WHERE project_id = ?1 ORDER BY version_date DESC, created_at DESC, id DESC"
            ))?
            .query_map([project_id], map_vrow)?
            .collect::<Result<_, _>>()?;
        // Повреждённая запись не ломает весь проект: показываем её с пометкой,
        // чтобы её можно было хотя бы удалить.
        let datas: Vec<VersionData> = rows
            .iter()
            .map(|r| {
                load_data(&v.conn, r, dek.as_ref()).unwrap_or_else(|e| VersionData {
                    original_name: tr!("(damaged record)", "(запись повреждена)").into(),
                    note: tr!(format!("Couldn't read the version data: {}", e.0), format!("Не удалось прочитать данные версии: {}", e.0)),
                    ..Default::default()
                })
            })
            .collect();
        let entries: Vec<Vec<Entry>> = rows.iter().zip(&datas).map(|(r, d)| compare_entries(r, d)).collect();
        let mut out = Vec::with_capacity(rows.len());
        for (i, (r, d)) in rows.into_iter().zip(datas).enumerate() {
            let changes = entries.get(i + 1).map(|older| {
                let dr = diff::diff(older, &entries[i]);
                Changes { added: dr.added.len(), removed: dr.removed.len(), changed: dr.changed.len() }
            });
            out.push(VersionInfo {
                id: r.id,
                project_id: r.project_id,
                format: d.format.clone().unwrap_or(r.format),
                kind: r.kind,
                original_name: d.original_name,
                label: d.label.unwrap_or(r.label),
                version_date: r.version_date,
                note: d.note,
                tags: d.tags.unwrap_or_else(|| serde_json::from_str(&r.tags).unwrap_or_default()),
                starred: r.starred,
                size: r.size,
                file_count: r.file_count,
                index_status: r.index_status,
                has_password: r.has_password,
                changes,
                created_at: r.created_at,
                secure,
            });
        }
        Ok(out)
    })
}

#[tauri::command]
pub async fn update_version(
    app: AppHandle,
    id: i64,
    label: String,
    version_date: String,
    note: String,
    tags: Vec<String>,
    starred: bool,
) -> Res<()> {
    if !valid_date(&version_date) {
        return fail(tr!("The version date must be in YYYY-MM-DD format", "Дата версии должна быть в формате ГГГГ-ММ-ДД"));
    }
    let tags: Vec<String> = tags.into_iter().map(|t| t.trim().to_string()).filter(|t| !t.is_empty()).collect();
    let tags_json = serde_json::to_string(&tags)?;
    with_vault(&app, |v| {
        let row = get_vrow(&v.conn, id)?;
        if let Some(sealed) = &row.sealed {
            let key = v.dek.ok_or_else(|| msg(locked()))?;
            let mut data: VersionData = serde_json::from_slice(&crypto::open(&key, sealed).map_err(AppError)?)?;
            data.note = note.trim().to_string();
            data.label = Some(label.trim().to_string());
            data.tags = Some(tags.clone());
            let resealed = crypto::seal(&key, &serde_json::to_vec(&data)?);
            // В открытых колонках секретной версии метки и тегов больше нет.
            v.conn.execute(
                "UPDATE versions SET label = '', version_date = ?1, tags = '[]', starred = ?2, sealed = ?3 WHERE id = ?4",
                params![version_date, starred, resealed, id],
            )?;
        } else {
            v.conn.execute(
                "UPDATE versions SET label = ?1, version_date = ?2, note = ?3, tags = ?4, starred = ?5 WHERE id = ?6",
                params![label.trim(), version_date, note.trim(), tags_json, starred, id],
            )?;
        }
        Ok(())
    })
}

#[tauri::command]
pub async fn move_version(app: AppHandle, id: i64, project_id: i64) -> Res<()> {
    with_vault(&app, |v| {
        let row = get_vrow(&v.conn, id)?;
        let secure = project_secure(&v.conn, row.project_id)?;
        if secure != project_secure(&v.conn, project_id)? {
            return fail(tr!("A version can't be moved between the regular and secure sections", "Версию нельзя перенести между обычным и секретным разделом"));
        }
        require_unlocked_if_secure(v, secure)?;
        v.conn.execute("UPDATE versions SET project_id = ?1 WHERE id = ?2", params![project_id, id])?;
        v.conn.execute("UPDATE projects SET updated_at = ?1 WHERE id = ?2", params![now(), project_id])?;
        Ok(())
    })
}

#[tauri::command]
pub async fn delete_version(app: AppHandle, id: i64) -> Res<()> {
    with_vault(&app, |v| {
        let row = get_vrow(&v.conn, id)?;
        let secure = project_secure(&v.conn, row.project_id)?;
        require_unlocked_if_secure(v, secure)?;
        let tx = v.conn.transaction()?;
        let orphaned = delete_version_rows(&tx, id)?;
        tx.commit()?;
        for b in orphaned {
            store::remove_blob(&v.root, &b);
        }
        Ok(())
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Contents {
    kind: String,
    format: String,
    original_name: String,
    index_status: String,
    entries: Vec<Entry>,
}

fn contents_of(row: &VersionRow, data: VersionData) -> Contents {
    let format = effective_format(row, &data);
    let entries = if row.kind == "folder" || data.entries.is_empty() {
        files_as_entries(&data.files)
    } else {
        data.entries
    };
    Contents {
        kind: row.kind.clone(),
        format,
        original_name: data.original_name,
        index_status: row.index_status.clone(),
        entries,
    }
}

#[tauri::command]
pub async fn version_contents(app: AppHandle, id: i64) -> Res<Contents> {
    with_vault(&app, |v| {
        let row = get_vrow(&v.conn, id)?;
        let data = load_data(&v.conn, &row, v.dek.as_ref())?;
        Ok(contents_of(&row, data))
    })
}

/// Перечитывает оглавление архива, например когда стал известен пароль.
#[tauri::command]
pub async fn reindex_version(app: AppHandle, id: i64, password: Option<String>, save_password: bool) -> Res<Contents> {
    tauri::async_runtime::spawn_blocking(move || -> Res<Contents> {
        let (row, data, root, dek, stored_pw) = with_vault(&app, |v| {
            let row = get_vrow(&v.conn, id)?;
            let data = load_data(&v.conn, &row, v.dek.as_ref())?;
            if row.kind != "file" || !archive::is_archive(&effective_format(&row, &data)) {
                return fail(tr!("This is not an archive", "Это не архив"));
            }
            let stored: Option<Vec<u8>> =
                v.conn.query_row("SELECT password FROM versions WHERE id = ?1", [id], |r| r.get(0))?;
            let stored_pw = match (stored, v.dek.as_ref()) {
                (Some(b), Some(k)) => crypto::open_string(k, &b).ok(),
                _ => None,
            };
            Ok((row, data, v.root.clone(), v.dek, stored_pw))
        })?;
        let password = password.map(|p| p.trim().to_string()).filter(|p| !p.is_empty());
        let use_pw = password.clone().or(stored_pw);
        let format = effective_format(&row, &data);
        let blob = data.files.first().and_then(|f| f.blob.clone()).ok_or_else(|| msg(tr!("This version has no file", "У версии нет файла")))?;
        check_blob_kind(&blob, row.sealed.is_some())?;

        let listing = if store::is_sealed(&blob) {
            let tmp = root.join("tmp").join(format!("{}.{}.part", crypto::random_hex(), format));
            store::write_blob(&root, &blob, dek.as_ref(), &tmp).map_err(AppError)?;
            let l = archive::list(&tmp, &format, use_pw.as_deref());
            let _ = fs::remove_file(&tmp);
            l
        } else {
            let path = store::blob_path(&root, &blob).ok_or_else(|| msg(tr!("Damaged database record", "Повреждённая запись в базе")))?;
            archive::list(&path, &format, use_pw.as_deref())
        };
        let status = listing.status();
        let entries = match listing {
            Listing::Ok(e) => e,
            _ => Vec::new(),
        };

        with_vault(&app, |v| {
            let dek = v.dek;
            // Строку перечитываем: пока читалось оглавление, заметку могли изменить.
            let row = get_vrow(&v.conn, id)?;
            let tx = v.conn.transaction()?;
            if let Some(sealed) = &row.sealed {
                let key = dek.ok_or_else(|| msg(locked()))?;
                let mut d: VersionData = serde_json::from_slice(&crypto::open(&key, sealed).map_err(AppError)?)?;
                d.entries = entries.clone();
                tx.execute(
                    "UPDATE versions SET sealed = ?1, index_status = ?2 WHERE id = ?3",
                    params![crypto::seal(&key, &serde_json::to_vec(&d)?), status, id],
                )?;
            } else {
                tx.execute("DELETE FROM archive_entries WHERE version_id = ?1", [id])?;
                {
                    let mut ins = tx.prepare(
                        "INSERT INTO archive_entries(version_id, path, is_dir, size, crc) VALUES (?1, ?2, ?3, ?4, ?5)",
                    )?;
                    for e in &entries {
                        ins.execute(params![id, e.path, e.is_dir, e.size as i64, e.crc.map(i64::from)])?;
                    }
                }
                tx.execute("UPDATE versions SET index_status = ?1 WHERE id = ?2", params![status, id])?;
            }
            if let (true, "ok", Some(pw)) = (save_password, status.as_str(), &password) {
                let key = dek.ok_or_else(|| msg(tr!("Unlock the Secure section first to save passwords", "Чтобы сохранить пароль, сначала открой раздел «Секретное»")))?;
                tx.execute("UPDATE versions SET password = ?1 WHERE id = ?2", params![crypto::seal(&key, pw.as_bytes()), id])?;
            }
            tx.commit()?;
            let row = get_vrow(&v.conn, id)?;
            let data = load_data(&v.conn, &row, v.dek.as_ref())?;
            Ok(contents_of(&row, data))
        })
    })
    .await?
}

#[tauri::command]
pub async fn compare_versions(app: AppHandle, older_id: i64, newer_id: i64) -> Res<DiffResult> {
    with_vault(&app, |v| {
        let a = get_vrow(&v.conn, older_id)?;
        let b = get_vrow(&v.conn, newer_id)?;
        let da = load_data(&v.conn, &a, v.dek.as_ref())?;
        let db_ = load_data(&v.conn, &b, v.dek.as_ref())?;
        Ok(diff::diff(&compare_entries(&a, &da), &compare_entries(&b, &db_)))
    })
}

#[tauri::command]
pub async fn get_version_password(app: AppHandle, id: i64) -> Res<Option<String>> {
    with_vault(&app, |v| {
        let key = v.dek.ok_or_else(|| msg(locked()))?;
        let stored: Option<Vec<u8>> = v.conn.query_row("SELECT password FROM versions WHERE id = ?1", [id], |r| r.get(0))?;
        stored.map(|b| crypto::open_string(&key, &b).map_err(AppError)).transpose()
    })
}

#[tauri::command]
pub async fn set_version_password(app: AppHandle, id: i64, password: Option<String>) -> Res<()> {
    with_vault(&app, |v| {
        let key = v.dek.ok_or_else(|| msg(tr!("Unlock the Secure section first to save passwords", "Чтобы сохранить пароль, сначала открой раздел «Секретное»")))?;
        let sealed = password
            .map(|p| p.trim().to_string())
            .filter(|p| !p.is_empty())
            .map(|p| crypto::seal(&key, p.as_bytes()));
        v.conn.execute("UPDATE versions SET password = ?1 WHERE id = ?2", params![sealed, id])?;
        Ok(())
    })
}

// ---------------------------------------------------------------- импорт

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PathInfo {
    path: String,
    name: String,
    is_dir: bool,
    size: u64,
    file_count: usize,
    modified: Option<i64>,
    format: String,
}

fn inspect(p: &Path) -> Option<PathInfo> {
    let meta = fs::symlink_metadata(p).ok()?;
    let (size, file_count, modified) = scan(p);
    Some(PathInfo {
        path: p.display().to_string(),
        name: file_name(p),
        is_dir: meta.is_dir(),
        size,
        file_count,
        modified,
        format: if meta.is_dir() { "folder".into() } else { archive::detect_format(p) },
    })
}

#[tauri::command]
pub async fn inspect_paths(paths: Vec<String>) -> Res<Vec<PathInfo>> {
    Ok(tauri::async_runtime::spawn_blocking(move || paths.iter().filter_map(|p| inspect(Path::new(p))).collect())
        .await?)
}

/// Содержимое папки первого уровня — для мастера массового импорта.
#[tauri::command]
pub async fn inspect_dir(path: String) -> Res<Vec<PathInfo>> {
    tauri::async_runtime::spawn_blocking(move || -> Res<Vec<PathInfo>> {
        let mut children: Vec<PathBuf> = fs::read_dir(&path)?
            .flatten()
            .map(|e| e.path())
            .filter(|p| {
                let n = file_name(p).to_lowercase();
                !matches!(n.as_str(), "desktop.ini" | "thumbs.db" | ".ds_store")
            })
            .collect();
        children.sort_by_key(|p| file_name(p).to_lowercase());
        Ok(children.iter().filter_map(|p| inspect(p)).collect())
    })
    .await?
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportItem {
    path: String,
    project_id: Option<i64>,
    new_project_name: Option<String>,
    new_project_category_id: Option<i64>,
    #[serde(default)]
    label: String,
    #[serde(default)]
    version_date: String,
    #[serde(default)]
    note: String,
    #[serde(default)]
    tags: Vec<String>,
    #[serde(default)]
    starred: bool,
    password: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportReport {
    imported: usize,
    errors: Vec<String>,
    project_ids: Vec<i64>,
}

/// Копирует файлы в хранилище. Оригиналы не трогаются.
#[tauri::command]
pub async fn import_items(app: AppHandle, items: Vec<ImportItem>) -> Res<ImportReport> {
    tauri::async_runtime::spawn_blocking(move || -> Res<ImportReport> {
        let total: u64 = items.iter().map(|i| scan(Path::new(&i.path)).0).sum();
        let mut tracker = Tracker::new(&app, "import", total, items.len());
        let mut report = ImportReport { imported: 0, errors: Vec::new(), project_ids: Vec::new() };
        for (idx, item) in items.iter().enumerate() {
            let name = file_name(Path::new(&item.path));
            tracker.step(idx, name.clone());
            match import_one(&app, item, &mut tracker) {
                Ok(pid) => {
                    report.imported += 1;
                    if !report.project_ids.contains(&pid) {
                        report.project_ids.push(pid);
                    }
                }
                Err(e) => report.errors.push(format!("{name}: {}", e.0)),
            }
        }
        tracker.finish();
        Ok(report)
    })
    .await?
}

/// Импорт одного элемента. Если между копированием файлов и записью в базу
/// какой-то общий файл успели удалить (удаление версии или проверка целостности
/// в это же время), попытка повторяется — файлы скопируются заново.
fn import_one(app: &AppHandle, item: &ImportItem, tracker: &mut Tracker) -> Res<i64> {
    match import_attempt(app, item, tracker) {
        Err(e) if e.0 == RETRY => import_attempt(app, item, tracker),
        other => other,
    }
}

const RETRY: &str = "\u{0}retry";

fn import_attempt(app: &AppHandle, item: &ImportItem, tracker: &mut Tracker) -> Res<i64> {
    let src = PathBuf::from(&item.path);
    let meta = fs::metadata(&src).map_err(|e| AppError(tr!(format!("can't read it ({e})"), format!("не удалось прочитать ({e})"))))?;
    let password = item.password.as_deref().map(str::trim).filter(|p| !p.is_empty()).map(String::from);
    let version_date = if item.version_date.trim().is_empty() {
        date_from_unix(mtime_ms(&meta).unwrap_or(now() * 1000) / 1000)
    } else {
        item.version_date.trim().to_string()
    };
    if !valid_date(&version_date) {
        return fail(tr!("the version date must be in YYYY-MM-DD format", "дата версии должна быть в формате ГГГГ-ММ-ДД"));
    }

    // Только проверки: проект создаётся в той же транзакции, что и версия,
    // чтобы при ошибке копирования не оставался пустой проект.
    let (secure, root, dek) = with_vault(app, |v| {
        let secure = match item.project_id {
            Some(id) => project_secure(&v.conn, id)?,
            None => {
                if item.new_project_name.as_deref().unwrap_or("").trim().is_empty() {
                    return fail(tr!("no project selected", "не выбран проект"));
                }
                category_secure(&v.conn, item.new_project_category_id.ok_or_else(|| msg(tr!("no category selected", "не выбрана категория")))?)?
            }
        };
        if secure && v.dek.is_none() {
            return fail(locked());
        }
        if password.is_some() && v.dek.is_none() {
            return fail(tr!("unlock the Secure section first to save the archive password", "чтобы сохранить пароль от архива, сначала открой раздел «Секретное»"));
        }
        Ok((secure, v.root.clone(), v.dek))
    })?;

    // Само хранилище (или папку, где оно лежит) импортировать нельзя: обход
    // папки натыкался бы на файлы, которые импорт сам же и создаёт.
    if let (Ok(src_c), Ok(root_c)) = (fs::canonicalize(&src), fs::canonicalize(&root)) {
        if src_c.starts_with(&root_c) || root_c.starts_with(&src_c) {
            return fail(tr!("the vault's own folder (or a folder that contains it) can't be added to the vault", "нельзя добавить в хранилище его собственную папку (или папку, внутри которой оно лежит)"));
        }
    }

    let seal_key = if secure { dek } else { None };
    let original_name = file_name(&src);
    let mut files: Vec<FileRec> = Vec::new();
    let mut blobs: Vec<(String, u64, bool)> = Vec::new();
    let mut entries: Vec<Entry> = Vec::new();
    let mut index_status = String::from("none");

    let (kind, format) = if meta.is_dir() {
        for e in WalkDir::new(&src).follow_links(false).sort_by_file_name() {
            let e = e?;
            if e.depth() == 0 {
                continue;
            }
            let rel = e.path().strip_prefix(&src).unwrap_or(e.path()).to_string_lossy().replace('\\', "/");
            let mtime = e.metadata().ok().as_ref().and_then(mtime_ms);
            if e.file_type().is_dir() {
                files.push(FileRec { path: rel, is_dir: true, size: 0, crc: None, blob: None, mtime });
            } else if e.file_type().is_file() {
                tracker.label(format!("{original_name}/{rel}"));
                let st = store::put_file(&root, e.path(), seal_key.as_ref(), &mut |n| tracker.advance(n))?;
                blobs.push((st.blob.clone(), st.stored_size, st.sealed));
                files.push(FileRec { path: rel, is_dir: false, size: st.size, crc: Some(st.crc), blob: Some(st.blob), mtime });
            }
        }
        ("folder".to_string(), "folder".to_string())
    } else {
        let format = archive::detect_format(&src);
        let st = store::put_file(&root, &src, seal_key.as_ref(), &mut |n| tracker.advance(n))?;
        blobs.push((st.blob.clone(), st.stored_size, st.sealed));
        files.push(FileRec {
            path: original_name.clone(),
            is_dir: false,
            size: st.size,
            crc: Some(st.crc),
            blob: Some(st.blob),
            mtime: mtime_ms(&meta),
        });
        if archive::is_archive(&format) {
            tracker.label(tr!(format!("Reading contents: {original_name}"), format!("Читаю оглавление: {original_name}")));
            let listing = archive::list(&src, &format, password.as_deref());
            index_status = listing.status();
            if let Listing::Ok(e) = listing {
                entries = e;
            }
        }
        ("file".to_string(), format)
    };

    let size: u64 = files.iter().map(|f| f.size).sum();
    let file_count = files.iter().filter(|f| !f.is_dir).count();
    let tags: Vec<String> = item.tags.iter().map(|t| t.trim().to_string()).filter(|t| !t.is_empty()).collect();
    let note = item.note.trim().to_string();
    let label = item.label.trim().to_string();

    with_vault(app, |v| {
        let dek = v.dek;
        if v.root != root {
            return fail(tr!("the vault was switched during the import", "хранилище сменилось во время импорта"));
        }
        if secure && dek.is_none() {
            return fail(locked());
        }
        // Файлы могли удалить, пока шло копирование (мы были вне блокировки).
        if blobs.iter().any(|(b, _, _)| !store::blob_path(&v.root, b).is_some_and(|p| p.exists())) {
            return fail(RETRY);
        }
        let tx = v.conn.transaction()?;
        let project_id = match item.project_id {
            Some(id) => id,
            None => find_or_create_project(
                &tx,
                item.new_project_category_id.ok_or_else(|| msg(tr!("no category selected", "не выбрана категория")))?,
                item.new_project_name.as_deref().unwrap_or(""),
                dek.as_ref(),
            )?,
        };
        for (b, sz, sealed) in &blobs {
            tx.execute(
                "INSERT OR IGNORE INTO blobs(hash, size, sealed) VALUES (?1, ?2, ?3)",
                params![b, *sz as i64, sealed],
            )?;
        }
        let pw_blob = match &password {
            Some(p) => Some(crypto::seal(dek.as_ref().ok_or_else(|| msg(locked()))?, p.as_bytes())),
            None => None,
        };
        // У секретной версии имя, заметка, метка, теги и список файлов — только в шифрованном JSON.
        let (orig_col, note_col, label_col, tags_col, sealed_col) = if secure {
            let key = dek.as_ref().ok_or_else(|| msg(locked()))?;
            let data = VersionData {
                original_name: original_name.clone(),
                note: note.clone(),
                files: files.clone(),
                entries: entries.clone(),
                label: Some(label.clone()),
                tags: Some(tags.clone()),
                format: Some(format.clone()),
            };
            let sealed = crypto::seal(key, &serde_json::to_vec(&data)?);
            (String::new(), String::new(), String::new(), "[]".to_string(), Some(sealed))
        } else {
            (original_name.clone(), note.clone(), label.clone(), serde_json::to_string(&tags)?, None)
        };
        tx.execute(
            "INSERT INTO versions(project_id, kind, format, original_name, label, version_date, note, tags, starred,
                                  size, file_count, index_status, sealed, password, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
            params![
                project_id,
                kind,
                if secure && kind == "file" { "file".to_string() } else { format.clone() },
                orig_col,
                label_col,
                version_date,
                note_col,
                tags_col,
                item.starred,
                size as i64,
                file_count as i64,
                index_status,
                sealed_col,
                pw_blob,
                now()
            ],
        )?;
        let vid = tx.last_insert_rowid();
        {
            let mut ins_f = tx.prepare(
                "INSERT INTO version_files(version_id, path, is_dir, size, crc, blob, mtime)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            )?;
            for f in &files {
                if secure {
                    // Только ссылка на объект — для учёта и удаления. Имена в зашифрованном JSON.
                    if let Some(b) = &f.blob {
                        ins_f.execute(params![vid, "", false, 0i64, None::<i64>, b, None::<i64>])?;
                    }
                } else {
                    ins_f.execute(params![vid, f.path, f.is_dir, f.size as i64, f.crc.map(i64::from), f.blob, f.mtime])?;
                }
            }
            if !secure {
                let mut ins_e = tx.prepare(
                    "INSERT INTO archive_entries(version_id, path, is_dir, size, crc) VALUES (?1, ?2, ?3, ?4, ?5)",
                )?;
                for e in &entries {
                    ins_e.execute(params![vid, e.path, e.is_dir, e.size as i64, e.crc.map(i64::from)])?;
                }
            }
        }
        tx.execute("UPDATE projects SET updated_at = ?1 WHERE id = ?2", params![now(), project_id])?;
        tx.commit()?;
        Ok(project_id)
    })
}
// ---------------------------------------------------------------- выгрузка

/// Обычная версия может ссылаться только на обычные объекты, секретная — только
/// на зашифрованные. Иначе подменённая ссылка в базе заставила бы программу
/// расшифровать чужой секретный файл и выгрузить его как обычный.
fn check_blob_kind(blob: &str, secure: bool) -> Res<()> {
    if store::is_sealed(blob) != secure {
        return fail(tr!("Damaged database record: the file type doesn't match the version's section", "Повреждённая запись в базе: тип файла не совпадает с разделом версии"));
    }
    Ok(())
}

fn export_inner(app: &AppHandle, id: i64, dest_dir: &Path, op: &'static str) -> Res<PathBuf> {
    let (row, data, root, dek) = with_vault(app, |v| {
        let row = get_vrow(&v.conn, id)?;
        let data = load_data(&v.conn, &row, v.dek.as_ref())?;
        Ok((row, data, v.root.clone(), v.dek))
    })?;
    let secure = row.sealed.is_some();
    for b in data.files.iter().filter_map(|f| f.blob.as_deref()) {
        check_blob_kind(b, secure)?;
    }
    let total: u64 = data.files.iter().map(|f| f.size).sum();
    let mut tracker = Tracker::new(app, op, total, 1);
    tracker.step(0, data.original_name.clone());
    let name = sanitize_name(&data.original_name);
    fs::create_dir_all(dest_dir)?;

    let target = if row.kind == "folder" {
        let target = unique_path(&dest_dir.join(&name), true);
        // Сначала проверяем все пути, и только потом пишем: плохая запись не
        // должна оставлять наполовину выгруженную папку.
        let mut plan = Vec::with_capacity(data.files.len());
        for f in &data.files {
            let p = target.join(safe_rel(&f.path)?);
            // Вторая линия защиты после safe_rel: путь обязан остаться внутри папки.
            if !p.starts_with(&target) {
                return fail(tr!("Invalid path in the version data", "Недопустимый путь в версии"));
            }
            plan.push((f, p));
        }
        // create_dir (а не create_dir_all) падает, если папка уже есть: так при
        // ошибке ниже мы гарантированно удаляем только то, что создали сами.
        fs::create_dir(&target)?;
        let written = (|| -> Res<()> {
            for (f, p) in &plan {
                if f.is_dir {
                    fs::create_dir_all(p)?;
                } else if let Some(b) = &f.blob {
                    tracker.label(f.path.clone());
                    store::write_blob(&root, b, dek.as_ref(), p).map_err(AppError)?;
                    tracker.advance(f.size);
                }
            }
            Ok(())
        })();
        if let Err(e) = written {
            let _ = fs::remove_dir_all(&target);
            return Err(e);
        }
        target
    } else {
        let target = unique_path(&dest_dir.join(&name), false);
        let blob = data.files.first().and_then(|f| f.blob.clone()).ok_or_else(|| msg(tr!("This version has no file", "У версии нет файла")))?;
        store::write_blob(&root, &blob, dek.as_ref(), &target).map_err(AppError)?;
        target
    };
    tracker.finish();
    Ok(target)
}

/// Восстанавливает версию в выбранную папку (под исходным именем).
#[tauri::command]
pub async fn export_version(app: AppHandle, id: i64, dest_dir: String) -> Res<String> {
    tauri::async_runtime::spawn_blocking(move || -> Res<String> {
        Ok(export_inner(&app, id, Path::new(&dest_dir), "export")?.display().to_string())
    })
    .await?
}

/// Выгружает во временную папку и открывает программой по умолчанию.
#[tauri::command]
pub async fn open_version(app: AppHandle, id: i64) -> Res<()> {
    tauri::async_runtime::spawn_blocking(move || -> Res<()> {
        // Расшифрованные секретные копии кладём отдельно: они удаляются при блокировке.
        let secure = with_vault(&app, |v| Ok(get_vrow(&v.conn, id)?.sealed.is_some()))?;
        let dir = open_dir().join(if secure { "secure" } else { "plain" }).join(format!("{id}-{}", now()));
        let target = export_inner(&app, id, &dir, "open")?;
        tauri_plugin_opener::open_path(&target, None::<&str>)?;
        Ok(())
    })
    .await?
}

// ---------------------------------------------------------------- поиск

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    kind: String,
    project_id: i64,
    project_name: String,
    category_id: i64,
    version_id: Option<i64>,
    title: String,
    detail: String,
}

/// Ищет по названиям проектов, версиям и файлам внутри архивов и папок.
/// Секретный раздел в поиск не попадает.
#[tauri::command]
pub async fn search(app: AppHandle, query: String) -> Res<Vec<SearchHit>> {
    let raw = query.trim().to_string();
    let q = raw.to_lowercase();
    if q.chars().count() < 2 {
        return Ok(Vec::new());
    }
    with_vault(&app, |v| {
        let mut hits = Vec::new();
        let mut stmt = v.conn.prepare(
            "SELECT p.id, p.name, p.category_id FROM projects p
             JOIN categories c ON c.id = p.category_id WHERE c.secure = 0",
        )?;
        let projects = stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?)))?;
        for p in projects {
            let (id, name, cat) = p?;
            if name.to_lowercase().contains(&q) {
                hits.push(SearchHit {
                    kind: "project".into(),
                    project_id: id,
                    project_name: name.clone(),
                    category_id: cat,
                    version_id: None,
                    title: name,
                    detail: String::new(),
                });
            }
        }

        let mut stmt = v.conn.prepare(
            "SELECT v.id, v.project_id, p.name, p.category_id, v.label, v.note, v.original_name, v.tags, v.version_date
             FROM versions v JOIN projects p ON p.id = v.project_id JOIN categories c ON c.id = p.category_id
             WHERE c.secure = 0 ORDER BY v.version_date DESC",
        )?;
        let versions = stmt.query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, i64>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, String>(7)?,
                r.get::<_, String>(8)?,
            ))
        })?;
        for row in versions {
            let (vid, pid, pname, cat, label, note, orig, tags, date) = row?;
            let hay = format!("{label}\n{note}\n{orig}\n{tags}").to_lowercase();
            if hay.contains(&q) {
                let detail = [date.as_str(), label.as_str(), note.as_str()]
                    .iter()
                    .filter(|s| !s.is_empty())
                    .cloned()
                    .collect::<Vec<_>>()
                    .join(" · ");
                hits.push(SearchHit {
                    kind: "version".into(),
                    project_id: pid,
                    project_name: pname,
                    category_id: cat,
                    version_id: Some(vid),
                    title: orig,
                    detail,
                });
            }
        }

        let like = format!("%{}%", raw.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_"));
        // Одиночный файл уже найден как версия, поэтому из version_files берём только папки.
        for (table, extra) in [("archive_entries", ""), ("version_files", "AND v.kind = 'folder'")] {
            let sql = format!(
                "SELECT t.version_id, v.project_id, p.name, p.category_id, t.path, v.version_date
                 FROM {table} t JOIN versions v ON v.id = t.version_id JOIN projects p ON p.id = v.project_id
                 JOIN categories c ON c.id = p.category_id
                 WHERE c.secure = 0 AND t.is_dir = 0 {extra} AND t.path LIKE ?1 ESCAPE '\\'
                 ORDER BY v.version_date DESC LIMIT 60"
            );
            let mut stmt = v.conn.prepare(&sql)?;
            let rows = stmt.query_map([&like], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, i64>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                ))
            })?;
            for row in rows {
                let (vid, pid, pname, cat, path, date) = row?;
                hits.push(SearchHit {
                    kind: "file".into(),
                    project_id: pid,
                    project_name: pname,
                    category_id: cat,
                    version_id: Some(vid),
                    title: path,
                    detail: date,
                });
            }
        }
        Ok(hits)
    })
}

// ---------------------------------------------------------------- секретный раздел

async fn derive(password: String, salt: Vec<u8>) -> Res<Key> {
    tauri::async_runtime::spawn_blocking(move || crypto::derive_kek(&password, &salt))
        .await?
        .map_err(AppError)
}

fn check_strength(password: &str) -> Res<()> {
    if password.chars().count() < 8 {
        return fail(tr!("The password must be at least 8 characters long", "Пароль должен быть не короче 8 символов"));
    }
    Ok(())
}

#[tauri::command]
pub async fn secure_setup(app: AppHandle, password: String) -> Res<()> {
    check_strength(&password)?;
    if with_vault(&app, |v| Ok(db::get_meta(&v.conn, "dek_wrapped").is_some()))? {
        return fail(tr!("A master password has already been set", "Мастер-пароль уже создан"));
    }
    let salt: [u8; 16] = crypto::random();
    let kek = derive(password, salt.to_vec()).await?;
    let dek: Key = crypto::random();
    let wrapped = crypto::seal(&kek, &dek);
    with_vault(&app, |v| {
        // Повторная проверка под блокировкой: два одновременных «Создать» не
        // должны перезаписать ключ, которым уже что-то зашифровано.
        if db::get_meta(&v.conn, "dek_wrapped").is_some() {
            return fail(tr!("A master password has already been set", "Мастер-пароль уже создан"));
        }
        let tx = v.conn.transaction()?;
        db::set_meta(&tx, "kdf_params", b"argon2id;m=65536;t=3;p=1")?;
        db::set_meta(&tx, "kdf_salt", &salt)?;
        db::set_meta(&tx, "dek_wrapped", &wrapped)?;
        tx.commit()?;
        v.dek = Some(dek);
        Ok(())
    })
}

async fn unwrap_dek(app: &AppHandle, password: String) -> Res<Key> {
    let (salt, wrapped) = with_vault(app, |v| Ok((db::get_meta(&v.conn, "kdf_salt"), db::get_meta(&v.conn, "dek_wrapped"))))?;
    let (Some(salt), Some(wrapped)) = (salt, wrapped) else {
        return fail(tr!("No master password has been set yet", "Мастер-пароль ещё не создан"));
    };
    let kek = derive(password, salt).await?;
    let dek = crypto::open(&kek, &wrapped).map_err(|_| msg(tr!("Wrong password", "Неверный пароль")))?;
    dek.try_into().map_err(|_| msg(tr!("The vault key is damaged", "Ключ хранилища повреждён")))
}

/// Записи секретного раздела из старых версий программы держали метку, теги,
/// формат и описание проекта открытым текстом. При разблокировке переносим их
/// в шифрованные поля и очищаем открытые колонки.
fn reseal_legacy(conn: &mut Connection, key: &Key) -> Res<()> {
    let tx = conn.transaction()?;
    let rows: Vec<(i64, String, String, String, String, Vec<u8>)> = tx
        .prepare(
            "SELECT v.id, v.kind, v.format, v.label, v.tags, v.sealed FROM versions v
             WHERE v.sealed IS NOT NULL AND (v.label != '' OR v.tags != '[]' OR (v.kind = 'file' AND v.format != 'file'))",
        )?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)))?
        .collect::<Result<_, _>>()?;
    for (id, kind, format, label, tags, sealed) in rows {
        let Ok(bytes) = crypto::open(key, &sealed) else { continue };
        let Ok(mut data) = serde_json::from_slice::<VersionData>(&bytes) else { continue };
        data.label.get_or_insert(label);
        data.tags.get_or_insert_with(|| serde_json::from_str(&tags).unwrap_or_default());
        data.format.get_or_insert(format);
        let open_format = if kind == "file" { "file" } else { "folder" };
        tx.execute(
            "UPDATE versions SET label = '', tags = '[]', format = ?1, sealed = ?2 WHERE id = ?3",
            params![open_format, crypto::seal(key, &serde_json::to_vec(&data)?), id],
        )?;
    }
    let projects: Vec<(i64, String)> = tx
        .prepare(
            "SELECT p.id, p.description FROM projects p JOIN categories c ON c.id = p.category_id
             WHERE c.secure = 1 AND p.description != ''",
        )?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    for (id, desc) in projects {
        tx.execute(
            "UPDATE projects SET description = '', sealed_description = ?1 WHERE id = ?2",
            params![crypto::seal(key, desc.as_bytes()), id],
        )?;
    }
    tx.commit()?;
    Ok(())
}

#[tauri::command]
pub async fn secure_unlock(app: AppHandle, password: String) -> Res<()> {
    let dek = unwrap_dek(&app, password).await?;
    with_vault(&app, |v| {
        v.dek = Some(dek);
        // Не мешаем входу, если перенос старых полей не удался.
        let _ = reseal_legacy(&mut v.conn, &dek);
        Ok(())
    })
}

#[tauri::command]
pub async fn secure_lock(app: AppHandle) -> Res<()> {
    with_vault(&app, |v| {
        v.dek = None;
        Ok(())
    })?;
    cleanup_secure_open_dir();
    Ok(())
}

/// Меняет пароль: перешифровывается только ключ данных, файлы не трогаются.
#[tauri::command]
pub async fn secure_change_password(app: AppHandle, old_password: String, new_password: String) -> Res<()> {
    check_strength(&new_password)?;
    let dek = unwrap_dek(&app, old_password).await?;
    let salt: [u8; 16] = crypto::random();
    let kek = derive(new_password, salt.to_vec()).await?;
    let wrapped = crypto::seal(&kek, &dek);
    with_vault(&app, |v| {
        let tx = v.conn.transaction()?;
        db::set_meta(&tx, "kdf_salt", &salt)?;
        db::set_meta(&tx, "dek_wrapped", &wrapped)?;
        tx.commit()?;
        v.dek = Some(dek);
        Ok(())
    })
}

// ---------------------------------------------------------------- проверка целостности

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifyReport {
    checked: usize,
    ok: usize,
    missing: Vec<String>,
    corrupted: Vec<String>,
    skipped: usize,
    orphans_removed: usize,
}

/// Opens a Versiary release page in the default browser (the "Download" button of the update notice).
/// Only github.com/Flv-cmd/versiary/releases/… pages are allowed.
#[tauri::command]
pub fn open_release_page(url: String) -> Res<()> {
    if !is_release_page(&url) {
        return fail(tr!("This link is not a Versiary release page", "Это не страница релиза Versiary"));
    }
    tauri_plugin_opener::open_url(&url, None::<&str>)?;
    Ok(())
}

fn is_release_page(url: &str) -> bool {
    const PREFIX: &str = "https://github.com/Flv-cmd/versiary/releases/";
    url.starts_with(PREFIX)
        && url.len() <= 200
        && !url.contains("..")
        && url[PREFIX.len()..].chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '/' | '.' | '-' | '_'))
}

/// Text from the Windows clipboard for the app's own "Paste" menu item. The WebView's clipboard API
/// would show a browser permission prompt instead. Empty when the clipboard holds no text.
#[tauri::command]
pub fn read_clipboard_text() -> Res<String> {
    #[cfg(windows)]
    {
        Ok(clipboard_win::get_clipboard_string().unwrap_or_default())
    }
    #[cfg(not(windows))]
    {
        Ok(String::new())
    }
}

/// Пересчитывает контрольные суммы всех файлов хранилища и убирает объекты,
/// на которые не ссылается ни одна версия (остатки прерванного импорта).
#[tauri::command]
pub async fn verify_integrity(app: AppHandle) -> Res<VerifyReport> {
    tauri::async_runtime::spawn_blocking(move || -> Res<VerifyReport> {
        let (root, dek, list, names, orphans_removed) = with_vault(&app, |v| {
            let orphans: Vec<String> = v
                .conn
                .prepare("SELECT hash FROM blobs WHERE hash NOT IN (SELECT blob FROM version_files WHERE blob IS NOT NULL)")?
                .query_map([], |r| r.get(0))?
                .collect::<Result<_, _>>()?;
            for o in &orphans {
                v.conn.execute("DELETE FROM blobs WHERE hash = ?1", [o])?;
                store::remove_blob(&v.root, o);
            }
            // Файлы, которых нет в базе вовсе: остались от импорта, упавшего
            // посередине. Свежие (моложе 10 минут) не трогаем — их может писать
            // идущий сейчас импорт.
            let known: std::collections::HashSet<String> = v
                .conn
                .prepare("SELECT hash FROM blobs")?
                .query_map([], |r| r.get(0))?
                .collect::<Result<_, _>>()?;
            let mut stray = 0usize;
            for (dir, sealed) in [("objects", false), ("sealed", true)] {
                for e in WalkDir::new(v.root.join(dir)).min_depth(1).into_iter().flatten() {
                    if !e.file_type().is_file() {
                        continue;
                    }
                    let name = e.file_name().to_string_lossy().into_owned();
                    let blob = if sealed { format!("s:{}", name.trim_end_matches(".bin")) } else { name };
                    let old = e
                        .metadata()
                        .ok()
                        .and_then(|m| m.modified().ok())
                        .and_then(|t| t.elapsed().ok())
                        .is_some_and(|d| d.as_secs() > 600);
                    if old && !known.contains(&blob) && store::blob_path(&v.root, &blob).as_deref() == Some(e.path()) {
                        store::remove_blob(&v.root, &blob);
                        stray += 1;
                    }
                }
            }
            let orphans_total = orphans.len() + stray;
            let list: Vec<(String, i64)> = v
                .conn
                .prepare("SELECT hash, size FROM blobs ORDER BY hash")?
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<Result<_, _>>()?;
            let dek = v.dek;
            let mut names: HashMap<String, String> = HashMap::new();
            let mut stmt = v.conn.prepare(
                "SELECT vf.blob, p.name, p.sealed_name, v.version_date, vf.path, v.original_name
                 FROM version_files vf JOIN versions v ON v.id = vf.version_id JOIN projects p ON p.id = v.project_id
                 WHERE vf.blob IS NOT NULL",
            )?;
            let rows = stmt.query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, Option<Vec<u8>>>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                ))
            })?;
            for row in rows {
                let (blob, pname, sealed, date, path, orig) = row?;
                let what = if path.is_empty() { orig } else { path };
                let label = format!("{} · {} · {}", decode_name(pname, sealed, dek.as_ref()), date, what);
                names.entry(blob).or_insert(label);
            }
            Ok((v.root.clone(), dek, list, names, orphans_total))
        })?;

        let total: u64 = list.iter().map(|(_, s)| *s as u64).sum();
        let mut tracker = Tracker::new(&app, "verify", total, list.len());
        let mut report = VerifyReport {
            checked: list.len(),
            ok: 0,
            missing: Vec::new(),
            corrupted: Vec::new(),
            skipped: 0,
            orphans_removed,
        };
        for (i, (blob, _)) in list.iter().enumerate() {
            let name = names.get(blob).cloned().unwrap_or_else(|| blob.clone());
            tracker.step(i, name.clone());
            match store::verify_blob(&root, blob, dek.as_ref(), &mut |n| tracker.advance(n)) {
                store::Check::Ok => report.ok += 1,
                store::Check::Missing => report.missing.push(name),
                store::Check::Corrupted => report.corrupted.push(name),
                store::Check::Skipped => report.skipped += 1,
            }
        }
        tracker.finish();
        Ok(report)
    })
    .await?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn release_page_links_are_restricted() {
        assert!(is_release_page("https://github.com/Flv-cmd/versiary/releases/tag/v0.1.3"));
        assert!(is_release_page("https://github.com/Flv-cmd/versiary/releases/latest"));
        for bad in [
            "https://github.com/Flv-cmd/versiary",
            "http://github.com/Flv-cmd/versiary/releases/tag/v1",
            "https://github.com/Flv-cmd/versiary/releases/../../evil/repo",
            "https://github.com/Flv-cmd/versiary/releases/tag/v1?x=1",
            "https://github.com/Flv-cmd/versiary/releases/tag/v1 & calc",
            "https://github.com.evil.example/Flv-cmd/versiary/releases/tag/v1",
            "file:///C:/Windows/System32/calc.exe",
        ] {
            assert!(!is_release_page(bad), "{bad}");
        }
    }

    #[test]
    fn safe_rel_blocks_traversal() {
        for bad in ["..", "a/../b", "..\\..\\Startup\\x.bat", "C:\\Windows\\x", "a\\..\\..\\b", "", "/", "\\\\", "a/\u{1}b"] {
            assert!(safe_rel(bad).is_err(), "должен отклонить {bad:?}");
        }
        assert_eq!(safe_rel("a/b\\c.txt").unwrap(), PathBuf::from("a").join("b").join("c.txt"));
        assert_eq!(safe_rel("/leading/x").unwrap(), PathBuf::from("leading").join("x"));
        assert_eq!(safe_rel("\\\\host\\share\\x").unwrap(), PathBuf::from("host").join("share").join("x"));
    }

    #[test]
    fn windows_file_names() {
        assert_eq!(sanitize_name("CON"), "_CON");
        assert_eq!(sanitize_name("con.txt"), "_con.txt");
        assert_eq!(sanitize_name("COM1.zip"), "_COM1.zip");
        assert_eq!(sanitize_name("LPT9"), "_LPT9");
        assert_eq!(sanitize_name("COMA"), "COMA");
        assert_eq!(sanitize_name("console.log"), "console.log");
        assert_eq!(sanitize_name("a<b>:c.zip"), "a_b__c.zip");
        assert_eq!(sanitize_name("name. "), "name");
        assert_eq!(sanitize_name(""), "export");
        assert_eq!(sanitize_name(".."), "export");
        assert_eq!(sanitize_name("конспект (финал).docx"), "конспект (финал).docx");
    }

    #[test]
    fn dates() {
        assert!(valid_date("2026-07-11"));
        for bad in ["2026-7-11", "2026-13-01", "2026-00-10", "abcd-ef-gh", "2026-07-11x", "", "1899-01-01"] {
            assert!(!valid_date(bad), "{bad}");
        }
        assert_eq!(date_from_unix(0), "1970-01-01");
        assert_eq!(date_from_unix(951_782_400), "2000-02-29");
        assert_eq!(date_from_unix(1_700_000_000), "2023-11-14");
    }

    #[test]
    fn unique_paths_do_not_overwrite() {
        let dir = std::env::temp_dir().join(format!("vault-test-{}", crypto::random_hex()));
        fs::create_dir_all(dir.join("example.pro")).unwrap();
        fs::write(dir.join("a.zip"), b"x").unwrap();
        assert_eq!(unique_path(&dir.join("a.zip"), false), dir.join("a (1).zip"));
        assert_eq!(unique_path(&dir.join("example.pro"), true), dir.join("example.pro (1)"));
        assert_eq!(unique_path(&dir.join("new.txt"), false), dir.join("new.txt"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn vault_path_resolution() {
        let abs = if cfg!(windows) { "D:\\Backups\\Versiary" } else { "/backups/versiary" };
        assert_eq!(resolve_vault_path(abs), PathBuf::from(abs));
        let rel = resolve_vault_path("data/vault");
        assert!(rel.is_absolute(), "относительный путь считается от папки программы");
        assert!(rel.ends_with(Path::new("data").join("vault")));
        assert!(!rel.to_string_lossy().contains(if cfg!(windows) { '/' } else { '\\' }), "без смешанных разделителей: {rel:?}");
    }

    #[test]
    fn blob_kind_must_match_section() {
        let plain = "ab".repeat(32);
        let sealed = format!("s:{}", "0".repeat(32));
        assert!(check_blob_kind(&plain, false).is_ok());
        assert!(check_blob_kind(&sealed, true).is_ok());
        assert!(check_blob_kind(&sealed, false).is_err(), "обычная версия не может ссылаться на шифрованный файл");
        assert!(check_blob_kind(&plain, true).is_err());
    }
}