/// Двуязычные сообщения для интерфейса: `tr!("English", "Русский")`.
/// Язык по умолчанию — английский, русский включается в настройках.
macro_rules! tr {
    ($en:expr, $ru:expr $(,)?) => {
        if $crate::is_ru() { $ru } else { $en }
    };
}

mod archive;
mod commands;
mod crypto;
mod db;
mod diff;
mod store;

use std::fs::{self, File, OpenOptions};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Duration;
use tauri::{Emitter, Manager, RunEvent};

/// Через сколько секунд бездействия секретный раздел блокируется сам.
const AUTO_LOCK_SECS: i64 = 15 * 60;

static RUSSIAN: AtomicBool = AtomicBool::new(false);

pub fn is_ru() -> bool {
    RUSSIAN.load(Ordering::Relaxed)
}

pub fn set_language(lang: &str) {
    RUSSIAN.store(lang == "ru", Ordering::Relaxed);
}

/// Файл-метка портативной версии: если он лежит рядом с exe, настройки,
/// данные WebView (и, по желанию, хранилище) живут в папке `data` рядом с программой.
pub const PORTABLE_MARKER: &str = "versiary-portable.txt";

pub fn exe_dir() -> Option<PathBuf> {
    std::env::current_exe().ok()?.parent().map(Path::to_path_buf)
}

pub fn portable_data_dir() -> Option<PathBuf> {
    let dir = exe_dir()?;
    dir.join(PORTABLE_MARKER).is_file().then(|| dir.join("data"))
}

/// Открытое хранилище. DEK есть, только пока секретный раздел разблокирован.
pub struct Vault {
    pub root: PathBuf,
    pub conn: rusqlite::Connection,
    pub dek: Option<crypto::Key>,
    /// Открыт без общего доступа: вторая копия программы не сможет открыть
    /// то же хранилище и, например, стереть файлы идущего импорта из tmp.
    _lock: File,
}

impl Vault {
    pub fn open(root: &Path) -> Result<Vault, String> {
        for dir in ["objects", "sealed", "tmp"] {
            fs::create_dir_all(root.join(dir)).map_err(|e| {
                tr!(format!("Couldn't create the vault folder: {e}"), format!("Не удалось создать папку хранилища: {e}"))
            })?;
        }
        let lock = open_exclusive(&root.join("vault.lock")).map_err(|_| {
            tr!("This vault is already open in another Versiary window", "Это хранилище уже открыто в другом окне Versiary")
                .to_string()
        })?;
        // Недописанные файлы прерванного импорта. Удаляем только свои `*.part`,
        // чтобы случайно выбранная чужая папка не потеряла содержимое `tmp`.
        if let Ok(rd) = fs::read_dir(root.join("tmp")) {
            for e in rd.flatten() {
                let p = e.path();
                if p.is_file() && p.extension().is_some_and(|x| x == "part") {
                    let _ = fs::remove_file(&p);
                }
            }
        }
        let conn = db::open(&root.join("vault.db"))
            .map_err(|e| tr!(format!("Couldn't open the database: {e}"), format!("Не удалось открыть базу: {e}")))?;
        Ok(Vault { root: root.to_path_buf(), conn, dek: None, _lock: lock })
    }
}

#[cfg(windows)]
fn open_exclusive(path: &Path) -> std::io::Result<File> {
    use std::os::windows::fs::OpenOptionsExt;
    OpenOptions::new().read(true).write(true).create(true).truncate(false).share_mode(0).open(path)
}

#[cfg(not(windows))]
fn open_exclusive(path: &Path) -> std::io::Result<File> {
    OpenOptions::new().read(true).write(true).create(true).truncate(false).open(path)
}

pub struct AppState {
    pub vault: Mutex<Option<Vault>>,
    /// Время последнего действия пользователя (unix-секунды).
    pub last_activity: AtomicI64,
}

impl AppState {
    /// Блокировка, переживающая панику в другой команде: без этого одна
    /// паника «отравила» бы мьютекс, и все команды падали бы до перезапуска.
    pub fn lock(&self) -> MutexGuard<'_, Option<Vault>> {
        self.vault.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn touch(&self) {
        self.last_activity.store(unix_now(), Ordering::Relaxed);
    }
}

fn unix_now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

/// Автоблокировка на стороне Rust: работает, даже если окно свёрнуто или
/// интерфейс завис. Интерфейс получает событие и обновляет экран.
fn spawn_auto_lock(app: tauri::AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(20));
        let state = app.state::<AppState>();
        let idle = unix_now() - state.last_activity.load(Ordering::Relaxed);
        if idle < AUTO_LOCK_SECS {
            continue;
        }
        let locked = {
            let mut guard = state.lock();
            match guard.as_mut() {
                Some(v) if v.dek.is_some() => {
                    v.dek = None;
                    true
                }
                _ => false,
            }
        };
        if locked {
            commands::cleanup_secure_open_dir();
            let _ = app.emit("vault-locked", ());
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState { vault: Mutex::new(None), last_activity: AtomicI64::new(unix_now()) })
        .setup(|app| {
            commands::cleanup_open_dir();
            let cfg = commands::load_config(app.handle());
            set_language(cfg.language.as_deref().unwrap_or("en"));
            if let Some(path) = cfg.vault_path.as_deref() {
                if let Ok(v) = Vault::open(&commands::resolve_vault_path(path)) {
                    *app.state::<AppState>().lock() = Some(v);
                }
            }
            // Окно создаём из кода: в портативном режиме данные WebView (тема и т. п.)
            // должны лежать рядом с программой, а не в профиле Windows.
            let mut window = tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::default())
                .title("Versiary")
                .inner_size(1240.0, 820.0)
                .min_inner_size(940.0, 600.0)
                .center()
                .background_color(tauri::window::Color(0x26, 0x26, 0x25, 0xff));
            if let Some(data) = portable_data_dir() {
                window = window.data_directory(data.join("webview"));
            }
            window.build()?;
            spawn_auto_lock(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_status,
            commands::open_vault,
            commands::close_vault,
            commands::reveal_vault,
            commands::reveal_path,
            commands::touch,
            commands::set_language_pref,
            commands::get_overview,
            commands::create_category,
            commands::update_category,
            commands::delete_category,
            commands::list_projects,
            commands::create_project,
            commands::update_project,
            commands::delete_project,
            commands::list_versions,
            commands::update_version,
            commands::move_version,
            commands::delete_version,
            commands::version_contents,
            commands::reindex_version,
            commands::compare_versions,
            commands::get_version_password,
            commands::set_version_password,
            commands::inspect_paths,
            commands::inspect_dir,
            commands::import_items,
            commands::export_version,
            commands::open_version,
            commands::search,
            commands::secure_setup,
            commands::secure_unlock,
            commands::secure_lock,
            commands::secure_change_password,
            commands::verify_integrity,
            commands::read_clipboard_text,
            commands::open_release_page,
        ])
        .build(tauri::generate_context!())
        .expect("failed to start the application");

    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            // Ключ из памяти и временные копии с диска — при любом выходе.
            if let Some(v) = handle.state::<AppState>().lock().as_mut() {
                v.dek = None;
            }
            commands::cleanup_open_dir();
        }
    });
}
