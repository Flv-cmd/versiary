import { useCallback, useEffect, useRef, useState } from "react";
import { ask, open } from "@tauri-apps/plugin-dialog";
import { IconChevronLeft, IconFile, IconFolder, IconPencil, IconPlus } from "@tabler/icons-react";
import { api, errText } from "../api";
import type { Category, Overview, Project, Version } from "../types";
import { AppIcon, toneForIcon } from "../icons";
import { count, formatDate, formatSize, VERSION_FORMS } from "../format";
import { Button, Spinner, useToast } from "../ui";
import { VersionCard, type VersionAction } from "./VersionCard";
import { ContentsDialog } from "./ContentsDialog";
import { CompareDialog } from "./CompareDialog";
import { EditVersionDialog } from "./EditVersionDialog";
import { PasswordDialog } from "./PasswordDialog";

/** Расширения, которые Windows запускает как программы или скрипты. */
const RISKY_EXT = new Set([
  "exe", "msi", "msix", "appx", "bat", "cmd", "com", "scr", "pif", "cpl", "msc", "ps1", "psm1",
  "vbs", "vbe", "js", "jse", "wsf", "wsh", "hta", "lnk", "url", "reg", "jar", "inf", "application", "sh", "py",
]);

export function ProjectView({
  project,
  category,
  overview,
  projects,
  rev,
  dragging,
  focusVersion,
  onBack,
  onEditProject,
  onImportPaths,
  onChanged,
  onGoSecure,
}: {
  project: Project;
  category?: Category;
  overview: Overview;
  projects: Project[];
  rev: number;
  dragging: boolean;
  focusVersion?: number;
  onBack: () => void;
  onEditProject: () => void;
  onImportPaths: (paths: string[]) => void;
  onChanged: () => void;
  onGoSecure: () => void;
}) {
  const toast = useToast();
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [menu, setMenu] = useState(false);
  const [dialog, setDialog] = useState<{ kind: VersionAction; v: Version } | null>(null);
  const [flashId, setFlashId] = useState<number | null>(focusVersion ?? null);
  const cardRefs = useRef(new Map<number, HTMLDivElement>());
  const firstLoad = useRef(true);

  const load = useCallback(async () => {
    try {
      const vs = await api.listVersions(project.id);
      setVersions(vs);
      if (firstLoad.current) {
        firstLoad.current = false;
        const initial = focusVersion ?? vs[0]?.id;
        if (initial != null) setExpanded(new Set([initial]));
      }
    } catch (e) {
      toast(errText(e), "error");
      setVersions([]);
    }
  }, [project.id, focusVersion, toast]);

  useEffect(() => {
    load();
  }, [load, rev]);

  useEffect(() => {
    if (focusVersion == null || !versions) return;
    setExpanded((s) => new Set(s).add(focusVersion));
    setFlashId(focusVersion);
    requestAnimationFrame(() => cardRefs.current.get(focusVersion)?.scrollIntoView({ block: "center", behavior: "smooth" }));
    const t = setTimeout(() => setFlashId(null), 1700);
    return () => clearTimeout(t);
  }, [focusVersion, versions === null]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [menu]);

  const addVersion = async (directory: boolean) => {
    setMenu(false);
    const res = (await open({
      directory,
      multiple: !directory,
      title: directory ? "Папка — новая версия" : "Файлы — новые версии",
    })) as string | string[] | null;
    if (typeof res === "string") onImportPaths([res]);
    else if (Array.isArray(res) && res.length) onImportPaths(res);
  };

  const action = async (a: VersionAction, v: Version) => {
    try {
      switch (a) {
        case "export": {
          const dir = await open({ directory: true, title: "Куда извлечь" });
          if (typeof dir !== "string") return;
          const path = await api.exportVersion(v.id, dir);
          toast(`Извлечено: ${path}`, "success", { label: "Показать", onClick: () => api.revealPath(path) });
          return;
        }
        case "open": {
          const ext = v.originalName.split(".").pop()?.toLowerCase() ?? "";
          if (v.kind === "file" && RISKY_EXT.has(ext)) {
            const ok = await ask(
              `«${v.originalName}» — исполняемый файл или скрипт (.${ext}). Открытие запустит его.\n\nЗапускай, только если уверен, что это твой файл.`,
              { title: "Запуск программы", kind: "warning", okLabel: "Запустить", cancelLabel: "Отмена" },
            );
            if (!ok) return;
          }
          await api.openVersion(v.id);
          toast(
            v.secure
              ? "Открыта временная расшифрованная копия. Она удалится при блокировке раздела или выходе; изменения в ней в хранилище не попадут."
              : "Открыта временная копия: изменения в ней в хранилище не попадут.",
            "info",
          );
          return;
        }
        case "delete": {
          const ok = await ask(
            `Удалить версию от ${formatDate(v.versionDate)} (${v.originalName}) из хранилища?\n\nКопия в хранилище будет удалена безвозвратно. Оригинал на диске, если он остался, не затрагивается.`,
            { title: "Удаление версии", kind: "warning", okLabel: "Удалить", cancelLabel: "Отмена" },
          );
          if (!ok) return;
          await api.deleteVersion(v.id);
          toast("Версия удалена");
          onChanged();
          return;
        }
        default:
          setDialog({ kind: a, v });
      }
    } catch (e) {
      toast(errText(e), "error");
    }
  };

  const icon = project.icon ?? category?.icon ?? "folder";
  const lastDate = versions?.[0]?.versionDate ?? project.lastDate;

  return (
    <div className="page">
      <div className="crumbs">
        <button onClick={onBack}>
          <IconChevronLeft size={14} aria-hidden />
          {category?.name ?? "Все проекты"}
        </button>
      </div>

      <div className="ph">
        <div className={`tile tone-${toneForIcon(icon, project.secure)}`}>
          <AppIcon name={icon} size={18} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div className="ph-title">{project.name}</div>
          <div className="ph-sub">
            {count(versions?.length ?? project.versionCount, VERSION_FORMS)} · {formatSize(project.totalSize)}
            {lastDate && ` · обновлено ${formatDate(lastDate)}`}
          </div>
        </div>
        <div className="ph-actions">
          <div style={{ position: "relative" }}>
            <Button
              icon={<IconPlus size={14} />}
              onClick={(e) => {
                e.stopPropagation();
                setMenu((m) => !m);
              }}
            >
              Новая версия
            </Button>
            {menu && (
              <div className="modal" style={{ position: "absolute", right: 0, top: 32, width: 180, padding: 4, zIndex: 20 }}>
                <button className="nav-item" onClick={() => addVersion(false)}>
                  <IconFile size={16} aria-hidden /> Файл или архив…
                </button>
                <button className="nav-item" onClick={() => addVersion(true)}>
                  <IconFolder size={16} aria-hidden /> Папка…
                </button>
              </div>
            )}
          </div>
          <Button iconOnly icon={<IconPencil size={14} />} onClick={onEditProject} aria-label="Изменить проект" title="Изменить проект" />
        </div>
      </div>
      {project.description && <p className="ph-desc">{project.description}</p>}

      <div className={`dropzone ${dragging ? "active" : ""}`} onClick={() => addVersion(false)} role="button" tabIndex={0}>
        Перетащи файл или папку сюда
      </div>

      {versions === null ? (
        <div className="empty">
          <Spinner />
        </div>
      ) : versions.length === 0 ? (
        <div className="empty">
          <h3>Пока нет версий</h3>
          <p>Перетащи сюда архив или папку — это будет первая версия проекта.</p>
        </div>
      ) : (
        versions.map((v, i) => (
          <VersionCard
            key={v.id}
            ref={(el) => {
              if (el) cardRefs.current.set(v.id, el);
              else cardRefs.current.delete(v.id);
            }}
            v={v}
            isLatest={i === 0}
            expanded={expanded.has(v.id)}
            flash={flashId === v.id}
            canCompare={versions.length > 1}
            onToggle={() =>
              setExpanded((s) => {
                const n = new Set(s);
                if (n.has(v.id)) n.delete(v.id);
                else n.add(v.id);
                return n;
              })
            }
            onAction={(a) => action(a, v)}
          />
        ))
      )}

      {dialog?.kind === "contents" && (
        <ContentsDialog version={dialog.v} onClose={() => setDialog(null)} onChanged={load} secureUnlocked={overview.secureUnlocked} />
      )}
      {dialog?.kind === "compare" && versions && (
        <CompareDialog version={dialog.v} versions={versions} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === "edit" && (
        <EditVersionDialog
          version={dialog.v}
          projects={projects.filter((p) => p.secure === project.secure)}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            onChanged();
          }}
        />
      )}
      {dialog?.kind === "password" && (
        <PasswordDialog
          version={dialog.v}
          overview={overview}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            load();
          }}
          onGoSecure={() => {
            setDialog(null);
            onGoSecure();
          }}
        />
      )}
    </div>
  );
}
