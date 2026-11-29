//! Хранилище содержимого.
//!
//! Обычные файлы лежат в `objects/ab/abcdef…` под именем, равным SHA-256
//! содержимого: одинаковый файл хранится один раз, сколько бы версий на него ни
//! ссылалось. Зашифрованные файлы лежат в `sealed/<случайный id>.bin`, их
//! идентификатор в базе — `s:<id>`.

use crate::crypto::{self, Key};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{self, BufReader, BufWriter, Read, Write};
use std::path::{Path, PathBuf};

pub struct Stored {
    pub blob: String,
    pub size: u64,
    pub crc: u32,
    /// Сколько места файл занимает в хранилище (для зашифрованных чуть больше).
    pub stored_size: u64,
    pub sealed: bool,
}

pub fn is_sealed(blob: &str) -> bool {
    blob.starts_with("s:")
}

fn is_hex(s: &str, len: usize) -> bool {
    s.len() == len && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

/// Путь к объекту. Идентификатор приходит из базы, которую могли подменить,
/// поэтому принимаем только ожидаемый формат: 64 hex (SHA-256) или `s:` + 32 hex.
/// Иначе `None` — без паники и без выхода за пределы хранилища.
pub fn blob_path(root: &Path, blob: &str) -> Option<PathBuf> {
    match blob.strip_prefix("s:") {
        Some(id) if is_hex(id, 32) => Some(root.join("sealed").join(format!("{id}.bin"))),
        None if is_hex(blob, 64) => Some(root.join("objects").join(&blob[..2]).join(blob)),
        _ => None,
    }
}

fn bad_blob(blob: &str) -> String {
    tr!(format!("Damaged database record: invalid file id “{blob}”"), format!("Повреждённая запись в базе: недопустимый идентификатор файла «{blob}»"))
}

/// Копирует файл в хранилище. При `seal_with` файл шифруется.
pub fn put_file(
    root: &Path,
    src: &Path,
    seal_with: Option<&Key>,
    progress: &mut dyn FnMut(u64),
) -> io::Result<Stored> {
    match seal_with {
        Some(key) => put_sealed(root, src, key, progress),
        None => put_plain(root, src, progress),
    }
}

fn put_plain(root: &Path, src: &Path, progress: &mut dyn FnMut(u64)) -> io::Result<Stored> {
    let tmp = root.join("tmp").join(format!("{}.part", crypto::random_hex()));
    let result = (|| -> io::Result<Stored> {
        let mut input = File::open(src)?;
        let mut out = BufWriter::with_capacity(1 << 20, File::create(&tmp)?);
        let mut sha = Sha256::new();
        let mut crc = crc32fast::Hasher::new();
        let mut buf = vec![0u8; 1 << 20];
        let mut size = 0u64;
        loop {
            let n = match input.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => n,
                Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
                Err(e) => return Err(e),
            };
            sha.update(&buf[..n]);
            crc.update(&buf[..n]);
            out.write_all(&buf[..n])?;
            size += n as u64;
            progress(n as u64);
        }
        out.into_inner().map_err(|e| e.into_error())?.sync_all()?;
        let hash = hex::encode(sha.finalize());
        let dest = blob_path(root, &hash).expect("SHA-256 is always 64 hex chars");
        // Уже есть такой объект. Если его размер не совпадает, он испорчен —
        // заменяем свежей копией, иначе повторный импорт ничего бы не починил.
        let intact = fs::metadata(&dest).map(|m| m.len() == size).unwrap_or(false);
        if intact {
            fs::remove_file(&tmp)?;
        } else {
            fs::create_dir_all(dest.parent().expect("object has a parent folder"))?;
            fs::rename(&tmp, &dest)?;
        }
        Ok(Stored { blob: hash, size, crc: crc.finalize(), stored_size: size, sealed: false })
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

fn put_sealed(root: &Path, src: &Path, key: &Key, progress: &mut dyn FnMut(u64)) -> io::Result<Stored> {
    let id = crypto::random_hex();
    let blob = format!("s:{id}");
    let dest = blob_path(root, &blob).expect("random id is always 32 hex chars");
    let tmp = root.join("tmp").join(format!("{id}.part"));
    let result = (|| -> io::Result<Stored> {
        let mut input = BufReader::with_capacity(1 << 20, File::open(src)?);
        let mut out = BufWriter::with_capacity(1 << 20, File::create(&tmp)?);
        let mut crc = crc32fast::Hasher::new();
        let mut size = 0u64;
        crypto::encrypt_stream(key, &mut input, &mut out, |chunk| {
            crc.update(chunk);
            size += chunk.len() as u64;
            progress(chunk.len() as u64);
        })?;
        out.into_inner().map_err(|e| e.into_error())?.sync_all()?;
        fs::create_dir_all(dest.parent().expect("object has a parent folder"))?;
        fs::rename(&tmp, &dest)?;
        let stored_size = fs::metadata(&dest)?.len();
        Ok(Stored { blob: blob.clone(), size, crc: crc.finalize(), stored_size, sealed: true })
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

/// Восстанавливает содержимое объекта в файл `dest`.
/// Пишется во временный файл рядом с `dest` и переименовывается только после
/// успеха, чтобы при ошибке расшифровки не оставался обрезанный файл.
pub fn write_blob(root: &Path, blob: &str, dek: Option<&Key>, dest: &Path) -> Result<(), String> {
    let src = blob_path(root, blob).ok_or_else(|| bad_blob(blob))?;
    if !src.exists() {
        return Err(tr!(format!("The file is missing from the vault ({})", src.display()), format!("Файл отсутствует в хранилище ({})", src.display())));
    }
    // Никогда не перезаписываем существующий файл пользователя.
    if dest.exists() {
        return Err(tr!(
            format!("Not overwriting an existing file: {}", dest.display()),
            format!("Файл уже существует, перезаписывать не буду: {}", dest.display())
        ));
    }
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let part = dest.with_file_name(format!(".{}.vault-part", crypto::random_hex()));
    let result = (|| -> Result<(), String> {
        if is_sealed(blob) {
            let key = dek.ok_or(tr!("The secure section is locked", "Секретный раздел заблокирован"))?;
            let mut input = BufReader::with_capacity(1 << 20, File::open(&src).map_err(|e| e.to_string())?);
            let mut out = BufWriter::with_capacity(1 << 20, File::create(&part).map_err(|e| e.to_string())?);
            crypto::decrypt_stream(key, &mut input, &mut out).map_err(|e| e.to_string())?;
            out.flush().map_err(|e| e.to_string())?;
        } else {
            copy_verified(&src, &part, blob)?;
        }
        fs::rename(&part, dest).map_err(|e| e.to_string())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&part);
    }
    result
}

/// Копирует обычный объект, сверяя SHA-256 с его именем: подменённый или
/// испорченный файл не выгрузится и не откроется.
fn copy_verified(src: &Path, dest: &Path, expected: &str) -> Result<(), String> {
    let mut input = File::open(src).map_err(|e| e.to_string())?;
    let mut out = BufWriter::with_capacity(1 << 20, File::create(dest).map_err(|e| e.to_string())?);
    let mut sha = Sha256::new();
    let mut buf = vec![0u8; 1 << 20];
    loop {
        let n = match input.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => n,
            Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(e.to_string()),
        };
        sha.update(&buf[..n]);
        out.write_all(&buf[..n]).map_err(|e| e.to_string())?;
    }
    out.flush().map_err(|e| e.to_string())?;
    if hex::encode(sha.finalize()) != expected {
        return Err(tr!("The file in the vault is damaged or was tampered with (checksum mismatch). Run the integrity check.", "Файл в хранилище повреждён или подменён (контрольная сумма не совпала). Запусти «Проверку целостности».").into());
    }
    Ok(())
}

pub enum Check {
    Ok,
    Missing,
    Corrupted,
    Skipped,
}

/// Проверяет, что содержимое объекта не изменилось с момента сохранения.
pub fn verify_blob(root: &Path, blob: &str, dek: Option<&Key>, progress: &mut dyn FnMut(u64)) -> Check {
    let Some(path) = blob_path(root, blob) else {
        return Check::Corrupted;
    };
    let Ok(file) = File::open(&path) else {
        return Check::Missing;
    };
    if is_sealed(blob) {
        let Some(key) = dek else {
            return Check::Skipped;
        };
        let mut input = ProgressReader { inner: BufReader::with_capacity(1 << 20, file), progress };
        match crypto::decrypt_stream(key, &mut input, &mut io::sink()) {
            Ok(()) => Check::Ok,
            Err(_) => Check::Corrupted,
        }
    } else {
        let mut input = ProgressReader { inner: BufReader::with_capacity(1 << 20, file), progress };
        let mut sha = Sha256::new();
        let mut buf = vec![0u8; 1 << 20];
        loop {
            match input.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => sha.update(&buf[..n]),
                Err(_) => return Check::Corrupted,
            }
        }
        if hex::encode(sha.finalize()) == blob {
            Check::Ok
        } else {
            Check::Corrupted
        }
    }
}

struct ProgressReader<'a, R> {
    inner: R,
    progress: &'a mut dyn FnMut(u64),
}

impl<R: Read> Read for ProgressReader<'_, R> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        let n = self.inner.read(buf)?;
        (self.progress)(n as u64);
        Ok(n)
    }
}

pub fn remove_blob(root: &Path, blob: &str) {
    let Some(path) = blob_path(root, blob) else {
        return;
    };
    let _ = fs::remove_file(&path);
    if !is_sealed(blob) {
        if let Some(dir) = path.parent() {
            // Удалится, только если папка опустела.
            let _ = fs::remove_dir(dir);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp_root() -> PathBuf {
        let p = std::env::temp_dir().join(format!("vault-test-{}", crypto::random_hex()));
        for d in ["objects", "sealed", "tmp"] {
            fs::create_dir_all(p.join(d)).unwrap();
        }
        p
    }

    fn leftovers(dir: &Path) -> usize {
        fs::read_dir(dir).unwrap().flatten().filter(|e| e.file_name().to_string_lossy().contains("vault-part")).count()
    }

    #[test]
    fn blob_path_rejects_tampered_ids() {
        let r = Path::new("C:/vault");
        let bad = [
            String::new(),
            "a".into(),
            "C:/Users/me/thesis.docx".into(),
            "../../etc/passwd".into(),
            "s:../../x".into(),
            "s:abc".into(),
            "A".repeat(64),
            "g".repeat(64),
            "a".repeat(63),
            "ж".repeat(32),
        ];
        for b in &bad {
            assert!(blob_path(r, b).is_none(), "должен отклонить {b:?}");
        }
        assert!(blob_path(r, &"ab".repeat(32)).is_some());
        assert!(blob_path(r, &format!("s:{}", "0f".repeat(16))).is_some());
    }

    #[test]
    fn dedup_and_repair_of_damaged_object() {
        let root = tmp_root();
        let src = root.join("a.txt");
        fs::write(&src, b"hello").unwrap();
        let s1 = put_file(&root, &src, None, &mut |_| {}).unwrap();
        let s2 = put_file(&root, &src, None, &mut |_| {}).unwrap();
        assert_eq!(s1.blob, s2.blob, "одинаковое содержимое — один объект");
        let obj = blob_path(&root, &s1.blob).unwrap();
        fs::write(&obj, b"hell").unwrap(); // объект «сгнил», размер другой
        put_file(&root, &src, None, &mut |_| {}).unwrap();
        assert_eq!(fs::read(&obj).unwrap(), b"hello", "повторный импорт чинит объект");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn export_refuses_tampered_object() {
        let root = tmp_root();
        let src = root.join("a.txt");
        fs::write(&src, b"hello").unwrap();
        let st = put_file(&root, &src, None, &mut |_| {}).unwrap();
        fs::write(blob_path(&root, &st.blob).unwrap(), b"HELLO").unwrap(); // подмена того же размера
        let out = root.join("out");
        fs::create_dir_all(&out).unwrap();
        let dest = out.join("a.txt");
        assert!(write_blob(&root, &st.blob, None, &dest).is_err());
        assert!(!dest.exists(), "подменённый файл не должен выгрузиться");
        assert_eq!(leftovers(&out), 0, "временный файл убран");
        assert!(matches!(verify_blob(&root, &st.blob, None, &mut |_| {}), Check::Corrupted));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn export_never_overwrites_existing_files() {
        let root = tmp_root();
        let src = root.join("a.txt");
        fs::write(&src, b"new content").unwrap();
        let st = put_file(&root, &src, None, &mut |_| {}).unwrap();
        let existing = root.join("user-file.txt");
        fs::write(&existing, b"user's own data").unwrap();
        assert!(write_blob(&root, &st.blob, None, &existing).is_err());
        assert_eq!(fs::read(&existing).unwrap(), b"user's own data", "файл пользователя не тронут");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn sealed_roundtrip_wrong_key_leaves_nothing() {
        let root = tmp_root();
        let src = root.join("secret.txt");
        let data: Vec<u8> = (0..3 * crypto::CHUNK / 2).map(|i| (i % 251) as u8).collect();
        fs::write(&src, &data).unwrap();
        let key: crypto::Key = crypto::random();
        let st = put_file(&root, &src, Some(&key), &mut |_| {}).unwrap();
        assert!(is_sealed(&st.blob));
        let enc = fs::read(blob_path(&root, &st.blob).unwrap()).unwrap();
        assert!(!enc.windows(64).any(|w| w == &data[..64]), "на диске нет открытого текста");

        let out = root.join("out");
        fs::create_dir_all(&out).unwrap();
        let ok = out.join("ok.txt");
        write_blob(&root, &st.blob, Some(&key), &ok).unwrap();
        assert_eq!(fs::read(&ok).unwrap(), data);

        let wrong: crypto::Key = crypto::random();
        let bad = out.join("bad.txt");
        assert!(write_blob(&root, &st.blob, Some(&wrong), &bad).is_err());
        assert!(!bad.exists(), "при неверном ключе не остаётся обрезанного файла");
        assert!(write_blob(&root, &st.blob, None, &bad).is_err());
        assert_eq!(leftovers(&out), 0);

        assert!(matches!(verify_blob(&root, &st.blob, Some(&key), &mut |_| {}), Check::Ok));
        assert!(matches!(verify_blob(&root, &st.blob, Some(&wrong), &mut |_| {}), Check::Corrupted));
        assert!(matches!(verify_blob(&root, &st.blob, None, &mut |_| {}), Check::Skipped));
        let _ = fs::remove_dir_all(&root);
    }
}