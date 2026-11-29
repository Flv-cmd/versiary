//! Сравнение двух версий по списку файлов.

use crate::archive::Entry;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffItem {
    pub path: String,
    pub size_a: Option<u64>,
    pub size_b: Option<u64>,
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DiffResult {
    pub added: Vec<DiffItem>,
    pub removed: Vec<DiffItem>,
    pub changed: Vec<DiffItem>,
    pub same: usize,
    /// У части файлов нет контрольных сумм, сравнение шло только по размеру.
    pub by_size_only: bool,
}

/// Убирает общую верхнюю папку, чтобы `site/index.php` из архива совпадал с
/// `index.php` из импортированной папки. Повторяется, пока папка одна.
fn normalize(entries: &[Entry]) -> BTreeMap<String, &Entry> {
    let mut files: Vec<(&str, &Entry)> = entries
        .iter()
        .filter(|e| !e.is_dir)
        .map(|e| (e.path.trim_start_matches('/'), e))
        .collect();
    loop {
        let Some(first) = files.first().and_then(|(p, _)| p.split_once('/').map(|(a, _)| a)) else {
            break;
        };
        let prefix = format!("{first}/");
        if files.iter().all(|(p, _)| p.starts_with(&prefix) && p.len() > prefix.len()) {
            for f in files.iter_mut() {
                f.0 = &f.0[prefix.len()..];
            }
        } else {
            break;
        }
    }
    files.into_iter().map(|(p, e)| (p.to_string(), e)).collect()
}

/// `a` — более старая версия, `b` — более новая.
pub fn diff(a: &[Entry], b: &[Entry]) -> DiffResult {
    let a = normalize(a);
    let b = normalize(b);
    let mut res = DiffResult::default();
    for (path, eb) in &b {
        match a.get(path) {
            None => res.added.push(DiffItem { path: path.clone(), size_a: None, size_b: Some(eb.size) }),
            Some(ea) => {
                let differs = match (ea.crc, eb.crc) {
                    (Some(x), Some(y)) => x != y || ea.size != eb.size,
                    _ => {
                        res.by_size_only = true;
                        ea.size != eb.size
                    }
                };
                if differs {
                    res.changed.push(DiffItem { path: path.clone(), size_a: Some(ea.size), size_b: Some(eb.size) });
                } else {
                    res.same += 1;
                }
            }
        }
    }
    for (path, ea) in &a {
        if !b.contains_key(path) {
            res.removed.push(DiffItem { path: path.clone(), size_a: Some(ea.size), size_b: None });
        }
    }
    res
}

#[cfg(test)]
mod tests {
    use super::*;

    fn e(path: &str, size: u64, crc: u32) -> Entry {
        Entry { path: path.into(), is_dir: false, size, crc: Some(crc) }
    }

    #[test]
    fn strips_common_root_and_counts() {
        let a = vec![e("site/index.php", 10, 1), e("site/css/a.css", 5, 2), e("site/old.txt", 1, 3)];
        let b = vec![e("index.php", 12, 9), e("css/a.css", 5, 2), e("new.txt", 1, 4)];
        let d = diff(&a, &b);
        assert_eq!(d.changed.len(), 1);
        assert_eq!(d.added.len(), 1);
        assert_eq!(d.removed.len(), 1);
        assert_eq!(d.same, 1);
    }
}
