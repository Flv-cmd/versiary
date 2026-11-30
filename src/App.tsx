import { useCallback, useEffect, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { IconUpload } from "@tabler/icons-react";
import { api, errText } from "./api";
import type { AppStatus, Category, ImportReport, Overview, Project, View } from "./types";
import { count } from "./format";
import { setCurrentLang, t, type Lang } from "./i18n";
import { Button, Spinner, useToast } from "./ui";
import { Sidebar } from "./components/Sidebar";
import { Welcome } from "./components/Welcome";
import { ProjectGrid } from "./components/ProjectGrid";
import { ProjectView } from "./components/ProjectView";
import { ImportDialog, type ImportSource } from "./components/ImportDialog";
import { SearchResults } from "./components/SearchResults";
import { Settings } from "./components/Settings";
import { SecureGate } from "./components/SecureGate";
import { GlobalProgress } from "./components/GlobalProgress";
import { CategoryDialog, ProjectDialog } from "./components/ProjectDialog";
import { UpdateBar } from "./components/UpdateBar";
import { autoCheck, type UpdateInfo } from "./updates";

const ACTIVITY_PING_MS = 60 * 1000;

type DialogState =
  | { kind: "newProject"; categoryId: number | null }
  | { kind: "editProject"; project: Project }
  | { kind: "newCategory" }
  | { kind: "editCategory"; category: Category }
  | null;

export default function App() {
  const toast = useToast();
  const [status, setStatus] = useState<AppStatus | null>(null);
  const [lang, setLang] = useState<Lang>("en");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [view, setView] = useState<View>({ kind: "all" });
  const [importSource, setImportSource] = useState<ImportSource | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [dragging, setDragging] = useState(false);
  const [rev, setRev] = useState(0);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);

  // Update check on start (at most once a day, can be turned off in Settings).
  useEffect(() => {
    autoCheck().then(setUpdate).catch(() => {});
  }, []);

  // The language lives in App state: changing it re-renders the whole interface.
  setCurrentLang(lang);

  const refresh = useCallback(async () => {
    try {
      const [o, ps] = await Promise.all([api.overview(), api.listProjects(null)]);
      setOverview(o);
      setProjects(ps);
      setRev((r) => r + 1);
    } catch (e) {
      toast(errText(e), "error");
    }
  }, [toast]);

  const loadStatus = useCallback(async () => {
    try {
      const s = await api.status();
      setLang(s.language === "ru" ? "ru" : "en");
      setStatus(s);
      if (s.opened) await refresh();
    } catch (e) {
      toast(errText(e), "error");
    }
  }, [refresh, toast]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const changeLanguage = async (next: Lang) => {
    try {
      await api.setLanguage(next);
      setLang(next);
      await refresh();
    } catch (e) {
      toast(errText(e), "error");
    }
  };

  // Files dragged into the window.
  const opened = !!status?.opened;
  useEffect(() => {
    if (!opened) return;
    const un = getCurrentWebview().onDragDropEvent((e) => {
      const p = e.payload;
      if (p.type === "enter") setDragging(true);
      else if (p.type === "leave") setDragging(false);
      else if (p.type === "drop") {
        setDragging(false);
        if (!p.paths.length) return;
        setImportSource((prev) => {
          if (!prev) return { paths: p.paths };
          if ("paths" in prev) return { paths: [...new Set([...prev.paths, ...p.paths])] };
          return prev;
        });
      }
    });
    return () => {
      un.then((f) => f());
    };
  }, [opened]);

  // Auto-lock lives in Rust (works even when the window is minimized). The UI only
  // reports activity — at most once a minute — and listens for the lock event.
  const unlocked = !!overview?.secureUnlocked;
  useEffect(() => {
    if (!unlocked) return;
    let last = 0;
    const bump = () => {
      const now = Date.now();
      if (now - last < ACTIVITY_PING_MS) return;
      last = now;
      api.touch().catch(() => {});
    };
    window.addEventListener("mousemove", bump);
    window.addEventListener("keydown", bump);
    return () => {
      window.removeEventListener("mousemove", bump);
      window.removeEventListener("keydown", bump);
    };
  }, [unlocked]);

  useEffect(() => {
    if (!opened) return;
    const un = listen("vault-locked", () => {
      toast(t("The secure section was locked after 15 minutes of inactivity"), "info");
      refresh();
    });
    return () => {
      un.then((f) => f());
    };
  }, [opened, refresh, toast]);

  const importFolder = async () => {
    const dir = await open({ directory: true, title: t("Folder with backups") });
    if (typeof dir === "string") setImportSource({ dir });
  };

  const onImportDone = async (report: ImportReport) => {
    setImportSource(null);
    await refresh();
    if (report.imported) toast(t("Saved to the vault: {n}", { n: count(report.imported, "version") }));
    if (report.errors.length) {
      const shown = report.errors.slice(0, 4).join("\n");
      toast(`${t("Couldn't add {n}:", { n: report.errors.length })}\n${shown}${report.errors.length > 4 ? "\n…" : ""}`, "error");
    }
    if (report.projectIds.length === 1 && view.kind !== "project") {
      setView({ kind: "project", id: report.projectIds[0] });
    }
  };

  const lock = async () => {
    await api.secureLock().catch((e) => toast(errText(e), "error"));
    refresh();
  };

  if (!status) {
    return (
      <div className="center-screen">
        <Spinner />
      </div>
    );
  }
  if (!status.opened) {
    return <Welcome status={status} onOpened={loadStatus} />;
  }
  if (!overview) {
    return (
      <div className="center-screen">
        <Spinner />
      </div>
    );
  }

  const categories = overview.categories;
  const catById = (id: number) => categories.find((c) => c.id === id);
  const secureCat = categories.find((c) => c.secure);
  const goSecure = () => secureCat && setView({ kind: "category", id: secureCat.id });

  let content: React.ReactNode;
  let defaultProjectId: number | null = null;
  let defaultCategoryId: number | null = null;

  const grid = (cat: Category | null) => (
    <ProjectGrid
      overview={overview}
      category={cat}
      projects={projects}
      dragging={dragging}
      onOpenProject={(id) => setView({ kind: "project", id })}
      onImportPaths={(paths) => setImportSource({ paths })}
      onImportFolder={importFolder}
      onNewProject={() => setDialog({ kind: "newProject", categoryId: cat?.id ?? null })}
      onEditCategory={(c) => setDialog({ kind: "editCategory", category: c })}
      onLock={lock}
    />
  );

  switch (view.kind) {
    case "settings":
      content = (
        <Settings
          overview={overview}
          status={status}
          lang={lang}
          onLanguageChange={changeLanguage}
          onChanged={refresh}
          onGoSecure={goSecure}
        />
      );
      break;
    case "search":
      content = (
        <SearchResults query={view.query} overview={overview} onOpen={(id, versionId) => setView({ kind: "project", id, focusVersion: versionId })} />
      );
      break;
    case "project": {
      const project = projects.find((p) => p.id === view.id);
      if (!project) {
        content = (
          <div className="empty">
            <h3>{t("Project unavailable")}</h3>
            <p>{t("It may have been deleted, or it is in the locked secure section.")}</p>
            <Button onClick={() => setView({ kind: "all" })}>{t("Back to projects")}</Button>
          </div>
        );
        break;
      }
      defaultProjectId = project.id;
      defaultCategoryId = project.categoryId;
      const cat = catById(project.categoryId);
      content = (
        <ProjectView
          key={project.id}
          project={project}
          category={cat}
          overview={overview}
          projects={projects}
          rev={rev}
          dragging={dragging}
          focusVersion={view.focusVersion}
          onBack={() => setView(cat ? { kind: "category", id: cat.id } : { kind: "all" })}
          onEditProject={() => setDialog({ kind: "editProject", project })}
          onImportPaths={(paths) => setImportSource({ paths })}
          onChanged={refresh}
          onGoSecure={goSecure}
        />
      );
      break;
    }
    case "category": {
      const cat = catById(view.id);
      if (cat?.secure && !overview.secureUnlocked) {
        content = <SecureGate configured={overview.secureConfigured} onUnlocked={refresh} />;
      } else {
        if (cat) defaultCategoryId = cat.id;
        content = grid(cat ?? null);
      }
      break;
    }
    default:
      content = grid(null);
  }

  // Don't import into the locked secure section by default.
  if (defaultCategoryId != null && catById(defaultCategoryId)?.secure && !overview.secureUnlocked) defaultCategoryId = null;

  return (
    <div className="app">
      <Sidebar
        overview={overview}
        view={view}
        onNavigate={setView}
        onSearch={(q) => setView({ kind: "search", query: q })}
        onNewCategory={() => setDialog({ kind: "newCategory" })}
        onImportFolder={importFolder}
      />
      <main className="main">
        {update && <UpdateBar update={update} onHide={() => setUpdate(null)} />}
        {content}
      </main>

      {dragging && !importSource && (
        <div className="drag-overlay">
          <IconUpload size={28} aria-hidden />
          {t("Drop to add to the vault")}
        </div>
      )}

      {importSource && (
        <ImportDialog
          source={importSource}
          overview={overview}
          projects={projects}
          defaultProjectId={defaultProjectId}
          defaultCategoryId={defaultCategoryId}
          onClose={() => setImportSource(null)}
          onDone={onImportDone}
          onSecureUnlocked={refresh}
        />
      )}

      {dialog?.kind === "newProject" && (
        <ProjectDialog
          categories={categories}
          defaultCategoryId={dialog.categoryId}
          secureUnlocked={overview.secureUnlocked}
          onClose={() => setDialog(null)}
          onSaved={async (id) => {
            setDialog(null);
            await refresh();
            setView({ kind: "project", id });
          }}
        />
      )}
      {dialog?.kind === "editProject" && (
        <ProjectDialog
          project={dialog.project}
          categories={categories}
          secureUnlocked={overview.secureUnlocked}
          onClose={() => setDialog(null)}
          onSaved={async () => {
            setDialog(null);
            await refresh();
          }}
          onDeleted={async () => {
            const catId = dialog.project.categoryId;
            setDialog(null);
            toast(t("Project deleted"));
            setView({ kind: "category", id: catId });
            await refresh();
          }}
        />
      )}
      {dialog?.kind === "newCategory" && (
        <CategoryDialog
          onClose={() => setDialog(null)}
          onSaved={async (id) => {
            setDialog(null);
            await refresh();
            setView({ kind: "category", id });
          }}
        />
      )}
      {dialog?.kind === "editCategory" && (
        <CategoryDialog
          category={dialog.category}
          onClose={() => setDialog(null)}
          onSaved={async () => {
            setDialog(null);
            await refresh();
          }}
          onDeleted={async () => {
            setDialog(null);
            setView({ kind: "all" });
            await refresh();
          }}
        />
      )}

      <GlobalProgress />
    </div>
  );
}
