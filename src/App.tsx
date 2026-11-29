import { useCallback, useEffect, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { IconUpload } from "@tabler/icons-react";
import { api, errText } from "./api";
import type { AppStatus, Category, ImportReport, Overview, Project, View } from "./types";
import { count, VERSION_FORMS } from "./format";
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
  const [overview, setOverview] = useState<Overview | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [view, setView] = useState<View>({ kind: "all" });
  const [importSource, setImportSource] = useState<ImportSource | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [dragging, setDragging] = useState(false);
  const [rev, setRev] = useState(0);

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
      setStatus(s);
      if (s.opened) await refresh();
    } catch (e) {
      toast(errText(e), "error");
    }
  }, [refresh, toast]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  // Перетаскивание файлов в окно.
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

  // Автоблокировка живёт в Rust (работает и при свёрнутом окне). Интерфейс
  // лишь сообщает об активности — не чаще раза в минуту — и слушает событие.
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
      toast("Секретный раздел заблокирован после 15 минут бездействия", "info");
      refresh();
    });
    return () => {
      un.then((f) => f());
    };
  }, [opened, refresh, toast]);

  const importFolder = async () => {
    const dir = await open({ directory: true, title: "Папка с бэкапами" });
    if (typeof dir === "string") setImportSource({ dir });
  };

  const onImportDone = async (report: ImportReport) => {
    setImportSource(null);
    await refresh();
    if (report.imported) toast(`Сохранено в хранилище: ${count(report.imported, VERSION_FORMS)}`);
    if (report.errors.length) {
      const shown = report.errors.slice(0, 4).join("\n");
      toast(`Не удалось добавить ${report.errors.length}:\n${shown}${report.errors.length > 4 ? "\n…" : ""}`, "error");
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
    return <Welcome lastPath={status.vaultPath} onOpened={loadStatus} />;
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
      content = <Settings overview={overview} onChanged={refresh} onGoSecure={goSecure} />;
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
            <h3>Проект недоступен</h3>
            <p>Возможно, он удалён или находится в заблокированном секретном разделе.</p>
            <Button onClick={() => setView({ kind: "all" })}>К списку проектов</Button>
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

  // В заблокированный секретный раздел не импортируем по умолчанию.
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
      <main className="main">{content}</main>

      {dragging && !importSource && (
        <div className="drag-overlay">
          <IconUpload size={28} aria-hidden />
          Отпусти, чтобы добавить в хранилище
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
            toast("Проект удалён");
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
