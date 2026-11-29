//! Определение формата и чтение оглавления архивов (без распаковки).

use serde::{Deserialize, Serialize};
use std::fs::File;
use std::io::{BufReader, Read};
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
    pub crc: Option<u32>,
}

pub enum Listing {
    Ok(Vec<Entry>),
    NeedsPassword,
    BadPassword,
    Failed(String),
}

impl Listing {
    /// Код состояния индекса, который хранится в базе.
    pub fn status(&self) -> String {
        match self {
            Listing::Ok(_) => "ok".into(),
            Listing::NeedsPassword => "needs_password".into(),
            Listing::BadPassword => "bad_password".into(),
            Listing::Failed(msg) => format!("error: {msg}"),
        }
    }
}

/// Формат по сигнатуре файла, иначе по расширению.
pub fn detect_format(path: &Path) -> String {
    let mut magic = [0u8; 8];
    let n = File::open(path)
        .and_then(|mut f| f.read(&mut magic))
        .unwrap_or(0);
    let m = &magic[..n];
    if m.starts_with(b"PK\x03\x04") || m.starts_with(b"PK\x05\x06") {
        return "zip".into();
    }
    if m.starts_with(&[b'7', b'z', 0xBC, 0xAF, 0x27, 0x1C]) {
        return "7z".into();
    }
    if m.starts_with(b"Rar!\x1A\x07") {
        return "rar".into();
    }
    path.extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .filter(|e| !e.is_empty() && e.len() <= 8)
        .unwrap_or_else(|| "file".into())
}

pub fn is_archive(format: &str) -> bool {
    matches!(format, "zip" | "7z" | "rar")
}

/// Больше записей не читаем: оглавление с миллионами строк — это скорее
/// специально испорченный архив, и оно забило бы память и базу.
const MAX_ENTRIES: usize = 200_000;

pub fn list(path: &Path, format: &str, password: Option<&str>) -> Listing {
    let password = password.filter(|p| !p.is_empty());
    // Разбор чужого архива может вызвать панику внутри библиотеки — тогда это
    // ошибка оглавления одного файла, а не падение всего импорта.
    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| match format {
        "zip" => match list_zip(path) {
            Ok(e) => Listing::Ok(e),
            Err(e) => Listing::Failed(e),
        },
        "7z" => list_7z(path, password),
        "rar" => list_rar(path, password),
        _ => Listing::Failed("not an archive".into()),
    }));
    match result {
        Ok(Listing::Ok(e)) if e.len() > MAX_ENTRIES => {
            Listing::Failed(format!("too many entries in the archive ({}), contents not saved", e.len()))
        }
        Ok(l) => l,
        Err(_) => Listing::Failed("the archive is damaged: the library could not parse it".into()),
    }
}

/// Имена в zip без флага UTF-8 обычно записаны в OEM-кодировке (cp866 на
/// русской Windows), иначе кириллица превращается в кракозябры.
fn decode_zip_name(raw: &[u8]) -> String {
    let name = match std::str::from_utf8(raw) {
        Ok(s) => s.to_string(),
        Err(_) => encoding_rs::IBM866.decode(raw).0.into_owned(),
    };
    name.replace('\\', "/")
}

fn list_zip(path: &Path) -> Result<Vec<Entry>, String> {
    let file = File::open(path).map_err(|e| e.to_string())?;
    let archive = zip::ZipArchive::new(BufReader::new(file)).map_err(|e| e.to_string())?;
    if archive.len() > MAX_ENTRIES {
        return Err(format!("too many entries in the archive ({})", archive.len()));
    }
    let mut out = Vec::with_capacity(archive.len());
    for i in 0..archive.len() {
        let e = archive.by_index_data(i).map_err(|e| e.to_string())?;
        let is_dir = e.is_dir();
        out.push(Entry {
            path: decode_zip_name(e.name_raw()),
            is_dir,
            size: e.size(),
            crc: (!is_dir).then(|| e.crc32()),
        });
    }
    Ok(out)
}

fn list_7z(path: &Path, password: Option<&str>) -> Listing {
    use sevenz_rust2::{Archive, Error, Password};
    let pw = password.map(Password::new).unwrap_or_else(Password::empty);
    match Archive::open_with_password(path, &pw) {
        Ok(a) => Listing::Ok(
            a.files
                .iter()
                .filter(|f| !f.is_anti_item)
                .map(|f| Entry {
                    path: f.name.replace('\\', "/"),
                    is_dir: f.is_directory,
                    size: f.size,
                    crc: (f.has_crc && !f.is_directory).then_some(f.crc as u32),
                })
                .collect(),
        ),
        Err(Error::PasswordRequired) if password.is_none() => Listing::NeedsPassword,
        Err(Error::PasswordRequired) | Err(Error::MaybeBadPassword(_)) => Listing::BadPassword,
        Err(e) => Listing::Failed(e.to_string()),
    }
}

fn list_rar(path: &Path, password: Option<&str>) -> Listing {
    use unrar::error::Code;
    let map_err = |e: unrar::error::UnrarError| match e.code {
        Code::MissingPassword if password.is_none() => Listing::NeedsPassword,
        Code::MissingPassword | Code::BadPassword => Listing::BadPassword,
        _ => Listing::Failed(e.to_string()),
    };
    let archive = match password {
        Some(p) => unrar::Archive::with_password(path, p),
        None => unrar::Archive::new(path),
    };
    let open = match archive.open_for_listing() {
        Ok(o) => o,
        Err(e) => return map_err(e),
    };
    let mut out = Vec::new();
    for item in open {
        if out.len() > MAX_ENTRIES {
            break;
        }
        match item {
            Ok(h) => {
                let is_dir = h.is_directory();
                out.push(Entry {
                    path: h.filename.to_string_lossy().replace('\\', "/"),
                    is_dir,
                    size: h.unpacked_size,
                    crc: (!is_dir).then_some(h.file_crc),
                });
            }
            Err(e) => return map_err(e),
        }
    }
    Listing::Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn data(name: &str) -> std::path::PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("tests").join("data").join(name)
    }

    fn tmp_file(bytes: &[u8]) -> std::path::PathBuf {
        let p = std::env::temp_dir().join(format!("vault-test-{}.bin", crate::crypto::random_hex()));
        fs::write(&p, bytes).unwrap();
        p
    }

    /// Минимальный zip с одним пустым файлом без флага UTF-8 — как пишет старый
    /// архиватор Windows. Имя передаётся сырыми байтами.
    fn zip_with_raw_name(name: &[u8]) -> Vec<u8> {
        let mut v = Vec::new();
        let u16le = |v: &mut Vec<u8>, x: u16| v.extend_from_slice(&x.to_le_bytes());
        let u32le = |v: &mut Vec<u8>, x: u32| v.extend_from_slice(&x.to_le_bytes());
        u32le(&mut v, 0x0403_4b50);
        for x in [20u16, 0, 0, 0, 0] {
            u16le(&mut v, x);
        }
        for _ in 0..3 {
            u32le(&mut v, 0);
        }
        u16le(&mut v, name.len() as u16);
        u16le(&mut v, 0);
        v.extend_from_slice(name);
        let cd_offset = v.len() as u32;
        u32le(&mut v, 0x0201_4b50);
        for x in [20u16, 20, 0, 0, 0, 0] {
            u16le(&mut v, x);
        }
        for _ in 0..3 {
            u32le(&mut v, 0);
        }
        for x in [name.len() as u16, 0, 0, 0, 0] {
            u16le(&mut v, x);
        }
        u32le(&mut v, 0);
        u32le(&mut v, 0);
        v.extend_from_slice(name);
        let cd_size = v.len() as u32 - cd_offset;
        u32le(&mut v, 0x0605_4b50);
        for x in [0u16, 0, 1, 1] {
            u16le(&mut v, x);
        }
        u32le(&mut v, cd_size);
        u32le(&mut v, cd_offset);
        u16le(&mut v, 0);
        v
    }

    fn names(l: Listing) -> Vec<String> {
        match l {
            Listing::Ok(e) => e.into_iter().map(|e| e.path).collect(),
            Listing::NeedsPassword => vec!["<needs password>".into()],
            Listing::BadPassword => vec!["<bad password>".into()],
            Listing::Failed(m) => vec![format!("<failed: {m}>")],
        }
    }

    #[test]
    fn zip_cp866_names_are_decoded() {
        let (raw, _, _) = encoding_rs::IBM866.encode("Отчёт по сайту.txt");
        let p = tmp_file(&zip_with_raw_name(&raw));
        assert_eq!(detect_format(&p), "zip");
        assert_eq!(names(list(&p, "zip", None)), vec!["Отчёт по сайту.txt"]);
        let _ = fs::remove_file(&p);
    }

    #[test]
    fn zip_utf8_names_are_kept() {
        let p = tmp_file(&zip_with_raw_name("папка/файл.txt".as_bytes()));
        assert_eq!(names(list(&p, "zip", None)), vec!["папка/файл.txt"]);
        let _ = fs::remove_file(&p);
    }

    #[test]
    fn rar_with_encrypted_header() {
        let p = data("header-password.rar");
        assert_eq!(detect_format(&p), "rar");
        assert!(matches!(list(&p, "rar", None), Listing::NeedsPassword));
        assert!(!matches!(list(&p, "rar", Some("wrong")), Listing::Ok(_)));
        let ok = names(list(&p, "rar", Some("password")));
        assert!(!ok.is_empty() && !ok[0].starts_with('<'), "{ok:?}");
    }

    #[test]
    fn rar_unicode_and_7z() {
        let r = names(list(&data("unicode.rar"), "rar", None));
        assert!(!r.is_empty() && !r[0].starts_with('<'), "{r:?}");
        let p = data("sample.7z");
        assert_eq!(detect_format(&p), "7z");
        assert_eq!(names(list(&p, "7z", None)), vec!["Emergency Kit.pdf"]);
    }

    #[test]
    fn garbage_archives_fail_without_crashing() {
        let mut junk = b"PK\x03\x04".to_vec();
        junk.extend((0..4096).map(|i| (i * 7 % 256) as u8));
        let p = tmp_file(&junk);
        assert!(matches!(list(&p, "zip", None), Listing::Failed(_)));
        let mut rar = b"Rar!\x1a\x07\x01\x00".to_vec();
        rar.extend((0..4096).map(|i| (i * 13 % 256) as u8));
        fs::write(&p, &rar).unwrap();
        assert!(!matches!(list(&p, "rar", None), Listing::Ok(ref e) if !e.is_empty()));
        let mut sz = vec![b'7', b'z', 0xBC, 0xAF, 0x27, 0x1C];
        sz.extend((0..4096).map(|i| (i * 31 % 256) as u8));
        fs::write(&p, &sz).unwrap();
        assert!(matches!(list(&p, "7z", None), Listing::Failed(_)));
        let _ = fs::remove_file(&p);
    }
}