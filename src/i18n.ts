import { RU } from "./i18n-ru";
import type { Category } from "./types";

/**
 * Interface language. English is the base language: the English text itself is
 * the translation key, and `RU` maps it to Russian. Missing Russian entries fall
 * back to English (and the i18n test lists them).
 */
export type Lang = "en" | "ru";

let current: Lang = "en";

export function setCurrentLang(lang: Lang) {
  current = lang;
  document.documentElement.lang = lang;
}

export function getLang(): Lang {
  return current;
}

export function t(key: string, params?: Record<string, string | number>): string {
  let s = current === "ru" ? (RU[key] ?? key) : key;
  if (params) s = s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
  return s;
}

const FORMS = {
  version: { en: ["version", "versions"], ru: ["версия", "версии", "версий"] },
  file: { en: ["file", "files"], ru: ["файл", "файла", "файлов"] },
  project: { en: ["project", "projects"], ru: ["проект", "проекта", "проектов"] },
  item: { en: ["item", "items"], ru: ["элемент", "элемента", "элементов"] },
} as const;

export type Word = keyof typeof FORMS;

export function plural(n: number, word: Word): string {
  const f = FORMS[word];
  if (current !== "ru") return n === 1 ? f.en[0] : f.en[1];
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return f.ru[2];
  if (b > 1 && b < 5) return f.ru[1];
  if (b === 1) return f.ru[0];
  return f.ru[2];
}

/** Display names of the built-in categories (unless the user renamed them). */
function builtinName(key: string | null): string {
  switch (key) {
    case "sites":
      return t("Websites");
    case "extensions":
      return t("Extensions");
    case "exports":
      return t("Exports");
    case "saves":
      return t("Game saves");
    case "misc":
      return t("Misc");
    case "secure":
      return t("Secure");
    default:
      return t("Category");
  }
}

export function categoryName(c: Pick<Category, "name" | "builtin">): string {
  return c.name || builtinName(c.builtin);
}
