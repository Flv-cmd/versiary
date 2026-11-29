/** 48 МБ, 2,4 ГБ — как в макете. */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  const units = ["КБ", "МБ", "ГБ", "ТБ"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  const s = v >= 10 ? String(Math.round(v)) : v.toFixed(1).replace(".", ",").replace(/,0$/, "");
  return `${s} ${units[i]}`;
}

/** 2026-07-11 → 11.07.2026 */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}

export function isoFromDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function todayIso(): string {
  return isoFromDate(new Date());
}

/** plural(3, ["версия", "версии", "версий"]) → "версии" */
export function plural(n: number, forms: [string, string, string]): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}

export function count(n: number, forms: [string, string, string]): string {
  return `${n} ${plural(n, forms)}`;
}

export const VERSION_FORMS: [string, string, string] = ["версия", "версии", "версий"];
export const FILE_FORMS: [string, string, string] = ["файл", "файла", "файлов"];
export const PROJECT_FORMS: [string, string, string] = ["проект", "проекта", "проектов"];

export function formatLabel(kind: string, format: string): string {
  if (kind === "folder") return "папка";
  return format === "file" ? "файл" : format;
}
