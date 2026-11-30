import type { Category } from "./types";

/**
 * Разбор имени файла бэкапа: проект, дата, версия, заметка и теги.
 * Примеры:
 *   «mylinks backup 20.01.2026 (Ласт версия до клауде, работает).zip»
 *     → проект mylinks, 2026-01-20, заметка, тег «до Claude», рабочая
 *   «Page-Scraper-v1.2.0 (Claude).zip» → Page-Scraper, v1.2.0, тег Claude
 *   «example.pro 19.10.25.zip» → example.pro, 2025-10-19
 */

export type CategoryHint = "secure" | "exports" | "saves" | "extensions" | "sites" | "misc";

export interface Parsed {
  project: string;
  date: string | null;
  label: string;
  note: string;
  tags: string[];
  starred: boolean;
  hint: CategoryHint;
}

const KNOWN_EXT =
  /\.(tar\.gz|tar\.xz|tar\.bz2|zip|rar|7z|tgz|tar|gz|bz2|xz|zst|sh|bat|ps1|txt|md|json|png|jpe?g|gif|webp|pdf|docx?|xlsx?|sql|db|sqlite|bak|iso|exe|msi|apk|crx|xpi)$/i;

// \b в JS не понимает кириллицу, поэтому границы слова задаём вручную.
const W = (body: string) => new RegExp(`(?<![\\p{L}\\d])(?:${body})(?![\\p{L}\\d])`, "giu");

const CLAUDE = "claude|cloude|клауде|клауд|клод";
const STRIP_WORDS = W("backup|бэкап|бекап|резервная копия|копия|version|версия|final|финал");

function validDate(y: number, m: number, d: number) {
  return m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1990 && y <= 2100;
}

const pad = (n: number) => String(n).padStart(2, "0");

function cleanName(s: string) {
  return s
    .replace(STRIP_WORDS, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s\-_.,]+|[\s\-_.,]+$/g, "")
    .trim();
}

export function hintFor(text: string): CategoryHint {
  const t = text.toLowerCase();
  if (/1password|emergency kit|парол|password|secret|секрет|ключи|(?<![a-z])keys?(?![a-z])|wallet|кошел|seed|2fa|recovery/.test(t))
    return "secure";
  if (/export|экспорт|facebook|chatgpt|takeout|telegram|instagram|twitter/.test(t)) return "exports";
  if (/(?<![a-z])saves?(?![a-z])|сейв|сохранени|(?<![a-z])games?(?![a-z])|игр/.test(t)) return "saves";
  if (/extension|расширени|chrome|addon|add-on|scraper|cleaner|analyzer|checker|notifier|plugin/.test(t))
    return "extensions";
  if (
    /[a-z0-9-]+\.(com|ru|pro|net|org|io|me|dev|app|site|info|xyz|online|club|store|su|by|ua|kz)(?![a-z])/.test(t) ||
    /site|сайт|forum|форум|wordpress|links/.test(t)
  )
    return "sites";
  return "misc";
}

export function parseName(name: string, isDir: boolean, lang: "en" | "ru" = "en"): Parsed {
  let base = name;
  if (!isDir) {
    const stripped = name.replace(KNOWN_EXT, "");
    base = stripped !== name ? stripped : name.replace(/\.[a-z0-9]{1,5}$/i, "");
  }

  const notes: string[] = [];
  let rest = base.replace(/\(([^()]*)\)/g, (_m, inner: string) => {
    if (inner.trim()) notes.push(inner.trim());
    return " ";
  });
  rest = rest.replace(/[()[\]]/g, " ");

  // Версия: v1.2.0, v4, «version 2». Ищем первой, чтобы её цифры не приняли за дату.
  let label = "";
  let verAt = -1;
  let verLen = 0;
  const ver =
    rest.match(/(?<![\p{L}\d])v(\d+(?:\.\d+)*)(?![\p{L}\d])/iu) ??
    rest.match(/(?<![\p{L}\d])(?:version|версия|ver)\s*(\d+(?:\.\d+)*)(?![\p{L}\d])/iu);
  if (ver) {
    label = `v${ver[1]}`;
    verAt = ver.index!;
    verLen = ver[0].length;
  }

  // Дата: ГГГГ-ММ-ДД, потом ДД.ММ.ГГГГ, потом ДД.ММ.ГГ. Кандидаты ищем с каждой
  // позиции (с перекрытием) и пропускаем те, что задевают номер версии.
  const overlapsVer = (at: number, len: number) => verAt >= 0 && at < verAt + verLen && at + len > verAt;
  const candidates = (re: RegExp) => {
    const sticky = new RegExp(re.source, "y");
    const out: RegExpExecArray[] = [];
    for (let i = 0; i < rest.length; i++) {
      if (!/\d/.test(rest[i]) || (i > 0 && /\d/.test(rest[i - 1]))) continue;
      sticky.lastIndex = i;
      const m = sticky.exec(rest);
      if (m && !overlapsVer(i, m[0].length)) out.push(m);
    }
    return out;
  };
  let date: string | null = null;
  let dateAt = -1;
  let dateLen = 0;
  const take = (m: RegExpExecArray, y: number, mo: number, d: number) => {
    if (date || !validDate(y, mo, d)) return;
    date = `${y}-${pad(mo)}-${pad(d)}`;
    dateAt = m.index;
    dateLen = m[0].length;
  };
  for (const m of candidates(/(20\d{2}|19\d{2})[.\-_](\d{1,2})[.\-_](\d{1,2})(?!\d)/)) take(m, +m[1], +m[2], +m[3]);
  const dmy = candidates(/(\d{1,2})[.\-_](\d{1,2})[.\-_](\d{4}|\d{2})(?!\d)/);
  for (const m of dmy.filter((m) => m[3].length === 4)) take(m, +m[3], +m[2], +m[1]);
  for (const m of dmy.filter((m) => m[3].length === 2)) take(m, 2000 + +m[3], +m[2], +m[1]);

  const all = `${base} ${notes.join(" ")}`;
  const tags: string[] = [];
  if (new RegExp(`(?<![\\p{L}])(?:до|before|pre)[\\s-]+(?:${CLAUDE})`, "iu").test(all)) tags.push(lang === "ru" ? "до Claude" : "before Claude");
  else if (new RegExp(CLAUDE, "iu").test(all)) tags.push("Claude");
  // "final" is a label only outside the brackets or as the whole note: "(before final boss)" stays a plain note,
  // while "(final)" becomes the label and leaves no duplicate note.
  const isFinalNote = (n: string) => /^(?:final|финал)(?:\s+(?:version|версия))?$/iu.test(n);
  const finalNote = notes.some(isFinalNote);
  if (finalNote) notes.splice(0, notes.length, ...notes.filter((n) => !isFinalNote(n)));
  if (W("final|финал").test(rest) || finalNote) label = label ? `${label} final` : "final";
  const starred = /работает|рабочая|рабочий|working|stable|стабильн/iu.test(all);

  // Проект — текст до первой метки (даты или версии), без служебных слов.
  const markers = [dateAt, verAt].filter((i) => i >= 0);
  let project = "";
  if (markers.length) {
    project = cleanName(rest.slice(0, Math.min(...markers)));
  }
  if (!project) {
    let r = rest;
    if (dateAt >= 0) r = r.slice(0, dateAt) + " " + r.slice(dateAt + dateLen);
    if (verAt >= 0 && dateAt < 0) r = r.slice(0, verAt) + " " + r.slice(verAt + verLen);
    // Если после чистки ничего не осталось («backup 2025-03-04»), берём слова как есть, но без даты.
    project =
      cleanName(r) ||
      r.replace(/\s{2,}/g, " ").replace(/^[\s\-_.,]+|[\s\-_.,]+$/g, "").trim() ||
      base.trim();
  }
  // Хвост без меток, например «Claude» после v4, — не часть имени.
  project = project.replace(new RegExp(`\\s+(?:${CLAUDE})$`, "iu"), "").trim() || project;

  // Заметка из скобок; если в ней только «Claude», это уже тег.
  let note = notes.join("; ");
  if (new RegExp(`^(?:${CLAUDE})$`, "iu").test(note.trim())) note = "";

  return { project, date, label, note, tags, starred, hint: hintFor(all) };
}

export function categoryForHint(hint: CategoryHint, categories: Category[]): Category | undefined {
  const byIcon = (icon: string) => categories.find((c) => c.icon === icon && !c.secure);
  switch (hint) {
    case "secure":
      return categories.find((c) => c.secure);
    case "exports":
      return byIcon("database-export");
    case "saves":
      return byIcon("device-gamepad-2");
    case "extensions":
      return byIcon("puzzle");
    case "sites":
      return byIcon("world");
    default:
      return byIcon("box") ?? categories.find((c) => !c.secure);
  }
}

export function splitTags(s: string): string[] {
  return s
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .filter((t, i, a) => a.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === i);
}
