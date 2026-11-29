//! Шифрование секретного раздела.
//!
//! Схема ключей: мастер-пароль → Argon2id → KEK (ключ шифрования ключа).
//! KEK шифрует случайный DEK (ключ данных), которым шифруются файлы и поля.
//! Смена пароля перешифровывает только DEK, файлы трогать не нужно.
//!
//! Файлы шифруются потоково кусками по 1 МиБ (конструкция STREAM на
//! XChaCha20-Poly1305): у каждого куска свой nonce = префикс + счётчик + флаг
//! «последний», поэтому перестановка, подмена или обрезка кусков обнаруживается.

use argon2::{Algorithm, Argon2, Params, Version};
use chacha20poly1305::aead::{Aead, KeyInit};
use chacha20poly1305::{XChaCha20Poly1305, XNonce};
use std::io::{self, Read, Write};

pub type Key = [u8; 32];

pub const CHUNK: usize = 1 << 20;
const TAG: usize = 16;
const NONCE: usize = 24;
const PREFIX: usize = 15;
const MAGIC: &[u8; 6] = b"VLTS1\0";

pub fn random<const N: usize>() -> [u8; N] {
    let mut buf = [0u8; N];
    getrandom::getrandom(&mut buf).expect("system random number generator is unavailable");
    buf
}

pub fn random_hex() -> String {
    hex::encode(random::<16>())
}

/// Параметры Argon2id: 64 МиБ памяти, 3 прохода. На обычном ПК ~0.3–0.6 с.
pub fn derive_kek(password: &str, salt: &[u8]) -> Result<Key, String> {
    let params = Params::new(64 * 1024, 3, 1, Some(32)).map_err(|e| e.to_string())?;
    let argon = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
    let mut out = [0u8; 32];
    argon
        .hash_password_into(password.as_bytes(), salt, &mut out)
        .map_err(|e| e.to_string())?;
    Ok(out)
}

fn cipher(key: &Key) -> XChaCha20Poly1305 {
    XChaCha20Poly1305::new_from_slice(key).expect("key is 32 bytes")
}

/// Шифрует небольшой фрагмент данных: на выходе nonce || шифротекст.
pub fn seal(key: &Key, plain: &[u8]) -> Vec<u8> {
    let nonce: [u8; NONCE] = random();
    let ct = cipher(key)
        .encrypt(XNonce::from_slice(&nonce), plain)
        .expect("encryption cannot fail");
    let mut out = Vec::with_capacity(NONCE + ct.len());
    out.extend_from_slice(&nonce);
    out.extend_from_slice(&ct);
    out
}

pub fn open(key: &Key, data: &[u8]) -> Result<Vec<u8>, String> {
    if data.len() < NONCE + TAG {
        return Err(tr!("The encrypted data is damaged", "Зашифрованные данные повреждены").into());
    }
    cipher(key)
        .decrypt(XNonce::from_slice(&data[..NONCE]), &data[NONCE..])
        .map_err(|_| tr!("Wrong password or damaged data", "Неверный пароль или данные повреждены").to_string())
}

pub fn open_string(key: &Key, data: &[u8]) -> Result<String, String> {
    String::from_utf8(open(key, data)?).map_err(|e| e.to_string())
}

fn chunk_nonce(prefix: &[u8; PREFIX], counter: u64, last: bool) -> [u8; NONCE] {
    let mut n = [0u8; NONCE];
    n[..PREFIX].copy_from_slice(prefix);
    n[PREFIX..PREFIX + 8].copy_from_slice(&counter.to_be_bytes());
    n[NONCE - 1] = last as u8;
    n
}

/// Читает до `want` байт (меньше только в конце потока).
fn read_full(r: &mut impl Read, buf: &mut Vec<u8>, want: usize) -> io::Result<()> {
    buf.clear();
    buf.resize(want, 0);
    let mut filled = 0;
    while filled < want {
        match r.read(&mut buf[filled..]) {
            Ok(0) => break,
            Ok(n) => filled += n,
            Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(e),
        }
    }
    buf.truncate(filled);
    Ok(())
}

/// Потоково шифрует `src` в `dst`. `on_plain` получает каждый кусок открытого
/// текста (для подсчёта CRC и прогресса).
pub fn encrypt_stream(
    key: &Key,
    src: &mut impl Read,
    dst: &mut impl Write,
    mut on_plain: impl FnMut(&[u8]),
) -> io::Result<()> {
    let c = cipher(key);
    let prefix: [u8; PREFIX] = random();
    dst.write_all(MAGIC)?;
    dst.write_all(&prefix)?;

    let mut cur = Vec::with_capacity(CHUNK);
    let mut next = Vec::with_capacity(CHUNK);
    read_full(src, &mut cur, CHUNK)?;
    let mut counter = 0u64;
    loop {
        if cur.len() == CHUNK {
            read_full(src, &mut next, CHUNK)?;
        } else {
            next.clear();
        }
        let last = next.is_empty();
        on_plain(&cur);
        let nonce = chunk_nonce(&prefix, counter, last);
        let ct = c
            .encrypt(XNonce::from_slice(&nonce), cur.as_slice())
            .map_err(|_| io::Error::other(tr!("encryption error", "ошибка шифрования")))?;
        dst.write_all(&ct)?;
        if last {
            break;
        }
        std::mem::swap(&mut cur, &mut next);
        counter += 1;
    }
    Ok(())
}

/// Потоково расшифровывает файл, созданный `encrypt_stream`.
pub fn decrypt_stream(key: &Key, src: &mut impl Read, dst: &mut impl Write) -> io::Result<()> {
    let bad = || io::Error::new(io::ErrorKind::InvalidData, tr!("the file is damaged or the key is wrong", "файл повреждён или ключ неверный"));
    let c = cipher(key);
    let mut header = [0u8; 6 + PREFIX];
    src.read_exact(&mut header).map_err(|_| bad())?;
    if &header[..6] != MAGIC {
        return Err(bad());
    }
    let mut prefix = [0u8; PREFIX];
    prefix.copy_from_slice(&header[6..]);

    let full = CHUNK + TAG;
    let mut cur = Vec::with_capacity(full);
    let mut next = Vec::with_capacity(full);
    read_full(src, &mut cur, full)?;
    let mut counter = 0u64;
    loop {
        if cur.len() == full {
            read_full(src, &mut next, full)?;
        } else {
            next.clear();
        }
        let last = next.is_empty();
        let nonce = chunk_nonce(&prefix, counter, last);
        let pt = c
            .decrypt(XNonce::from_slice(&nonce), cur.as_slice())
            .map_err(|_| bad())?;
        dst.write_all(&pt)?;
        if last {
            break;
        }
        std::mem::swap(&mut cur, &mut next);
        counter += 1;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn roundtrip(len: usize) {
        let key: Key = random();
        let data: Vec<u8> = (0..len).map(|i| (i * 31 % 251) as u8).collect();
        let mut enc = Vec::new();
        let mut seen = 0usize;
        encrypt_stream(&key, &mut data.as_slice(), &mut enc, |c| seen += c.len()).unwrap();
        assert_eq!(seen, len);
        let mut dec = Vec::new();
        decrypt_stream(&key, &mut enc.as_slice(), &mut dec).unwrap();
        assert_eq!(dec, data);
    }

    #[test]
    fn stream_roundtrip_edges() {
        for len in [0, 1, CHUNK - 1, CHUNK, CHUNK + 1, 2 * CHUNK, 2 * CHUNK + 7] {
            roundtrip(len);
        }
    }

    #[test]
    fn truncation_is_detected() {
        let key: Key = random();
        let data = vec![7u8; 2 * CHUNK];
        let mut enc = Vec::new();
        encrypt_stream(&key, &mut data.as_slice(), &mut enc, |_| {}).unwrap();
        // Отрезаем последний кусок целиком: оставшийся кусок не помечен как последний.
        let cut = 6 + PREFIX + CHUNK + TAG;
        let mut dec = Vec::new();
        assert!(decrypt_stream(&key, &mut &enc[..cut], &mut dec).is_err());
    }

    #[test]
    fn wrong_key_fails() {
        let a: Key = random();
        let b: Key = random();
        let sealed = seal(&a, b"secret");
        assert!(open(&b, &sealed).is_err());
        assert_eq!(open(&a, &sealed).unwrap(), b"secret");
    }
}
