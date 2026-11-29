export interface AppStatus {
  vaultPath: string | null;
  opened: boolean;
  language: "en" | "ru";
  portable: boolean;
  portableVaultPath: string | null;
  configPath: string | null;
}

export interface Category {
  id: number;
  name: string;
  icon: string;
  secure: boolean;
  projectCount: number;
  /** Key of a built-in category; its name comes from the translation unless renamed. */
  builtin: string | null;
}

export interface Overview {
  vaultPath: string;
  categories: Category[];
  projectCount: number;
  versionCount: number;
  originalSize: number;
  storedSize: number;
  secureConfigured: boolean;
  secureUnlocked: boolean;
}

export interface Project {
  id: number;
  categoryId: number;
  name: string;
  icon: string | null;
  description: string;
  versionCount: number;
  totalSize: number;
  lastDate: string | null;
  updatedAt: number;
  secure: boolean;
}

export interface Changes {
  added: number;
  removed: number;
  changed: number;
}

export interface Version {
  id: number;
  projectId: number;
  kind: "file" | "folder";
  format: string;
  originalName: string;
  label: string;
  versionDate: string;
  note: string;
  tags: string[];
  starred: boolean;
  size: number;
  fileCount: number;
  indexStatus: string;
  hasPassword: boolean;
  changes: Changes | null;
  createdAt: number;
  secure: boolean;
}

export interface Entry {
  path: string;
  isDir: boolean;
  size: number;
  crc: number | null;
}

export interface Contents {
  kind: string;
  format: string;
  originalName: string;
  indexStatus: string;
  entries: Entry[];
}

export interface DiffItem {
  path: string;
  sizeA: number | null;
  sizeB: number | null;
}

export interface DiffResult {
  added: DiffItem[];
  removed: DiffItem[];
  changed: DiffItem[];
  same: number;
  bySizeOnly: boolean;
}

export interface PathInfo {
  path: string;
  name: string;
  isDir: boolean;
  size: number;
  fileCount: number;
  modified: number | null;
  format: string;
}

export interface ImportItem {
  path: string;
  projectId: number | null;
  newProjectName: string | null;
  newProjectCategoryId: number | null;
  label: string;
  versionDate: string;
  note: string;
  tags: string[];
  starred: boolean;
  password: string | null;
}

export interface ImportReport {
  imported: number;
  errors: string[];
  projectIds: number[];
}

export interface SearchHit {
  kind: "project" | "version" | "file";
  projectId: number;
  projectName: string;
  categoryId: number;
  versionId: number | null;
  title: string;
  detail: string;
}

export interface VerifyReport {
  checked: number;
  ok: number;
  missing: string[];
  corrupted: string[];
  skipped: number;
  orphansRemoved: number;
}

export interface ProgressEvent {
  op: "import" | "export" | "open" | "verify";
  label: string;
  done: number;
  total: number;
  index: number;
  count: number;
}

export type View =
  | { kind: "all" }
  | { kind: "category"; id: number }
  | { kind: "project"; id: number; focusVersion?: number }
  | { kind: "search"; query: string }
  | { kind: "settings" };
