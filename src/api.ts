import { invoke } from "@tauri-apps/api/core";
import type {
  AppStatus,
  Contents,
  DiffResult,
  ImportItem,
  ImportReport,
  Overview,
  PathInfo,
  Project,
  SearchHit,
  VerifyReport,
  Version,
} from "./types";

/** Текст ошибки из команды Rust (приходит строкой). */
export function errText(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return String(e);
}

export const api = {
  status: () => invoke<AppStatus>("get_status"),
  openVault: (path: string) => invoke<string>("open_vault", { path }),
  closeVault: () => invoke<void>("close_vault"),
  revealVault: () => invoke<void>("reveal_vault"),
  revealPath: (path: string) => invoke<void>("reveal_path", { path }),
  touch: () => invoke<void>("touch"),
  setLanguage: (language: "en" | "ru") => invoke<void>("set_language_pref", { language }),
  overview: () => invoke<Overview>("get_overview"),

  createCategory: (name: string, icon: string) => invoke<number>("create_category", { name, icon }),
  updateCategory: (id: number, name: string, icon: string) => invoke<void>("update_category", { id, name, icon }),
  deleteCategory: (id: number) => invoke<void>("delete_category", { id }),

  listProjects: (categoryId: number | null) => invoke<Project[]>("list_projects", { categoryId }),
  createProject: (categoryId: number, name: string, icon: string | null) =>
    invoke<number>("create_project", { categoryId, name, icon }),
  updateProject: (id: number, name: string, icon: string | null, description: string, categoryId: number) =>
    invoke<void>("update_project", { id, name, icon, description, categoryId }),
  deleteProject: (id: number) => invoke<void>("delete_project", { id }),

  listVersions: (projectId: number) => invoke<Version[]>("list_versions", { projectId }),
  updateVersion: (id: number, label: string, versionDate: string, note: string, tags: string[], starred: boolean) =>
    invoke<void>("update_version", { id, label, versionDate, note, tags, starred }),
  moveVersion: (id: number, projectId: number) => invoke<void>("move_version", { id, projectId }),
  deleteVersion: (id: number) => invoke<void>("delete_version", { id }),
  contents: (id: number) => invoke<Contents>("version_contents", { id }),
  reindex: (id: number, password: string | null, savePassword: boolean) =>
    invoke<Contents>("reindex_version", { id, password, savePassword }),
  compare: (olderId: number, newerId: number) => invoke<DiffResult>("compare_versions", { olderId, newerId }),
  getPassword: (id: number) => invoke<string | null>("get_version_password", { id }),
  setPassword: (id: number, password: string | null) => invoke<void>("set_version_password", { id, password }),

  inspectPaths: (paths: string[]) => invoke<PathInfo[]>("inspect_paths", { paths }),
  inspectDir: (path: string) => invoke<PathInfo[]>("inspect_dir", { path }),
  importItems: (items: ImportItem[]) => invoke<ImportReport>("import_items", { items }),
  exportVersion: (id: number, destDir: string) => invoke<string>("export_version", { id, destDir }),
  openVersion: (id: number) => invoke<void>("open_version", { id }),

  search: (query: string) => invoke<SearchHit[]>("search", { query }),

  secureSetup: (password: string) => invoke<void>("secure_setup", { password }),
  secureUnlock: (password: string) => invoke<void>("secure_unlock", { password }),
  secureLock: () => invoke<void>("secure_lock"),
  secureChangePassword: (oldPassword: string, newPassword: string) =>
    invoke<void>("secure_change_password", { oldPassword, newPassword }),

  verify: () => invoke<VerifyReport>("verify_integrity"),
  readClipboardText: () => invoke<string>("read_clipboard_text"),
  openReleasePage: (url: string) => invoke<void>("open_release_page", { url }),
};
