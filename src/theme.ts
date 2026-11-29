export type Theme = "system" | "dark" | "light";

const KEY = "versiary-theme";

export function loadTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    if (t === "dark" || t === "light" || t === "system") return t;
  } catch {
    // Хранилище браузера может быть недоступно — тогда просто системная тема.
  }
  return "system";
}

export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", theme);
}

export function saveTheme(theme: Theme) {
  applyTheme(theme);
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Не критично: тема применится до перезапуска.
  }
}
