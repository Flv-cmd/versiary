import { getLang, plural, t, type Word } from "./i18n";

/** 48 MB / 2.4 GB in English, 48 МБ / 2,4 ГБ in Russian. */
export function formatSize(bytes: number): string {
  const ru = getLang() === "ru";
  if (bytes < 1024) return `${bytes} ${ru ? "Б" : "B"}`;
  const units = ru ? ["КБ", "МБ", "ГБ", "ТБ"] : ["KB", "MB", "GB", "TB"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  let s = v >= 10 ? String(Math.round(v)) : v.toFixed(1).replace(/\.0$/, "");
  if (ru) s = s.replace(".", ",");
  return `${s} ${units[i]}`;
}

/** 2026-07-11 → "Jul 11, 2026" in English, "11.07.2026" in Russian. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso;
  if (getLang() === "ru") return `${m[3]}.${m[2]}.${m[1]}`;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function isoFromDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function todayIso(): string {
  return isoFromDate(new Date());
}

/** count(3, "version") → "3 versions" / "3 версии" */
export function count(n: number, word: Word): string {
  return `${n} ${plural(n, word)}`;
}

export function formatLabel(kind: string, format: string): string {
  if (kind === "folder") return t("folder");
  return format === "file" ? t("file") : format;
}
